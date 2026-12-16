import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { zipSync, strToU8 } from "fflate";
import { importAppleHealthExport, parseAppleDate } from "@/integrations/apple-health";
import { normalizeIngest, HealthIngestSchema, disciplineFromName, workoutFromHae } from "@/integrations/apple-health-ingest";
import type { HealthImportResult } from "@/integrations/types";

const FIX = path.resolve(import.meta.dirname, "../fixtures/apple-health");
const xml = readFileSync(path.join(FIX, "export.xml"));
const metric = (r: HealthImportResult, kind: string, date: string) => r.metrics.find((m) => m.kind === kind && m.date === date)?.value;

describe("Apple Health dietary totals (from food apps such as MyFitnessPal)", () => {
  const rec = (type: string, source: string, unit: string, value: number, at = "2024-03-01 12:00:00 -0500") =>
    `<Record type="HKQuantityTypeIdentifierDietary${type}" sourceName="${source}" unit="${unit}" startDate="${at}" endDate="${at}" value="${value}"/>`;
  const doc = (...rows: string[]) => `<?xml version="1.0" encoding="UTF-8"?>\n<HealthData locale="en_US">\n${rows.join("\n")}\n</HealthData>`;

  it("sums each source's entries per day, takes the larger source and converts units", async () => {
    const r = await importAppleHealthExport(
      Buffer.from(
        doc(
          rec("EnergyConsumed", "MyFitnessPal", "kcal", 600),
          rec("EnergyConsumed", "MyFitnessPal", "kcal", 900, "2024-03-01 19:00:00 -0500"),
          rec("EnergyConsumed", "Other App", "kJ", 4184), // 1000 kcal, smaller than 1500
          rec("Protein", "MyFitnessPal", "g", 40),
          rec("Protein", "MyFitnessPal", "g", 45.25),
          rec("Fiber", "MyFitnessPal", "mg", 12500),
          rec("Carbohydrates", "MyFitnessPal", "g", 180),
          rec("FatTotal", "MyFitnessPal", "g", 70),
        ),
      ),
    );
    expect(metric(r, "diet_kcal", "2024-03-01")).toBe(1500);
    expect(metric(r, "diet_protein_g", "2024-03-01")).toBe(85.3);
    expect(metric(r, "diet_fiber_g", "2024-03-01")).toBe(12.5);
    expect(metric(r, "diet_carbs_g", "2024-03-01")).toBe(180);
    expect(metric(r, "diet_fat_g", "2024-03-01")).toBe(70);
  });

  it("drops impossible totals and unknown units", async () => {
    const r = await importAppleHealthExport(Buffer.from(doc(rec("EnergyConsumed", "App", "kcal", 40000), rec("Protein", "App", "furlong", 50))));
    expect(r.metrics.filter((m) => m.kind.startsWith("diet_"))).toEqual([]);
  });

  it("reads an async stream of chunks, as the browser does", async () => {
    const text = doc(rec("EnergyConsumed", "MyFitnessPal", "kcal", 2100));
    async function* chunks() {
      for (let i = 0; i < text.length; i += 7) yield new TextEncoder().encode(text.slice(i, i + 7));
    }
    const r = await importAppleHealthExport(chunks());
    expect(metric(r, "diet_kcal", "2024-03-01")).toBe(2100);
  });
});

describe("Apple Health export.xml import", () => {
  it("parses dates as written", () => {
    expect(parseAppleDate("2024-01-15 07:01:00 -0500")).toEqual({ date: "2024-01-15", ms: Date.parse("2024-01-15T12:01:00Z") });
    expect(parseAppleDate("garbage")).toBeNull();
  });

  it("extracts weights (lb->kg, earliest per day, range-checked)", async () => {
    const r = await importAppleHealthExport(xml);
    expect(r.weights).toEqual([
      { date: "2023-12-31", weightKg: 101.6 },
      { date: "2024-01-15", weightKg: 99.79 }, // 220 lb at 07:01, not the 19:00 reading
      { date: "2024-01-16", weightKg: 99.5 },
    ]);
  });

  it("aggregates daily metrics", async () => {
    const r = await importAppleHealthExport(xml);
    expect(metric(r, "resting_hr", "2024-01-15")).toBe(61);
    expect(metric(r, "resting_hr", "2024-01-16")).toBeUndefined(); // 400 bpm rejected
    expect(metric(r, "hrv_sdnn", "2024-01-15")).toBe(50);
    // steps: max over sources (Watch 6500 vs iPhone 5000), not the 11500 sum
    expect(metric(r, "steps", "2024-01-15")).toBe(6500);
    expect(metric(r, "steps", "2024-01-16")).toBe(8000);
    expect(metric(r, "active_kcal", "2024-01-15")).toBe(450);
  });

  it("merges overlapping sleep intervals per source and takes the max across sources", async () => {
    const r = await importAppleHealthExport(xml);
    // Watch: 23:00-03:00 merged (4 h) + 03:30-06:30 (3 h) = 7 h; Sleep App 6.5 h; InBed/Awake ignored.
    expect(metric(r, "sleep_hours", "2024-01-16")).toBe(7);
    expect(metric(r, "sleep_hours", "2024-01-15")).toBeUndefined();
  });

  it("maps workouts with attributes and nested WorkoutStatistics", async () => {
    const r = await importAppleHealthExport(xml);
    expect(r.workouts).toHaveLength(4);
    const [ride, strength, walk, swim] = r.workouts as [HealthImportResult["workouts"][0], HealthImportResult["workouts"][0], HealthImportResult["workouts"][0], HealthImportResult["workouts"][0]];
    expect(ride).toMatchObject({ discipline: "cycling", durationSec: 1800, caloriesEst: 250, distanceKm: 16.09, avgHr: null, sourceName: "Peloton" });
    expect(ride.startedAt.toISOString()).toBe("2024-01-15T23:00:00.000Z");
    expect(strength).toMatchObject({ discipline: "strength", durationSec: 1530, caloriesEst: 150, avgHr: 110, distanceKm: null });
    expect(walk).toMatchObject({ discipline: "walking", distanceKm: 3.2, caloriesEst: 120 });
    expect(swim).toMatchObject({ discipline: "other", caloriesEst: null });
    expect(ride.externalId).toMatch(/^ah-[0-9a-f]{20}$/);
    const again = await importAppleHealthExport(xml);
    expect(again.workouts.map((w) => w.externalId)).toEqual(r.workouts.map((w) => w.externalId));
    expect(new Set(r.workouts.map((w) => w.externalId)).size).toBe(4);
  });

  it("reports stats", async () => {
    const r = await importAppleHealthExport(xml);
    expect(r.stats.recordsSeen).toBe(30); // 26 Records + 4 Workouts
    expect(r.stats.recordsUsed).toBeGreaterThan(20);
    expect(r.stats.skipped).toBe(2); // 5 kg weight, 400 bpm RHR
  });

  it("reads a zip, only the export.xml entry, and from a stream", async () => {
    const zip = zipSync({
      "apple_health_export/export_cda.xml": strToU8("<ClinicalDocument>not health data</ClinicalDocument>"),
      "apple_health_export/workout-routes/route_1.gpx": strToU8("<gpx/>"),
      "apple_health_export/export.xml": new Uint8Array(xml),
    });
    const fromBuffer = await importAppleHealthExport(Buffer.from(zip));
    const plain = await importAppleHealthExport(xml);
    expect(fromBuffer.weights).toEqual(plain.weights);
    expect(fromBuffer.metrics).toEqual(plain.metrics);

    // Stream in small chunks to exercise chunk boundaries.
    const parts: Buffer[] = [];
    for (let i = 0; i < zip.length; i += 777) parts.push(Buffer.from(zip.subarray(i, i + 777)));
    const fromStream = await importAppleHealthExport(Readable.from(parts), { isZip: true });
    expect(fromStream.metrics).toEqual(plain.metrics);
    expect(fromStream.workouts.length).toBe(4);

    const xmlStream = Readable.from([xml.subarray(0, 1000), xml.subarray(1000, 5001), xml.subarray(5001)]);
    const fromXmlStream = await importAppleHealthExport(xmlStream);
    expect(fromXmlStream.weights).toEqual(plain.weights);

    await expect(importAppleHealthExport(Buffer.from(zipSync({ "other.txt": strToU8("hi") })))).rejects.toThrow(/No export.xml/);
  });

  it("filters by since", async () => {
    const r = await importAppleHealthExport(xml, { since: new Date("2024-01-16T00:00:00-05:00") });
    expect(r.weights.map((w) => w.date)).toEqual(["2024-01-16"]);
    expect(metric(r, "steps", "2024-01-15")).toBeUndefined();
    expect(metric(r, "steps", "2024-01-16")).toBe(8000);
    expect(metric(r, "sleep_hours", "2024-01-16")).toBe(7); // attributed to wake-up time
    expect(r.workouts.map((w) => w.discipline)).toEqual(["strength", "walking", "other"]);
  });

  it("does not expand DTD entities and survives malformed bits", async () => {
    const evil = `<?xml version="1.0"?>
<!DOCTYPE HealthData [
 <!ENTITY lol "lol">
 <!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">
 <!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">
]>
<HealthData locale="en_US">
 <Record type="HKQuantityTypeIdentifierStepCount" sourceName="&lol3;" unit="count" startDate="2024-01-15 08:00:00 -0500" endDate="2024-01-15 09:00:00 -0500" value="100"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Scale" unit="kg" startDate="2024-01-15 08:00:00 -0500" endDate="2024-01-15 08:00:00 -0500" value="80"/>
</HealthData>`;
    const r = await importAppleHealthExport(Buffer.from(evil));
    expect(r.weights).toEqual([{ date: "2024-01-15", weightKg: 80 }]);
    expect(metric(r, "steps", "2024-01-15")).toBe(100);
  });
});

describe("Health JSON ingest", () => {
  it("normalizes the simple shape", () => {
    const payload = JSON.parse(readFileSync(path.join(FIX, "ingest-simple.json"), "utf8"));
    expect(HealthIngestSchema.safeParse(payload).success).toBe(true);
    const r = normalizeIngest(payload);
    expect(r.weights).toEqual([
      { date: "2024-02-01", weightKg: 99.79 },
      { date: "2024-02-02", weightKg: 99.2 },
    ]);
    expect(metric(r, "resting_hr", "2024-02-01")).toBe(61);
    expect(metric(r, "sleep_hours", "2024-02-02")).toBe(7.25);
    expect(metric(r, "steps", "2024-02-01")).toBe(8432);
    expect(metric(r, "hrv_sdnn", "2024-02-01")).toBe(48);
    expect(metric(r, "active_kcal", "2024-02-01")).toBe(410);
    expect(r.stats).toEqual({ recordsSeen: 8, recordsUsed: 7, skipped: 1 });
    expect(r.workouts).toEqual([]);
  });

  it("normalizes the Health Auto Export v2 shape", () => {
    const payload = JSON.parse(readFileSync(path.join(FIX, "ingest-hae.json"), "utf8"));
    const r = normalizeIngest(payload);
    expect(r.weights).toEqual([{ date: "2024-01-15", weightKg: 99.79 }]);
    expect(metric(r, "resting_hr", "2024-01-15")).toBe(58);
    expect(metric(r, "steps", "2024-01-15")).toBe(7000);
    expect(metric(r, "steps", "2024-01-16")).toBe(9100);
    expect(metric(r, "sleep_hours", "2024-01-16")).toBe(7.4);
    expect(metric(r, "hrv_sdnn", "2024-01-15")).toBe(42.5);
    expect(metric(r, "active_kcal", "2024-01-15")).toBe(400); // 1673.6 kJ
  });

  it("reads food totals from Health Auto Export (kcal or kJ) and drops impossible ones", () => {
    const day = (qty: number) => [{ date: "2024-01-15 00:00:00 -0500", qty }];
    const r = normalizeIngest({
      data: {
        metrics: [
          { name: "dietary_energy", units: "kJ", data: day(7740.4) },
          { name: "protein", units: "g", data: day(96.04) },
          { name: "carbohydrates", units: "g", data: day(210) },
          { name: "total_fat", units: "g", data: day(60) },
          { name: "fiber", units: "g", data: [{ date: "2024-01-15 00:00:00 -0500", qty: 9999 }] },
        ],
      },
    });
    expect(metric(r, "diet_kcal", "2024-01-15")).toBe(1850);
    expect(metric(r, "diet_protein_g", "2024-01-15")).toBe(96);
    expect(metric(r, "diet_carbs_g", "2024-01-15")).toBe(210);
    expect(metric(r, "diet_fat_g", "2024-01-15")).toBe(60);
    expect(metric(r, "diet_fiber_g", "2024-01-15")).toBeUndefined();
    expect(r.stats.skipped).toBe(1);
  });

  it("reads cardio fitness and body fat from Health Auto Export, as a percentage or a fraction", () => {
    const r = normalizeIngest({
      data: {
        metrics: [
          { name: "vo2_max", units: "ml/(kg·min)", data: [{ date: "2024-01-15 08:00:00 -0500", qty: 31.4 }] },
          { name: "body_fat_percentage", units: "%", data: [{ date: "2024-01-15 07:00:00 -0500", qty: 28.2 }, { date: "2024-01-16 07:00:00 -0500", qty: 0.279 }] },
          { name: "vo2_max", units: "ml/(kg·min)", data: [{ date: "2024-01-17 08:00:00 -0500", qty: 400 }] },
        ],
      },
    });
    expect(metric(r, "vo2max", "2024-01-15")).toBe(31.4);
    expect(metric(r, "body_fat_pct", "2024-01-15")).toBe(28.2);
    expect(metric(r, "body_fat_pct", "2024-01-16")).toBe(27.9);
    expect(metric(r, "vo2max", "2024-01-17")).toBeUndefined();
  });

  it("reads Health Auto Export workouts, version 2 and version 1", () => {
    const r = normalizeIngest({
      data: {
        workouts: [
          {
            id: "550e8400-e29b-41d4-a716-446655440000",
            name: "Indoor Cycling",
            start: "2026-12-15 07:00:00 -0500",
            end: "2026-12-15 07:20:00 -0500",
            duration: 1200,
            source: { name: "Peloton" },
            activeEnergyBurned: { qty: 180, units: "kcal" },
            distance: { qty: 5, units: "mi" },
            heartRate: { avg: { qty: 128, units: "count/min" } },
          },
          {
            name: "Traditional Strength Training",
            start: "2026-12-14 18:00:00 -0500",
            end: "2026-12-14 18:12:00 -0500",
            activeEnergy: { qty: 251.04, units: "kJ" },
            heartRateData: [{ date: "2026-12-14 18:00:00 -0500", qty: 100, units: "bpm" }, { date: "2026-12-14 18:05:00 -0500", qty: 110, units: "bpm" }],
          },
          { name: "Walking", start: "2026-12-14 12:00:00 -0500", end: "2026-12-14 11:00:00 -0500" },
        ],
      },
    });
    expect(r.workouts).toHaveLength(2);
    const [strength, ride] = r.workouts;
    expect(ride).toEqual({
      externalId: "hae-550e8400-e29b-41d4-a716-446655440000",
      startedAt: new Date("2026-12-15T12:00:00Z"),
      durationSec: 1200,
      discipline: "cycling",
      caloriesEst: 180,
      distanceKm: 8.05,
      avgHr: 128,
      sourceName: "Indoor Cycling, Peloton",
    });
    expect(strength).toMatchObject({ discipline: "strength", durationSec: 720, caloriesEst: 60, avgHr: 105, sourceName: "Traditional Strength Training" });
    expect(r.stats).toMatchObject({ recordsSeen: 3, recordsUsed: 2, skipped: 1 });
  });

  it("names the discipline from the workout name", () => {
    expect(disciplineFromName("Outdoor Cycling")).toBe("cycling");
    expect(disciplineFromName("Functional Strength Training")).toBe("strength");
    expect(disciplineFromName("Core Training")).toBe("strength");
    expect(disciplineFromName("Flexibility")).toBe("stretching");
    expect(disciplineFromName("Yoga")).toBe("yoga");
    expect(disciplineFromName("Mind and Body")).toBe("meditation");
    expect(disciplineFromName("High Intensity Interval Training")).toBe("cardio");
    expect(disciplineFromName("Hiking")).toBe("walking");
    expect(disciplineFromName("Golf")).toBe("other");
    expect(workoutFromHae({ name: "Running", start: "not a date" })).toBeNull();
  });

  it("rejects invalid payloads", () => {
    expect(() => normalizeIngest({})).toThrow();
    expect(() => normalizeIngest({ weights: [{ date: "yesterday", value: 200, unit: "lb" }] })).toThrow();
    expect(() => normalizeIngest({ weights: [{ date: "2024-01-01", value: 200, unit: "stone" }] })).toThrow();
    expect(() => normalizeIngest("nope")).toThrow();
  });
});

describe("Every useful Apple Health number", () => {
  const doc = (...rows: string[]) => `<?xml version="1.0" encoding="UTF-8"?>\n<HealthData locale="en_US">\n${rows.join("\n")}\n</HealthData>`;
  const rec = (type: string, unit: string, value: number | string, at = "2024-03-01 09:00:00 -0500", end = at, source = "Watch") =>
    `<Record type="${type}" sourceName="${source}" unit="${unit}" startDate="${at}" endDate="${end}" value="${value}"/>`;

  it("reads heart, body and activity numbers from export.xml, converting units", async () => {
    const r = await importAppleHealthExport(
      strToU8(
        doc(
          rec("HKQuantityTypeIdentifierWalkingHeartRateAverage", "count/min", 98),
          rec("HKQuantityTypeIdentifierHeartRateRecoveryOneMinute", "count/min", 22),
          rec("HKQuantityTypeIdentifierRespiratoryRate", "count/min", 14.5),
          rec("HKQuantityTypeIdentifierOxygenSaturation", "%", 0.965),
          rec("HKQuantityTypeIdentifierAppleSleepingWristTemperature", "degC", 35.84),
          `<Correlation type="HKCorrelationTypeIdentifierBloodPressure" startDate="2024-03-01 09:00:00 -0500" endDate="2024-03-01 09:00:00 -0500">`,
          rec("HKQuantityTypeIdentifierBloodPressureSystolic", "mmHg", 124),
          rec("HKQuantityTypeIdentifierBloodPressureDiastolic", "mmHg", 79),
          `</Correlation>`,
          rec("HKQuantityTypeIdentifierLeanBodyMass", "lb", 150),
          rec("HKQuantityTypeIdentifierWaistCircumference", "in", 40),
          rec("HKQuantityTypeIdentifierBasalEnergyBurned", "kcal", 900),
          rec("HKQuantityTypeIdentifierBasalEnergyBurned", "kcal", 1000, "2024-03-01 15:00:00 -0500"),
          rec("HKQuantityTypeIdentifierAppleExerciseTime", "min", 12),
          rec("HKQuantityTypeIdentifierAppleExerciseTime", "min", 9, "2024-03-01 18:00:00 -0500"),
          rec("HKQuantityTypeIdentifierDistanceWalkingRunning", "mi", 1),
          rec("HKQuantityTypeIdentifierDietaryWater", "fl_oz_us", 16),
          rec("HKQuantityTypeIdentifierDietarySodium", "mg", 2300),
          rec("HKQuantityTypeIdentifierDietaryFatSaturated", "g", 18.25),
          rec("HKQuantityTypeIdentifierDietarySugar", "g", 40),
          `<Record type="HKCategoryTypeIdentifierAppleStandHour" sourceName="Watch" startDate="2024-03-01 09:00:00 -0500" endDate="2024-03-01 10:00:00 -0500" value="HKCategoryValueAppleStandHourStood"/>`,
          `<Record type="HKCategoryTypeIdentifierAppleStandHour" sourceName="Watch" startDate="2024-03-01 10:00:00 -0500" endDate="2024-03-01 11:00:00 -0500" value="HKCategoryValueAppleStandHourIdle"/>`,
          `<Record type="HKCategoryTypeIdentifierAppleStandHour" sourceName="Watch" startDate="2024-03-01 11:00:00 -0500" endDate="2024-03-01 12:00:00 -0500" value="HKCategoryValueAppleStandHourStood"/>`,
        ),
      ),
    );
    const d = "2024-03-01";
    expect(metric(r, "walking_hr", d)).toBe(98);
    expect(metric(r, "hr_recovery", d)).toBe(22);
    expect(metric(r, "resp_rate", d)).toBe(14.5);
    expect(metric(r, "spo2_pct", d)).toBe(96.5);
    expect(metric(r, "wrist_temp_c", d)).toBe(35.84);
    expect(metric(r, "bp_systolic", d)).toBe(124);
    expect(metric(r, "bp_diastolic", d)).toBe(79);
    expect(metric(r, "lean_mass_kg", d)).toBe(68);
    expect(metric(r, "waist_cm", d)).toBe(101.6);
    expect(metric(r, "resting_kcal", d)).toBe(1900);
    expect(metric(r, "exercise_min", d)).toBe(21);
    expect(metric(r, "distance_km", d)).toBe(1.61);
    expect(metric(r, "diet_water_ml", d)).toBe(473);
    expect(metric(r, "diet_sodium_mg", d)).toBe(2300);
    expect(metric(r, "diet_satfat_g", d)).toBe(18.3);
    expect(metric(r, "diet_sugar_g", d)).toBe(40);
    expect(metric(r, "stand_hours", d)).toBe(2);
  });

  it("drops readings outside believable ranges and unknown units", async () => {
    const r = await importAppleHealthExport(
      strToU8(
        doc(
          rec("HKQuantityTypeIdentifierOxygenSaturation", "%", 0.4),
          rec("HKQuantityTypeIdentifierBloodPressureSystolic", "mmHg", 400),
          rec("HKQuantityTypeIdentifierWaistCircumference", "furlong", 1),
        ),
      ),
    );
    expect(r.metrics).toEqual([]);
    expect(r.stats.skipped).toBe(3);
  });

  it("splits sleep into deep and REM hours, counted toward the night they belong to", async () => {
    const s = (value: string, start: string, end: string) =>
      `<Record type="HKCategoryTypeIdentifierSleepAnalysis" sourceName="Watch" startDate="${start}" endDate="${end}" value="HKCategoryValueSleepAnalysis${value}"/>`;
    const r = await importAppleHealthExport(
      strToU8(
        doc(
          s("AsleepCore", "2024-03-01 23:00:00 -0500", "2024-03-01 23:30:00 -0500"),
          s("AsleepDeep", "2024-03-01 23:30:00 -0500", "2024-03-02 00:30:00 -0500"),
          s("AsleepCore", "2024-03-02 00:30:00 -0500", "2024-03-02 03:00:00 -0500"),
          s("AsleepREM", "2024-03-02 03:00:00 -0500", "2024-03-02 04:30:00 -0500"),
          s("Awake", "2024-03-02 04:30:00 -0500", "2024-03-02 04:45:00 -0500"),
          s("AsleepCore", "2024-03-02 04:45:00 -0500", "2024-03-02 06:15:00 -0500"),
        ),
      ),
    );
    expect(metric(r, "sleep_hours", "2024-03-02")).toBe(7);
    expect(metric(r, "sleep_deep_h", "2024-03-02")).toBe(1);
    expect(metric(r, "sleep_rem_h", "2024-03-02")).toBe(1.5);
    expect(metric(r, "sleep_deep_h", "2024-03-01")).toBeUndefined();
  });

  it("reads the same numbers from Health Auto Export, by any of their names", () => {
    const at = "2024-03-01 09:00:00 -0500";
    const m = (name: string, units: string, qty: number) => ({ name, units, data: [{ date: at, qty }] });
    const r = normalizeIngest({
      data: {
        metrics: [
          m("walking_heart_rate_average", "count/min", 101),
          m("cardio_recovery", "count/min", 20),
          m("respiratory_rate", "count/min", 15),
          m("blood_oxygen_saturation", "%", 97),
          m("apple_sleeping_wrist_temperature", "degF", 96.8),
          m("lean_body_mass", "lb", 150),
          m("waist_circumference", "in", 40),
          m("basal_energy_burned", "kJ", 8368),
          m("apple_exercise_time", "min", 25),
          m("apple_stand_hour", "count", 9),
          m("walking_running_distance", "mi", 2),
          m("dietary_water", "mL", 1500),
          m("sodium", "mg", 1800),
          m("saturated_fat", "g", 12),
          m("dietary_sugar", "g", 30),
          { name: "blood_pressure", units: "mmHg", data: [{ date: at, systolic: 118, diastolic: 76 }] },
          { name: "sleep_analysis", units: "hr", data: [{ date: "2024-03-02 06:00:00 -0500", totalSleep: 7.2, deep: 0.9, rem: 1.6, core: 4.7 }] },
          m("some_metric_we_do_not_use", "count", 3),
        ],
      },
    });
    const d = "2024-03-01";
    expect(metric(r, "walking_hr", d)).toBe(101);
    expect(metric(r, "hr_recovery", d)).toBe(20);
    expect(metric(r, "resp_rate", d)).toBe(15);
    expect(metric(r, "spo2_pct", d)).toBe(97);
    expect(metric(r, "wrist_temp_c", d)).toBe(36);
    expect(metric(r, "lean_mass_kg", d)).toBe(68);
    expect(metric(r, "waist_cm", d)).toBe(101.6);
    expect(metric(r, "resting_kcal", d)).toBe(2000);
    expect(metric(r, "exercise_min", d)).toBe(25);
    expect(metric(r, "stand_hours", d)).toBe(9);
    expect(metric(r, "distance_km", d)).toBe(3.22);
    expect(metric(r, "diet_water_ml", d)).toBe(1500);
    expect(metric(r, "diet_sodium_mg", d)).toBe(1800);
    expect(metric(r, "diet_satfat_g", d)).toBe(12);
    expect(metric(r, "diet_sugar_g", d)).toBe(30);
    expect(metric(r, "bp_systolic", d)).toBe(118);
    // The night is dated by the date the app gave it when no sleepEnd is sent.
    expect(metric(r, "sleep_hours", "2024-03-02")).toBe(7.2);
    expect(metric(r, "bp_diastolic", d)).toBe(76);
    expect(metric(r, "sleep_hours", "2024-03-02")).toBe(7.2);
    expect(metric(r, "sleep_deep_h", "2024-03-02")).toBe(0.9);
    expect(metric(r, "sleep_rem_h", "2024-03-02")).toBe(1.6);
    expect(r.stats.recordsUsed).toBe(17);
  });

  it("takes other spellings Health Auto Export has used", () => {
    const at = "2024-03-01 09:00:00 -0500";
    const r = normalizeIngest({
      data: {
        metrics: [
          { name: "resting_energy", units: "kcal", data: [{ date: at, qty: 1700 }] },
          { name: "walking_heart_rate", units: "count/min", data: [{ date: at, qty: 95 }] },
        ],
      },
    });
    expect(metric(r, "resting_kcal", "2024-03-01")).toBe(1700);
    expect(metric(r, "walking_hr", "2024-03-01")).toBe(95);
  });
});

describe("Health Auto Export sleep dating", () => {
  it("dates a night by when it ended", () => {
    const r = normalizeIngest({
      data: { metrics: [{ name: "sleep_analysis", units: "hr", data: [{ date: "2026-03-01 00:00:00 -0600", sleepStart: "2026-03-01 23:10:00 -0600", sleepEnd: "2026-03-02 06:40:00 -0600", totalSleep: 7, deep: 1, rem: 1.5 }] }] },
    });
    expect(r.metrics.filter((m) => m.kind === "sleep_hours")).toEqual([{ date: "2026-03-02", kind: "sleep_hours", value: 7 }]);
    expect(r.metrics.find((m) => m.kind === "sleep_deep_h")?.date).toBe("2026-03-02");
  });
});

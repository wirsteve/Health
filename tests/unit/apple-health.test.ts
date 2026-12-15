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

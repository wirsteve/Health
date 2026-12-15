import { describe, expect, it } from "vitest";
import { isFlatHealth, numberIn, parseFlatHealth, partsOf, sumIn, parseHealthText, sleepHoursFrom } from "@/integrations/apple-health-flat";
import { normalizeIngest } from "@/integrations/apple-health-ingest";

const TODAY = "2026-12-15";
const metric = (r: ReturnType<typeof parseFlatHealth>, kind: string) => r.metrics.find((m) => m.kind === kind)?.value;

describe("numbers from a Shortcut", () => {
  it("reads numbers, text with units and thousands separators", () => {
    expect(numberIn(201.4)).toBe(201.4);
    expect(numberIn("201.4 lb")).toBe(201.4);
    expect(numberIn("8,412")).toBe(8412);
    expect(numberIn("12,345,678 steps")).toBe(12345678);
    expect(numberIn("61 count/min")).toBe(61);
    expect(numberIn("")).toBeNull();
    expect(numberIn("none")).toBeNull();
    expect(numberIn(Number.NaN)).toBeNull();
    expect(numberIn(null)).toBeNull();
  });

  it("works out sleep in hours from hours, minutes or seconds", () => {
    expect(sleepHoursFrom("sleep", 7.5)).toBe(7.5);
    expect(sleepHoursFrom("sleep", 450)).toBe(7.5);
    expect(sleepHoursFrom("sleep", 27000)).toBe(7.5);
    expect(sleepHoursFrom("sleep", "450 min")).toBe(7.5);
    expect(sleepHoursFrom("sleep", "7.5 hr")).toBe(7.5);
    expect(sleepHoursFrom("sleep_minutes", 20)).toBeCloseTo(1 / 3);
    expect(sleepHoursFrom("sleep_seconds", 3600)).toBe(1);
    expect(sleepHoursFrom("sleep", -1)).toBeNull();
  });
});

describe("parseFlatHealth", () => {
  it("turns one day's numbers into weight and metrics dated today", () => {
    const r = parseFlatHealth({ steps: "8,412", weight: "201.4 lb", resting_hr: "61 count/min", sleep: 27000 }, TODAY);
    expect(r.weights).toHaveLength(1);
    expect(r.weights[0]!.date).toBe(TODAY);
    expect(r.weights[0]!.weightKg).toBeCloseTo(91.35, 1);
    expect(metric(r, "steps")).toBe(8412);
    expect(metric(r, "resting_hr")).toBe(61);
    expect(metric(r, "sleep_hours")).toBe(7.5);
  });

  it("takes kilograms when the key, the text or weight_unit says so", () => {
    expect(parseFlatHealth({ weight_kg: 80 }, TODAY).weights[0]!.weightKg).toBe(80);
    expect(parseFlatHealth({ weight: "80 kg" }, TODAY).weights[0]!.weightKg).toBe(80);
    expect(parseFlatHealth({ weight: 80, weight_unit: "kg" }, TODAY).weights[0]!.weightKg).toBe(80);
  });

  it("accepts other spellings of the keys", () => {
    const r = parseFlatHealth({ "Step Count": 5000, "Resting Heart Rate": 58, HRV: 42, "Active Energy": "350 kcal" }, TODAY);
    expect(metric(r, "steps")).toBe(5000);
    expect(metric(r, "resting_hr")).toBe(58);
    expect(metric(r, "hrv_sdnn")).toBe(42);
    expect(metric(r, "active_kcal")).toBe(350);
  });

  it("takes food totals a diary app wrote to Health, in kcal or kJ", () => {
    const r = parseFlatHealth({ calories: "1,850 kcal", protein: "96.4 g", carbs: 210, fat: "70 g", fiber: "22 g" }, TODAY);
    expect(metric(r, "diet_kcal")).toBe(1850);
    expect(metric(r, "diet_protein_g")).toBe(96.4);
    expect(metric(r, "diet_carbs_g")).toBe(210);
    expect(metric(r, "diet_fat_g")).toBe(70);
    expect(metric(r, "diet_fiber_g")).toBe(22);
    expect(metric(parseFlatHealth({ "Dietary Energy": "8368 kJ" }, TODAY), "diet_kcal")).toBe(2000);
    expect(parseFlatHealth({ calories: 20000, protein: 5000, steps: 10 }, TODAY).metrics.map((m) => m.kind)).toEqual(["steps"]);
  });

  it("keeps calories burned and calories eaten apart", () => {
    const r = parseFlatHealth({ active_energy: 400, calories: 1800 }, TODAY);
    expect(metric(r, "active_kcal")).toBe(400);
    expect(metric(r, "diet_kcal")).toBe(1800);
  });

  it("uses the date in the payload when there is one", () => {
    expect(parseFlatHealth({ date: "2026-12-14T21:00:00-05:00", steps: 9000 }, TODAY).metrics[0]!.date).toBe("2026-12-14");
    expect(parseFlatHealth({ date: "yesterday", steps: 9000 }, TODAY).metrics[0]!.date).toBe(TODAY);
  });

  it("skips empty and unbelievable values but keeps the rest", () => {
    const r = parseFlatHealth({ steps: 250000, weight: "", sleep: "30 hr", resting_hr: 64 }, TODAY);
    expect(r.weights).toHaveLength(0);
    expect(r.metrics.map((m) => m.kind)).toEqual(["resting_hr"]);
  });

  it("says why when nothing usable came", () => {
    expect(() => parseFlatHealth({ foo: 1 }, TODAY)).toThrow(/No Apple Health numbers/);
    expect(() => parseFlatHealth({ steps: "", weight: "none" }, TODAY)).toThrow(/missing or outside believable ranges/);
    expect(() => parseFlatHealth([1, 2], TODAY)).toThrow();
  });
});

describe("lists of samples from a Shortcut", () => {
  it("splits one sample per line or a JSON array, and keeps a single value whole", () => {
    expect(partsOf("523 count\n1,204 count\r\n\n80")).toEqual(["523 count", "1,204 count", "80"]);
    expect(partsOf([1, "2", [3]])).toEqual([1, "2", 3]);
    expect(partsOf("8,412")).toEqual(["8,412"]);
    expect(sumIn("523 count\n1,204 count\n80")).toBe(1807);
    expect(sumIn(["10", 20])).toBe(30);
    expect(sumIn("no numbers\nhere")).toBeNull();
  });

  it("adds up step, sleep, energy and food samples but keeps the latest weight and heart rate", () => {
    const r = parseFlatHealth(
      {
        steps: "2,000 count\n3,500 count\n412 count",
        sleep: "3 hr\n4.5 hr",
        active_kcal: "120 kcal\n80 kcal",
        calories: "600\n700",
        protein: ["30 g", "45 g"],
        weight: "201.4 lb\n202.0 lb",
        resting_hr: "61\n64",
      },
      TODAY,
    );
    expect(metric(r, "steps")).toBe(5912);
    expect(metric(r, "sleep_hours")).toBe(7.5);
    expect(metric(r, "active_kcal")).toBe(200);
    expect(metric(r, "diet_kcal")).toBe(1300);
    expect(metric(r, "diet_protein_g")).toBe(75);
    expect(metric(r, "resting_hr")).toBe(61);
    expect(r.weights[0]!.weightKg).toBeCloseTo(91.35, 1);
  });

  it("still rejects a total outside believable ranges", () => {
    expect(() => parseFlatHealth({ steps: "90000\n90000" }, TODAY)).toThrow(/missing or outside believable ranges/);
  });
});

describe("parseHealthText (phone app paste)", () => {
  it("reads the JSON a Shortcut copies", () => {
    expect(metric(parseHealthText('{"steps":"8412","sleep":"420"}', TODAY), "sleep_hours")).toBe(7);
  });

  it("reads plain lines when the Shortcut copied text", () => {
    const r = parseHealthText("steps: 8,412\nweight: 201.4 lb\nresting_hr = 61", TODAY);
    expect(metric(r, "steps")).toBe(8412);
    expect(metric(r, "resting_hr")).toBe(61);
    expect(r.weights).toHaveLength(1);
  });

  it("explains an empty clipboard", () => {
    expect(() => parseHealthText("  ", TODAY)).toThrow(/Run the Apple Health shortcut/);
  });
});

describe("normalizeIngest picks the format", () => {
  it("treats a flat object as one day when the server passes today", () => {
    expect(isFlatHealth({ steps: 1 })).toBe(true);
    expect(metric(normalizeIngest({ steps: 4000 }, TODAY), "steps")).toBe(4000);
  });

  it("still validates the list format and Health Auto Export", () => {
    const list = normalizeIngest({ steps: [{ date: "2026-12-10", value: 3000 }] }, TODAY);
    expect(metric(list, "steps")).toBe(3000);
    expect(() => normalizeIngest({ steps: 4000 })).toThrow();
  });
});

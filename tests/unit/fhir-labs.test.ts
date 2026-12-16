import { describe, it, expect } from "vitest";
import { zipSync, strToU8 } from "fflate";
import { labFromFhir, labsFromFiles, groupLabs, rangeStatus, rangeLabel, isClinicalRecordPath } from "@/integrations/fhir-labs";
import { importAppleHealthExport } from "@/integrations/apple-health";

// Fictional records shaped like Apple Health's clinical-records/*.json (FHIR R4 and DSTU2).
const r4 = (over: Record<string, unknown> = {}) => ({
  resourceType: "Observation",
  status: "final",
  category: [{ coding: [{ system: "http://terminology.hl7.org/CodeSystem/observation-category", code: "laboratory" }] }],
  code: { text: "Glucose", coding: [{ system: "http://loinc.org", code: "2345-7", display: "Glucose [Mass/volume] in Serum or Plasma" }] },
  effectiveDateTime: "2026-03-04T08:15:00-06:00",
  valueQuantity: { value: 92, unit: "mg/dL" },
  referenceRange: [{ low: { value: 70 }, high: { value: 99 } }],
  interpretation: [{ coding: [{ code: "N" }] }],
  performer: [{ display: "Fictional Lab" }],
  ...over,
});

const dstu2 = {
  resourceType: "Observation",
  status: "final",
  category: { coding: [{ code: "laboratory" }], text: "Laboratory" },
  code: { coding: [{ system: "http://loinc.org", code: "2093-3", display: "Cholesterol" }] },
  effectiveDateTime: "2025-09-01",
  valueQuantity: { value: "212", unit: "mg/dL" },
  referenceRange: [{ high: { value: 200 } }],
  interpretation: { coding: [{ code: "H" }] },
};

describe("lab results from clinical records", () => {
  it("reads an R4 laboratory observation", () => {
    expect(labFromFhir(r4())).toEqual({
      date: "2026-03-04",
      name: "Glucose",
      loinc: "2345-7",
      value: 92,
      valueText: null,
      unit: "mg/dL",
      low: 70,
      high: 99,
      rangeText: null,
      flag: "normal",
      source: "Fictional Lab",
    });
  });

  it("reads DSTU2 shapes: single category, string number, single interpretation", () => {
    expect(labFromFhir(dstu2)).toMatchObject({ date: "2025-09-01", name: "Cholesterol", value: 212, high: 200, low: null, flag: "high" });
  });

  it("keeps a comparator with its number and reads text results", () => {
    expect(labFromFhir(r4({ valueQuantity: { value: 0.5, comparator: "<", unit: "mg/L" } }))).toMatchObject({ value: null, valueText: "<0.5", unit: "mg/L" });
    expect(labFromFhir(r4({ valueQuantity: undefined, valueString: "Negative" }))).toMatchObject({ value: null, valueText: "Negative" });
  });

  it("skips what isn't a usable lab result", () => {
    expect(labFromFhir(r4({ category: [{ coding: [{ code: "vital-signs" }] }] }))).toBeNull();
    expect(labFromFhir(r4({ status: "entered-in-error" }))).toBeNull();
    expect(labFromFhir(r4({ resourceType: "Condition" }))).toBeNull();
    expect(labFromFhir(r4({ effectiveDateTime: undefined }))).toBeNull();
    expect(labFromFhir(r4({ valueQuantity: undefined }))).toBeNull();
    expect(labFromFhir("nope")).toBeNull();
  });

  it("de-duplicates across files, ignores bad JSON and sorts newest first", () => {
    const files = [JSON.stringify(dstu2), "{not json", JSON.stringify(r4()), JSON.stringify(r4())];
    const labs = labsFromFiles(files);
    expect(labs.map((l) => l.date)).toEqual(["2026-03-04", "2025-09-01"]);
  });

  it("matches only clinical-record paths", () => {
    expect(isClinicalRecordPath("apple_health_export/clinical-records/Observation-1.json")).toBe(true);
    expect(isClinicalRecordPath("apple_health_export/export.xml")).toBe(false);
    expect(isClinicalRecordPath("clinical-records/sub/x.json")).toBe(false);
  });

  it("states position against the lab's own range, the lab's flag first", () => {
    expect(rangeStatus({ flag: null, value: 120, low: 70, high: 99 }).text).toBe("Above the lab's range");
    expect(rangeStatus({ flag: null, value: 60, low: 70, high: 99 }).text).toBe("Below the lab's range");
    expect(rangeStatus({ flag: null, value: 80, low: 70, high: 99 })).toEqual({ tone: "in", text: "Within the lab's range" });
    expect(rangeStatus({ flag: "abnormal", value: null, low: null, high: null }).tone).toBe("out");
    expect(rangeStatus({ flag: null, value: null, low: null, high: null }).tone).toBe("none");
    expect(rangeLabel({ low: 70, high: 99, unit: "mg/dL", rangeText: null })).toBe("70–99 mg/dL");
    expect(rangeLabel({ low: null, high: 200, unit: "mg/dL", rangeText: null })).toBe("up to 200 mg/dL");
    expect(rangeLabel({ low: null, high: null, unit: null, rangeText: "Negative" })).toBe("Negative");
  });

  it("groups by test, newest first, out-of-range tests on top", () => {
    const a = labFromFhir(r4())!;
    const older = { ...a, date: "2025-01-02", value: 101, flag: null };
    const chol = labFromFhir(dstu2)!;
    const groups = groupLabs([older, a, chol]);
    expect(groups.map((g) => g.name)).toEqual(["Cholesterol", "Glucose"]);
    expect(groups[1]!.latest.date).toBe("2026-03-04");
    expect(groups[1]!.history.map((h) => h.date)).toEqual(["2025-01-02"]);
  });

  it("reads clinical records from the export zip only when asked", async () => {
    const xml = `<?xml version="1.0"?><HealthData><Record type="HKQuantityTypeIdentifierBodyMass" sourceName="Scale" unit="kg" startDate="2026-03-01 07:00:00 -0600" endDate="2026-03-01 07:00:00 -0600" value="90"/></HealthData>`;
    const zip = zipSync({
      "apple_health_export/export.xml": strToU8(xml),
      "apple_health_export/clinical-records/Observation-1.json": strToU8(JSON.stringify(r4())),
      "apple_health_export/clinical-records/Observation-2.json": strToU8(JSON.stringify(dstu2)),
      "apple_health_export/clinical-records/Condition-1.json": strToU8(JSON.stringify({ resourceType: "Condition" })),
    });
    const without = await importAppleHealthExport(Buffer.from(zip));
    expect(without.labs).toBeUndefined();
    expect(without.weights).toHaveLength(1);
    const withLabs = await importAppleHealthExport(Buffer.from(zip), { labs: true });
    expect(withLabs.labs?.map((l) => l.name)).toEqual(["Glucose", "Cholesterol"]);
    expect(withLabs.weights).toEqual(without.weights);
  });
});

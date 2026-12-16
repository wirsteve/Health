import { describe, it, expect } from "vitest";
import { reconcile, reconcileOne, isRecorded, storedValue, reconcileWeights, ruleFor } from "@/core/analytics/reconcile";
import { findConflicts, periodWarning } from "@/core/analytics/data-quality";

const row = (kind: string, value: number, source: string, writtenAt = 0) => ({ date: "2026-12-10", kind, value, source, writtenAt });

describe("source reconciliation", () => {
  it("keeps the most complete daily total", () => {
    expect(reconcileOne([row("steps", 6000, "apple_health"), row("steps", 8200, "ingest")])).toMatchObject({ value: 8200, source: "ingest", sources: 2 });
  });

  it("never takes the larger reading: the trusted source, then the newest write", () => {
    // A higher resting heart rate from a less trusted source must not win (it would flag a bad day that wasn't).
    expect(reconcileOne([row("resting_hr", 58, "apple_health"), row("resting_hr", 71, "ingest")])).toMatchObject({ value: 58, source: "apple_health" });
    expect(reconcileOne([row("hrv_sdnn", 40, "ingest", 1), row("hrv_sdnn", 31, "ingest", 2)])?.value).toBe(31);
  });

  it("prefers a de-duplicated sleep total over a possibly summed one", () => {
    expect(reconcileOne([row("sleep_hours", 7.1, "apple_health"), row("sleep_hours", 11.8, "ingest")])).toMatchObject({ value: 7.1, source: "apple_health" });
    expect(ruleFor("sleep_hours")).toBe("sleep");
  });

  it("treats tiny totals as not recorded, not as zero", () => {
    expect(isRecorded("steps", 40)).toBe(false);
    expect(isRecorded("diet_kcal", 0)).toBe(false);
    expect(isRecorded("resting_hr", 48)).toBe(true);
    expect(reconcileOne([row("steps", 0, "apple_health")])).toBeNull();
    expect(reconcileOne([row("steps", 0, "apple_health"), row("steps", 3200, "ingest")])?.value).toBe(3200);
    expect(reconcile([row("steps", 12, "apple_health"), row("resting_hr", 60, "apple_health")]).map((r) => r.kind)).toEqual(["resting_hr"]);
  });

  it("a re-sent day can't shrink a total, but a reading is replaced", () => {
    expect(storedValue("steps", 8000, 900)).toBe(8000);
    expect(storedValue("steps", 8000, 9100)).toBe(9100);
    expect(storedValue("resting_hr", 60, 57)).toBe(57);
    expect(storedValue("steps", null, 900)).toBe(900);
  });

  it("one weight a day: typed by hand first, then the earliest weigh-in", () => {
    const w = (date: string, kg: number, source: string, id: number) => ({ date, weightKg: kg, source, id });
    expect(reconcileWeights([w("2026-12-10", 91, "apple_health", 1), w("2026-12-10", 90.2, "apple_health", 2), w("2026-12-09", 91.4, "apple_health", 3)])).toEqual([
      { date: "2026-12-09", weightKg: 91.4, source: "apple_health" },
      { date: "2026-12-10", weightKg: 91, source: "apple_health" },
    ]);
    expect(reconcileWeights([w("2026-12-10", 91, "apple_health", 1), w("2026-12-10", 90.5, "manual", 2)])[0]).toMatchObject({ weightKg: 90.5, source: "manual" });
  });

  it("the data check names the same source the screens use", () => {
    const c = findConflicts([
      { date: "2026-12-10", kind: "resting_hr", source: "apple_health", value: 58 },
      { date: "2026-12-10", kind: "resting_hr", source: "ingest", value: 71 },
    ]);
    expect(c[0]?.used).toBe("apple_health");
  });

  it("warns when Health Auto Export sends days in pieces", () => {
    expect(periodWarning("Since Last Sync")).toMatch(/Default/);
    expect(periodWarning("Default")).toBeNull();
    expect(periodWarning(null)).toBeNull();
  });
});

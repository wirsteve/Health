import { describe, it, expect } from "vitest";
import { computeTargets, mifflinStJeor, exerciseAddBack, CALORIE_FLOOR } from "@/core/nutrition/targets";
import { computeTrend, summarizeWeight } from "@/core/nutrition/trend";
import { estimateMaintenance, limitTargetChange, explainPlateau } from "@/core/nutrition/adaptive";
import { sumNutrients, practicalAdvice, canIHave } from "@/core/nutrition/daily";
import { lbToKg, feetInchesToCm } from "@/core/units";
import { addDays } from "@/core/dates";

const beginner = {
  sex: "male" as const,
  ageYears: 41,
  heightCm: feetInchesToCm(5, 10),
  weightKg: lbToKg(225),
  goalWeightKg: lbToKg(175),
  occupationActivity: "sedentary" as const,
  plannedExerciseMinPerWeek: 75,
};

describe("nutrition targets", () => {
  it("computes Mifflin-St Jeor correctly", () => {
    // 10*80 + 6.25*180 - 5*30 + 5 = 1780
    expect(mifflinStJeor("male", 80, 180, 30)).toBe(1780);
  });

  it("produces a moderate deficit for a sedentary beginner with sensible macros", () => {
    const t = computeTargets(beginner);
    expect(t.isEstimate).toBe(true);
    expect(t.maintenance).toBeGreaterThan(2300);
    expect(t.maintenance).toBeLessThan(2600);
    expect(t.deficit).toBeGreaterThan(300);
    expect(t.deficit).toBeLessThanOrEqual(750);
    expect(t.calories).toBeGreaterThanOrEqual(CALORIE_FLOOR.male);
    expect(t.proteinG).toBeGreaterThanOrEqual(110);
    expect(t.proteinG).toBeLessThanOrEqual(135);
    expect(t.sodiumMaxMg).toBe(2300);
    expect(t.fiberG).toBeGreaterThanOrEqual(25);
    expect(t.caloriesMax - t.caloriesMin).toBe(200);
    expect(t.evidence).toContain("mifflin1990");
  });

  it("never goes below the floor", () => {
    const t = computeTargets({ ...beginner, weightKg: 60, heightCm: 160, ageYears: 70, goalWeightKg: 50 });
    expect(t.calories).toBeGreaterThanOrEqual(1500);
  });

  it("switches to maintenance at goal", () => {
    const t = computeTargets({ ...beginner, weightKg: lbToKg(175) });
    expect(t.goal).toBe("maintain");
    expect(t.deficit).toBeLessThan(25);
  });

  it("applies heart-focused and clinician limits", () => {
    const heart = computeTargets({ ...beginner, heartFocus: true });
    expect(heart.sodiumMaxMg).toBe(1500);
    expect(heart.addedSugarMaxG).toBe(36);
    // The added-sugar cap is the AHA value by default too, never looser than 10% of calories.
    const base = computeTargets(beginner);
    expect(base.addedSugarMaxG).toBe(Math.min(36, Math.round((base.calories * 0.1) / 4)));
    const clin = computeTargets({ ...beginner, clinician: { sodiumMaxMg: 2000, caloriesMin: 1900 } });
    expect(clin.sodiumMaxMg).toBe(2000);
    expect(clin.calories).toBeGreaterThanOrEqual(1900);
  });

  it("blends adaptive maintenance by confidence", () => {
    const base = computeTargets(beginner);
    const adapted = computeTargets({ ...beginner, adaptiveMaintenance: { kcal: base.maintenance + 400, confidence: 0.5 } });
    expect(adapted.maintenance).toBeGreaterThan(base.maintenance + 150);
    expect(adapted.method.maintenanceSource).toBe("adaptive_blend");
  });

  it("does not add back exercise calories by default", () => {
    expect(exerciseAddBack("none", 600)).toBe(0);
    expect(exerciseAddBack("partial", 600)).toBeLessThanOrEqual(200);
    expect(exerciseAddBack("partial", 150)).toBe(0);
  });
});

describe("weight trend", () => {
  const start = "2026-01-01";
  const noisyLoss = Array.from({ length: 35 }, (_, i) => ({ date: addDays(start, i), weightKg: 100 - i * 0.07 + (i % 3 === 0 ? 0.6 : i % 3 === 1 ? -0.4 : 0) }));

  it("smooths daily noise", () => {
    const t = computeTrend(noisyLoss);
    expect(t).toHaveLength(35);
    const diffs = t.slice(1).map((p, i) => Math.abs(p.trendKg - t[i]!.trendKg));
    expect(Math.max(...diffs)).toBeLessThan(0.2);
  });

  it("detects a real loss", () => {
    const s = summarizeWeight(noisyLoss, addDays(start, 34));
    expect(s.direction).toBe("losing");
    expect(s.weeklyRateKg!).toBeLessThan(-0.3);
  });

  it("calls pure noise stable", () => {
    const flat = Array.from({ length: 28 }, (_, i) => ({ date: addDays(start, i), weightKg: 100 + (i % 2 ? 0.8 : -0.8) }));
    expect(summarizeWeight(flat, addDays(start, 27)).direction).toBe("stable");
  });

  it("needs data", () => {
    expect(summarizeWeight([{ date: start, weightKg: 100 }], start).direction).toBe("not_enough_data");
  });
});

describe("adaptive expenditure", () => {
  const today = "2026-02-28";
  it("back-calculates maintenance from intake and trend", () => {
    // 2000 kcal/day intake, losing 0.5 kg/week → maintenance ≈ 2000 + 550 = 2550
    const intake = Array.from({ length: 28 }, (_, i) => ({ date: addDays(today, -i), kcal: 2000, complete: true }));
    const weights = Array.from({ length: 40 }, (_, i) => ({ date: addDays(today, -39 + i), weightKg: 100 - (i * 0.5) / 7 }));
    const r = estimateMaintenance(intake, weights, today);
    expect(r.observedMaintenance).not.toBeNull();
    expect(r.observedMaintenance!).toBeGreaterThan(2400);
    expect(r.observedMaintenance!).toBeLessThan(2700);
    expect(r.confidence).toBeGreaterThan(0.4);
  });

  it("refuses to estimate with sparse logging", () => {
    const intake = Array.from({ length: 5 }, (_, i) => ({ date: addDays(today, -i), kcal: 2000, complete: true }));
    const r = estimateMaintenance(intake, [], today);
    expect(r.observedMaintenance).toBeNull();
    expect(r.reasons.length).toBeGreaterThan(0);
  });

  it("limits weekly target changes", () => {
    expect(limitTargetChange(2000, 1600)).toEqual({ calories: 1850, limited: true });
    expect(limitTargetChange(2000, 2100).limited).toBe(false);
  });

  it("explains plateaus without blaming", () => {
    const out = explainPlateau({ weeklyRateKg: 0, direction: "stable", avgIntake: 2300, targetCalories: 1900, loggingCoverage: 0.5, weekendGapRatio: 0.8, programWeeks: 3, avgSleepHours: 6, avgSodiumMg: 3500 });
    expect(out.join(" ")).toMatch(/weekend/i);
    expect(out.join(" ")).toMatch(/water/i);
    expect(out.join(" ")).not.toMatch(/fail|lazy|bad/i);
  });
});

describe("daily guidance", () => {
  const targets = { calories: 1900, caloriesMax: 2000, proteinG: 125, fiberG: 30, sodiumMaxMg: 2300, satFatMaxG: 21, addedSugarMaxG: 47 };
  it("gives forward-looking advice when over target, never compensation", () => {
    const totals = sumNutrients([{ kcal: 2300, proteinG: 80, carbsG: 250, fatG: 90, confidence: "estimate" }]);
    const tips = practicalAdvice(targets, totals, []).join(" ");
    expect(tips).toMatch(/normal day/i);
    expect(tips).not.toMatch(/burn|extra workout to/i);
  });
  it("answers can-I-have questions supportively", () => {
    const totals = sumNutrients([{ kcal: 1500, proteinG: 90, carbsG: 150, fatG: 50 }]);
    expect(canIHave(600, "Two slices of pizza", targets, totals)).toMatch(/^Yes/);
  });
});

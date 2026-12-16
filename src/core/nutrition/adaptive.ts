import type { ISODate } from "../types";
import { addDays } from "../dates";
import type { WeightPoint } from "./trend";
import { clamp, round, roundTo } from "../units";

export const KCAL_PER_KG = 7700;

export interface IntakeDay {
  date: ISODate;
  kcal: number;
  /** True when the user marked the day complete or logged ≥ 2 meals. Partial days are ignored. */
  complete: boolean;
}

export interface AdaptiveResult {
  /** Observed maintenance (TDEE) from intake + trend, or null if there isn't enough good data. */
  observedMaintenance: number | null;
  /** 0..0.85 — how much weight to give the observed value vs the formula. */
  confidence: number;
  windowDays: number;
  loggedDays: number;
  weighIns: number;
  avgIntake: number | null;
  trendChangeKg: number | null;
  reasons: string[];
}

/**
 * Back-calculate expenditure: TDEE ≈ average intake − (weight slope in kg/day × 7700 kcal/kg). The slope is a
 * least-squares line through the window's weigh-ins: an exponentially smoothed trend lags a steady loss, which
 * biased the estimate low.
 * Requires ≥14 days, ≥10 complete logging days and ≥6 weigh-ins in the window.
 * The first 2 weeks of a new exercise program are noisy (water/glycogen shifts), so the
 * window is limited to the most recent 28 days.
 */
export function estimateMaintenance(intake: IntakeDay[], weights: WeightPoint[], today: ISODate, windowDays = 28): AdaptiveResult {
  const start = addDays(today, -windowDays);
  const inWindow = intake.filter((d) => d.date > start && d.date <= today && d.complete);
  const w = weights.filter((p) => p.date > addDays(start, -10) && p.date <= today);
  const weighInsInWindow = w.filter((p) => p.date > start).length;
  const reasons: string[] = [];

  const base: AdaptiveResult = {
    observedMaintenance: null,
    confidence: 0,
    windowDays,
    loggedDays: inWindow.length,
    weighIns: weighInsInWindow,
    avgIntake: null,
    trendChangeKg: null,
    reasons,
  };

  if (inWindow.length < 10) reasons.push(`Need at least 10 fully-logged days in the last ${windowDays} (have ${inWindow.length}).`);
  if (weighInsInWindow < 6) reasons.push(`Need at least 6 weigh-ins in the last ${windowDays} days (have ${weighInsInWindow}).`);
  if (reasons.length) return base;

  // The rate of change is the least-squares slope through the window's weigh-ins. The smoothed
  // trend line (shown on Progress) lags a steady loss by about (1 − α)/α ≈ 9 days at its end but
  // not where it was seeded, so its change over a short window understates the loss and pulled the
  // estimate ~10% of the deficit too low (D-061). A straight-line fit has no such lag.
  const pts = w.filter((p) => p.date > start).map((p) => ({ x: Date.parse(p.date) / 86_400_000, y: p.weightKg }));
  const spanDays = Math.round(Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)));
  if (spanDays < 14) {
    reasons.push("Weight data covers less than 14 days.");
    return base;
  }
  const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
  const my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const slope = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / pts.reduce((a, p) => a + (p.x - mx) ** 2, 0); // kg per day

  const avgIntake = inWindow.reduce((a, d) => a + d.kcal, 0) / inWindow.length;
  const delta = slope * spanDays;
  const observed = avgIntake - slope * KCAL_PER_KG;

  // Confidence grows with logging coverage, weigh-in density and window length.
  const coverage = inWindow.length / windowDays;
  const density = Math.min(1, weighInsInWindow / (windowDays * 0.5));
  const confidence = round(clamp(0.85 * coverage * (0.5 + 0.5 * density) * Math.min(1, spanDays / 21), 0, 0.85), 2);

  return {
    ...base,
    observedMaintenance: Math.round(observed),
    confidence,
    avgIntake: Math.round(avgIntake),
    trendChangeKg: round(delta, 2),
    reasons: [
      `Average logged intake ${Math.round(avgIntake)} kcal over ${inWindow.length} days; weight changed about ${round(delta * 2.2046, 1)} lb over ${spanDays} days (a straight line through your weigh-ins).`,
    ],
  };
}

/** Limit week-to-week target changes so the plan never lurches. */
export const MAX_WEEKLY_TARGET_CHANGE = 150;

export function limitTargetChange(previous: number | null, proposed: number): { calories: number; limited: boolean } {
  if (previous === null) return { calories: proposed, limited: false };
  const diff = proposed - previous;
  if (Math.abs(diff) <= MAX_WEEKLY_TARGET_CHANGE) return { calories: roundTo(proposed, 25), limited: false };
  return { calories: roundTo(previous + Math.sign(diff) * MAX_WEEKLY_TARGET_CHANGE, 25), limited: true };
}

export interface PlateauInput {
  weeklyRateKg: number | null;
  direction: "losing" | "gaining" | "stable" | "not_enough_data";
  avgIntake: number | null;
  targetCalories: number;
  loggingCoverage: number; // 0..1 of days logged in last 21
  weekendGapRatio: number; // share of unlogged days that were Sat/Sun
  programWeeks: number;
  avgSleepHours: number | null;
  avgSodiumMg: number | null;
}

/** Deterministic answer to "Why isn't my weight decreasing?" */
export function explainPlateau(p: PlateauInput): string[] {
  const out: string[] = [];
  if (p.direction === "not_enough_data") {
    out.push("There isn't enough weigh-in data yet to judge. Weigh in at least 4 mornings a week for 2–3 weeks; single readings bounce 1–4 lb from water and food.");
    return out;
  }
  if (p.direction === "losing") {
    out.push("Your weight IS trending down — individual days just bounce around. The trend line is the number to watch.");
    return out;
  }
  if (p.loggingCoverage < 0.7) out.push(`Only about ${Math.round(p.loggingCoverage * 100)}% of days were logged. Unlogged days are usually higher-calorie days, so the true average is likely above target.`);
  if (p.weekendGapRatio > 0.5) out.push("Most missed logging days are weekends — a common place where intake quietly rises.");
  if (p.avgIntake !== null && p.avgIntake > p.targetCalories + 100) out.push(`Logged intake averages ${p.avgIntake} kcal, above the ${p.targetCalories} kcal target.`);
  if (p.programWeeks <= 4) out.push("New exercise causes muscles to hold extra water for a few weeks while they adapt. This can mask fat loss early on — it passes.");
  if (p.avgSodiumMg !== null && p.avgSodiumMg > 3000) out.push("Higher-sodium days cause temporary water retention that can hide progress on the scale.");
  if (p.avgSleepHours !== null && p.avgSleepHours < 6.5) out.push("Short sleep tends to increase hunger and makes adherence harder.");
  out.push("Portion estimates (especially oils, sauces, restaurant meals) are easy to underestimate. Weighing food for a few days can recalibrate your eye.");
  out.push("If the trend stays flat for 3+ weeks with consistent logging, the app will lower your target modestly (max 150 kcal/week). No crash dieting needed.");
  return out;
}

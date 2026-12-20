import type { ISODate } from "../types";
import { addDays, daysBetween } from "../dates";
import { round } from "../units";

export interface WeightPoint {
  date: ISODate;
  weightKg: number;
}

export interface TrendPoint {
  date: ISODate;
  /** Average of the day's scale readings, or null if no weigh-in. */
  scaleKg: number | null;
  /** Exponentially smoothed trend weight. */
  trendKg: number;
  /** True on the weigh-in that started the trend afresh after a long gap (TREND_RESTART_GAP_DAYS). */
  restarted?: boolean;
}

/** Smoothing factor ≈ a 10-day moving average (Hacker's Diet style). */
export const TREND_ALPHA = 0.1;

/**
 * After this many days without a weigh-in the old trend says nothing about today: the next weigh-in
 * starts the trend afresh instead of moving a months-old average by a tenth of the difference (D-067).
 * Three weeks is longer than any normal gap in weighing and about two smoothing windows.
 */
export const TREND_RESTART_GAP_DAYS = 21;

/**
 * Build a continuous daily trend series. Days without a weigh-in carry the trend
 * forward unchanged (they add no information) rather than interpolating.
 */
export function computeTrend(points: WeightPoint[], alpha = TREND_ALPHA): TrendPoint[] {
  if (points.length === 0) return [];
  const byDay = new Map<ISODate, number[]>();
  for (const p of points) {
    const arr = byDay.get(p.date) ?? [];
    arr.push(p.weightKg);
    byDay.set(p.date, arr);
  }
  const days = [...byDay.keys()].sort();
  const first = days[0]!;
  const last = days[days.length - 1]!;
  const out: TrendPoint[] = [];
  let trend: number | null = null;
  let lastWeighIn: ISODate | null = null;
  for (let d = first; d <= last; d = addDays(d, 1)) {
    const vals = byDay.get(d);
    const scale = vals ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    if (scale !== null) {
      const stale = lastWeighIn !== null && daysBetween(lastWeighIn, d) > TREND_RESTART_GAP_DAYS;
      trend = trend === null || stale ? scale : trend + alpha * (scale - trend);
      lastWeighIn = d;
      if (stale) {
        out.push({ date: d, scaleKg: scale, trendKg: trend, restarted: true });
        continue;
      }
    }
    out.push({ date: d, scaleKg: scale, trendKg: trend! });
  }
  return out;
}

function linearRegression(xs: number[], ys: number[]): { slope: number; se: number } | null {
  const n = xs.length;
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sxx += (xs[i]! - mx) ** 2;
    sxy += (xs[i]! - mx) * (ys[i]! - my);
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx;
  const intercept = my - slope * mx;
  let sse = 0;
  for (let i = 0; i < n; i++) sse += (ys[i]! - (intercept + slope * xs[i]!)) ** 2;
  const se = Math.sqrt(sse / (n - 2) / sxx);
  return { slope, se };
}

export interface WeightSummary {
  latestScaleKg: number | null;
  trendKg: number | null;
  change7dKg: number | null;
  change30dKg: number | null;
  /** Regression slope of scale weights over up to the last 28 days, kg/week. */
  weeklyRateKg: number | null;
  /** Typical day-to-day noise (std dev of scale − trend), kg. */
  noiseKg: number | null;
  /** "losing" / "gaining" only when the change is larger than normal fluctuation. */
  direction: "losing" | "gaining" | "stable" | "not_enough_data";
  confidence: "low" | "medium" | "high";
  explanation: string;
  weighIns: number;
}

export function summarizeWeight(points: WeightPoint[], today: ISODate): WeightSummary {
  const series = computeTrend(points);
  const empty: WeightSummary = {
    latestScaleKg: null,
    trendKg: null,
    change7dKg: null,
    change30dKg: null,
    weeklyRateKg: null,
    noiseKg: null,
    direction: "not_enough_data",
    confidence: "low",
    explanation: "Log your weight a few mornings a week (after the bathroom, before eating) to see a trend.",
    weighIns: points.length,
  };
  if (series.length === 0) return empty;

  const last = series[series.length - 1]!;
  const trendAt = (d: ISODate) => {
    const p = series.find((s) => s.date === d);
    return p ? p.trendKg : null;
  };
  // Changes are measured only within the current run of weigh-ins: across a restart the old trend is stale.
  const runStart = [...series].reverse().find((s) => s.restarted)?.date ?? series[0]!.date;
  const run = series.filter((s) => s.date >= runStart);
  const change7 = daysBetween(runStart, last.date) >= 7 ? trendAt(addDays(last.date, -7)) : null;
  const change30 = daysBetween(runStart, last.date) >= 28 ? trendAt(addDays(last.date, -30)) ?? run[0]!.trendKg : null;

  const residuals = run.filter((s) => s.scaleKg !== null).map((s) => s.scaleKg! - s.trendKg);
  const noise = residuals.length >= 5 ? Math.sqrt(residuals.reduce((a, r) => a + r * r, 0) / residuals.length) : null;

  const windowStart = addDays(today, -28);
  const recent = run.filter((s) => s.scaleKg !== null && s.date >= windowStart);
  const reg = linearRegression(
    recent.map((s) => daysBetween(windowStart, s.date)),
    recent.map((s) => s.scaleKg!),
  );
  const weeklyRate = reg ? reg.slope * 7 : null;
  const tStat = reg && reg.se > 0 ? Math.abs(reg.slope / reg.se) : 0;
  const spanDays = recent.length ? daysBetween(recent[0]!.date, recent[recent.length - 1]!.date) : 0;

  let direction: WeightSummary["direction"] = "not_enough_data";
  let confidence: WeightSummary["confidence"] = "low";
  let explanation = empty.explanation;
  if (reg && recent.length >= 6 && spanDays >= 10) {
    confidence = recent.length >= 12 && spanDays >= 21 ? "high" : "medium";
    if (tStat >= 2 && Math.abs(weeklyRate!) >= 0.1) {
      direction = weeklyRate! < 0 ? "losing" : "gaining";
      explanation = `Your trend is ${direction === "losing" ? "down" : "up"} about ${round(Math.abs(weeklyRate!) * 2.2046, 1)} lb/week — larger than normal day-to-day bouncing, so this looks like a real change.`;
    } else {
      direction = "stable";
      explanation = "Your weight is bouncing within normal day-to-day fluctuation (water, salt, food in your system). No real change yet — that's normal over short windows.";
    }
  }

  return {
    latestScaleKg: [...series].reverse().find((s) => s.scaleKg !== null)?.scaleKg ?? null,
    trendKg: round(last.trendKg, 2),
    change7dKg: change7 !== null ? round(last.trendKg - change7, 2) : null,
    change30dKg: change30 !== null ? round(last.trendKg - change30, 2) : null,
    weeklyRateKg: weeklyRate !== null ? round(weeklyRate, 2) : null,
    noiseKg: noise !== null ? round(noise, 2) : null,
    direction,
    confidence,
    explanation,
    weighIns: points.length,
  };
}

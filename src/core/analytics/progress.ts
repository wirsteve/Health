/**
 * Progress analytics beyond the scale. All comparisons are like-for-like:
 * Peloton output is only compared between rides of the same discipline,
 * similar class type and similar duration.
 */
import type { ISODate } from "../types";
import { addDays, weekStart } from "../dates";
import { round } from "../units";

export interface WorkoutRecord {
  id: number;
  startedAt: string; // ISO timestamp
  date: ISODate;
  discipline: string;
  title?: string | null;
  durationSec: number;
  classDurationSec?: number | null;
  totalOutputKj?: number | null;
  avgOutputW?: number | null;
  avgHr?: number | null;
  avgCadence?: number | null;
  rpe?: number | null;
  classTypes?: string[];
}

export interface PlannedRecord {
  date: ISODate;
  kind: string;
  targetMinutes: number;
  status: string;
}

/** Group label used for like-for-like comparisons. */
export function comparisonKey(w: Pick<WorkoutRecord, "discipline" | "title" | "classTypes" | "durationSec" | "classDurationSec">): string {
  const minutes = Math.round((w.classDurationSec ?? w.durationSec) / 60 / 5) * 5;
  const text = `${w.title ?? ""} ${(w.classTypes ?? []).join(" ")}`.toLowerCase();
  const family = /recovery/.test(text)
    ? "recovery"
    : /low impact|beginner/.test(text)
      ? "low_impact"
      : /power zone endurance|endurance/.test(text)
        ? "endurance"
        : /power zone|interval|hiit|tabata|climb|hills/.test(text)
          ? "structured"
          : "general";
  return `${w.discipline}|${family}|${minutes}`;
}

export function familyLabel(key: string): string {
  const [disc, family, minutes] = key.split("|");
  const fam = { recovery: "recovery", low_impact: "low-impact", endurance: "endurance", structured: "structured", general: "" }[family ?? "general"] ?? "";
  return `${minutes}-min ${fam ? fam + " " : ""}${disc === "cycling" ? "rides" : disc}`.replace(/\s+/g, " ");
}

export interface ComparableTrend {
  key: string;
  label: string;
  count: number;
  firstAvgOutput: number | null;
  recentAvgOutput: number | null;
  outputChangePct: number | null;
  firstOutputPerBeat: number | null;
  recentOutputPerBeat: number | null;
  efficiencyChangePct: number | null;
  meaningful: boolean;
  explanation: string;
}

/**
 * Compare the first 3 vs most recent 3 rides within each comparable group.
 * "Output per heartbeat" (avg watts / avg bpm) rising means the heart works less for the same work: a sign of better fitness.
 */
export function comparableTrends(workouts: WorkoutRecord[]): ComparableTrend[] {
  const groups = new Map<string, WorkoutRecord[]>();
  for (const w of workouts) {
    if (w.discipline !== "cycling" || !w.avgOutputW) continue;
    const k = comparisonKey(w);
    groups.set(k, [...(groups.get(k) ?? []), w]);
  }
  const out: ComparableTrend[] = [];
  for (const [key, list] of groups) {
    if (list.length < 4) continue;
    const sorted = [...list].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    const n = Math.min(3, Math.floor(sorted.length / 2));
    const first = sorted.slice(0, n);
    const recent = sorted.slice(-n);
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    const fo = avg(first.map((w) => w.avgOutputW!));
    const ro = avg(recent.map((w) => w.avgOutputW!));
    const fe = avg(first.filter((w) => w.avgHr).map((w) => w.avgOutputW! / w.avgHr!));
    const re = avg(recent.filter((w) => w.avgHr).map((w) => w.avgOutputW! / w.avgHr!));
    const oc = fo && ro ? ((ro - fo) / fo) * 100 : null;
    const ec = fe && re ? ((re - fe) / fe) * 100 : null;
    // Ride-to-ride output varies ~5–10% with effort choices; require >8% to call it meaningful.
    const meaningful = (oc !== null && oc > 8) || (ec !== null && ec > 5);
    const label = familyLabel(key);
    let explanation = `Comparing your first and latest ${label}.`;
    if (oc !== null) explanation += ` Average output ${oc >= 0 ? "up" : "down"} ${Math.abs(round(oc, 0))}%.`;
    if (ec !== null) explanation += ` Output per heartbeat ${ec >= 0 ? "up" : "down"} ${Math.abs(round(ec, 0))}% — ${ec > 5 ? "your heart is doing less work for the same effort, a real fitness gain" : "roughly unchanged so far"}.`;
    if (!meaningful) explanation += " Differences this small are normal ride-to-ride variation.";
    out.push({ key, label, count: list.length, firstAvgOutput: fo && round(fo), recentAvgOutput: ro && round(ro), outputChangePct: oc !== null ? round(oc, 1) : null, firstOutputPerBeat: fe && round(fe, 2), recentOutputPerBeat: re && round(re, 2), efficiencyChangePct: ec !== null ? round(ec, 1) : null, meaningful, explanation });
  }
  return out.sort((a, b) => b.count - a.count);
}

export interface WeeklyConsistency {
  weekStart: ISODate;
  plannedMinutes: number;
  completedMinutes: number;
  plannedSessions: number;
  completedSessions: number;
  completionRate: number;
  aerobicMinutes: number;
  strengthSessions: number;
}

export function weeklyConsistency(planned: PlannedRecord[], workouts: WorkoutRecord[], weeks: number, today: ISODate): WeeklyConsistency[] {
  const out: WeeklyConsistency[] = [];
  const thisWeek = weekStart(today);
  for (let i = weeks - 1; i >= 0; i--) {
    const ws = addDays(thisWeek, -7 * i);
    const we = addDays(ws, 6);
    // A moved session is planned again on its new day; counting both would double it.
    const p = planned.filter((x) => x.date >= ws && x.date <= we && x.kind !== "rest" && x.status !== "moved");
    const w = workouts.filter((x) => x.date >= ws && x.date <= we);
    const completedMinutes = Math.round(w.reduce((a, x) => a + x.durationSec, 0) / 60);
    const plannedMinutes = p.reduce((a, x) => a + x.targetMinutes, 0);
    const completedSessions = p.filter((x) => x.status === "completed").length;
    out.push({
      weekStart: ws,
      plannedMinutes,
      completedMinutes,
      plannedSessions: p.length,
      completedSessions,
      completionRate: p.length ? round(completedSessions / p.length, 2) : 0,
      aerobicMinutes: Math.round(w.filter((x) => ["cycling", "walking", "running", "cardio"].includes(x.discipline)).reduce((a, x) => a + x.durationSec, 0) / 60),
      strengthSessions: w.filter((x) => x.discipline === "strength").length,
    });
  }
  return out;
}

export interface EnduranceStat {
  longestRideMin: number;
  longestEasyRideMin: number;
  ridesOver30: number;
}

export function enduranceStats(workouts: WorkoutRecord[]): EnduranceStat {
  const rides = workouts.filter((w) => w.discipline === "cycling");
  return {
    longestRideMin: Math.round(Math.max(0, ...rides.map((r) => r.durationSec)) / 60),
    longestEasyRideMin: Math.round(Math.max(0, ...rides.filter((r) => (r.rpe ?? 5) <= 5).map((r) => r.durationSec)) / 60),
    ridesOver30: rides.filter((r) => r.durationSec >= 29 * 60).length,
  };
}

export interface Milestone {
  key: string;
  title: string;
  achievedOn: ISODate;
  description: string;
}

export function milestones(workouts: WorkoutRecord[], weekly: WeeklyConsistency[], weightLostKg: number | null): Milestone[] {
  const out: Milestone[] = [];
  const sorted = [...workouts].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const counts = [1, 10, 25, 50, 100, 150, 200];
  for (const c of counts) {
    const w = sorted[c - 1];
    if (w) out.push({ key: `workouts_${c}`, title: c === 1 ? "First workout" : `${c} workouts`, achievedOn: w.date, description: c === 1 ? "The hardest one is the first. Done." : `${c} workouts completed.` });
  }
  const first30 = sorted.find((w) => w.discipline === "cycling" && w.durationSec >= 29 * 60);
  if (first30) out.push({ key: "first_30_ride", title: "First 30-minute ride", achievedOn: first30.date, description: "A full 30 minutes on the bike." });
  const first45 = sorted.find((w) => w.discipline === "cycling" && w.durationSec >= 44 * 60);
  if (first45) out.push({ key: "first_45_ride", title: "First 45-minute ride", achievedOn: first45.date, description: "Real endurance." });
  const guideline = weekly.find((w) => w.aerobicMinutes >= 150);
  if (guideline) out.push({ key: "guideline_150", title: "150-minute week", achievedOn: addDays(guideline.weekStart, 6), description: "You met the national physical activity guideline for aerobic exercise." });
  let streak = 0;
  for (const w of weekly) {
    streak = w.completionRate >= 0.75 ? streak + 1 : 0;
    if (streak === 4) out.push({ key: "consistency_4", title: "4 consistent weeks", achievedOn: addDays(w.weekStart, 6), description: "Four weeks in a row of following at least 75% of the plan." });
  }
  if (weightLostKg !== null) {
    for (const lb of [5, 10, 15, 20, 25, 30, 40, 50]) {
      if (weightLostKg * 2.2046 >= lb) out.push({ key: `lost_${lb}`, title: `${lb} lb down (trend)`, achievedOn: "", description: `Your trend weight is ${lb} lb below where you started.` });
    }
  }
  return out;
}

export interface NutritionDay {
  date: ISODate;
  kcal: number;
  proteinG: number;
  fiberG: number;
  logged: boolean;
}

export function nutritionConsistency(days: NutritionDay[], targetKcal: number, proteinTarget: number, fiberTarget: number) {
  const logged = days.filter((d) => d.logged);
  const inRange = logged.filter((d) => Math.abs(d.kcal - targetKcal) <= 200);
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  return {
    daysLogged: logged.length,
    daysTotal: days.length,
    loggingRate: days.length ? round(logged.length / days.length, 2) : 0,
    daysInCalorieRange: inRange.length,
    avgKcal: avg(logged.map((d) => d.kcal)),
    avgProteinG: avg(logged.map((d) => d.proteinG)),
    avgFiberG: avg(logged.map((d) => d.fiberG)),
    proteinHitRate: logged.length ? round(logged.filter((d) => d.proteinG >= proteinTarget * 0.9).length / logged.length, 2) : 0,
    fiberHitRate: logged.length ? round(logged.filter((d) => d.fiberG >= fiberTarget * 0.9).length / logged.length, 2) : 0,
  };
}

/** "Am I actually getting in better shape?" — evidence summary, honest about uncertainty. */
export function fitnessVerdict(trends: ComparableTrend[], weekly: WeeklyConsistency[], endurance: EnduranceStat, rpeEarly: number | null, rpeRecent: number | null): string[] {
  const out: string[] = [];
  const meaningful = trends.filter((t) => t.meaningful);
  if (meaningful.length) out.push(...meaningful.slice(0, 2).map((t) => t.explanation));
  else if (trends.length) out.push("Comparable rides don't show a clear change yet — normal in the first weeks. Fitness gains usually show up after 4–8 weeks of consistent riding.");
  else out.push("Not enough comparable rides yet (need 4+ of the same type and length). Repeating similar classes makes progress easier to see.");
  if (endurance.longestRideMin > 0) out.push(`Longest ride so far: ${endurance.longestRideMin} minutes${endurance.ridesOver30 ? `, with ${endurance.ridesOver30} ${endurance.ridesOver30 === 1 ? "ride" : "rides"} of 30+ minutes` : ""}.`);
  // Finished weeks only: the current week would pull the average down until Sunday.
  const finished = weekly.length > 1 ? weekly.slice(0, -1) : weekly;
  const recent = finished.slice(-4);
  const avgMin = recent.length ? Math.round(recent.reduce((a, w) => a + w.aerobicMinutes, 0) / recent.length) : 0;
  out.push(`Recent average: ${avgMin} aerobic minutes per week (guideline: 150).`);
  if (rpeEarly !== null && rpeRecent !== null && rpeRecent < rpeEarly - 0.5) out.push(`Workouts now feel easier (average effort ${rpeEarly.toFixed(1)} → ${rpeRecent.toFixed(1)} out of 10) — another sign of improving fitness.`);
  return out;
}

import { gte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { addDays } from "@/core/dates";
import { comparableTrends, enduranceStats, fitnessVerdict, milestones, nutritionConsistency, weeklyConsistency, type WorkoutRecord } from "@/core/analytics/progress";
import { getProfile, today as todayDate } from "./profile";
import { weightOverview, nutritionDays, currentTargets } from "./nutrition";

export async function workoutRecords(days = 365): Promise<WorkoutRecord[]> {
  const profile = await getProfile();
  const rows = await getDb().select().from(schema.workouts).where(gte(schema.workouts.startedAt, new Date(Date.now() - days * 86_400_000)));
  return rows.map((w) => ({
    id: w.id,
    startedAt: w.startedAt.toISOString(),
    date: w.startedAt.toLocaleDateString("en-CA", { timeZone: profile.timezone }),
    discipline: w.discipline,
    title: w.title,
    durationSec: w.durationSec,
    classDurationSec: w.classDurationSec,
    totalOutputKj: w.totalOutputKj,
    avgOutputW: w.avgOutputW,
    avgHr: w.avgHr,
    avgCadence: w.avgCadence,
    rpe: w.rpe,
    classTypes: ((w.metrics as Record<string, unknown> | null)?.classTypes as string[] | undefined) ?? [],
  }));
}

export async function progressOverview() {
  const t = await todayDate();
  const workouts = await workoutRecords();
  const planned = await getDb().select().from(schema.plannedWorkouts).where(gte(schema.plannedWorkouts.date, addDays(t, -7 * 12)));
  const weekly = weeklyConsistency(planned.map((p) => ({ date: p.date, kind: p.kind, targetMinutes: p.targetMinutes, status: p.status })), workouts, 12, t);
  const trends = comparableTrends(workouts);
  const endurance = enduranceStats(workouts);
  const weight = await weightOverview(180);
  const profile = await getProfile();
  const startKg = profile.startWeightKg ?? weight.series[0]?.scaleKg ?? null;
  const lostKg = startKg && weight.summary.trendKg ? startKg - weight.summary.trendKg : null;
  const rpes = workouts.filter((w) => w.rpe != null).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const rpeEarly = rpes.length >= 8 ? avg(rpes.slice(0, 4).map((w) => w.rpe!)) : null;
  const rpeRecent = rpes.length >= 8 ? avg(rpes.slice(-4).map((w) => w.rpe!)) : null;
  const targets = await currentTargets(t);
  const nd = await nutritionDays(30);
  const nutrition = targets ? nutritionConsistency(nd, targets.calories, targets.proteinG, targets.fiberG) : null;
  const sleepRows = await getDb().select().from(schema.checkins).where(gte(schema.checkins.date, addDays(t, -30)));
  const metricRows = await getDb().select().from(schema.healthMetrics).where(gte(schema.healthMetrics.date, addDays(t, -60)));
  const sleepByDay = new Map<string, number>();
  for (const m of metricRows.filter((m) => m.kind === "sleep_hours")) sleepByDay.set(m.date, m.value);
  for (const c of sleepRows) if (c.sleepHours != null && c.kind === "morning") sleepByDay.set(c.date, c.sleepHours);
  const sleep = [...sleepByDay.entries()].filter(([d]) => d >= addDays(t, -30)).sort(([a], [b]) => a.localeCompare(b)).map(([date, hours]) => ({ date, hours }));
  const rhr = metricRows.filter((m) => m.kind === "resting_hr").sort((a, b) => a.date.localeCompare(b.date)).map((m) => ({ date: m.date, bpm: m.value }));
  const strength = workouts.filter((w) => w.discipline === "strength");
  return {
    today: t,
    weight,
    lostKg,
    weekly,
    trends,
    endurance,
    milestones: milestones(workouts, weekly, lostKg),
    verdict: fitnessVerdict(trends, weekly, endurance, rpeEarly, rpeRecent),
    nutrition,
    nutritionDays: nd,
    targets,
    sleep: { days: sleep, avgHours: sleep.length ? Math.round((sleep.reduce((a, s) => a + s.hours, 0) / sleep.length) * 10) / 10 : null },
    restingHr: rhr,
    strength: { sessions30d: strength.filter((w) => w.date >= addDays(t, -30)).length, total: strength.length },
    rpe: { early: rpeEarly, recent: rpeRecent },
    workoutCount: workouts.length,
  };
}

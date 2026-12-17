import { patternNotesForToday } from "@/core/coach/patterns";
import { currentPatterns } from "./patterns";
import { and, desc, gte, lte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { addDays, daysBetween, weekday, weekStart } from "@/core/dates";
import { dailyPlan, type DailyPlan, type DailyPlanInput, type PlanSession } from "@/core/coach/daily-plan";
import { assessReadiness } from "@/core/training/readiness";
import { syncFreshness } from "@/core/analytics/data-quality";
import type { SessionDetail } from "@/core/training/program";
import { getProfile, getSafetyStatus, today } from "./profile";
import { getPlanForDate, latestCheckin, recentWorkouts, restingHrContext, type PlannedRow } from "./training";
import { healthDays, todaysBodySignals } from "./health-days";
import { daySummary, listWeights } from "./nutrition";
import { healthLinkStatus } from "./health-link";
import { appleHistory } from "./data-quality";
import { listDecisions } from "./decisions";

function toSession(p: PlannedRow): PlanSession {
  const d = (p.detail ?? {}) as Partial<SessionDetail> & { adjustmentNote?: string };
  const short = [...(d.shortOptions ?? [])].filter((o) => o.minutes < p.targetMinutes).sort((a, b) => a.minutes - b.minutes)[0];
  return {
    id: p.id,
    kind: p.kind,
    title: p.title,
    minutes: p.targetMinutes,
    intensity: p.intensity,
    rpeTarget: p.rpeTarget,
    talkTest: d.talkTest || null,
    status: p.status,
    adjustmentNote: d.adjustmentNote ?? null,
    shortest: short ? { minutes: short.minutes, title: short.title } : null,
  };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

/** Everything the daily coaching engine needs, read from reconciled data (D-058, D-059). */
export async function dailyPlanInput(date?: string): Promise<DailyPlanInput> {
  const t = date ?? (await today());
  const yesterday = addDays(t, -1);
  const profile = await getProfile();
  const localDate = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: profile.timezone });

  const [planned, safety, morning, postYesterday, workouts, days, body, weights, todayFood, yesterdayFood, link, decisions, foodDates] = await Promise.all([
    getPlanForDate(t),
    getSafetyStatus(),
    latestCheckin(t, "morning"),
    latestCheckin(yesterday, "post_workout"),
    recentWorkouts(30),
    healthDays(8),
    todaysBodySignals(),
    listWeights(60),
    daySummary(t),
    daySummary(yesterday),
    healthLinkStatus(),
    listDecisions(20),
    getDb()
      .selectDistinct({ date: schema.foodLogs.date })
      .from(schema.foodLogs)
      .where(and(gte(schema.foodLogs.date, addDays(t, -6)), lte(schema.foodLogs.date, t))),
  ]);

  // The readiness this morning's check-in applied, as stored. Check-ins saved before it was stored
  // (D-061) are recomputed the way recordCheckin did.
  let readiness: DailyPlanInput["checkin"]["readiness"] = null;
  let note: string | null = morning?.readinessNote ?? null;
  if (morning?.readiness) {
    readiness = morning.readiness === "hold" ? null : morning.readiness;
  } else if (morning) {
    const hr = await restingHrContext(t);
    const r = assessReadiness({
      sleepHours: morning.sleepHours,
      sleepQuality: morning.sleepQuality,
      energy: morning.energy,
      soreness: morning.soreness,
      stress: morning.stress,
      pain: morning.pain,
      symptoms: morning.symptoms ?? [],
      notes: morning.notes,
      ...hr,
    });
    readiness = r.status === "hold" ? null : r.status;
    note = r.message || null;
  }

  const dated = workouts.map((w) => ({ w, date: localDate(w.startedAt) })).filter((x) => x.date <= t);
  // The last workout ever, not only within the 30 days read above, so a long break still gets a restart.
  const lastEver =
    dated[0]?.w ??
    (await getDb().select({ startedAt: schema.workouts.startedAt }).from(schema.workouts).orderBy(desc(schema.workouts.startedAt)).limit(1))[0] ??
    null;
  const last = dated[0]?.date ?? (lastEver ? localDate(lastEver.startedAt) : null);
  const yRpe = dated.filter((x) => x.date === yesterday && x.w.rpe != null).map((x) => x.w.rpe!);
  const todayDay = days.find((d) => d.date === t);
  const prior = days.filter((d) => d.date < t && d.date >= addDays(t, -7));
  const sleeps = prior.map((d) => d.sleepHours).filter((v): v is number => v != null);
  const steps = prior.map((d) => d.steps).filter((v): v is number => v != null);
  const lastWeigh = weights[weights.length - 1]?.date ?? null;
  const targets = todayFood.targets;
  const yLogs = yesterdayFood.logs.length;

  const changes: string[] = [];
  if (profile.schedule.busyWeekOf === weekStart(t)) changes.push(`This week is set to busy: sessions are at most ${profile.schedule.busyDayMinutes} minutes.`);
  for (const d of decisions.filter((x) => x.date === t || x.date === yesterday).slice(0, 2)) changes.push(`${d.title}.`);
  for (const x of dated.filter((x) => x.date === yesterday).slice(0, 2)) {
    const via = x.w.source === "apple_health" ? " (from Apple Health)" : "";
    changes.push(`Yesterday: ${x.w.title ?? x.w.discipline}, ${Math.round(x.w.durationSec / 60)} min${via}.`);
  }

  const sync = syncFreshness(link.configured, link.lastReceivedAt, Date.now()).status;
  const history = await appleHistory(link.configured, t);

  return {
    date: t,
    safety: { hold: safety.hold, reason: safety.holdReason, lightOnly: safety.constraints.maxIntensity === "light" },
    sessions: planned.map(toSession),
    checkin: { done: !!morning, readiness, sleepHours: morning?.sleepHours ?? null, soreness: morning?.soreness ?? null, note },
    body,
    recent: {
      daysSinceLastWorkout: last ? daysBetween(last, t) : null,
      yesterdayRpe: yRpe.length ? Math.max(...yRpe) : null,
      yesterdaySoreness: postYesterday?.soreness ?? null,
      sessionsLast7: dated.filter((x) => x.date > addDays(t, -7)).length,
      doneToday: dated.filter((x) => x.date === t).map((x) => ({ title: x.w.title ?? x.w.discipline, minutes: Math.round(x.w.durationSec / 60), source: x.w.source })),
    },
    sleep: { lastNight: todayDay?.sleepHours ?? null, avg7: avg(sleeps), nights7: sleeps.length },
    movement: { avgSteps7: avg(steps), daysWithSteps: steps.length, stepsToday: todayDay?.steps ?? null },
    weight: { daysSinceWeighIn: lastWeigh ? daysBetween(lastWeigh, t) : null, weighedToday: lastWeigh === t },
    food: {
      hasTargets: !!targets,
      proteinTargetG: targets?.proteinG ?? null,
      fiberTargetG: targets?.fiberG ?? null,
      yesterday:
        targets && yLogs >= 2
          ? { kcal: yesterdayFood.totals.kcal, kcalTarget: targets.calories, proteinG: yesterdayFood.totals.proteinG, fiberG: yesterdayFood.totals.fiberG }
          : null,
      logsToday: todayFood.logs.length,
      daysLogged7: foodDates.length,
    },
    data: { sync, historyThin: history.status === "thin" },
    workday: weekday(t) >= 1 && weekday(t) <= 5,
    changes,
    patternNotes: patternNotesForToday(await currentPatterns(t), t),
  };
}

/** Today's plan from the daily coaching engine. */
export async function todaysPlan(date?: string): Promise<DailyPlan> {
  return dailyPlan(await dailyPlanInput(date));
}

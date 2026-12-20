import { and, gte, lte } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db/client";
import { addDays, todayIn, weekStart as mondayOf } from "@/core/dates";
import { getLevel } from "@/core/training/levels";
import type { McpTool } from "@/server/mcp";
import { progressOverview } from "./analytics";
import { sessionView } from "./briefings";
import { listDecisions } from "./decisions";
import { healthDays } from "./health-days";
import { getIntegration, getPermissions } from "./integrations";
import { catalogStats } from "./classes";
import { todaysMeals } from "./meals";
import { daySummary, healthFoodTotals, weightOverview } from "./nutrition";
import { getProfile, getSafetyStatus, today as todayDate } from "./profile";
import { getPlanForDate, getProgramState, getWeek, recentWorkouts, weekStats } from "./training";

/**
 * What the Claude connector may read. Everything here is already computed by
 * the app (targets, plan, class choices); the tools only report it, and none of
 * them change anything. Private health notes and the screening answers are
 * never included.
 */

type Perm = "readTraining" | "readHealth" | "readNutrition";

const KG_TO_LB = 2.20462;
const r1 = (n: number | null | undefined) => (n == null ? null : Math.round(n * 10) / 10);
const lb = (kg: number | null | undefined) => (kg == null ? null : Math.round(kg * KG_TO_LB * 10) / 10);

const OFF: Record<Perm, string> = {
  readTraining: "Reading the plan and workouts is turned off for Claude in the coach's Settings.",
  readHealth: "Reading weight, sleep, steps and heart rate is turned off for Claude in the coach's Settings.",
  readNutrition: "Reading the food log is turned off for Claude in the coach's Settings.",
};

class NotAllowed extends Error {}

async function need(...perms: Perm[]) {
  const p = await getPermissions("claude");
  const missing = perms.find((k) => !p[k]);
  if (missing) throw new NotAllowed(OFF[missing]);
  return p;
}

/** A class link is shown only when it came from Peloton's own catalog (never a made-up one). */
function classOut(c: Awaited<ReturnType<typeof sessionView>>["class"]) {
  if (!c) return null;
  return c.verified
    ? { title: c.title, instructor: c.instructor, minutes: c.durationMin, link: c.url ?? null, source: "Peloton catalog" }
    : { title: c.title, instructor: c.instructor, minutes: c.durationMin, link: null, source: "demo example, not a real class" };
}

/** A swap or extra, with a class only when it came from Peloton's own catalog. */
function optionOut(o: Awaited<ReturnType<typeof sessionView>>["swaps"][number]) {
  const c = o.class?.verified && o.class.url ? { title: o.class.title, instructor: o.class.instructor, minutes: o.class.durationMin, link: o.class.url, source: "Peloton catalog" } : null;
  return { title: o.title, minutes: o.minutes, description: o.description, pelotonClass: c, howToFindAClass: c ? null : o.guide };
}

/** How big and how fresh the class library is (no class details). */
async function libraryFacts() {
  const st = await catalogStats();
  const meta = ((await getIntegration("peloton"))?.meta ?? {}) as Record<string, unknown>;
  return {
    classes: st.total,
    byKind: st.byDiscipline,
    lastFullRefresh: typeof meta.catalogRefreshedAt === "string" ? meta.catalogRefreshedAt.slice(0, 10) : null,
    lastRun: typeof meta.catalogLastRunAt === "string" ? meta.catalogLastRunAt.slice(0, 10) : null,
  };
}

/** A paused day's reason quotes the reported symptom; the connector says only that workouts are paused. */
export function connectorWhy(s: { title: string; rationale: string | null }): string | null {
  return s.title.startsWith("Rest — workouts paused") ? "Workouts are paused for safety. The app explains why." : s.rationale;
}

async function programFacts() {
  const st = await getProgramState();
  const level = getLevel(st.level);
  const safety = await getSafetyStatus();
  return {
    level: level.level,
    phase: level.phaseName,
    focus: level.focus,
    programWeek: st.programWeek,
    workoutsPaused: safety.hold,
    intensityCap: safety.constraints.maxIntensity,
  };
}

async function nutritionToday(date: string) {
  const s = await daySummary(date);
  return {
    loggedInApp: { kcal: Math.round(s.totals.kcal), proteinG: Math.round(s.totals.proteinG), fiberG: Math.round(s.totals.fiberG), mealsLogged: s.mealsLogged },
    targets: s.targets
      ? { kcal: s.targets.calories, proteinG: s.targets.proteinG, fiberG: s.targets.fiberG, sodiumMaxMg: s.targets.sodiumMaxMg, note: "Estimated targets the app calculated; recalibrated weekly from the weight trend." }
      : null,
    fromFoodApp: await healthFoodTotals(date),
    tips: s.advice,
  };
}

const getToday: McpTool = {
  name: "get_today",
  title: "Today's plan",
  description:
    "Today's workout plan from the coach app: each session with how hard to go, the trainer's moves for strength and stretching days, and a Peloton class only when it came from Peloton's catalog. Also today's meal ideas and, if allowed, food logged so far against the app's targets.",
  input: z.object({}),
  async run() {
    const p = await need("readTraining");
    const t = await todayDate();
    const sessions = await Promise.all((await getPlanForDate(t)).map(sessionView));
    const meals = await todaysMeals(t);
    return {
      date: t,
      program: await programFacts(),
      sessions: sessions.map((s) => ({
        title: s.title,
        kind: s.kind,
        minutes: s.minutes,
        status: s.status,
        howHard: s.detail.howHard ?? null,
        effortOutOf10: s.rpeTarget,
        why: connectorWhy(s),
        trainer: s.trainer ? { summary: s.trainer.summary, intro: s.trainer.intro, moves: s.trainer.moves.map((m) => ({ name: m.name, dose: m.dose, restSec: m.restSec, load: m.load ?? null, easier: m.easier ?? null })) } : null,
        pelotonClass: classOut(s.class),
        howToFindAClass: s.searchGuide,
        otherWorkouts: s.swaps.map(optionOut),
        optionalExtras: s.addOns.map(optionOut),
        shorterVersions: (s.detail.shortOptions ?? []).map((o) => ({ title: o.title, minutes: o.minutes, description: o.description })),
      })),
      pelotonLibrary: await libraryFacts(),
      meals: meals?.meals.map((m) => ({ meal: m.meal, title: m.title })) ?? [],
      nutrition: p.readNutrition ? await nutritionToday(t) : "not shared",
    };
  },
};

const getWeekTool: McpTool = {
  name: "get_week",
  title: "This week",
  description: "This week's plan (Monday to Sunday) with what's done, skipped or still to do, and the week's totals: sessions, minutes, average effort and sleep from check-ins.",
  input: z.object({}),
  async run() {
    await need("readTraining");
    const t = await todayDate();
    const w = await getWeek(t);
    const stats = await weekStats(mondayOf(t));
    return {
      today: t,
      weekStart: w.weekStart,
      sessions: w.sessions.map((s) => ({ date: s.date, title: s.title, kind: s.kind, minutes: s.targetMinutes, status: s.status })),
      totals: {
        plannedSessions: stats.plannedSessions,
        completedSessions: stats.completedSessions,
        plannedMinutes: stats.plannedMinutes,
        completedMinutes: stats.completedMinutes,
        averageEffortOutOf10: r1(stats.avgRpe),
        averageSleepHours: r1(stats.avgSleepHours),
        painReports: stats.painReports,
      },
      program: await programFacts(),
    };
  },
};

const getWorkouts: McpTool = {
  name: "get_recent_workouts",
  title: "Recent workouts",
  description: "Workouts the user actually did (from Peloton, Apple Health or logged by hand), newest first, with duration, average output and heart rate where known.",
  input: z.object({ days: z.number().int().min(1).max(90).default(14).describe("How many days back, 1 to 90.") }),
  async run(args) {
    await need("readTraining");
    const { days } = args as { days: number };
    const rows = await recentWorkouts(days);
    const tz = (await getProfile()).timezone;
    return {
      days,
      count: rows.length,
      workouts: rows.slice(0, 100).map((w) => ({
        date: todayIn(tz, w.startedAt),
        title: w.title,
        discipline: w.discipline,
        minutes: Math.round(w.durationSec / 60),
        instructor: w.instructor,
        avgOutputWatts: r1(w.avgOutputW),
        avgHeartRate: r1(w.avgHr),
        effortOutOf10: w.rpe,
        source: w.source,
      })),
    };
  },
};

const getProgress: McpTool = {
  name: "get_progress",
  title: "Progress",
  description: "The coach app's own read of progress: consistency by week, fitness trends from comparable rides, milestones, and (if allowed) the smoothed weight trend. Weight changes smaller than normal day-to-day noise are reported as stable.",
  input: z.object({}),
  async run() {
    const p = await need("readTraining");
    const o = await progressOverview();
    const profile = await getProfile();
    const w = o.weight.summary;
    return {
      today: o.today,
      summary: o.verdict,
      weeks: o.weekly.slice(-8),
      fitnessTrends: o.trends.slice(0, 4),
      milestones: o.milestones.slice(-5).map((m) => m.title),
      strengthSessionsLast30Days: o.strength.sessions30d,
      workoutCount: o.workoutCount,
      weight: p.readHealth
        ? {
            units: profile.units === "metric" ? "kg" : "lb",
            trend: profile.units === "metric" ? r1(w.trendKg) : lb(w.trendKg),
            changeLast30Days: profile.units === "metric" ? r1(w.change30dKg) : lb(w.change30dKg),
            changeSinceStart: o.lostKg == null ? null : profile.units === "metric" ? r1(-o.lostKg) : lb(-o.lostKg),
            direction: w.direction,
            confidence: w.confidence,
            explanation: w.explanation,
          }
        : "not shared",
    };
  },
};


const getHealth: McpTool = {
  name: "get_health_trends",
  title: "Weight, sleep and heart rate",
  description: "Daily numbers from the scale and Apple Health: scale weight and the smoothed trend, steps, sleep hours, resting heart rate, heart rate variability and active calories (an estimate from the watch).",
  input: z.object({ days: z.number().int().min(7).max(90).default(30).describe("How many days back, 7 to 90.") }),
  async run(args) {
    await need("readHealth");
    const { days } = args as { days: number };
    const t = await todayDate();
    const from = addDays(t, -days + 1);
    const profile = await getProfile();
    const metric = profile.units === "metric";
    const w = await weightOverview(days);
    const byDay = new Map<string, Record<string, number | null>>();
    const day = (d: string) => byDay.get(d) ?? byDay.set(d, {}).get(d)!;
    for (const p of w.series.filter((s) => s.date >= from)) {
      const e = day(p.date);
      e.scaleWeight = metric ? r1(p.scaleKg) : lb(p.scaleKg);
      e.trendWeight = metric ? r1(p.trendKg) : lb(p.trendKg);
    }
    for (const { date, ...v } of await healthDays(days)) {
      const e = day(date);
      for (const [k, n] of Object.entries(v)) if (n != null) e[k] = n;
    }
    return {
      weightUnits: metric ? "kg" : "lb",
      weightSummary: { direction: w.summary.direction, confidence: w.summary.confidence, explanation: w.summary.explanation },
      days: [...byDay.entries()].sort(([a], [b]) => b.localeCompare(a)).map(([date, v]) => ({ date, ...v })),
    };
  },
};

const getNutrition: McpTool = {
  name: "get_nutrition",
  title: "Food log",
  description:
    "Food logged in the coach app per day, the app's estimated targets, and totals a food diary app (such as MyFitnessPal) wrote to Apple Health. All calorie and nutrient numbers are estimates.",
  input: z.object({ days: z.number().int().min(1).max(30).default(7).describe("How many days back, 1 to 30.") }),
  async run(args) {
    await need("readNutrition");
    const { days } = args as { days: number };
    const t = await todayDate();
    const out = [];
    for (let i = 0; i < days; i++) {
      const d = addDays(t, -i);
      const s = await daySummary(d);
      const fromFoodApp = await healthFoodTotals(d);
      if (!s.logs.length && !fromFoodApp) continue;
      out.push({ date: d, loggedInApp: { kcal: Math.round(s.totals.kcal), proteinG: Math.round(s.totals.proteinG), fiberG: Math.round(s.totals.fiberG), sodiumMg: Math.round(s.totals.sodiumMg), mealsLogged: s.mealsLogged }, fromFoodApp });
    }
    const s = await daySummary(t);
    return {
      targets: s.targets
        ? { kcal: s.targets.calories, proteinG: s.targets.proteinG, fiberG: s.targets.fiberG, sodiumMaxMg: s.targets.sodiumMaxMg, note: "Estimated targets the app calculated; recalibrated weekly from the weight trend. The household avoids peanuts and tree nuts." }
        : null,
      days: out,
    };
  },
};

const getChanges: McpTool = {
  name: "get_plan_changes",
  title: "Why the plan changed",
  description: "The coach app's log of automatic plan and target changes, each with its plain-language reason (for example a step up, an easier week, or a calorie target recalibration).",
  input: z.object({ limit: z.number().int().min(1).max(20).default(10).describe("How many changes, newest first.") }),
  async run(args) {
    await need("readTraining");
    const { limit } = args as { limit: number };
    const rows = await listDecisions(limit);
    // Safety entries quote the reported symptom; Claude only learns that workouts were paused (SECURITY.md).
    return {
      changes: rows.map((d) =>
        d.domain === "safety" ? { date: d.date, area: d.domain, title: "Workouts paused or resumed for safety", why: null } : { date: d.date, area: d.domain, title: d.title, why: d.rationale },
      ),
    };
  },
};

export const CONNECTOR_TOOLS: McpTool[] = [getToday, getWeekTool, getWorkouts, getProgress, getHealth, getNutrition, getChanges];

export function isNotAllowed(e: unknown): e is Error {
  return e instanceof NotAllowed;
}


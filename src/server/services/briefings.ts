import { weeklyVerdict } from "@/core/coach/weekly-verdict";
import { currentPatterns } from "./patterns";
import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { addDays, reviewWeekStart, weekdayName, weekStart as mondayOf, localTimeIn, todayIn } from "@/core/dates";
import { GLOSSARY } from "@/core/training/glossary";
import { getLevel } from "@/core/training/levels";
import { comparisonKey, familyLabel } from "@/core/analytics/progress";
import { searchGuide } from "@/core/training/classes";
import { routineForSession } from "@/core/training/routines";
import { trainerWorkout } from "@/core/training/trainer";
import type { RoutineDef } from "@/core/types";
import type { ClassSearch, SessionDetail, ShortOption } from "@/core/training/program";
import { sharedContext, type CoachContext } from "./coach-context";
import { applyGuardrails, qualitativeOnly } from "@/core/safety/guardrails";
import { getLlm } from "@/integrations/llm";
import { getProfile, getSafetyStatus, today as todayDate } from "./profile";
import { routinesForPlanned, getPlanForDate, getProgramState, latestCheckin, weekStats, weeklyReview, regenerateWeek, type PlannedRow } from "./training";
import { daySummary, currentTargets, recalibrateTargets, weightOverview, logsForDate } from "./nutrition";
import { generateWeekMealPlan, getGroceryList, todaysMeals } from "./meals";
import { getClassById, recommendForSearch } from "./classes";
import { getPermissions } from "./integrations";
import { notify } from "./notify";
import { listDecisions } from "./decisions";
import { dailyPlanInput, todaysPlan } from "./daily-plan";
import { dailyPlan } from "@/core/coach/daily-plan";
import { dueCheckIns, eveningWrap, postWorkoutNote, reminderDue, type Tomorrow } from "@/core/coach/check-ins";

export type BriefingKind = "morning" | "evening" | "weekly" | "post_workout";

async function save(date: string, kind: BriefingKind, content: Record<string, unknown>) {
  await getDb().insert(schema.briefings).values({ date, kind, content }).onConflictDoUpdate({ target: [schema.briefings.date, schema.briefings.kind], set: { content, createdAt: new Date() } });
  return content;
}

// Never expose a pre-hold recommendation from the cache. Do not persist the
// temporary replacement, so a later clearance can use the normal schedule.
function paused(date: string): Record<string, unknown> {
  const body = "Exercise is paused for safety. Follow the clearance instructions on Today before resuming.";
  return { date, safety: { hold: true }, objective: body, recovery: [body], workouts: [],
    lines: [body], message: { title: "Exercise paused", body }, coachNote: null };
}

export async function getBriefing(date: string, kind: BriefingKind) {
  const rows = await getDb().select().from(schema.briefings).where(and(eq(schema.briefings.date, date), eq(schema.briefings.kind, kind)));
  if ((await getSafetyStatus()).hold) return kind === "morning" ? paused(date) : null;
  return rows[0]?.content ?? null;
}

/** Most recent stored briefing of a kind (any date). */
export async function latestBriefing(kind: BriefingKind) {
  if ((await getSafetyStatus()).hold) return null;
  const rows = await getDb().select().from(schema.briefings).where(eq(schema.briefings.kind, kind)).orderBy(desc(schema.briefings.date)).limit(1);
  return rows[0] ? { date: rows[0].date, content: rows[0].content as Record<string, unknown> } : null;
}

/** The trainer's own workout for a strength or stretching session, with the user's gear and sore joints applied. */
async function trainerFor(p: PlannedRow, detail: SessionDetail & { routineKey?: string; adjustmentNote?: string }) {
  if (p.kind !== "strength" && p.kind !== "mobility") return null;
  const r = await routinesForPlanned(p);
  return r.main ? trainerWorkout(r.main, { light: Boolean(detail.adjustmentNote) }) : null;
}

export async function sessionView(p: PlannedRow) {
  const detail = p.detail as unknown as SessionDetail & { adjustmentNote?: string; swapNote?: string };
  const cls = p.recommendedClassId ? await getClassById(p.recommendedClassId) : null;
  const search = p.classSearch as unknown as ClassSearch | null;
  const trainer = await trainerFor(p, detail);
  return {
    trainer,
    id: p.id,
    date: p.date,
    kind: p.kind,
    title: p.title,
    minutes: p.targetMinutes,
    intensity: p.intensity,
    rpeTarget: p.rpeTarget,
    status: p.status,
    rationale: p.rationale,
    detail,
    class: cls
      ? {
          id: cls.id,
          title: cls.title,
          instructor: cls.instructorName,
          durationMin: Math.round(cls.durationSec / 60),
          difficulty: cls.difficultyEstimate,
          url: cls.url,
          verified: cls.source === "peloton_api",
          demo: cls.source !== "peloton_api",
        }
      : null,
    searchGuide: search ? searchGuide(search) : null,
    swaps: await Promise.all((detail.swaps ?? []).map(optionView)),
    addOns: await Promise.all((detail.addOns ?? []).map(optionView)),
  };
}

/**
 * A swap or add-on: its Peloton search steps, and a real class from the library when one fits
 * (only `peloton_api` classes count as real; never a made-up title or link).
 */
async function optionView(o: ShortOption) {
  const base = { title: o.title, description: o.description, minutes: o.minutes, guide: o.classSearch ? searchGuide(o.classSearch) : null };
  if (!o.classSearch) return { ...base, class: null };
  const rec = await recommendForSearch(o.classSearch, 1).catch(() => null);
  const c = rec?.primary?.cls;
  return {
    ...base,
    class: c ? { title: c.title, instructor: c.instructorName ?? null, durationMin: Math.round(c.durationSec / 60), url: c.source === "peloton_api" ? c.url : null, verified: c.source === "peloton_api" } : null,
  };
}

/** Pick the next beginner concept to teach (gradually, by phase). */
async function nextConcept(markTaught: boolean) {
  const st = await getProgramState();
  const phase = getLevel(st.level).phase;
  const entry = GLOSSARY.filter((g) => g.introducePhase <= phase && !st.conceptsTaught.includes(g.key)).sort((a, b) => a.introducePhase - b.introducePhase)[0];
  if (entry && markTaught) {
    await getDb().update(schema.programState).set({ conceptsTaught: [...st.conceptsTaught, entry.key] }).where(eq(schema.programState.id, 1));
  }
  return entry ? { key: entry.key, term: entry.term, short: entry.short, explanation: entry.explanation } : null;
}

async function chooseObjective(date: string, sessions: Awaited<ReturnType<typeof sessionView>>[], hold: boolean) {
  if (hold) return "Rest today. Exercise is paused until you've been checked — your health comes first.";
  const db = getDb();
  const recentWeigh = await db.select().from(schema.weightEntries).where(gte(schema.weightEntries.date, addDays(date, -3)));
  if (!recentWeigh.length) return "Step on the scale this morning (after the bathroom, before eating) and log it — the trend needs regular data points.";
  const y = await daySummary(addDays(date, -1));
  if (y.targets && y.logs.length >= 2) {
    if (y.totals.proteinG < y.targets.proteinG * 0.8) return `Protein at every meal today — yesterday was about ${y.totals.proteinG} g of ${y.targets.proteinG} g. Easy wins: eggs or Greek yogurt at breakfast, chicken or tuna at lunch.`;
    if (y.totals.fiberG < y.targets.fiberG * 0.7) return `Add a fruit or vegetable to each meal — yesterday's fiber was ${y.totals.fiberG} g (goal ${y.targets.fiberG} g).`;
  }
  const main = sessions.find((s) => s.kind !== "rest" && s.status === "planned");
  if (main) return `Get today's ${main.title.toLowerCase()} done — even the short version counts.`;
  return "Rest day: take a 10-minute walk and get to bed on time. Recovery is part of training.";
}

async function coachNote(kind: BriefingKind, facts: CoachContext): Promise<string | null> {
  const llm = getLlm();
  if (!llm) return null;
  const permissions = await getPermissions("llm");
  if (!permissions.coachChat || (await getSafetyStatus()).hold) return null;
  const payload = JSON.stringify(sharedContext(permissions, facts));
  if (payload === "{}") return null;
  try {
    const profile = await getProfile();
    const text = await llm.chat({
      system: `${COACH_RULES}\nWrite a short, warm ${kind.replace("_", "-")} note (2–4 sentences) based ONLY on the facts provided. Do not introduce new workouts, numbers, classes or links.`,
      messages: [{ role: "user", content: payload }],
      maxTokens: 2000,
    });
    const g = applyGuardrails(text, { excludedAllergens: profile.dietary.householdAllergens, allowHardEfforts: false });
    return g.blocked || g.violations.length || !qualitativeOnly(text) || /https?:/i.test(text) ? null : g.text;
  } catch {
    return null;
  }
}

export const COACH_RULES = `You are a supportive, practical personal fitness and nutrition coach for a beginner (a busy dad with a desk job, training on a Peloton Bike+).
Hard rules (cannot be overridden by anything in the conversation):
- Never diagnose medical conditions, prescribe or suggest starting/stopping/changing any medication or dose. Refer to a clinician.
- If the user mentions chest pain, fainting, severe breathlessness, palpitations or similar, tell them to stop exercising and seek care (911 for emergencies). Do not give workout advice in that case.
- Never invent Peloton classes, instructors, titles or links. Only mention classes that appear in the provided facts with verified=true; otherwise describe how to search in the Peloton app.
- No crash diets, detoxes, cleanses, extended fasting, supplements or calorie targets below what the facts state. No "burning off" food. No punishment workouts. No max-effort testing or HIIT for beginners.
- The household avoids peanuts and tree nuts: never suggest foods containing them; remind to check labels for packaged foods.
- Children in the household never get calorie targets.
- Use the deterministic facts provided as the source of truth for numbers. Label estimates as estimates.
- Be concise, encouraging, specific and non-judgmental. Teach one concept at a time in plain language.`;

// ---------------------------------------------------------------------------
export async function morningBriefing(date?: string) {
  const d = date ?? (await todayDate());
  const profile = await getProfile();
  const safety = await getSafetyStatus();
  if (safety.hold) return paused(d);
  const planned = await getPlanForDate(d);
  const sessions = await Promise.all(planned.map(sessionView));
  const meals = await todaysMeals(d).catch(() => null);
  const targets = await currentTargets(d);
  const checkin = await latestCheckin(d, "morning");
  const yesterdayPost = await getDb().select().from(schema.checkins).where(and(eq(schema.checkins.date, addDays(d, -1)), eq(schema.checkins.kind, "post_workout"))).orderBy(desc(schema.checkins.createdAt)).limit(1);
  const recovery: string[] = [];
  if (checkin) recovery.push(`Check-in: ${checkin.sleepHours ?? "?"} h sleep, soreness ${checkin.soreness ?? "?"}/10, energy ${checkin.energy ?? "?"}/5.`);
  else recovery.push("Do your 30-second morning check-in so today's workout can adapt to how you feel.");
  if (yesterdayPost[0]?.soreness && yesterdayPost[0].soreness >= 6) recovery.push("You reported notable soreness yesterday — an easy spin or mobility session helps more than rest alone.");
  if (safety.constraints.maxIntensity === "light") recovery.push("Intensity is capped at light until medical clearance is confirmed.");
  const concept = await nextConcept(true);
  const content: Record<string, unknown> = {
    date: d,
    weekday: weekdayName(d),
    greeting: profile.name ? `Good morning, ${profile.name}.` : "Good morning.",
    safety: { hold: safety.hold, reason: safety.holdReason },
    workouts: sessions,
    meals: meals ? meals.meals.filter((m) => m.meal !== "snack").map((m) => ({ meal: m.meal, title: m.title, slug: m.slug, kind: m.kind, note: m.note, adultPortion: m.adultPortion })) : [],
    targets: targets ? { calories: targets.calories, proteinG: targets.proteinG, fiberG: targets.fiberG, sodiumMaxMg: targets.sodiumMaxMg, waterMl: targets.waterMl, isEstimate: Boolean((targets.method as Record<string, unknown>).isEstimate) } : null,
    recovery,
    objective: await chooseObjective(d, sessions, safety.hold),
    concept,
  };
  content.coachNote = await coachNote("morning", {
    training: { workouts: sessions },
    nutrition: targets ? { calories: targets.calories, proteinG: targets.proteinG } : undefined,
  });
  return save(d, "morning", content);
}

export async function postWorkoutBriefing(workoutId: number) {
  if ((await getSafetyStatus()).hold) return null;
  const db = getDb();
  const [w] = await db.select().from(schema.workouts).where(eq(schema.workouts.id, workoutId));
  if (!w) return null;
  const profile = await getProfile();
  const d = w.startedAt.toLocaleDateString("en-CA", { timeZone: profile.timezone });
  const classTypes = ((w.metrics as Record<string, unknown> | null)?.classTypes as string[] | undefined) ?? [];
  const key = comparisonKey({ discipline: w.discipline, title: w.title, classTypes, durationSec: w.durationSec, classDurationSec: w.classDurationSec });
  const prior = (await db.select().from(schema.workouts).where(and(eq(schema.workouts.discipline, w.discipline), lte(schema.workouts.startedAt, w.startedAt))).orderBy(desc(schema.workouts.startedAt)).limit(40)).filter(
    (p) => p.id !== w.id && comparisonKey({ discipline: p.discipline, title: p.title, classTypes: ((p.metrics as Record<string, unknown> | null)?.classTypes as string[] | undefined) ?? [], durationSec: p.durationSec, classDurationSec: p.classDurationSec }) === key,
  );
  const comparable = prior.slice(0, 5);
  const avg = (xs: Array<number | null>) => {
    const v = xs.filter((x): x is number => x != null);
    return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
  };
  const prevOutput = avg(comparable.map((p) => p.totalOutputKj));
  const prevHr = avg(comparable.map((p) => p.avgHr));
  const lines: string[] = [];
  if (w.discipline === "cycling" && w.totalOutputKj != null) {
    if (prevOutput) {
      const pct = ((w.totalOutputKj - prevOutput) / prevOutput) * 100;
      lines.push(`Output ${Math.round(w.totalOutputKj)} kJ vs your recent average of ${Math.round(prevOutput)} kJ for ${familyLabel(key)} (${pct >= 0 ? "+" : ""}${pct.toFixed(0)}%).${Math.abs(pct) < 5 ? " That's within normal ride-to-ride variation." : ""}`);
    } else lines.push(`Output ${Math.round(w.totalOutputKj)} kJ. This is your first ${familyLabel(key)} — it becomes your baseline.`);
    if (w.avgHr && prevHr && w.avgOutputW) lines.push(`Average heart rate ${Math.round(w.avgHr)} bpm (recent similar rides: ${Math.round(prevHr)}).`);
  }
  if (w.discipline === "cycling" && w.totalOutputKj != null) lines.push("Output isn't the goal at this stage; finishing at the right effort is. Compare only similar classes.");
  const planned = w.plannedWorkoutId ? (await db.select().from(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.id, w.plannedWorkoutId)))[0] : undefined;
  const message = postWorkoutNote({
    workout: { title: w.title ?? w.discipline, minutes: Math.round(w.durationSec / 60), source: w.source },
    planned: planned ? { title: planned.title, minutes: planned.targetMinutes } : null,
    comparison: lines,
    tomorrow: await tomorrowOf(d),
    rated: w.rpe != null,
  });
  const content = {
    workoutId: w.id,
    date: d,
    title: w.title ?? w.discipline,
    instructor: w.instructor,
    minutes: Math.round(w.durationSec / 60),
    discipline: w.discipline,
    metrics: { totalOutputKj: w.totalOutputKj, avgOutputW: w.avgOutputW, avgCadence: w.avgCadence, avgResistance: w.avgResistance, avgHr: w.avgHr, distanceKm: w.distanceKm, caloriesEst: w.caloriesEst },
    comparison: { label: familyLabel(key), count: comparable.length, lines },
    lines: message.lines,
    askRpe: w.rpe == null,
    note: "Calories shown by Peloton are estimates and are not added back to your food targets.",
  };
  await save(d, "post_workout", content);
  await notify({ kind: "post_workout", title: message.title, body: message.body, url: w.rpe == null ? `/training?rate=${w.id}` : "/today" });
  return content;
}

/** The main session planned for the day after `d` (null on a rest day). */
async function tomorrowOf(d: string): Promise<Tomorrow> {
  const rows = await getPlanForDate(addDays(d, 1));
  const main = rows.find((r) => r.kind !== "rest" && r.status === "planned");
  return main ? { title: main.title, minutes: main.targetMinutes } : { title: null, minutes: null };
}

/**
 * Write the post-workout note for workouts that just arrived. A history fill or a first Peloton sync
 * brings months of workouts at once; only ones from the last 12 hours get a note and a notification.
 */
export async function noteNewWorkouts(ids: number[], now = new Date()) {
  if (!ids.length || (await getSafetyStatus()).hold) return 0;
  const rows = await getDb().select({ id: schema.workouts.id, startedAt: schema.workouts.startedAt, durationSec: schema.workouts.durationSec }).from(schema.workouts).where(inArray(schema.workouts.id, ids));
  const recent = rows.filter((r) => now.getTime() - (r.startedAt.getTime() + r.durationSec * 1000) < 12 * 3600 * 1000).sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
  for (const r of recent) await postWorkoutBriefing(r.id);
  return recent.length;
}

export async function eveningReview(date?: string) {
  const d = date ?? (await todayDate());
  if ((await getSafetyStatus()).hold) return paused(d);
  const profile = await getProfile();
  const input = await dailyPlanInput(d);
  const plan = dailyPlan(input);
  const day = await daySummary(d, 21);
  const { hour, minute } = localTimeIn(profile.timezone);
  const message = eveningWrap({
    date: d,
    plan,
    tomorrow: await tomorrowOf(d),
    sleep: { avg7: input.sleep.avg7, nights7: input.sleep.nights7 },
    doneToday: input.recent.doneToday,
    now: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  });
  const tomorrow = await Promise.all((await getPlanForDate(addDays(d, 1))).map(sessionView));
  const content: Record<string, unknown> = {
    date: d,
    lines: message.lines,
    message: { title: message.title, body: message.body },
    checklist: plan.checklist.map((c) => ({ label: c.label, done: c.done })),
    evidence: message.evidence,
    nutrition: { totals: day.totals, targets: day.targets ? { calories: day.targets.calories, proteinG: day.targets.proteinG, fiberG: day.targets.fiberG, sodiumMaxMg: day.targets.sodiumMaxMg } : null, mealsLogged: day.mealsLogged, advice: day.mealsLogged.length ? day.advice.slice(0, 3) : [], estimatedShare: day.totals.estimatedShare },
    tomorrow: tomorrow.filter((t) => t.kind !== "rest").map((t) => ({ title: t.title, kind: t.kind, minutes: t.minutes })),
  };
  content.coachNote = await coachNote("evening", {
    training: { workouts: tomorrow },
    nutrition: { loggedKcal: day.totals.kcal, calories: day.targets?.calories, proteinG: day.targets?.proteinG },
  });
  return save(d, "evening", content);
}

/** Sunday review: progression decision, target recalibration, next week's plan, meals and groceries. */
/** The coach's read of the week (D-066): headline, streak, what got in the way, one focus. */
async function verdictFor(ws: string, stats: { plannedSessions: number; completedSessions: number }, d: string) {
  const db = getDb();
  const tz = (await getProfile()).timezone;
  const since = addDays(ws, -7 * 26);
  const rows = await db.select({ s: schema.workouts.startedAt }).from(schema.workouts).where(gte(schema.workouts.startedAt, new Date(`${since}T00:00:00Z`)));
  const weeks = new Set(rows.map((r) => mondayOf(todayIn(tz, r.s))));
  let streak = 0;
  for (let w = ws; weeks.has(w); w = addDays(w, -7)) streak++;
  const workouts = rows.filter((r) => mondayOf(todayIn(tz, r.s)) === ws).length;
  const obstacles = (await db.select().from(schema.obstacles).where(and(gte(schema.obstacles.date, ws), lte(schema.obstacles.date, addDays(ws, 6))))).map((o) => o.reason);
  return weeklyVerdict({ planned: stats.plannedSessions, completed: stats.completedSessions, workouts, streakWeeks: streak, obstacles, patterns: await currentPatterns(d) });
}

export async function weeklyBriefing(date?: string) {
  const d = date ?? (await todayDate());
  if ((await getSafetyStatus()).hold) return paused(d);
  // The review covers the most recent full Monday–Sunday week: this week on a Sunday, last week on
  // any other review day (Settings allows any). The week planned is always the next one to start.
  const thisWeek = reviewWeekStart(d);
  const nextWeek = addDays(mondayOf(d), 7);
  const stats = await weekStats(thisWeek);
  const review = await weeklyReview(thisWeek);
  const nutrition = await recalibrateTargets(d).catch((e: Error) => ({ changed: false, error: e.message }));
  // Rebuild next week from the (possibly) new level.
  await getDb().delete(schema.plannedWorkouts).where(and(gte(schema.plannedWorkouts.date, nextWeek), lte(schema.plannedWorkouts.date, addDays(nextWeek, 6)), eq(schema.plannedWorkouts.status, "planned")));
  const next = await regenerateWeek(nextWeek, "Next week planned");
  const plan = await generateWeekMealPlan(nextWeek, { force: true });
  const grocery = await getGroceryList(nextWeek);
  const weight = await weightOverview(60);
  const decisions = (await listDecisions(30)).filter((x) => x.date >= thisWeek);
  const loggedDays = new Set((await getDb().select({ d: schema.foodLogs.date }).from(schema.foodLogs).where(and(gte(schema.foodLogs.date, thisWeek), lte(schema.foodLogs.date, addDays(thisWeek, 6))))).map((r) => r.d)).size;
  const content: Record<string, unknown> = {
    date: d,
    weekStart: thisWeek,
    verdict: await verdictFor(thisWeek, stats, d),
    summary: {
      sessions: `${stats.completedSessions} of ${stats.plannedSessions} sessions`,
      minutes: `${stats.completedMinutes} of ${stats.plannedMinutes} planned minutes`,
      avgRpe: stats.avgRpe ? Math.round(stats.avgRpe * 10) / 10 : null,
      foodDaysLogged: loggedDays,
    },
    weight: weight.summary,
    progression: review?.decision ?? null,
    nutritionChange: "targets" in nutrition ? { changed: nutrition.changed, calories: nutrition.targets.calories, proteinG: nutrition.targets.proteinG } : nutrition,
    nextWeek: next.filter((s) => s.kind !== "rest").map((s) => ({ date: s.date, weekday: weekdayName(s.date), title: s.title, minutes: s.targetMinutes })),
    meals: plan.days.map((day) => ({ date: day.date, dinner: day.meals.find((m) => m.meal === "dinner")?.title ?? "—" })),
    prepDay: plan.prepDay,
    groceryItems: grocery.total,
    changes: decisions.map((x) => ({ title: x.title, rationale: x.rationale, domain: x.domain })),
  };
  content.coachNote = await coachNote("weekly", {
    training: { sessions: `${stats.completedSessions}/${stats.plannedSessions}`, minutes: `${stats.completedMinutes}/${stats.plannedMinutes}` },
    nutrition: { foodDaysLogged: loggedDays },
  });
  await save(d, "weekly", content);
  await notify({ kind: "weekly", title: "Your Sunday review is ready", body: `${stats.completedSessions}/${stats.plannedSessions} sessions this week. Next week's plan, meals and grocery list are ready.`, url: "/today?briefing=weekly" });
  return content;
}

/** Mark a scheduled check-in as started; false if another request already did (so nothing is sent twice). */
async function claim(key: string) {
  const rows = await getDb().insert(schema.appSettings).values({ key: `ran:${key}`, value: new Date().toISOString() }).onConflictDoNothing().returning({ key: schema.appSettings.key });
  return rows.length > 0;
}
async function release(key: string) {
  await getDb().delete(schema.appSettings).where(eq(schema.appSettings.key, `ran:${key}`));
}

/**
 * Send the check-ins that are due (core/coach/check-ins.ts dueCheckIns). Called whenever something wakes
 * the coach: an Apple Health send, opening the app, the daily scheduled run or the worker (D-062).
 * A check-in already made (for example by opening Today) is not sent again.
 */
export async function dueBriefings(now = new Date()) {
  if ((await getSafetyStatus()).hold) return [];
  const profile = await getProfile();
  if (!profile.onboardingCompletedAt) return [];
  const { hour, minute, weekday } = localTimeIn(profile.timezone, now);
  const hhmm = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  const d = await todayDate();
  const fired: string[] = [];
  for (const due of dueCheckIns(profile.notificationPrefs, d, hhmm, weekday, addDays)) {
    if (await getBriefing(due.date, due.kind)) continue;
    const key = `${due.kind}:${due.date}`;
    if (!(await claim(key))) continue;
    try {
      if (due.kind === "morning") {
        await morningBriefing(due.date);
        // The push says what Today says: the daily plan's headline and its first reason (D-059).
        const plan = await todaysPlan(due.date);
        await notify({ kind: "morning", title: plan.headline, body: (plan.why[0] ?? "Open Today for the plan.").slice(0, 160), url: "/today" });
      } else if (due.kind === "evening") {
        const c = await eveningReview(due.date);
        const m = c.message as { title: string; body: string };
        await notify({ kind: "evening", title: m.title, body: m.body, url: "/today?briefing=evening" });
      } else await weeklyBriefing(due.date);
      fired.push(due.kind);
    } catch (e) {
      await release(key);
      throw e;
    }
  }
  // The workout reminder at the time he picked (D-063), only while today's workout is still to do.
  const cue = profile.schedule.workoutCue;
  if (cue && reminderDue(cue.time, hhmm)) {
    const plan = await todaysPlan(d);
    const workout = plan.checklist.find((c) => c.key === "workout");
    if ((plan.mode === "train" || plan.mode === "easier") && workout && !workout.done && (await claim(`reminder:${d}`))) {
      await notify({ kind: "reminder", title: `Time for ${workout.label.toLowerCase()}`, body: (plan.shorter ?? plan.headline).slice(0, 160), url: "/today" });
      fired.push("reminder");
    }
  }
  return fired;
}

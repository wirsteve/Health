import { and, desc, eq, gte, lte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { addDays, weekdayName, weekStart as mondayOf, localTimeIn } from "@/core/dates";
import { GLOSSARY } from "@/core/training/glossary";
import { getLevel } from "@/core/training/levels";
import { comparisonKey, familyLabel } from "@/core/analytics/progress";
import { searchGuide } from "@/core/training/classes";
import { routineForSession } from "@/core/training/routines";
import { trainerWorkout } from "@/core/training/trainer";
import type { RoutineDef } from "@/core/types";
import type { ClassSearch, SessionDetail, ShortOption } from "@/core/training/program";
import { applyGuardrails } from "@/core/safety/guardrails";
import { getLlm } from "@/integrations/llm";
import { getProfile, getSafetyStatus, today as todayDate } from "./profile";
import { gearOf, getPlanForDate, getProgramState, latestCheckin, weekStats, weeklyReview, regenerateWeek, type PlannedRow } from "./training";
import { daySummary, currentTargets, recalibrateTargets, weightOverview, logsForDate } from "./nutrition";
import { generateWeekMealPlan, getGroceryList, todaysMeals } from "./meals";
import { getClassById } from "./classes";
import { getPermissions } from "./integrations";
import { notify } from "./notify";
import { listDecisions } from "./decisions";

export type BriefingKind = "morning" | "evening" | "weekly" | "post_workout";

async function save(date: string, kind: BriefingKind, content: Record<string, unknown>) {
  await getDb().insert(schema.briefings).values({ date, kind, content }).onConflictDoUpdate({ target: [schema.briefings.date, schema.briefings.kind], set: { content, createdAt: new Date() } });
  return content;
}

export async function getBriefing(date: string, kind: BriefingKind) {
  const rows = await getDb().select().from(schema.briefings).where(and(eq(schema.briefings.date, date), eq(schema.briefings.kind, kind)));
  return rows[0]?.content ?? null;
}

/** Most recent stored briefing of a kind (any date). */
export async function latestBriefing(kind: BriefingKind) {
  const rows = await getDb().select().from(schema.briefings).where(eq(schema.briefings.kind, kind)).orderBy(desc(schema.briefings.date)).limit(1);
  return rows[0] ? { date: rows[0].date, content: rows[0].content as Record<string, unknown> } : null;
}

/** The trainer's own workout for a strength or stretching session, with the user's gear and sore joints applied. */
async function trainerFor(p: PlannedRow, detail: SessionDetail & { routineKey?: string; adjustmentNote?: string }) {
  if (p.kind !== "strength" && p.kind !== "mobility") return null;
  const [profile, st, safety] = await Promise.all([getProfile(), getProgramState(), getSafetyStatus()]);
  const d = detail as typeof detail & { routineKind?: RoutineDef["kind"]; routineLevel?: number; routineVariant?: "A" | "B" };
  const r = routineForSession({ kind: p.kind, minutes: p.targetMinutes, routineKey: d.routineKey, routineKind: d.routineKind, routineLevel: d.routineLevel, routineVariant: d.routineVariant, equipment: gearOf(profile), planLevel: st.level, limitations: safety.constraints.limitations });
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
    swaps: (detail.swaps ?? []).map(optionView),
    addOns: (detail.addOns ?? []).map(optionView),
  };
}

/** A swap or add-on with its Peloton search steps written out (never a named class). */
function optionView(o: ShortOption) {
  return { title: o.title, description: o.description, minutes: o.minutes, guide: o.classSearch ? searchGuide(o.classSearch) : null };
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

async function coachNote(kind: BriefingKind, facts: Record<string, unknown>): Promise<string | null> {
  const llm = getLlm();
  if (!llm || !(await getPermissions("llm")).coachChat) return null;
  try {
    const profile = await getProfile();
    const text = await llm.chat({
      system: `${COACH_RULES}\nWrite a short, warm ${kind.replace("_", "-")} note (2–4 sentences) based ONLY on the facts provided. Do not introduce new workouts, numbers, classes or links.`,
      messages: [{ role: "user", content: JSON.stringify(facts).slice(0, 12_000) }],
      maxTokens: 2000,
    });
    const g = applyGuardrails(text, { excludedAllergens: profile.dietary.householdAllergens, allowHardEfforts: false });
    return g.blocked ? null : g.text;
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
  const planned = await getPlanForDate(d);
  const sessions = await Promise.all(planned.map(sessionView));
  const meals = await todaysMeals(d).catch(() => null);
  const targets = await currentTargets(d);
  const checkin = await latestCheckin(d, "morning");
  const yesterdayPost = await getDb().select().from(schema.checkins).where(and(eq(schema.checkins.date, addDays(d, -1)), eq(schema.checkins.kind, "post_workout"))).orderBy(desc(schema.checkins.createdAt)).limit(1);
  const recovery: string[] = [];
  if (safety.hold) recovery.push("Workouts are paused for safety. If you have chest pain, trouble breathing or fainting, call 911.");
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
  content.coachNote = await coachNote("morning", content);
  return save(d, "morning", content);
}

export async function postWorkoutBriefing(workoutId: number) {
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
  lines.push("Output isn't the goal at this stage — finishing at the right effort is. Compare only similar classes.");
  const content = {
    workoutId: w.id,
    date: d,
    title: w.title ?? w.discipline,
    instructor: w.instructor,
    minutes: Math.round(w.durationSec / 60),
    discipline: w.discipline,
    metrics: { totalOutputKj: w.totalOutputKj, avgOutputW: w.avgOutputW, avgCadence: w.avgCadence, avgResistance: w.avgResistance, avgHr: w.avgHr, distanceKm: w.distanceKm, caloriesEst: w.caloriesEst },
    comparison: { label: familyLabel(key), count: comparable.length, lines },
    askRpe: w.rpe == null,
    note: "Calories shown by Peloton are estimates and are not added back to your food targets.",
  };
  await save(d, "post_workout", content);
  if (w.rpe == null) await notify({ kind: "post_workout", title: "Nice work! 2 quick questions", body: `How hard was "${w.title ?? "your workout"}" (1–10), and any soreness?`, url: `/training?rate=${w.id}` });
  return content;
}

export async function eveningReview(date?: string) {
  const d = date ?? (await todayDate());
  const planned = await getPlanForDate(d);
  const sessions = await Promise.all(planned.map(sessionView));
  const day = await daySummary(d, 21);
  const tomorrow = await Promise.all((await getPlanForDate(addDays(d, 1))).map(sessionView));
  const done = sessions.filter((s) => s.status === "completed");
  const missed = sessions.filter((s) => s.status === "planned" && s.kind !== "rest");
  const lines: string[] = [];
  if (done.length) lines.push(`Done today: ${done.map((s) => s.title).join(", ")}. 👏`);
  if (missed.length) lines.push(`Not done: ${missed.map((s) => s.title).join(", ")}. No problem — the plan will adjust; there's no need to make it up.`);
  if (!done.length && !missed.length) lines.push("Rest day. Recovery is training too.");
  const content: Record<string, unknown> = {
    date: d,
    lines,
    nutrition: { totals: day.totals, targets: day.targets ? { calories: day.targets.calories, proteinG: day.targets.proteinG, fiberG: day.targets.fiberG, sodiumMaxMg: day.targets.sodiumMaxMg } : null, mealsLogged: day.mealsLogged, advice: day.advice.slice(0, 3), estimatedShare: day.totals.estimatedShare },
    tomorrow: tomorrow.map((t) => ({ title: t.title, kind: t.kind, minutes: t.minutes })),
    prompts: ["Log anything you haven't yet (a rough description is fine).", "Aim for lights-out at a consistent time — sleep drives energy and appetite."],
  };
  content.coachNote = await coachNote("evening", content);
  return save(d, "evening", content);
}

/** Sunday review: progression decision, target recalibration, next week's plan, meals and groceries. */
export async function weeklyBriefing(date?: string) {
  const d = date ?? (await todayDate());
  const thisWeek = mondayOf(d);
  const nextWeek = addDays(thisWeek, 7);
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
  content.coachNote = await coachNote("weekly", content);
  await save(d, "weekly", content);
  await notify({ kind: "weekly", title: "Your Sunday review is ready", body: `${stats.completedSessions}/${stats.plannedSessions} sessions this week. Next week's plan, meals and grocery list are ready.`, url: "/today?briefing=weekly" });
  return content;
}

/** Called by the worker every few minutes: fires briefings at the user's configured local times. */
export async function dueBriefings(now = new Date()) {
  const profile = await getProfile();
  if (!profile.onboardingCompletedAt) return [];
  const tz = profile.timezone;
  const { hour, minute, weekday } = localTimeIn(tz, now);
  const hhmm = `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  const d = await todayDate();
  const prefs = profile.notificationPrefs;
  const fired: string[] = [];
  if (hhmm >= prefs.morningTime && !(await getBriefing(d, "morning"))) {
    const b = await morningBriefing(d);
    const ws = b.workouts as Array<{ title: string; kind: string }>;
    const main = ws.find((w) => w.kind !== "rest");
    await notify({ kind: "morning", title: "Today's plan", body: `${main ? main.title : "Rest day"}. ${String(b.objective).slice(0, 120)}`, url: "/today" });
    fired.push("morning");
  }
  if (hhmm >= prefs.eveningTime && !(await getBriefing(d, "evening"))) {
    await eveningReview(d);
    const logs = await logsForDate(d);
    await notify({ kind: "evening", title: "Evening check-in", body: logs.length ? "Quick look at today and tomorrow's plan." : "Nothing logged today — a rough description of your meals is enough.", url: "/today?briefing=evening" });
    fired.push("evening");
  }
  if (weekday === prefs.weeklyDay && hhmm >= prefs.weeklyTime && !(await getBriefing(d, "weekly"))) {
    await weeklyBriefing(d);
    fired.push("weekly");
  }
  return fired;
}

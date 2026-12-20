import { and, asc, desc, eq, gte, inArray, isNull, lte, ne } from "drizzle-orm";
import { metricSeries } from "./health-days";
import { getDb, schema } from "@/db/client";
import { addDays, daysBetween, todayIn, weekStart as mondayOf } from "@/core/dates";
import { generateWeekPlan, type PlannedSession, type SessionDetail, type ClassSearch } from "@/core/training/program";
import { ALL_EXTRAS } from "@/core/training/variety";
import type { HomeEquipment } from "@/core/training/equipment";
import { routineForSession } from "@/core/training/routines";
import { FEEL_EVIDENCE, stepsFrom, withFeel, type Feel } from "@/core/training/move-feel";
import { getExercise } from "@/core/training/exercises";
import { assessReadiness, applyReadiness, type Readiness, type ReadinessInput } from "@/core/training/readiness";
import { evaluateProgression, returnFromBreak, type WeekStats } from "@/core/training/progression";
import { rescheduleMissed } from "@/core/training/reschedule";
import { getLevel, weeklyMinutes } from "@/core/training/levels";
import { assessCodes, assessText } from "@/core/safety/symptoms";
import { getProfile, getSafetyStatus, today as todayDate } from "./profile";
import { logDecision } from "./decisions";
import { recommendForSearch } from "./classes";
import { audit } from "./audit";

export type PlannedRow = typeof schema.plannedWorkouts.$inferSelect;
export type WorkoutRow = typeof schema.workouts.$inferSelect;

export async function getProgramState() {
  const db = getDb();
  let rows = await db.select().from(schema.programState).where(eq(schema.programState.id, 1));
  if (!rows[0]) {
    await db.insert(schema.programState).values({ id: 1 }).onConflictDoNothing();
    rows = await db.select().from(schema.programState).where(eq(schema.programState.id, 1));
  }
  const st = rows[0]!;
  if (!st.programStartedOn) {
    const t = await todayDate();
    await db.update(schema.programState).set({ programStartedOn: t, phaseStartedOn: t, levelStartedOn: t }).where(eq(schema.programState.id, 1));
    return { ...st, programStartedOn: t, phaseStartedOn: t, levelStartedOn: t };
  }
  return st;
}

export function rowToSession(r: PlannedRow): PlannedSession {
  return {
    date: r.date,
    slot: r.slot,
    kind: r.kind as PlannedSession["kind"],
    title: r.title,
    targetMinutes: r.targetMinutes,
    intensity: r.intensity as PlannedSession["intensity"],
    rpeTarget: r.rpeTarget,
    detail: r.detail as unknown as SessionDetail,
    classSearch: (r.classSearch as unknown as ClassSearch) ?? undefined,
    rationale: r.rationale ?? "",
  };
}

/** Make sure the week containing `date` has a plan; generates it from the current level if missing. */
export async function ensureWeekPlan(date: string): Promise<PlannedRow[]> {
  const db = getDb();
  const ws = mondayOf(date);
  const we = addDays(ws, 6);
  const existing = await db.select().from(schema.plannedWorkouts).where(and(gte(schema.plannedWorkouts.date, ws), lte(schema.plannedWorkouts.date, we))).orderBy(asc(schema.plannedWorkouts.date), asc(schema.plannedWorkouts.slot));
  if (existing.length) return existing;
  return regenerateWeek(ws, "Weekly plan created");
}

/** The weights the plan may use: only what is ticked under equipment and has a size. */
export function gearOf(profile: { equipment: string[]; trainingPrefs: { dumbbellsLb?: number[]; kettlebellLb?: number | null } }): HomeEquipment | undefined {
  const dumbbellsLb = profile.equipment.includes("dumbbells") ? (profile.trainingPrefs.dumbbellsLb ?? []) : [];
  const kettlebellLb = profile.equipment.includes("kettlebell") ? (profile.trainingPrefs.kettlebellLb ?? null) : null;
  return dumbbellsLb.length || kettlebellLb ? { dumbbellsLb, kettlebellLb } : undefined;
}

/** (Re)generate the remaining days of a week. Completed sessions and past days are kept. */
export async function regenerateWeek(ws: string, reason: string): Promise<PlannedRow[]> {
  const db = getDb();
  const profile = await getProfile();
  const st = await getProgramState();
  const safety = await getSafetyStatus();
  const t = await todayDate();
  const we = addDays(ws, 6);
  const deload = st.deloadNextWeek && ws > (st.lastDeloadWeek ?? "");
  const plan = generateWeekPlan({
    weekStart: ws,
    level: st.level,
    availability: {
      availableDays: profile.schedule.availableDays,
      restDay: profile.schedule.restDay,
      typicalMinutes: profile.schedule.typicalMinutes,
      busyDayMinutes: profile.schedule.busyDayMinutes,
    },
    constraints: safety.constraints,
    // A week set to busy (D-063): every session is fitted to the busy-day length (core/training/time-budget.ts).
    timeBudget: profile.schedule.busyWeekOf === ws ? { weekdayMinutes: profile.schedule.busyDayMinutes, weekendMinutes: profile.schedule.busyDayMinutes } : undefined,
    deload,
    safetyHold: safety.hold,
    dislikedWorkouts: profile.trainingPrefs.dislikedWorkouts,
    equipment: gearOf(profile),
    extras: profile.trainingPrefs.pelotonExtras ?? ALL_EXTRAS,
  });
  const keepFrom = ws < t ? t : ws;
  await db.delete(schema.plannedWorkouts).where(and(gte(schema.plannedWorkouts.date, keepFrom), lte(schema.plannedWorkouts.date, we), eq(schema.plannedWorkouts.status, "planned")));
  const kept = await db.select().from(schema.plannedWorkouts).where(and(gte(schema.plannedWorkouts.date, ws), lte(schema.plannedWorkouts.date, we)));
  const keptKeys = new Set(kept.map((k) => `${k.date}|${k.slot}`));
  const toInsert = plan.sessions.filter((s) => s.date >= keepFrom && !keptKeys.has(`${s.date}|${s.slot}`));
  const levelDef = getLevel(st.level);
  if (toInsert.length) {
    await db.insert(schema.plannedWorkouts).values(
      toInsert.map((s) => ({
        date: s.date,
        slot: s.slot,
        kind: s.kind,
        title: s.title,
        targetMinutes: s.targetMinutes,
        intensity: s.intensity,
        rpeTarget: s.rpeTarget,
        detail: s.detail as unknown as Record<string, unknown>,
        classSearch: (s.classSearch as unknown as Record<string, unknown>) ?? null,
        rationale: s.rationale,
        programWeek: st.programWeek,
        phase: levelDef.phase,
      })),
    );
  }
  if (deload) {
    await db.update(schema.programState).set({ lastDeloadWeek: ws, deloadNextWeek: false }).where(eq(schema.programState.id, 1));
  }
  await attachRecommendations(ws);
  const rows = await db.select().from(schema.plannedWorkouts).where(and(gte(schema.plannedWorkouts.date, ws), lte(schema.plannedWorkouts.date, we))).orderBy(asc(schema.plannedWorkouts.date), asc(schema.plannedWorkouts.slot));
  // The minutes the week actually holds: days already past when the plan was made aren't counted (D-067).
  const plannedMinutes = rows.filter((r) => r.status !== "skipped").reduce((a, r) => a + r.targetMinutes, 0);
  await logDecision({
    date: t,
    domain: "training",
    title: `${reason}: week of ${new Date(`${ws}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`,
    rationale: [`Level ${levelDef.level} (${levelDef.phaseName}): ${levelDef.focus}`, `About ${plannedMinutes} planned minutes${keepFrom > ws ? " for the rest of the week" : ""}.`, ...plan.notes],
    change: { weekStart: ws, level: st.level, plannedMinutes },
  });
  return rows;
}

/** Attach a verified class (if the catalog has one) to each planned session of the week. */
export async function attachRecommendations(ws: string) {
  const db = getDb();
  const rows = await db.select().from(schema.plannedWorkouts).where(and(gte(schema.plannedWorkouts.date, ws), lte(schema.plannedWorkouts.date, addDays(ws, 6)), eq(schema.plannedWorkouts.status, "planned")));
  const used = new Set<string>();
  for (const r of rows) {
    if (!r.classSearch) continue;
    const rec = await recommendForSearch(r.classSearch as unknown as ClassSearch, 5);
    const pick = [rec.primary, ...rec.alternatives].find((c) => c && !used.has(c.cls.id)) ?? null;
    if (pick) used.add(pick.cls.id);
    await db.update(schema.plannedWorkouts).set({ recommendedClassId: pick?.cls.id ?? null, updatedAt: new Date() }).where(eq(schema.plannedWorkouts.id, r.id));
  }
}

export async function getPlanForDate(date: string) {
  await ensureWeekPlan(date);
  return getDb().select().from(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.date, date)).orderBy(asc(schema.plannedWorkouts.slot));
}

export async function getWeek(date: string) {
  const rows = await ensureWeekPlan(date);
  return { weekStart: mondayOf(date), sessions: rows };
}

// ---------------------------------------------------------------------------
// Check-ins and readiness
// ---------------------------------------------------------------------------
export interface CheckinInput extends ReadinessInput {
  kind: "morning" | "evening" | "post_workout";
  date?: string;
  hunger?: number | null;
  rpe?: number | null;
  workoutId?: number | null;
}

export interface CheckinResult {
  readiness: Readiness | null;
  adjustments: string[];
  safetyMessage: string | null;
}

export async function restingHrContext(date: string) {
  const rows = await metricSeries("resting_hr", addDays(date, -30), date);
  const todayRow = rows.find((r) => r.date === date);
  const base = rows.filter((r) => r.date !== date);
  const baseline = base.length >= 7 ? base.reduce((a, r) => a + r.value, 0) / base.length : null;
  return { restingHr: todayRow?.value ?? null, restingHrBaseline: baseline };
}

export async function recordCheckin(input: CheckinInput): Promise<CheckinResult> {
  const db = getDb();
  const date = input.date ?? (await todayDate());
  const [row] = await db
    .insert(schema.checkins)
    .values({
      date,
      kind: input.kind,
      sleepHours: input.sleepHours ?? null,
      sleepQuality: input.sleepQuality ?? null,
      energy: input.energy ?? null,
      soreness: input.soreness ?? null,
      sorenessAreas: input.sorenessAreas ?? null,
      stress: input.stress ?? null,
      hunger: input.hunger ?? null,
      rpe: input.rpe ?? null,
      pain: input.pain ?? false,
      symptoms: input.symptoms ?? [],
      notes: input.notes ?? null,
      workoutId: input.workoutId ?? null,
    })
    .returning();

  if (input.kind === "post_workout" && input.workoutId && input.rpe) {
    await db.update(schema.workouts).set({ rpe: input.rpe }).where(eq(schema.workouts.id, input.workoutId));
  }

  // Safety first: symptoms from ANY check-in pause exercise.
  const codes = assessCodes(input.symptoms ?? []);
  const text = input.notes ? assessText(input.notes) : null;
  const safety = [codes, text].find((a) => a?.holdExercise) ?? null;
  if (safety) {
    if (input.kind === "morning") await db.update(schema.checkins).set({ readiness: "hold", readinessNote: safety.message }).where(eq(schema.checkins.id, row!.id));
    await setSymptomHold(date, safety.message, safety.matched);
    return { readiness: null, adjustments: ["Workouts paused"], safetyMessage: safety.message };
  }

  if (input.kind !== "morning") return { readiness: null, adjustments: [], safetyMessage: null };

  const hr = await restingHrContext(date);
  const readiness = assessReadiness({ ...input, restingHr: input.restingHr ?? hr.restingHr, restingHrBaseline: input.restingHrBaseline ?? hr.restingHrBaseline });
  // Stored so Today shows the call this check-in made, even after new heart rate data arrives.
  await db.update(schema.checkins).set({ readiness: readiness.status, readinessNote: readiness.message || null }).where(eq(schema.checkins.id, row!.id));
  const adjustments: string[] = [];
  const sessions = (await getPlanForDate(date)).filter((s) => s.status === "planned" && s.kind !== "rest");
  for (const s of sessions) {
    // A second check-in the same morning doesn't shorten an already-shortened session again;
    // only a red check-in (swap to recovery or rest) still applies.
    if ((s.detail as { adjustmentNote?: string } | null)?.adjustmentNote && readiness.status === "yellow") continue;
    const adj = applyReadiness(rowToSession(s), readiness);
    if (!adj.adjusted) continue;
    await db
      .update(schema.plannedWorkouts)
      .set({
        kind: adj.kind,
        title: adj.title,
        targetMinutes: adj.targetMinutes,
        intensity: adj.intensity,
        rpeTarget: adj.rpeTarget,
        detail: { ...(adj.detail as unknown as Record<string, unknown>), adjustmentNote: adj.adjustmentNote, originalTitle: s.title },
        classSearch: (adj.classSearch as unknown as Record<string, unknown>) ?? null,
        status: "planned",
        updatedAt: new Date(),
      })
      .where(eq(schema.plannedWorkouts.id, s.id));
    adjustments.push(adj.adjustmentNote ?? `${s.title} adjusted`);
  }
  if (adjustments.length) {
    await attachRecommendations(mondayOf(date));
    await logDecision({ date, domain: "training", title: `Today's workout adjusted (${readiness.status} readiness)`, rationale: [...readiness.reasons, ...adjustments], evidence: readiness.evidence });
  }
  return { readiness, adjustments, safetyMessage: readiness.safetyMessage ?? null };
}

export async function latestCheckin(date: string, kind: "morning" | "evening" | "post_workout") {
  const rows = await getDb().select().from(schema.checkins).where(and(eq(schema.checkins.date, date), eq(schema.checkins.kind, kind))).orderBy(desc(schema.checkins.createdAt)).limit(1);
  return rows[0] ?? null;
}

/** Deterministic safety hold triggered by a reported symptom. Only the user can lift it, after confirming. */
export async function setSymptomHold(date: string, message: string, matched: string[]) {
  const db = getDb();
  await getProgramState();
  await db.update(schema.programState).set({ safetyHold: true, safetyHoldReason: `symptom:${matched.join(",")}`, updatedAt: new Date() }).where(eq(schema.programState.id, 1));
  await db
    .update(schema.plannedWorkouts)
    .set({ kind: "rest", title: "Rest — workouts paused", targetMinutes: 0, intensity: "recovery", rpeTarget: "—", classSearch: null, recommendedClassId: null, rationale: message, updatedAt: new Date() })
    .where(and(gte(schema.plannedWorkouts.date, date), eq(schema.plannedWorkouts.status, "planned")));
  await logDecision({ date, domain: "safety", title: "Exercise paused: symptom reported", rationale: message, change: { matched } });
  await audit("safety.hold_set", { matched });
}

/** User confirms symptoms resolved and/or a clinician cleared them. */
export async function clearSymptomHold(confirmation: { symptomsResolved: boolean; sawClinicianOrNotNeeded: boolean }) {
  const st = await getProgramState();
  if (!st.safetyHold) return { cleared: true, message: "No hold active." };
  if (st.safetyHoldReason === "screening") return { cleared: false, message: "This pause comes from your health screening. Update your health information or confirm medical clearance in Settings → Health." };
  if (!confirmation.symptomsResolved || !confirmation.sawClinicianOrNotNeeded) {
    return { cleared: false, message: "Workouts stay paused until symptoms have resolved and, if they were concerning, a clinician has checked you." };
  }
  const t = await todayDate();
  await getDb().update(schema.programState).set({ safetyHold: false, safetyHoldReason: null, updatedAt: new Date() }).where(eq(schema.programState.id, 1));
  // Resume gently: one level easier.
  const back = Math.max(1, st.level - 1);
  if (back !== st.level) await setLevel(back, t, "Resuming one level easier after a safety pause");
  await logDecision({ date: t, domain: "safety", title: "Exercise resumed", rationale: ["You confirmed symptoms resolved and you were checked or it wasn't needed.", "Resuming one level easier for a week."], createdBy: "user" });
  await audit("safety.hold_cleared", {});
  await regenerateWeek(mondayOf(t), "Plan rebuilt after safety pause");
  return { cleared: true, message: "Welcome back. The plan restarts gently." };
}

async function setLevel(level: number, date: string, title: string) {
  const def = getLevel(level);
  const st = await getProgramState();
  const prevDef = getLevel(st.level);
  await getDb()
    .update(schema.programState)
    .set({
      level,
      phase: def.phase,
      levelStartedOn: date,
      phaseStartedOn: def.phase !== prevDef.phase ? date : st.phaseStartedOn,
      weeklyMinutesTarget: weeklyMinutes(def),
      updatedAt: new Date(),
    })
    .where(eq(schema.programState.id, 1));
  await logDecision({ date, domain: "program", title, rationale: `Level ${st.level} → ${level}`, change: { fromLevel: st.level, toLevel: level } });
}

// ---------------------------------------------------------------------------
// Workout completion, short options, skipping & rescheduling
// ---------------------------------------------------------------------------
const KIND_BY_DISCIPLINE: Record<string, string[]> = {
  cycling: ["ride"],
  strength: ["strength"],
  stretching: ["mobility"],
  yoga: ["mobility", "yoga"],
  walking: ["walk"],
  running: ["walk"],
  meditation: ["meditation"],
  cardio: ["ride", "walk"],
};

/** Link unmatched imported workouts to planned sessions on the same day. */
export async function matchWorkouts(): Promise<number> {
  const db = getDb();
  const profile = await getProfile();
  const rows = await db.select().from(schema.workouts).where(isNull(schema.workouts.plannedWorkoutId)).orderBy(asc(schema.workouts.startedAt));
  // Within a day, the longest workout claims the planned session first, so a 5-minute warm-up
  // stacked before a 30-minute ride doesn't "complete" the ride.
  const dayOf = (w: (typeof rows)[number]) => w.startedAt.toLocaleDateString("en-CA", { timeZone: profile.timezone });
  const unmatched = [...rows].sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || b.durationSec - a.durationSec);
  let n = 0;
  for (const w of unmatched) {
    const date = dayOf(w);
    const kinds = KIND_BY_DISCIPLINE[w.discipline] ?? [];
    const candidates = await db.select().from(schema.plannedWorkouts).where(and(eq(schema.plannedWorkouts.date, date), eq(schema.plannedWorkouts.status, "planned")));
    const match = candidates.find((c) => kinds.includes(c.kind));
    if (!match) continue;
    await db.update(schema.plannedWorkouts).set({ status: "completed", completedWorkoutId: w.id, updatedAt: new Date() }).where(eq(schema.plannedWorkouts.id, match.id));
    await db.update(schema.workouts).set({ plannedWorkoutId: match.id }).where(eq(schema.workouts.id, w.id));
    n++;
  }
  return n;
}

export async function logManualWorkout(input: { date?: string; plannedWorkoutId?: number | null; discipline: string; minutes: number; title?: string; rpe?: number | null; notes?: string | null; totalOutputKj?: number | null; avgHr?: number | null; distanceKm?: number | null }) {
  const db = getDb();
  const t = await todayDate();
  const date = input.date ?? t;
  // Logged today: it just finished, so it started about `minutes` ago. An earlier day keeps only the date.
  // (Kept on today's date, so a workout logged just after midnight still counts for today.)
  const began = new Date(Date.now() - Math.round(input.minutes * 60_000));
  const startedAt = date !== t ? new Date(`${date}T12:00:00Z`) : todayIn((await getProfile()).timezone, began) === t ? began : new Date();
  const [w] = await db
    .insert(schema.workouts)
    .values({
      source: "manual",
      externalId: null,
      startedAt,
      durationSec: Math.round(input.minutes * 60),
      discipline: input.discipline,
      title: input.title ?? null,
      rpe: input.rpe ?? null,
      notes: input.notes ?? null,
      totalOutputKj: input.totalOutputKj ?? null,
      avgHr: input.avgHr ?? null,
      distanceKm: input.distanceKm ?? null,
      plannedWorkoutId: input.plannedWorkoutId ?? null,
    })
    .returning();
  if (input.plannedWorkoutId) {
    await db.update(schema.plannedWorkouts).set({ status: "completed", completedWorkoutId: w!.id, updatedAt: new Date() }).where(eq(schema.plannedWorkouts.id, input.plannedWorkoutId));
  } else {
    await matchWorkouts();
  }
  return w!;
}

/** "I only have 15 minutes": swap a planned session for its closest short option. */
export async function swapToShort(plannedId: number, minutes: number) {
  const db = getDb();
  const [row] = await db.select().from(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.id, plannedId));
  if (!row) throw new Error("Planned workout not found");
  const detail = row.detail as unknown as SessionDetail;
  const options = detail.shortOptions ?? [];
  if (!options.length) return { row, option: null };
  const option = options.reduce((best, o) => (Math.abs(o.minutes - minutes) < Math.abs(best.minutes - minutes) && o.minutes <= Math.max(minutes, 10) ? o : best), options[0]!);
  const [updated] = await db
    .update(schema.plannedWorkouts)
    .set({
      title: option.title,
      targetMinutes: option.minutes,
      classSearch: (option.classSearch as unknown as Record<string, unknown>) ?? null,
      detail: { ...(row.detail as Record<string, unknown>), originalTitle: row.title, swappedShort: true, swapNote: option.description, routineKind: option.routineKind ?? detail.routineKind },
      status: "planned",
      updatedAt: new Date(),
    })
    .where(eq(schema.plannedWorkouts.id, plannedId))
    .returning();
  await attachRecommendations(mondayOf(row.date));
  await logDecision({ date: row.date, domain: "training", title: `Swapped to a ${option.minutes}-minute option`, rationale: [`Short on time: "${row.title}" became "${option.title}".`, "Something is always better than nothing — this still counts."], createdBy: "user" });
  return { row: updated!, option };
}

export async function skipPlanned(plannedId: number, reason?: string) {
  const db = getDb();
  const [row] = await db.update(schema.plannedWorkouts).set({ status: "skipped", rationale: reason ?? null, updatedAt: new Date() }).where(eq(schema.plannedWorkouts.id, plannedId)).returning();
  return row;
}

/** Reschedule this week's missed sessions without stacking or punishment. */
export async function rescheduleWeek(date?: string) {
  const db = getDb();
  const t = date ?? (await todayDate());
  const profile = await getProfile();
  const ws = mondayOf(t);
  const rows = await ensureWeekPlan(t);
  const missed = rows.filter((r) => r.date < t && r.status === "planned" && r.kind !== "rest");
  if (!missed.length) return { moves: [], dropped: [], message: "Nothing missed this week." };
  const result = rescheduleMissed(rows.filter((r) => r.status !== "skipped").map(rowToSession), missed.map(rowToSession), t, profile.schedule.restDay, Math.max(profile.schedule.typicalMinutes + 15, 45));
  for (const m of result.moves) {
    const src = missed.find((r) => r.date === m.from && r.title === m.title);
    if (!src) continue;
    const slot = rows.filter((r) => r.date === m.to).reduce((a, r) => Math.max(a, r.slot + 1), 0);
    await db.update(schema.plannedWorkouts).set({ status: "moved", updatedAt: new Date() }).where(eq(schema.plannedWorkouts.id, src.id));
    await db.insert(schema.plannedWorkouts).values({ ...src, id: undefined, date: m.to, slot, status: "planned", rationale: `Moved from ${m.from}`, createdBy: "reschedule", createdAt: undefined, updatedAt: undefined });
    // A rest placeholder on the target day is no longer needed.
    await db.delete(schema.plannedWorkouts).where(and(eq(schema.plannedWorkouts.date, m.to), eq(schema.plannedWorkouts.kind, "rest"), eq(schema.plannedWorkouts.status, "planned")));
  }
  for (const d of result.dropped) {
    const src = missed.find((r) => r.date === d.date && r.title === d.title);
    if (src) await db.update(schema.plannedWorkouts).set({ status: "skipped", rationale: "Let go — no make-up needed", updatedAt: new Date() }).where(eq(schema.plannedWorkouts.id, src.id));
  }
  await logDecision({ date: t, domain: "training", title: "Missed workouts rescheduled", rationale: result.message, change: { moves: result.moves, dropped: result.dropped } });
  await attachRecommendations(ws);
  return result;
}

// ---------------------------------------------------------------------------
// Weekly review → progression decision
// ---------------------------------------------------------------------------
export async function weekStats(ws: string): Promise<WeekStats> {
  const db = getDb();
  const we = addDays(ws, 6);
  const st = await getProgramState();
  const planned = await db.select().from(schema.plannedWorkouts).where(and(gte(schema.plannedWorkouts.date, ws), lte(schema.plannedWorkouts.date, we), ne(schema.plannedWorkouts.kind, "rest"), ne(schema.plannedWorkouts.status, "moved")));
  // Every workout done that week counts toward minutes (a warm-up, an extra walk), by local date.
  const tz = (await getProfile()).timezone;
  const done = (
    await db
      .select()
      .from(schema.workouts)
      .where(and(gte(schema.workouts.startedAt, new Date(`${addDays(ws, -1)}T00:00:00Z`)), lte(schema.workouts.startedAt, new Date(`${addDays(we, 2)}T00:00:00Z`))))
  ).filter((w) => {
    const d = w.startedAt.toLocaleDateString("en-CA", { timeZone: tz });
    return d >= ws && d <= we;
  });
  const checks = await db.select().from(schema.checkins).where(and(gte(schema.checkins.date, ws), lte(schema.checkins.date, we)));
  const rpes = [...done.map((w) => w.rpe), ...checks.filter((c) => c.kind === "post_workout").map((c) => c.rpe)].filter((x): x is number => x != null);
  const sore = checks.map((c) => c.soreness).filter((x): x is number => x != null);
  const sleep = checks.map((c) => c.sleepHours).filter((x): x is number => x != null);
  const redDays = new Set<string>();
  for (const c of checks.filter((c) => c.kind === "morning")) {
    const r = assessReadiness({ sleepHours: c.sleepHours, sleepQuality: c.sleepQuality, energy: c.energy, soreness: c.soreness, stress: c.stress, pain: c.pain, symptoms: c.symptoms, notes: c.notes });
    if (r.status === "red" || r.status === "hold") redDays.add(c.date);
  }
  const illness = checks.some((c) => (c.symptoms ?? []).includes("illness") || (c.notes ? assessText(c.notes).matched.includes("illness") : false));
  return {
    weekStart: ws,
    plannedSessions: planned.length,
    completedSessions: planned.filter((p) => p.status === "completed").length,
    plannedMinutes: planned.reduce((a, p) => a + p.targetMinutes, 0),
    completedMinutes: Math.round(done.reduce((a, w) => a + w.durationSec / 60, 0)),
    avgRpe: rpes.length ? rpes.reduce((a, b) => a + b, 0) / rpes.length : null,
    maxSoreness: sore.length ? Math.max(...sore) : null,
    painReports: checks.filter((c) => c.pain).length,
    redReadinessDays: redDays.size,
    avgSleepHours: sleep.length ? sleep.reduce((a, b) => a + b, 0) / sleep.length : null,
    safetyHold: st.safetyHold,
    illness,
  };
}

/**
 * Runs once per week (Sunday). Evaluates readiness to progress from real data and
 * records the decision with its rationale. Idempotent per week.
 */
export async function weeklyReview(ws: string) {
  const db = getDb();
  const st = await getProgramState();
  if (st.lastReviewedWeek && st.lastReviewedWeek >= ws) return null;
  const t = await todayDate();

  // Coming back after a break?
  const lastWorkout = (await db.select().from(schema.workouts).orderBy(desc(schema.workouts.startedAt)).limit(1))[0];
  const daysOff = lastWorkout ? daysBetween(todayIn((await getProfile()).timezone, lastWorkout.startedAt), t) : null;

  const recent = [];
  for (let i = 3; i >= 0; i--) recent.push(await weekStats(addDays(ws, -7 * i)));
  const realWeeks = recent.filter((w) => w.plannedSessions > 0);
  const weeksAtLevel = st.levelStartedOn ? Math.floor(daysBetween(st.levelStartedOn, addDays(ws, 7)) / 7) : 1;
  const weeksSinceDeload = st.lastDeloadWeek ? Math.floor(daysBetween(st.lastDeloadWeek, ws) / 7) : weeksAtLevel + (st.programWeek - 1);

  let decision = evaluateProgression({ level: st.level, weeksAtLevel, programWeek: st.programWeek, recentWeeks: realWeeks, weeksSinceDeload });
  if (daysOff !== null && daysOff >= 7 && decision.action !== "pause") {
    const back = returnFromBreak(st.level, daysOff);
    if (back.toLevel !== st.level) {
      decision = { ...decision, action: "step_back", toLevel: back.toLevel, title: "Welcome back", rationale: [back.message] };
    }
  }

  if (decision.toLevel !== st.level) await setLevel(decision.toLevel, t, decision.title);
  await db
    .update(schema.programState)
    .set({ programWeek: st.programWeek + 1, deloadNextWeek: decision.deloadNextWeek, lastReviewedWeek: ws, updatedAt: new Date() })
    .where(eq(schema.programState.id, 1));
  await logDecision({ date: t, domain: "program", title: decision.title, rationale: [...decision.rationale, ...(decision.overtrainingSignals.length ? [`Signals: ${decision.overtrainingSignals.join(" ")}`] : [])], change: { action: decision.action, fromLevel: decision.fromLevel, toLevel: decision.toLevel, deloadNextWeek: decision.deloadNextWeek }, evidence: decision.evidence });
  return { decision, stats: recent[recent.length - 1]! };
}

export async function recentWorkouts(days = 90) {
  const since = new Date(Date.now() - days * 86_400_000);
  return getDb().select().from(schema.workouts).where(gte(schema.workouts.startedAt, since)).orderBy(desc(schema.workouts.startedAt));
}

/**
 * Exercises in workouts already completed before a date, so a page can open
 * the how-to drawing for moves that are new to the user. Uses today's
 * equipment and level, which is close enough for "have you done this before".
 */
export async function learnedMoves(before: string): Promise<Set<string>> {
  const db = getDb();
  const done = await db
    .select()
    .from(schema.plannedWorkouts)
    .where(and(eq(schema.plannedWorkouts.status, "completed"), lte(schema.plannedWorkouts.date, addDays(before, -1)), gte(schema.plannedWorkouts.date, addDays(before, -120))));
  if (!done.length) return new Set();
  const [profile, st, safety, feedback] = await Promise.all([getProfile(), getProgramState(), getSafetyStatus(), feedbackBefore(before)]);
  const keys = new Set<string>();
  for (const p of done) {
    const r = routinesWith(p, gearOf(profile), st.level, safety.constraints.limitations, historyOf(feedback, p.date));
    for (const part of [r.warmup, r.main, r.cooldown]) for (const b of part?.blocks ?? []) keys.add(b.exerciseKey);
  }
  return keys;
}

// ---------------------------------------------------------------- how moves felt (D-046)

const FEELS: readonly Feel[] = ["easy", "right", "hard"];
type FeedbackRow = typeof schema.moveFeedback.$inferSelect;

/** Every answer from sessions before a date, oldest first. */
async function feedbackBefore(date: string): Promise<FeedbackRow[]> {
  return getDb().select().from(schema.moveFeedback).where(lte(schema.moveFeedback.date, addDays(date, -1))).orderBy(asc(schema.moveFeedback.date), asc(schema.moveFeedback.id));
}

/** A move's answers from sessions strictly before the date, oldest first. */
function historyOf(rows: FeedbackRow[], before: string): (exerciseKey: string) => Feel[] {
  return (key) => rows.filter((r) => r.date < before && r.exerciseKey === key && FEELS.includes(r.feel as Feel)).map((r) => r.feel as Feel);
}

function routinesWith(p: PlannedRow, equipment: HomeEquipment | null | undefined, level: number, limitations: string[], history: (exerciseKey: string) => Feel[]) {
  const d = p.detail as { routineKey?: string; routineKind?: "strength" | "mobility"; routineLevel?: number; routineVariant?: "A" | "B" };
  const r = routineForSession({ kind: p.kind as Parameters<typeof routineForSession>[0]["kind"], minutes: p.targetMinutes, routineKey: d.routineKey, routineKind: d.routineKind, routineLevel: d.routineLevel, routineVariant: d.routineVariant, equipment, planLevel: level, limitations });
  if (!r.main) return { ...r, feelNotes: {} as Record<string, string> };
  const f = withFeel(r.main, history, limitations);
  return { ...r, main: f.routine, feelNotes: f.notes };
}

/**
 * A planned session's warm-up, main routine and cool-down, with the user's
 * gear, sore joints and earlier "how did it feel" answers applied. Answers
 * given on the session's own day wait for the next session.
 */
export async function routinesForPlanned(p: PlannedRow) {
  const [profile, st, safety, feedback] = await Promise.all([getProfile(), getProgramState(), getSafetyStatus(), feedbackBefore(p.date)]);
  return routinesWith(p, gearOf(profile), st.level, safety.constraints.limitations, historyOf(feedback, p.date));
}

/** This session's answers, by exercise key. */
export async function feelsFor(plannedWorkoutId: number): Promise<Record<string, Feel>> {
  const rows = await getDb().select().from(schema.moveFeedback).where(eq(schema.moveFeedback.plannedWorkoutId, plannedWorkoutId));
  return Object.fromEntries(rows.filter((r) => FEELS.includes(r.feel as Feel)).map((r) => [r.exerciseKey, r.feel as Feel]));
}

export class FeelError extends Error {}

/** Record (or with null, take back) how a move felt. Only for a session on or before today. */
export async function setMoveFeel(plannedWorkoutId: number, exerciseKey: string, feel: Feel | null) {
  const db = getDb();
  const [row] = await db.select().from(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.id, plannedWorkoutId));
  if (!row) throw new FeelError("Workout not found");
  if (row.date > (await todayDate())) throw new FeelError("Answer this once you've done the workout.");
  const ex = getExercise(exerciseKey);
  if (!ex) throw new FeelError("Unknown move");
  if (!feel) {
    await db.delete(schema.moveFeedback).where(and(eq(schema.moveFeedback.plannedWorkoutId, plannedWorkoutId), eq(schema.moveFeedback.exerciseKey, exerciseKey)));
    return { ok: true, feel: null };
  }
  await db
    .insert(schema.moveFeedback)
    .values({ plannedWorkoutId, date: row.date, exerciseKey, feel })
    .onConflictDoUpdate({ target: [schema.moveFeedback.plannedWorkoutId, schema.moveFeedback.exerciseKey], set: { feel, updatedAt: new Date() } });
  // When this answer moves the next session's dose, say why in the decision log.
  const before = historyOf(await feedbackBefore(row.date), row.date)(exerciseKey);
  const step = stepsFrom([...before, feel]) - stepsFrom(before);
  if (step) {
    await logDecision({
      date: row.date,
      domain: "training",
      title: step > 0 ? `More ${ex.name.toLowerCase()} next time` : `Easier ${ex.name.toLowerCase()} next time`,
      rationale: step > 0 ? "You said it was too easy twice in a row, so the next session adds a little (2 reps or 10 seconds), or moves up to the harder version once you're at the top." : "You said it was too hard, so the next session takes a little off (2 reps or 10 seconds), or swaps to the easier version.",
      evidence: [...FEEL_EVIDENCE],
      createdBy: "engine",
    });
  }
  return { ok: true, feel };
}

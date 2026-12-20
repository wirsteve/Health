import { and, desc, eq, gte, isNull, lt, ne } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { addDays, weekStart as mondayOf } from "@/core/dates";
import { getProfile, today as todayDate, updateProfile } from "./profile";
import { getProgramState, regenerateWeek } from "./training";
import { logDecision } from "./decisions";
import { audit } from "./audit";

/** A weigh-in this recent can serve as the new starting weight; older ones say little about today. */
export const FRESH_START_WEIGHT_DAYS = 14;

/**
 * Start the program over from today (D-067). For someone who signed up and then didn't train, so the coach
 * stops counting an abandoned plan against him:
 * - back to level 1, week 1, starting today; no deload or review carried over; a busy week is cleared
 * - planned sessions that never happened are removed (before today) or rebuilt (from today), so they no longer
 *   count as misses in progress, patterns or the Sunday review
 * - the starting weight becomes the latest weigh-in of the last two weeks (or the next one he logs), so
 *   "lb down" milestones measure from now
 *
 * Nothing he measured is deleted: workouts he did, weigh-ins, sleep, steps, food and check-ins all stay.
 * Full deletion is a separate, explicit choice under Settings → Privacy.
 */
export async function startFresh() {
  const db = getDb();
  const t = await todayDate();
  const before = await getProgramState();
  const profile = await getProfile();

  const removed = await db
    .delete(schema.plannedWorkouts)
    .where(and(lt(schema.plannedWorkouts.date, t), ne(schema.plannedWorkouts.status, "completed"), isNull(schema.plannedWorkouts.completedWorkoutId)))
    .returning({ id: schema.plannedWorkouts.id });

  await db
    .update(schema.programState)
    .set({ level: 1, phase: 1, programWeek: 1, programStartedOn: t, phaseStartedOn: t, levelStartedOn: t, deloadNextWeek: false, lastDeloadWeek: null, lastReviewedWeek: null, updatedAt: new Date() })
    .where(eq(schema.programState.id, 1));

  const [latest] = await db
    .select()
    .from(schema.weightEntries)
    .where(gte(schema.weightEntries.date, addDays(t, -FRESH_START_WEIGHT_DAYS)))
    .orderBy(desc(schema.weightEntries.date))
    .limit(1);
  await updateProfile({ startWeightKg: latest?.weightKg ?? null, schedule: { ...profile.schedule, busyWeekOf: null } });

  await regenerateWeek(mondayOf(t), "Fresh start");
  await logDecision({
    date: t,
    domain: "program",
    title: "Fresh start",
    rationale: [
      `The program starts over today at level 1${before.level > 1 ? ` (it was at level ${before.level})` : ""}: short, easy sessions to build the habit.`,
      removed.length ? `${removed.length} earlier planned session${removed.length === 1 ? "" : "s"} that didn't happen ${removed.length === 1 ? "was" : "were"} cleared, so ${removed.length === 1 ? "it no longer counts" : "they no longer count"} as missed.` : "There were no earlier missed sessions to clear.",
      latest ? "Weight progress now counts from your most recent weigh-in." : "Weight progress will count from your next weigh-in.",
      "Workouts you did, weigh-ins, sleep, steps, food and check-ins are all kept.",
    ],
    change: { level: 1, startedOn: t, clearedPlanned: removed.length },
    createdBy: "user",
  });
  await audit("program.fresh_start", { clearedPlanned: removed.length, previousLevel: before.level });
  return { ok: true as const, startedOn: t, clearedPlanned: removed.length };
}

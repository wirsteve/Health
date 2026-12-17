/**
 * Getting back on track (D-063): the one-tap "what got in the way?" after a
 * planned workout didn't happen, a busy week that shrinks every session, and
 * a workout reminder at a time that fits the day.
 */
import { and, desc, eq, gte, lt, ne } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { addDays, todayIn, weekStart as mondayOf } from "@/core/dates";
import { obstacleReply, type ObstacleKey, type ObstacleReply } from "@/core/training/obstacles";
import { getCue } from "@/core/training/adherence";
import { getProfile, today as todayDate, updateProfile } from "./profile";
import { regenerateWeek } from "./training";
import { healthDays } from "./health-days";
import { HttpError } from "@/server/api";

export interface PendingMiss {
  plannedId: number;
  date: string;
  title: string;
}

/** The most recent planned workout from the last two days that didn't happen and hasn't been asked about. */
export async function pendingMiss(date?: string): Promise<PendingMiss | null> {
  const db = getDb();
  const t = date ?? (await todayDate());
  const tz = (await getProfile()).timezone;
  const rows = await db
    .select()
    .from(schema.plannedWorkouts)
    .where(and(gte(schema.plannedWorkouts.date, addDays(t, -2)), lt(schema.plannedWorkouts.date, t), eq(schema.plannedWorkouts.status, "planned"), ne(schema.plannedWorkouts.kind, "rest")))
    .orderBy(desc(schema.plannedWorkouts.date));
  if (!rows.length) return null;
  const answered = new Set((await db.select({ id: schema.obstacles.plannedWorkoutId }).from(schema.obstacles).where(gte(schema.obstacles.date, addDays(t, -2)))).map((r) => r.id));
  // A day with any recorded workout isn't a missed day, whatever the plan said.
  const since = new Date(Date.now() - 4 * 86_400_000);
  const workedOut = new Set((await db.select({ s: schema.workouts.startedAt }).from(schema.workouts).where(gte(schema.workouts.startedAt, since))).map((w) => todayIn(tz, w.s)));
  // Ask about the latest miss only: once that's answered, older ones aren't worth a second question.
  const miss = rows.find((r) => !workedOut.has(r.date));
  return miss && !answered.has(miss.id) ? { plannedId: miss.id, date: miss.date, title: miss.title } : null;
}

export async function recordObstacle(plannedId: number, reason: ObstacleKey): Promise<ObstacleReply> {
  const db = getDb();
  const t = await todayDate();
  const [p] = await db.select().from(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.id, plannedId));
  if (!p || p.date >= t) throw new HttpError(400, "That workout isn't one that's already passed.");
  await db.insert(schema.obstacles).values({ date: p.date, plannedWorkoutId: p.id, reason }).onConflictDoUpdate({ target: schema.obstacles.plannedWorkoutId, set: { reason } });
  return replyFor(reason);
}

export async function replyFor(reason: ObstacleKey): Promise<ObstacleReply> {
  const profile = await getProfile();
  const t = await todayDate();
  const next = (
    await getDb()
      .select()
      .from(schema.plannedWorkouts)
      .where(and(gte(schema.plannedWorkouts.date, t), eq(schema.plannedWorkouts.status, "planned"), ne(schema.plannedWorkouts.kind, "rest")))
      .orderBy(schema.plannedWorkouts.date)
      .limit(1)
  )[0];
  const shortest = (next?.detail as { shortOptions?: Array<{ minutes: number }> } | undefined)?.shortOptions?.map((o) => o.minutes).sort((a, b) => a - b)[0] ?? null;
  const sleeps = (await healthDays(8)).filter((d) => d.date < t).map((d) => d.sleepHours).filter((v): v is number => v != null);
  return obstacleReply(reason, {
    shortestMinutes: shortest,
    busyWeek: profile.schedule.busyWeekOf === mondayOf(t),
    hasCue: Boolean(profile.schedule.workoutCue),
    sleepAvg7: sleeps.length >= 4 ? sleeps.reduce((a, b) => a + b, 0) / sleeps.length : null,
  });
}

/** Turn this week's "busy" setting on or off, and rebuild the rest of the week to match. */
export async function setBusyWeek(on: boolean) {
  const profile = await getProfile();
  const ws = mondayOf(await todayDate());
  await updateProfile({ schedule: { ...profile.schedule, busyWeekOf: on ? ws : null } });
  await regenerateWeek(ws, on ? "Busy week: every session cut to your busy-day length" : "Back to your usual week");
  return { busyWeekOf: on ? ws : null, minutes: profile.schedule.busyDayMinutes };
}

/** Set (or clear) the moment the workout usually happens; the coach reminds at that time. */
export async function setWorkoutCue(key: string | null, time?: string) {
  const profile = await getProfile();
  if (key === null) {
    await updateProfile({ schedule: { ...profile.schedule, workoutCue: null } });
    return null;
  }
  const cue = getCue(key);
  if (!cue) throw new HttpError(400, "Unknown time of day.");
  const workoutCue = { key, time: time && /^([01]\d|2[0-3]):[0-5]\d$/.test(time) ? time : cue.defaultTime };
  await updateProfile({ schedule: { ...profile.schedule, workoutCue } });
  return workoutCue;
}

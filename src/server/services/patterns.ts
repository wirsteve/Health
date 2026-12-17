/**
 * Coaching memory (D-064): gathers 8 weeks of his own records for
 * core/coach/patterns.ts, and keeps which patterns he said were wrong.
 */
import { and, eq, gte, lt, ne } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { addDays, todayIn } from "@/core/dates";
import { learnPatterns, type Pattern } from "@/core/coach/patterns";
import { getExercise } from "@/core/training/exercises";
import { getProfile, today as todayDate } from "./profile";

const DISMISSED_KEY = "patterns:dismissed";
/** A pattern he said was wrong stays hidden this long, then may come back if the data still shows it. */
export const DISMISS_DAYS = 90;

async function dismissed(): Promise<Record<string, string>> {
  const [row] = await getDb().select().from(schema.appSettings).where(eq(schema.appSettings.key, DISMISSED_KEY));
  try {
    return row ? (JSON.parse(row.value) as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export async function patternsInput(date?: string) {
  const db = getDb();
  const profile = await getProfile();
  const tz = profile.timezone;
  const t = date ?? (await todayDate());
  const from = addDays(t, -56);
  const local = (d: Date) => {
    const day = todayIn(tz, d);
    const time = d.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false });
    return { day, time };
  };
  const ws = await db.select().from(schema.workouts).where(gte(schema.workouts.startedAt, new Date(Date.parse(`${from}T00:00:00Z`) - 86_400_000)));
  const workouts = ws
    .map((w) => ({ ...local(w.startedAt), w }))
    .filter((x) => x.day >= from && x.day <= t)
    // Manual logs from before D-065 were stored at noon UTC with no real time.
    .map(({ day, time, w }) => ({ date: day, time: w.source === "manual" && w.startedAt.toISOString().endsWith("T12:00:00.000Z") ? null : time, minutes: Math.round(w.durationSec / 60), discipline: w.discipline, source: w.source, instructor: w.instructor, rpe: w.rpe }));
  const minutesById = new Map(ws.map((w) => [w.id, Math.round(w.durationSec / 60)]));
  const minutesByDay = new Map<string, number>();
  for (const w of workouts) minutesByDay.set(w.date, (minutesByDay.get(w.date) ?? 0) + w.minutes);
  const planned = (
    await db
      .select()
      .from(schema.plannedWorkouts)
      .where(and(gte(schema.plannedWorkouts.date, from), lt(schema.plannedWorkouts.date, t), ne(schema.plannedWorkouts.kind, "rest"), ne(schema.plannedWorkouts.status, "moved")))
  ).map((p) => {
    // Done means marked done, or any workout that day (the daily plan counts those too).
    const done = p.status === "completed" || p.status === "swapped" || minutesByDay.has(p.date);
    const doneMinutes = p.completedWorkoutId ? (minutesById.get(p.completedWorkoutId) ?? null) : done ? (minutesByDay.get(p.date) ?? null) : null;
    return { date: p.date, targetMinutes: p.targetMinutes, done, doneMinutes };
  });
  const obstacles = (await db.select().from(schema.obstacles).where(gte(schema.obstacles.date, from))).map((o) => ({ date: o.date, reason: o.reason }));
  const moveFeel = (await db.select().from(schema.moveFeedback).where(gte(schema.moveFeedback.date, from))).map((f) => ({ name: getExercise(f.exerciseKey)?.name ?? f.exerciseKey, feel: f.feel }));
  return { today: t, workouts, planned, obstacles, moveFeel, cue: profile.schedule.workoutCue ?? null, typicalMinutes: profile.schedule.typicalMinutes };
}

/** What the coach has noticed, without the ones he dismissed in the last 90 days. */
export async function currentPatterns(date?: string): Promise<Pattern[]> {
  const input = await patternsInput(date);
  const hidden = await dismissed();
  return learnPatterns(input).filter((p) => !hidden[p.key] || addDays(hidden[p.key]!, DISMISS_DAYS) <= input.today);
}

export async function dismissPattern(key: string) {
  const t = await todayDate();
  const value = JSON.stringify({ ...(await dismissed()), [key.slice(0, 80)]: t });
  await getDb().insert(schema.appSettings).values({ key: DISMISSED_KEY, value }).onConflictDoUpdate({ target: schema.appSettings.key, set: { value } });
}

export async function restorePatterns() {
  await getDb().delete(schema.appSettings).where(eq(schema.appSettings.key, DISMISSED_KEY));
}

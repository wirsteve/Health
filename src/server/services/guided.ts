/**
 * Guided workouts (D-065): what was done last time for each move, and saving
 * a finished session (its sets, how each move felt, the workout itself) at once.
 */
import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { getExercise } from "@/core/training/exercises";
import { setsLine, type LoggedSet } from "@/core/training/guided";
import type { Feel } from "@/core/training/move-feel";
import { getSafetyStatus, today as todayDate } from "./profile";
import { logManualWorkout, setMoveFeel } from "./training";
import { HttpError } from "@/server/api";

/** For each move, the sets from the most recent earlier session that logged it ("8, 8, 7 reps"). */
export async function lastTimeFor(exerciseKeys: string[], before: string): Promise<Record<string, string>> {
  if (!exerciseKeys.length) return {};
  const rows = await getDb()
    .select()
    .from(schema.setLogs)
    .where(and(inArray(schema.setLogs.exerciseKey, exerciseKeys), lt(schema.setLogs.date, before)))
    .orderBy(desc(schema.setLogs.date), schema.setLogs.setIndex);
  const out: Record<string, string> = {};
  for (const key of new Set(rows.map((r) => r.exerciseKey))) {
    const latest = rows.find((r) => r.exerciseKey === key)!;
    const sets = rows.filter((r) => r.exerciseKey === key && r.plannedWorkoutId === latest.plannedWorkoutId);
    const line = setsLine(sets);
    if (line) out[key] = line;
  }
  return out;
}

export interface FinishInput {
  plannedId: number;
  minutes: number;
  rpe: number | null;
  sets: LoggedSet[];
  feels: Record<string, Feel>;
}

/** Save a finished guided workout: sets, move ratings, and the workout (which completes the planned session). */
export async function finishGuided(input: FinishInput) {
  const db = getDb();
  const [row] = await db.select().from(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.id, input.plannedId));
  if (!row) throw new HttpError(404, "Workout not found");
  if (row.date > (await todayDate())) throw new HttpError(400, "This workout is for a later day.");
  if ((await getSafetyStatus()).hold) throw new HttpError(409, "Workouts are paused for safety.");
  if (row.status === "completed") throw new HttpError(409, "This workout is already marked done.");
  const sets = input.sets.filter((s) => getExercise(s.exerciseKey));
  if (sets.length) {
    for (const s of sets) {
      await db
        .insert(schema.setLogs)
        .values({ plannedWorkoutId: row.id, date: row.date, exerciseKey: s.exerciseKey, setIndex: s.set, reps: s.reps, seconds: s.seconds, easier: s.easier })
        .onConflictDoUpdate({ target: [schema.setLogs.plannedWorkoutId, schema.setLogs.exerciseKey, schema.setLogs.setIndex], set: { reps: s.reps, seconds: s.seconds, easier: s.easier } });
    }
  }
  for (const [key, feel] of Object.entries(input.feels)) {
    if (getExercise(key)) await setMoveFeel(row.id, key, feel);
  }
  const discipline = row.kind === "strength" ? "strength" : row.kind === "yoga" ? "yoga" : row.kind === "mobility" ? "stretching" : "other";
  const workout = await logManualWorkout({ date: row.date, plannedWorkoutId: row.id, discipline, minutes: input.minutes, title: row.title, rpe: input.rpe, notes: `Guided: ${sets.length} sets logged` });
  return { workoutId: workout.id, sets: sets.length };
}

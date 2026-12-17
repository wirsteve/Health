import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setTestEnv, resetDb } from "./helpers";

setTestEnv();

beforeAll(async () => {
  await resetDb();
});
afterAll(async () => {
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

describe("guided workout (D-065)", () => {
  it("saves sets, move ratings and the workout at once, and shows them next time", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { today, updateProfile } = await import("@/server/services/profile");
    const { addDays } = await import("@/core/dates");
    const { finishGuided, lastTimeFor } = await import("@/server/services/guided");
    await updateProfile({ onboardingCompletedAt: new Date() });
    const db = getDb();
    const t = await today();
    const [p] = await db.insert(schema.plannedWorkouts).values({ date: t, kind: "strength", title: "Bodyweight strength A", targetMinutes: 15, intensity: "moderate", rpeTarget: "5–6" }).returning();
    const before = Date.now();
    const r = await finishGuided({
      plannedId: p!.id,
      minutes: 14,
      rpe: 6,
      sets: [
        { exerciseKey: "knee_pushup", set: 1, reps: 8, seconds: null, easier: false },
        { exerciseKey: "knee_pushup", set: 2, reps: 7, seconds: null, easier: false },
        { exerciseKey: "glute_bridge", set: 1, reps: 12, seconds: null, easier: false },
      ],
      feels: { knee_pushup: "right", glute_bridge: "easy" },
    });
    expect(r.sets).toBe(3);
    const [w] = await db.select().from(schema.workouts).where(eq(schema.workouts.id, r.workoutId));
    expect(w).toMatchObject({ source: "manual", discipline: "strength", rpe: 6, durationSec: 14 * 60, plannedWorkoutId: p!.id });
    // Logged today, so its start time is real: about 14 minutes ago, not a placeholder.
    expect(Math.abs(w!.startedAt.getTime() - (before - 14 * 60_000))).toBeLessThan(60_000);
    const [after] = await db.select().from(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.id, p!.id));
    expect(after!.status).toBe("completed");
    expect((await db.select().from(schema.moveFeedback).where(eq(schema.moveFeedback.plannedWorkoutId, p!.id))).map((f) => f.feel).sort()).toEqual(["easy", "right"]);

    // Next session: what was done last time, per move.
    expect(await lastTimeFor(["knee_pushup", "glute_bridge", "dead_bug"], addDays(t, 1))).toEqual({ knee_pushup: "8, 7 reps", glute_bridge: "12 reps" });
    expect(await lastTimeFor(["knee_pushup"], t)).toEqual({});

    // Saving twice, or a later day's session, is refused.
    await expect(finishGuided({ plannedId: p!.id, minutes: 5, rpe: null, sets: [], feels: {} })).rejects.toThrow(/already marked done/);
    const [later] = await db.insert(schema.plannedWorkouts).values({ date: addDays(t, 2), kind: "strength", title: "Later", targetMinutes: 15, intensity: "moderate", rpeTarget: "5" }).returning();
    await expect(finishGuided({ plannedId: later!.id, minutes: 5, rpe: null, sets: [], feels: {} })).rejects.toThrow(/later day/);
  });
});

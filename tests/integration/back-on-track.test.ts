import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, gte } from "drizzle-orm";
import { setTestEnv, resetDb } from "./helpers";

setTestEnv();

beforeAll(async () => {
  await resetDb();
});
afterAll(async () => {
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

async function localAt(date: string, hm: string) {
  const { getProfile } = await import("@/server/services/profile");
  const tz = (await getProfile()).timezone;
  const local = new Date(`${date}T${hm}:00`);
  const offset = new Date(local.toLocaleString("en-US", { timeZone: tz })).getTime() - local.getTime();
  return new Date(local.getTime() - offset);
}

describe("getting back on track (D-063)", () => {
  it("asks about yesterday's missed workout once, and not when something was done", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { today, updateProfile } = await import("@/server/services/profile");
    const { addDays } = await import("@/core/dates");
    const { pendingMiss, recordObstacle } = await import("@/server/services/back-on-track");
    await updateProfile({ onboardingCompletedAt: new Date() });
    const db = getDb();
    const t = await today();
    const y = addDays(t, -1);
    const [p] = await db.insert(schema.plannedWorkouts).values({ date: y, kind: "ride", title: "Easy ride", targetMinutes: 20, intensity: "easy", rpeTarget: "3" }).returning();
    expect(await pendingMiss(t)).toMatchObject({ plannedId: p!.id, date: y, title: "Easy ride" });

    const reply = await recordObstacle(p!.id, "no_time");
    expect(reply.action).toBe("busy_week");
    expect(await pendingMiss(t)).toBeNull();
    // Answering again replaces the reason rather than adding a row.
    await recordObstacle(p!.id, "family");
    const rows = await db.select().from(schema.obstacles).where(eq(schema.obstacles.plannedWorkoutId, p!.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.reason).toBe("family");

    // A different planned day with a recorded workout isn't a miss.
    const d2 = addDays(t, -2);
    await db.insert(schema.plannedWorkouts).values({ date: d2, kind: "strength", title: "Strength basics", targetMinutes: 15, intensity: "easy", rpeTarget: "4" });
    await db.insert(schema.workouts).values({ source: "manual", externalId: "m-1", startedAt: await localAt(d2, "18:00"), durationSec: 900, discipline: "walking" });
    expect(await pendingMiss(t)).toBeNull();
  });

  it("won't take a reason for a workout that hasn't happened yet", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { today } = await import("@/server/services/profile");
    const { recordObstacle } = await import("@/server/services/back-on-track");
    const [p] = await getDb().insert(schema.plannedWorkouts).values({ date: await today(), kind: "ride", title: "Ride", targetMinutes: 20, intensity: "easy", rpeTarget: "3" }).returning();
    await expect(recordObstacle(p!.id, "tired")).rejects.toThrow(/already passed/);
  });

  it("a busy week cuts the rest of this week to the busy-day length, and ending it restores the plan", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { today, getProfile } = await import("@/server/services/profile");
    const { regenerateWeek } = await import("@/server/services/training");
    const { setBusyWeek } = await import("@/server/services/back-on-track");
    const { weekStart } = await import("@/core/dates");
    const t = await today();
    const ws = weekStart(t);
    await regenerateWeek(ws, "test");
    const busy = (await getProfile()).schedule.busyDayMinutes;
    const r = await setBusyWeek(true);
    expect(r.busyWeekOf).toBe(ws);
    expect((await getProfile()).schedule.busyWeekOf).toBe(ws);
    const rest = await getDb().select().from(schema.plannedWorkouts).where(and(gte(schema.plannedWorkouts.date, t), eq(schema.plannedWorkouts.status, "planned")));
    for (const s of rest.filter((s) => s.kind !== "rest" && s.date <= addDaysLocal(ws, 6))) expect(s.targetMinutes).toBeLessThanOrEqual(Math.max(busy, 10));
    await setBusyWeek(false);
    expect((await getProfile()).schedule.busyWeekOf).toBeNull();
  });

  it("the workout reminder goes out once, inside its window, only while the workout is still to do", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { today } = await import("@/server/services/profile");
    const { setWorkoutCue } = await import("@/server/services/back-on-track");
    const { dueBriefings } = await import("@/server/services/briefings");
    const { regenerateWeek } = await import("@/server/services/training");
    const { weekStart } = await import("@/core/dates");
    const db = getDb();
    const t = await today();
    await db.delete(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.date, t));
    await regenerateWeek(weekStart(t), "test");
    await db.delete(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.date, t));
    await db.insert(schema.plannedWorkouts).values({ date: t, kind: "ride", title: "Easy ride", targetMinutes: 20, intensity: "easy", rpeTarget: "3" });
    expect(await setWorkoutCue("after_work", "17:30")).toEqual({ key: "after_work", time: "17:30" });
    await dueBriefings(await localAt(t, "17:00"));
    const reminders = () => db.select().from(schema.notifications).where(eq(schema.notifications.kind, "reminder"));
    expect(await reminders()).toHaveLength(0);
    await Promise.all([dueBriefings(await localAt(t, "17:45")), dueBriefings(await localAt(t, "17:50"))]);
    const sent = await reminders();
    expect(sent).toHaveLength(1);
    expect(sent[0]!.title).toMatch(/^Time for/);
    await dueBriefings(await localAt(t, "18:30"));
    expect(await reminders()).toHaveLength(1);
    expect(await setWorkoutCue(null)).toBeNull();
  });
});

function addDaysLocal(d: string, n: number) {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
}

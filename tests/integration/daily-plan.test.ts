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

describe("daily plan from stored data", () => {
  it("works on an empty account and says what it doesn't know", async () => {
    const { todaysPlan } = await import("@/server/services/daily-plan");
    const p = await todaysPlan();
    expect(["train", "rest"]).toContain(p.mode);
    const missing = p.missing.map((m) => m.text).join(" ");
    expect(missing).toContain("Apple Health isn't sending yet");
    expect(missing).toContain("No check-in yet");
    expect(missing).toContain("No weigh-in");
    expect(p.checklist[0]).toMatchObject({ key: "checkin", done: false, href: "#checkin" });
  });

  it("uses reconciled steps, yesterday's Apple Health workout and this morning's check-in", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { today, getProfile } = await import("@/server/services/profile");
    const { recordCheckin } = await import("@/server/services/training");
    const { addWeight } = await import("@/server/services/nutrition");
    const { dailyPlanInput, todaysPlan } = await import("@/server/services/daily-plan");
    const { addDays } = await import("@/core/dates");
    const db = getDb();
    const t = await today();
    const tz = (await getProfile()).timezone;

    const rows = [];
    for (let i = 1; i <= 7; i++) {
      rows.push({ date: addDays(t, -i), kind: "steps", value: 5000, source: "apple_health" });
      // A legacy row for the same day must not double the count.
      rows.push({ date: addDays(t, -i), kind: "steps", value: 4000, source: "ingest" });
      rows.push({ date: addDays(t, -i), kind: "sleep_hours", value: 7, source: "apple_health" });
    }
    rows.push({ date: t, kind: "sleep_hours", value: 5.5, source: "apple_health" });
    await db.insert(schema.healthMetrics).values(rows);

    // Yesterday at noon, local time.
    const noon = new Date(`${addDays(t, -1)}T12:00:00`);
    const offset = new Date(noon.toLocaleString("en-US", { timeZone: tz })).getTime() - noon.getTime();
    await db.insert(schema.workouts).values({ source: "apple_health", startedAt: new Date(noon.getTime() - offset), durationSec: 1800, discipline: "cycling", title: "Outdoor ride", rpe: 6 });
    await addWeight({ weightKg: 95 });

    const input = await dailyPlanInput();
    expect(input.movement).toMatchObject({ avgSteps7: 5000, daysWithSteps: 7 });
    expect(input.recent.daysSinceLastWorkout).toBe(1);
    expect(input.weight.weighedToday).toBe(true);

    let p = await todaysPlan();
    expect(p.changes.join(" ")).toContain("Yesterday: Outdoor ride, 30 min (from Apple Health).");
    expect(p.changes.join(" ")).toContain("You slept 5.5 h, 1.5 h less than your recent average.");
    expect(p.checklist.find((c) => c.key === "steps")?.label).toContain("6,000 steps");
    expect(p.checklist.find((c) => c.key === "weigh")?.done).toBe(true);

    await recordCheckin({ kind: "morning", sleepHours: 4, sleepQuality: 1, energy: 1, soreness: 8, stress: 5 });
    p = await todaysPlan();
    expect(p.checklist.find((c) => c.key === "checkin")?.done).toBe(true);
    if (p.sessionId) expect(["recover", "easier"]).toContain(p.mode);
    expect(p.missing.map((m) => m.text).join(" ")).not.toContain("No check-in yet");
    // The readiness the check-in applied is stored with it, so the plan reads the same answer later.
    const [row] = await db.select().from(schema.checkins).where(eq(schema.checkins.date, t));
    expect(row?.readiness).toBe("red");
    expect(row?.readinessNote).toBeTruthy();
    expect((await dailyPlanInput()).checkin).toMatchObject({ readiness: "red", note: row?.readinessNote });
  });

  it("a short warm-up before a ride doesn't complete the ride; the ride does", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { today, getProfile } = await import("@/server/services/profile");
    const { matchWorkouts } = await import("@/server/services/training");
    const db = getDb();
    const t = await today();
    const tz = (await getProfile()).timezone;
    await db.delete(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.date, t));
    const [planned] = await db.insert(schema.plannedWorkouts).values({ date: t, kind: "ride", title: "Easy ride", targetMinutes: 30, intensity: "easy", rpeTarget: "3–4" }).returning();
    // 7:00 and 7:06 local time.
    const at = (hm: string) => {
      const local = new Date(`${t}T${hm}:00`);
      const offset = new Date(local.toLocaleString("en-US", { timeZone: tz })).getTime() - local.getTime();
      return new Date(local.getTime() - offset);
    };
    const [, ride] = await db.insert(schema.workouts).values([
      { source: "peloton", startedAt: at("07:00"), durationSec: 300, discipline: "cycling", title: "5 min warm up ride" },
      { source: "peloton", startedAt: at("07:06"), durationSec: 1800, discipline: "cycling", title: "30 min low impact ride" },
    ]).returning();
    await matchWorkouts();
    const [after] = await db.select().from(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.id, planned!.id));
    expect(after).toMatchObject({ status: "completed", completedWorkoutId: ride!.id });
  });
});

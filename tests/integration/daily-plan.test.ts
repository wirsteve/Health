import { afterAll, beforeAll, describe, expect, it } from "vitest";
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
  });
});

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

async function localAt(date: string, hm: string) {
  const { getProfile } = await import("@/server/services/profile");
  const tz = (await getProfile()).timezone;
  const local = new Date(`${date}T${hm}:00`);
  const offset = new Date(local.toLocaleString("en-US", { timeZone: tz })).getTime() - local.getTime();
  return new Date(local.getTime() - offset);
}

describe("coaching memory from stored records (D-064)", () => {
  it("reads workout times in his time zone, counts a workout that day as done, and can be told it's wrong", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { today, updateProfile } = await import("@/server/services/profile");
    const { addDays } = await import("@/core/dates");
    const { patternsInput, currentPatterns, dismissPattern, restorePatterns } = await import("@/server/services/patterns");
    await updateProfile({ onboardingCompletedAt: new Date() });
    const db = getDb();
    const t = await today();
    for (let n = 1; n <= 6; n++) {
      const d = addDays(t, -2 * n);
      await db.insert(schema.workouts).values({ source: "apple_health", externalId: `p-${n}`, startedAt: await localAt(d, n === 6 ? "07:00" : "17:40"), durationSec: 15 * 60, discipline: "cycling" });
      await db.insert(schema.plannedWorkouts).values({ date: d, kind: "ride", title: "Easy ride", targetMinutes: 30, intensity: "easy", rpeTarget: "3" });
    }
    const input = await patternsInput(t);
    expect(input.workouts.filter((w) => w.time === "17:40")).toHaveLength(5);
    expect(input.planned.every((p) => p.done && p.doneMinutes === 15)).toBe(true);

    const keys = (await currentPatterns(t)).map((p) => p.key);
    expect(keys).toEqual(expect.arrayContaining(["time", "length"]));
    await dismissPattern("time");
    expect((await currentPatterns(t)).map((p) => p.key)).not.toContain("time");
    await restorePatterns();
    expect((await currentPatterns(t)).map((p) => p.key)).toContain("time");
  });
});

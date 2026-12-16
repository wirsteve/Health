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

describe("reconciled health data", () => {
  it("a partial re-send can't shrink a total; every screen sees the same reconciled day", async () => {
    const { ingestJson } = await import("@/server/services/health-import");
    const { healthDays, metricSeries } = await import("@/server/services/health-days");
    const { healthFoodTotals } = await import("@/server/services/nutrition");
    const { getDb, schema } = await import("@/db/client");
    const { today } = await import("@/server/services/profile");
    const { addDays } = await import("@/core/dates");
    const t = await today();
    const y = addDays(t, -1);
    const hae = (steps: number, rhr: number) => ({
      data: { metrics: [
        { name: "step_count", units: "count", data: [{ date: `${y} 00:00:00 -0600`, qty: steps }] },
        { name: "resting_heart_rate", units: "count/min", data: [{ date: `${y} 00:00:00 -0600`, qty: rhr }] },
      ] },
    });

    await ingestJson(hae(9000, 60), t, "Default");
    await ingestJson(hae(700, 57), t, "Since Last Sync"); // a send covering one hour
    let day = (await healthDays(3)).find((d) => d.date === y)!;
    expect(day.steps).toBe(9000);
    expect(day.restingHeartRate).toBe(57);

    // A dated range sends yesterday whole, so a corrected (lower) total replaces it; today still only rises.
    const today2 = (steps: number) => ({ data: { metrics: [{ name: "step_count", units: "count", data: [{ date: `${t} 00:00:00 -0600`, qty: steps }] }] } });
    await ingestJson(hae(8800, 57), t, "Previous 7 Days");
    await ingestJson(today2(3000), t, "Default");
    await ingestJson(today2(1200), t, "Default");
    let days = await healthDays(3);
    expect(days.find((d) => d.date === y)!.steps).toBe(8800);
    expect(days.find((d) => d.date === t)!.steps).toBe(3000);
    await ingestJson(hae(500, 57), t, "Since Last Sync");
    days = await healthDays(3);
    expect(days.find((d) => d.date === y)!.steps).toBe(8800);

    // An older path wrote a higher resting heart rate and a doubled step count for the same day.
    await getDb().insert(schema.healthMetrics).values([
      { date: y, kind: "resting_hr", value: 72, source: "ingest" },
      { date: y, kind: "steps", value: 18000, source: "ingest" },
      { date: y, kind: "diet_kcal", value: 0, source: "apple_health" },
    ]);
    day = (await healthDays(3)).find((d) => d.date === y)!;
    expect(day.restingHeartRate).toBe(57);
    expect((await metricSeries("resting_hr", y, y))[0]).toMatchObject({ value: 57, source: "apple_health" });
    // An empty food day is no data, not a 0-calorie day.
    expect(await healthFoodTotals(y)).toBeNull();

    // The data check warns about the setting that sends days in pieces.
    const { dataQuality } = await import("@/server/services/data-quality");
    const { createHealthKey } = await import("@/server/services/health-link");
    await createHealthKey();
    expect((await dataQuality()).settingWarning).toMatch(/Since Last Sync/);
  });
});

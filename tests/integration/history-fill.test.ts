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

/** A year of Health Auto Export metrics grouped by day, fictional values, as Manual Upload sends it. */
function yearPayload(today: string, days: number) {
  const date = (i: number) => {
    const d = new Date(`${today}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - i);
    return `${d.toISOString().slice(0, 10)} 00:00:00 -0600`;
  };
  const series = (name: string, units: string, v: (i: number) => number) => ({ name, units, data: Array.from({ length: days }, (_, i) => ({ date: date(i), qty: v(i) })) });
  return {
    data: {
      metrics: [
        series("step_count", "count", (i) => 5000 + (i % 7) * 300),
        series("resting_heart_rate", "count/min", () => 64),
        series("heart_rate_variability", "ms", () => 38),
        series("active_energy", "kcal", () => 420),
        series("basal_energy_burned", "kcal", () => 1900),
        series("apple_exercise_time", "min", () => 22),
        series("walking_running_distance", "km", () => 3.4),
        series("weight_body_mass", "lb", () => 200),
        { name: "sleep_analysis", units: "hr", data: Array.from({ length: days }, (_, i) => ({ date: date(i), totalSleep: 7, deep: 1, rem: 1.5 })) },
      ],
    },
  };
}

describe("history fill through Health Auto Export", () => {
  it("stores a year in one send, quickly, and stops asking", async () => {
    const { ingestJson } = await import("@/server/services/health-import");
    const { appleHistory } = await import("@/server/services/data-quality");
    const { today } = await import("@/server/services/profile");
    const { getDb, schema } = await import("@/db/client");
    const t = await today();

    await ingestJson(yearPayload(t, 2), t);
    expect((await appleHistory(true, t)).status).toBe("thin");

    const started = Date.now();
    await ingestJson(yearPayload(t, 365), t);
    expect(Date.now() - started).toBeLessThan(15_000);
    const h = await appleHistory(true, t);
    expect(h.status).toBe("ok");
    expect(h.daysWith).toBeGreaterThanOrEqual(360);
    const weights = await getDb().select().from(schema.weightEntries);
    expect(weights.length).toBeGreaterThanOrEqual(360);

    // Sending again changes values in place, without duplicates.
    const before = (await getDb().select().from(schema.healthMetrics)).length;
    await ingestJson(yearPayload(t, 365), t);
    expect((await getDb().select().from(schema.healthMetrics)).length).toBe(before);
  });

  it("stops asking after a fill even when there was little to send", async () => {
    await resetDb();
    const { ingestJson } = await import("@/server/services/health-import");
    const { appleHistory } = await import("@/server/services/data-quality");
    const { today } = await import("@/server/services/profile");
    const t = await today();
    await ingestJson(yearPayload(t, 10), t);
    expect((await appleHistory(true, t)).status).toBe("ok");
  });
});

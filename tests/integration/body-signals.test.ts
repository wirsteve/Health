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

describe("body signals from stored Apple Health numbers", () => {
  it("learns a baseline from the last 30 days and flags today's numbers against it", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { todaysBodySignals } = await import("@/server/services/health-days");
    const { today } = await import("@/server/services/profile");
    const { addDays } = await import("@/core/dates");
    const db = getDb();
    const t = await today();

    expect((await todaysBodySignals()).status).toBe("none");

    const rows = [];
    for (let i = 1; i <= 20; i++) {
      const date = addDays(t, -i);
      rows.push({ date, kind: "hrv_sdnn", value: 40 + (i % 2 ? 4 : -4), source: "ingest" });
      rows.push({ date, kind: "resting_hr", value: 60 + (i % 2 ? 1 : -1), source: "ingest" });
      rows.push({ date, kind: "sleep_hours", value: 7.2, source: "ingest" });
    }
    // Two sources for one day: the larger value is used, as on Progress.
    rows.push({ date: t, kind: "resting_hr", value: 58, source: "ingest" }, { date: t, kind: "resting_hr", value: 68, source: "apple_health" });
    rows.push({ date: t, kind: "sleep_hours", value: 5.2, source: "ingest" });
    await db.insert(schema.healthMetrics).values(rows);

    const s = await todaysBodySignals();
    expect(s.daysOfData).toBe(20);
    expect(s.items.find((i) => i.key === "rhr")).toMatchObject({ value: 68, flag: "high" });
    expect(s.items.find((i) => i.key === "sleep")).toMatchObject({ value: 5.2, flag: "short" });
    expect(s.status).toBe("low");
  });
});

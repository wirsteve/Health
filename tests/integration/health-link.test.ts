import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setTestEnv, resetDb } from "./helpers";

setTestEnv();

beforeAll(async () => {
  delete process.env.HEALTH_INGEST_TOKEN;
  await resetDb();
});
afterAll(async () => {
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

describe("Apple Health sync key (hosted)", () => {
  it("makes a key that works once, stores only its hash, receives a Shortcut's numbers and turns off", async () => {
    const link = await import("@/server/services/health-link");
    const { ingestJson } = await import("@/server/services/health-import");
    const { getDb, schema } = await import("@/db/client");
    const { eq } = await import("drizzle-orm");

    expect((await link.healthLinkStatus()).configured).toBe(false);
    expect(await link.healthKeyMatches("anything")).toBe(false);

    const key = await link.createHealthKey();
    expect(key).toMatch(/^ah_[\w-]{20,}$/);
    const [row] = await getDb().select().from(schema.appSettings).where(eq(schema.appSettings.key, "health_ingest_token_sha256"));
    expect(row!.value).not.toContain(key);
    expect(row!.value).toMatch(/^[0-9a-f]{64}$/);
    expect(await link.healthKeyMatches(key)).toBe(true);
    expect(await link.healthKeyMatches(key + "x")).toBe(false);
    expect(await link.healthKeyMatches("")).toBe(false);

    const status0 = await link.healthLinkStatus();
    expect(status0).toMatchObject({ configured: true, lastReceivedAt: null });

    await ingestJson({ steps: "8,412", weight: "201.4 lb", resting_hr: "61 count/min", sleep: 27000, calories: "1,850 kcal", protein: "96 g" }, "2026-12-15");
    const { healthFoodTotals } = await import("@/server/services/nutrition");
    expect(await healthFoodTotals("2026-12-15")).toMatchObject({ kcal: 1850, proteinG: 96, carbsG: null });
    expect(await healthFoodTotals("2026-12-14")).toBeNull();
    const metrics = await getDb().select().from(schema.healthMetrics).where(eq(schema.healthMetrics.date, "2026-12-15"));
    expect(Object.fromEntries(metrics.map((m) => [m.kind, m.value]))).toMatchObject({ steps: 8412, resting_hr: 61, sleep_hours: 7.5 });
    const weights = await getDb().select().from(schema.weightEntries).where(eq(schema.weightEntries.date, "2026-12-15"));
    expect(weights[0]!.weightKg).toBeCloseTo(91.35, 1);

    const status1 = await link.healthLinkStatus();
    expect(status1.lastReceivedAt).not.toBeNull();
    expect(status1.lastKinds.sort()).toEqual(["diet_kcal", "diet_protein_g", "resting_hr", "sleep_hours", "steps", "weight"]);

    const second = await link.createHealthKey();
    expect(await link.healthKeyMatches(key)).toBe(false);
    expect(await link.healthKeyMatches(second)).toBe(true);

    await link.revokeHealthKey();
    expect(await link.healthKeyMatches(second)).toBe(false);
    expect((await link.healthLinkStatus()).configured).toBe(false);
  });

  it("still accepts HEALTH_INGEST_TOKEN from the server's settings", async () => {
    const link = await import("@/server/services/health-link");
    process.env.HEALTH_INGEST_TOKEN = "server-side-token-for-tests";
    try {
      expect(await link.healthKeyMatches("server-side-token-for-tests")).toBe(true);
      expect((await link.healthLinkStatus()).fromServerSetting).toBe(true);
    } finally {
      delete process.env.HEALTH_INGEST_TOKEN;
    }
  });
});

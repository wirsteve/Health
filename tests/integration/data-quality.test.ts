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

describe("data check", () => {
  it("reports each stream from stored data and the sources that disagree", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { dataQuality } = await import("@/server/services/data-quality");
    const { today } = await import("@/server/services/profile");
    const { addDays } = await import("@/core/dates");
    const db = getDb();
    const t = await today();

    const empty = await dataQuality();
    expect(empty.sync.status).toBe("off");
    expect(empty.streams.every((s) => s.status === "missing")).toBe(true);

    const rows = [];
    for (let i = 1; i <= 14; i++) rows.push({ date: addDays(t, -i), kind: "steps", value: 6000, source: "ingest" });
    rows.push({ date: addDays(t, -1), kind: "steps", value: 9500, source: "apple_health" });
    rows.push({ date: addDays(t, -5), kind: "sleep_hours", value: 7, source: "ingest" });
    await db.insert(schema.healthMetrics).values(rows);
    await db.insert(schema.weightEntries).values([
      { date: addDays(t, -2), weightKg: 98, source: "manual" },
      { date: addDays(t, -2), weightKg: 96.4, source: "apple_health" },
    ]);

    const q = await dataQuality();
    const by = (k: string) => q.streams.find((s) => s.key === k)!;
    expect(by("steps")).toMatchObject({ status: "ok", daysWith: 14 });
    expect(by("sleep")).toMatchObject({ status: "stale" });
    expect(by("weight")).toMatchObject({ status: "gaps", daysWith: 1 });
    expect(by("hrv").status).toBe("missing");
    expect(q.conflicts.map((c) => c.kind).sort()).toEqual(["steps", "weight_kg"]);
    expect(q.conflicts.find((c) => c.kind === "steps")!.used).toBe("apple_health");
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { setTestEnv, resetDb } from "./helpers";
import type { LabResult } from "@/integrations/fhir-labs";

setTestEnv();

const lab = (over: Partial<LabResult> = {}): LabResult => ({
  date: "2026-03-04",
  name: "Fictional test",
  loinc: "0000-0",
  value: 5.2,
  valueText: null,
  unit: "mmol/L",
  low: 3.5,
  high: 5.0,
  rangeText: null,
  flag: "high",
  source: "Fictional Lab",
  ...over,
});

beforeAll(async () => {
  await resetDb();
});
afterAll(async () => {
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

describe("lab results", () => {
  it("stores encrypted, skips duplicates, exports and deletes", async () => {
    const { storeLabs, listLabs, labCount, deleteLabs } = await import("@/server/services/labs");
    const { getDb, schema } = await import("@/db/client");
    const { exportAll } = await import("@/server/services/privacy");

    expect(await storeLabs([lab(), lab({ date: "2025-01-01", value: 4.1, flag: null })])).toEqual({ added: 2 });
    expect(await storeLabs([lab(), lab({ name: "Another test", loinc: null })])).toEqual({ added: 1 });
    expect(await labCount()).toBe(3);

    const raw = await getDb().select().from(schema.labResults);
    for (const r of raw) {
      expect(r.payloadEnc).not.toContain("Fictional");
      expect(r.dedupeKey).not.toContain("Fictional");
    }
    const listed = await listLabs();
    expect(listed[0]).toMatchObject({ date: "2026-03-04" });
    expect(listed.at(-1)).toMatchObject({ date: "2025-01-01", value: 4.1 });

    const dump = await exportAll();
    expect(dump.labResults).toHaveLength(3);

    expect(await deleteLabs()).toBe(3);
    expect(await labCount()).toBe(0);
  });

  it("survives key rotation, and duplicates are still caught under the new key", async () => {
    await resetDb();
    const KEY_A = randomBytes(32).toString("base64");
    const KEY_B = randomBytes(32).toString("base64");
    const before = process.env.APP_ENCRYPTION_KEY;
    process.env.APP_ENCRYPTION_KEY = KEY_A;
    try {
      const { storeLabs, listLabs } = await import("@/server/services/labs");
      const { rotateEncryptionKey } = await import("@/server/services/key-rotation");
      await storeLabs([lab()]);
      expect((await rotateEncryptionKey(KEY_A, KEY_B)).rotated).toBeGreaterThanOrEqual(1);
      process.env.APP_ENCRYPTION_KEY = KEY_B;
      expect(await listLabs()).toEqual([lab()]);
      expect(await storeLabs([lab()])).toEqual({ added: 0 });
    } finally {
      process.env.APP_ENCRYPTION_KEY = before;
    }
  });
});

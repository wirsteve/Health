import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { setTestEnv, resetDb } from "./helpers";

setTestEnv();
const KEY_A = randomBytes(32).toString("base64");
const KEY_B = randomBytes(32).toString("base64");
const KEY_C = randomBytes(32).toString("base64");

async function seed() {
  process.env.APP_ENCRYPTION_KEY = KEY_A;
  const { savePrivateHealth, EMPTY_PRIVATE_HEALTH } = await import("@/server/services/profile");
  const { upsertIntegration } = await import("@/server/services/integrations");
  await savePrivateHealth({ ...EMPTY_PRIVATE_HEALTH, medications: "fictional-med 10 mg" });
  await upsertIntegration("peloton", { credentials: { sessionId: "fictional-session" } });
}

async function readBack() {
  const { getPrivateHealth } = await import("@/server/services/profile");
  const { getCredentials } = await import("@/server/services/integrations");
  return { meds: (await getPrivateHealth())?.data.medications, creds: await getCredentials<{ sessionId: string }>("peloton") };
}

beforeAll(async () => {
  process.env.APP_ENCRYPTION_KEY = KEY_A;
  await resetDb();
});
afterAll(async () => {
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

describe("encryption key rotation", () => {
  it("re-encrypts health details and credentials so only the new key reads them", async () => {
    await seed();
    const { rotateEncryptionKey } = await import("@/server/services/key-rotation");
    const dry = await rotateEncryptionKey(KEY_A, KEY_B, { dryRun: true });
    expect(dry).toEqual({ rotated: 2, alreadyNew: 0, dryRun: true });
    expect(await readBack()).toEqual({ meds: "fictional-med 10 mg", creds: { sessionId: "fictional-session" } });

    expect(await rotateEncryptionKey(KEY_A, KEY_B)).toEqual({ rotated: 2, alreadyNew: 0, dryRun: false });
    await expect(readBack()).rejects.toThrow();
    process.env.APP_ENCRYPTION_KEY = KEY_B;
    expect(await readBack()).toEqual({ meds: "fictional-med 10 mg", creds: { sessionId: "fictional-session" } });

    // A second run is harmless.
    expect(await rotateEncryptionKey(KEY_A, KEY_B)).toEqual({ rotated: 0, alreadyNew: 2, dryRun: false });
  });

  it("changes nothing when a field matches neither key", async () => {
    await resetDb();
    await seed();
    const { getDb, schema } = await import("@/db/client");
    const { encrypt, parseKey } = await import("@/server/crypto");
    await getDb().update(schema.integrations).set({ credentialsEnc: encrypt("{}", parseKey(KEY_C)) }).where(eq(schema.integrations.id, "peloton"));
    const before = await getDb().select().from(schema.privateHealth);
    const { rotateEncryptionKey } = await import("@/server/services/key-rotation");
    await expect(rotateEncryptionKey(KEY_A, KEY_B)).rejects.toThrow(/peloton connection can't be decrypted/);
    const after = await getDb().select().from(schema.privateHealth);
    expect(after[0]!.payloadEnc).toBe(before[0]!.payloadEnc);
  });

  it("refuses bad or identical keys", async () => {
    const { rotateEncryptionKey } = await import("@/server/services/key-rotation");
    await expect(rotateEncryptionKey(KEY_A, KEY_A)).rejects.toThrow(/same/);
    await expect(rotateEncryptionKey(KEY_A, "too-short")).rejects.toThrow(/32 bytes/);
    await expect(rotateEncryptionKey(undefined, KEY_B)).rejects.toThrow(/not set/);
  });
});

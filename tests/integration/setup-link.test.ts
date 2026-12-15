import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setTestEnv, resetDb } from "./helpers";

setTestEnv();
const CODE = "test-setup-code-0123456789";

beforeAll(async () => {
  delete process.env.APP_PASSPHRASE_HASH;
  process.env.SETUP_CODE = CODE;
  await resetDb();
});
afterAll(async () => {
  delete process.env.SETUP_CODE;
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

describe("one-time setup link", () => {
  it("lets the code holder choose the passphrase once, then only sign-in works", async () => {
    const p = await import("@/server/services/passphrase");
    const { verifyPassphrase } = await import("@/server/crypto");
    expect(await p.needsSetup()).toBe(true);
    expect(await p.storedPassphraseHash()).toBeNull();
    expect(await p.claimPassphrase("wrong-code-0123456789xxxxx", "a long enough phrase")).toBe("bad_code");
    expect(await p.claimPassphrase(CODE, "short")).toBe("too_short");
    expect(await p.claimPassphrase(CODE, "the bike is in the basement")).toBe("ok");
    expect(await p.needsSetup()).toBe(false);
    const hash = await p.storedPassphraseHash();
    expect(hash).not.toContain("basement");
    expect(verifyPassphrase("the bike is in the basement", hash!)).toBe(true);
    expect(await p.claimPassphrase(CODE, "someone else tries later")).toBe("taken");
    expect(verifyPassphrase("someone else tries later", (await p.storedPassphraseHash())!)).toBe(false);
  });

  it("an APP_PASSPHRASE_HASH variable wins and turns setup off", async () => {
    const p = await import("@/server/services/passphrase");
    const { hashPassphrase } = await import("@/server/crypto");
    process.env.APP_PASSPHRASE_HASH = hashPassphrase("from the environment");
    try {
      expect(await p.needsSetup()).toBe(false);
      expect(await p.storedPassphraseHash()).toBe(process.env.APP_PASSPHRASE_HASH);
    } finally {
      delete process.env.APP_PASSPHRASE_HASH;
    }
  });
});

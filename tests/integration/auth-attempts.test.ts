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

describe("sign-in attempts counted in the database", () => {
  it("blocks an address after 8 failures and everyone after 30, then forgets after 15 minutes", async () => {
    const { authBlocked, recordAuthFailure, AUTH_WINDOW_MS } = await import("@/server/services/auth-attempts");
    const { getDb, schema } = await import("@/db/client");
    expect(await authBlocked("login", "203.0.113.7")).toBeNull();
    for (let i = 0; i < 8; i++) await recordAuthFailure("login", "203.0.113.7");
    expect(await authBlocked("login", "203.0.113.7")).toBe(15);
    expect(await authBlocked("login", "198.51.100.2")).toBeNull();
    // The address is stored only as a keyed hash.
    const rows = await getDb().select().from(schema.auditLog);
    expect(JSON.stringify(rows)).not.toContain("203.0.113.7");
    for (let i = 0; i < 22; i++) await recordAuthFailure("login", `198.51.100.${i + 10}`);
    expect(await authBlocked("login", "192.0.2.1")).toBe(15);
    expect(await authBlocked("login", "192.0.2.1", Date.now() + AUTH_WINDOW_MS + 1000)).toBeNull();
    // Setup failures are counted separately.
    expect(await authBlocked("setup", "203.0.113.7")).toBeNull();
  });
});

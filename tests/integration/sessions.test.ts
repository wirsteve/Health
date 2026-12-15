import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { setTestEnv, resetDb } from "./helpers";

setTestEnv();
process.env.SESSION_SECRET ??= randomBytes(32).toString("base64");

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";

beforeAll(async () => {
  await resetDb();
});
afterAll(async () => {
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

describe("sign-in sessions", () => {
  it("a token is valid only while its session row is active", async () => {
    const s = await import("@/server/services/sessions");
    const a = await s.startSession(IPHONE);
    expect(await s.activeSessionId(a.token)).toBe(a.id);
    expect(await s.endSession(a.id)).toBe(true);
    expect(await s.activeSessionId(a.token)).toBeNull();
    expect(await s.endSession(a.id)).toBe(false);
  });

  it("refuses tokens that are tampered, unknown or have no session id", async () => {
    const s = await import("@/server/services/sessions");
    const { createSessionToken } = await import("@/server/session");
    const { SignJWT } = await import("jose");
    const a = await s.startSession(MAC);
    // Change one character in the middle of the signature (always a real change).
    const sig = a.token.lastIndexOf(".") + 5;
    const tampered = a.token.slice(0, sig) + (a.token[sig] === "A" ? "B" : "A") + a.token.slice(sig + 1);
    expect(await s.activeSessionId(tampered)).toBeNull();
    expect(await s.activeSessionId(await createSessionToken("never-created"))).toBeNull();
    const legacy = await new SignJWT({ sub: "owner" }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("1h").sign(new TextEncoder().encode(process.env.SESSION_SECRET));
    expect(await s.activeSessionId(legacy)).toBeNull();
    expect(await s.activeSessionId(undefined)).toBeNull();
  });

  it("an expired session is refused even with a valid signature", async () => {
    const s = await import("@/server/services/sessions");
    const { getDb, schema } = await import("@/db/client");
    const a = await s.startSession(MAC);
    await getDb().update(schema.sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(schema.sessions.id, a.id));
    expect(await s.activeSessionId(a.token)).toBeNull();
  });

  it("lists active devices and signs out all but the current one", async () => {
    const s = await import("@/server/services/sessions");
    await resetDb();
    const phone = await s.startSession(IPHONE);
    const laptop = await s.startSession(MAC);
    const list = await s.listSessions(phone.id);
    expect(list.map((x) => x.device).sort()).toEqual(["Chrome on Mac", "Safari on iPhone"]);
    expect(list.find((x) => x.current)?.id).toBe(phone.id);
    expect(JSON.stringify(list)).not.toMatch(/Mozilla|AppleWebKit/);
    expect(await s.endOtherSessions(phone.id)).toBe(1);
    expect(await s.activeSessionId(laptop.token)).toBeNull();
    expect(await s.activeSessionId(phone.token)).toBe(phone.id);
  });

  it("prunes sessions that ended more than 30 days ago", async () => {
    const s = await import("@/server/services/sessions");
    const { getDb, schema } = await import("@/db/client");
    await resetDb();
    const old = await s.startSession(MAC);
    await getDb().update(schema.sessions).set({ revokedAt: new Date(Date.now() - 31 * 86_400_000) }).where(eq(schema.sessions.id, old.id));
    await s.startSession(IPHONE); // starting a session prunes
    const rows = await getDb().select({ id: schema.sessions.id }).from(schema.sessions);
    expect(rows.map((r) => r.id)).not.toContain(old.id);
    expect(rows).toHaveLength(1);
  });
});

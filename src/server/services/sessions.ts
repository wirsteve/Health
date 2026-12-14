import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, lt, ne, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { createSessionToken, verifySessionToken, SESSION_MAX_AGE_SEC } from "@/server/session";
import { deviceLabel } from "@/lib/device";

const TOUCH_EVERY_MS = 5 * 60 * 1000;
const KEEP_ENDED_DAYS = 30;

/** Creates a session row and returns the signed cookie token for it. */
export async function startSession(userAgent: string | null): Promise<{ id: string; token: string }> {
  const db = getDb();
  const id = randomBytes(18).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_MAX_AGE_SEC * 1000);
  await db.insert(schema.sessions).values({ id, device: deviceLabel(userAgent), expiresAt });
  await pruneSessions();
  return { id, token: await createSessionToken(id) };
}

/** The id of the active session a cookie token belongs to, or null if it is invalid, expired or signed out. */
export async function activeSessionId(token: string | undefined): Promise<string | null> {
  const id = await verifySessionToken(token);
  if (!id) return null;
  const db = getDb();
  const [row] = await db
    .select({ lastSeenAt: schema.sessions.lastSeenAt })
    .from(schema.sessions)
    .where(and(eq(schema.sessions.id, id), isNull(schema.sessions.revokedAt), gt(schema.sessions.expiresAt, new Date())));
  if (!row) return null;
  if (Date.now() - row.lastSeenAt.getTime() > TOUCH_EVERY_MS) {
    await db.update(schema.sessions).set({ lastSeenAt: new Date() }).where(eq(schema.sessions.id, id));
  }
  return id;
}

export async function endSession(id: string): Promise<boolean> {
  const db = getDb();
  const r = await db
    .update(schema.sessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.sessions.id, id), isNull(schema.sessions.revokedAt)))
    .returning({ id: schema.sessions.id });
  return r.length > 0;
}

/** Signs out every session except `keepId`. Returns how many were ended. */
export async function endOtherSessions(keepId: string | null): Promise<number> {
  const db = getDb();
  const where = keepId ? and(isNull(schema.sessions.revokedAt), ne(schema.sessions.id, keepId)) : isNull(schema.sessions.revokedAt);
  const r = await db.update(schema.sessions).set({ revokedAt: new Date() }).where(where).returning({ id: schema.sessions.id });
  return r.length;
}

export interface SessionInfo {
  id: string;
  device: string;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

/** Active sessions, most recently used first. */
export async function listSessions(currentId: string | null): Promise<SessionInfo[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(schema.sessions)
    .where(and(isNull(schema.sessions.revokedAt), gt(schema.sessions.expiresAt, new Date())))
    .orderBy(desc(schema.sessions.lastSeenAt));
  return rows.map((r) => ({ id: r.id, device: r.device, createdAt: r.createdAt.toISOString(), lastSeenAt: r.lastSeenAt.toISOString(), current: r.id === currentId }));
}

/** Drops rows that ended (expired or signed out) more than 30 days ago. */
export async function pruneSessions(): Promise<void> {
  const cutoff = new Date(Date.now() - KEEP_ENDED_DAYS * 86_400_000);
  await getDb()
    .delete(schema.sessions)
    .where(or(lt(schema.sessions.expiresAt, cutoff), lt(schema.sessions.revokedAt, cutoff)) ?? sql`false`);
}

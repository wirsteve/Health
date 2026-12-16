import { and, count, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { keyedHash } from "@/server/crypto";
import { audit } from "./audit";

/**
 * Failed sign-in and setup attempts are counted in the database, so the limit holds
 * across every server instance (Vercel runs several, and each restarts often). The IP
 * is stored only as a keyed hash, enough to count attempts from one address.
 */
export const AUTH_WINDOW_MS = 15 * 60 * 1000;
export const AUTH_LIMITS = { login: { perIp: 8, overall: 30 }, setup: { perIp: 5, overall: 20 } } as const;
type Kind = keyof typeof AUTH_LIMITS;

const action = (kind: Kind) => `auth.${kind}_failed`;
const ipKey = (ip: string) => keyedHash(`ip:${ip}`).slice(0, 32);

/** Null when another attempt is allowed, otherwise the minutes to wait. */
export async function authBlocked(kind: Kind, ip: string, now = Date.now()): Promise<number | null> {
  const since = new Date(now - AUTH_WINDOW_MS);
  const db = getDb();
  const where = and(eq(schema.auditLog.action, action(kind)), gte(schema.auditLog.createdAt, since));
  const [all] = await db.select({ n: count() }).from(schema.auditLog).where(where);
  const [mine] = await db
    .select({ n: count() })
    .from(schema.auditLog)
    .where(and(where, sql`${schema.auditLog.detail}->>'ip' = ${ipKey(ip)}`));
  const limits = AUTH_LIMITS[kind];
  if ((all?.n ?? 0) >= limits.overall || (mine?.n ?? 0) >= limits.perIp) return Math.ceil(AUTH_WINDOW_MS / 60_000);
  return null;
}

export async function recordAuthFailure(kind: Kind, ip: string): Promise<void> {
  await audit(action(kind), { ip: ipKey(ip) });
}

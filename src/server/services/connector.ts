import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, lt, or } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { CODE_TTL_SEC, REFRESH_TTL_DAYS, pkceMatches, sha256Hex } from "@/server/oauth";
import { audit } from "./audit";
import { getIntegration, upsertIntegration } from "./integrations";

/**
 * Sign-ins for the Claude connector. Off until the owner presses Allow on the
 * consent page; turning it off in Settings revokes every sign-in at once.
 */

const token = (prefix: string) => `${prefix}_${randomBytes(32).toString("base64url")}`;
const DAY = 86_400_000;

export async function connectorEnabled(): Promise<boolean> {
  return (await getIntegration("claude"))?.enabled ?? false;
}

/** The owner pressed Allow: remember the request and return a one-time code for the app. */
export async function createAuthorizationCode(input: { clientId: string; clientName: string; redirectUri: string; codeChallenge: string }): Promise<string> {
  const code = token("ac");
  const now = Date.now();
  await getDb()
    .insert(schema.connectorGrants)
    .values({
      id: randomBytes(12).toString("base64url"),
      clientId: input.clientId,
      clientName: input.clientName.slice(0, 80),
      redirectUri: input.redirectUri,
      codeHash: sha256Hex(code),
      codeChallenge: input.codeChallenge,
      codeExpiresAt: new Date(now + CODE_TTL_SEC * 1000),
      expiresAt: new Date(now + CODE_TTL_SEC * 1000),
    });
  await upsertIntegration("claude", { enabled: true, status: "connected", lastError: null });
  await audit("connector.allowed", { client: input.clientName.slice(0, 80) });
  return code;
}

export class GrantError extends Error {
  constructor(public readonly code: "invalid_grant" | "invalid_request" | "access_denied", message: string) {
    super(message);
  }
}

/** Swap a one-time code for a refresh token. The code works once, for the app and address it was made for. */
export async function exchangeCode(input: { code: string; codeVerifier: string; redirectUri: string; clientId: string }): Promise<{ grantId: string; refreshToken: string }> {
  if (!(await connectorEnabled())) throw new GrantError("access_denied", "The Claude connector is turned off in Settings.");
  const db = getDb();
  // Take the code in one statement, so two requests with the same code can't both succeed.
  const [g] = await db
    .update(schema.connectorGrants)
    .set({ codeHash: null })
    .where(and(eq(schema.connectorGrants.codeHash, sha256Hex(input.code)), isNull(schema.connectorGrants.revokedAt)))
    .returning();
  if (!g || !g.codeExpiresAt || g.codeExpiresAt.getTime() < Date.now()) throw new GrantError("invalid_grant", "The sign-in code is unknown, used or expired.");
  if (g.redirectUri !== input.redirectUri || g.clientId !== input.clientId || !g.codeChallenge || !pkceMatches(input.codeVerifier, g.codeChallenge)) {
    await db.update(schema.connectorGrants).set({ revokedAt: new Date() }).where(eq(schema.connectorGrants.id, g.id));
    throw new GrantError("invalid_grant", "The sign-in code doesn't match this request.");
  }
  const refreshToken = token("rt");
  await db
    .update(schema.connectorGrants)
    .set({ refreshHash: sha256Hex(refreshToken), codeChallenge: null, codeExpiresAt: null, expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * DAY), lastUsedAt: new Date() })
    .where(eq(schema.connectorGrants.id, g.id));
  return { grantId: g.id, refreshToken };
}

/** New refresh token for an old one (the old one stops working). */
export async function rotateRefreshToken(input: { refreshToken: string; clientId: string }): Promise<{ grantId: string; refreshToken: string }> {
  if (!(await connectorEnabled())) throw new GrantError("access_denied", "The Claude connector is turned off in Settings.");
  const next = token("rt");
  const [g] = await getDb()
    .update(schema.connectorGrants)
    .set({ refreshHash: sha256Hex(next), expiresAt: new Date(Date.now() + REFRESH_TTL_DAYS * DAY), lastUsedAt: new Date() })
    .where(
      and(
        eq(schema.connectorGrants.refreshHash, sha256Hex(input.refreshToken)),
        eq(schema.connectorGrants.clientId, input.clientId),
        isNull(schema.connectorGrants.revokedAt),
        gt(schema.connectorGrants.expiresAt, new Date()),
      ),
    )
    .returning({ id: schema.connectorGrants.id });
  if (!g) throw new GrantError("invalid_grant", "The refresh token is unknown, expired or revoked.");
  return { grantId: g.id, refreshToken: next };
}

/** True while the sign-in an access token names is still allowed. Notes when it was last used. */
export async function grantActive(grantId: string): Promise<boolean> {
  if (!(await connectorEnabled())) return false;
  const db = getDb();
  const [g] = await db
    .select({ id: schema.connectorGrants.id, lastUsedAt: schema.connectorGrants.lastUsedAt })
    .from(schema.connectorGrants)
    .where(and(eq(schema.connectorGrants.id, grantId), isNull(schema.connectorGrants.revokedAt), isNull(schema.connectorGrants.codeHash), gt(schema.connectorGrants.expiresAt, new Date())));
  if (!g) return false;
  if (!g.lastUsedAt || Date.now() - g.lastUsedAt.getTime() > 5 * 60_000) {
    await db.update(schema.connectorGrants).set({ lastUsedAt: new Date() }).where(eq(schema.connectorGrants.id, grantId));
  }
  return true;
}

/** RFC 7009: forget a refresh token. Unknown tokens are not an error. */
export async function revokeByToken(refreshToken: string): Promise<void> {
  await getDb().update(schema.connectorGrants).set({ revokedAt: new Date() }).where(eq(schema.connectorGrants.refreshHash, sha256Hex(refreshToken)));
}

export interface ConnectedApp {
  id: string;
  name: string;
  connectedAt: Date;
  lastUsedAt: Date | null;
}

export async function listConnectedApps(): Promise<ConnectedApp[]> {
  const rows = await getDb()
    .select()
    .from(schema.connectorGrants)
    .where(and(isNull(schema.connectorGrants.revokedAt), isNull(schema.connectorGrants.codeHash), gt(schema.connectorGrants.expiresAt, new Date())))
    .orderBy(desc(schema.connectorGrants.createdAt));
  return rows.map((r) => ({ id: r.id, name: r.clientName || "Claude", connectedAt: r.createdAt, lastUsedAt: r.lastUsedAt }));
}

export async function revokeGrant(id: string): Promise<boolean> {
  const r = await getDb().update(schema.connectorGrants).set({ revokedAt: new Date() }).where(and(eq(schema.connectorGrants.id, id), isNull(schema.connectorGrants.revokedAt))).returning({ id: schema.connectorGrants.id });
  if (r.length) await audit("connector.revoked", {});
  return r.length > 0;
}

/** Turn the connector off: every sign-in ends and new ones need Allow again. */
export async function turnOffConnector(): Promise<void> {
  await getDb().update(schema.connectorGrants).set({ revokedAt: new Date() }).where(isNull(schema.connectorGrants.revokedAt));
  await upsertIntegration("claude", { enabled: false, status: "disconnected" });
  await audit("connector.turned_off", {});
}

/** Housekeeping for the nightly job: drop rows that can never be used again. */
export async function pruneGrants(): Promise<number> {
  const old = new Date(Date.now() - 30 * DAY);
  const r = await getDb()
    .delete(schema.connectorGrants)
    .where(or(lt(schema.connectorGrants.expiresAt, old), lt(schema.connectorGrants.revokedAt, old)))
    .returning({ id: schema.connectorGrants.id });
  return r.length;
}

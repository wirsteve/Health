import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { audit } from "./audit";
import { getIntegration, upsertIntegration } from "./integrations";

/**
 * The key the iPhone Shortcut sends with Apple Health data. Created from
 * Settings and shown once; only its SHA-256 is stored. HEALTH_INGEST_TOKEN on
 * the server still works alongside it.
 */
const KEY = "health_ingest_token_sha256";
const sha = (s: string) => createHash("sha256").update(s).digest();

async function storedHash(): Promise<string | null> {
  const [row] = await getDb().select().from(schema.appSettings).where(eq(schema.appSettings.key, KEY));
  return row?.value ?? null;
}

/** Make a new key, replacing any earlier one (the old Shortcut stops working). Returns it once. */
export async function createHealthKey(): Promise<string> {
  const token = `ah_${randomBytes(24).toString("base64url")}`;
  const value = sha(token).toString("hex");
  await getDb().insert(schema.appSettings).values({ key: KEY, value }).onConflictDoUpdate({ target: schema.appSettings.key, set: { value, updatedAt: new Date() } });
  await upsertIntegration("apple_health", { enabled: true, permissions: { ingest: true } });
  await audit("health.key_created", {});
  return token;
}

/** Turn the Shortcut sync off: the key stops working. */
export async function revokeHealthKey(): Promise<void> {
  await getDb().delete(schema.appSettings).where(eq(schema.appSettings.key, KEY));
  await upsertIntegration("apple_health", { status: "disconnected" });
  await audit("health.key_revoked", {});
}

/** True when the token matches the key made in Settings or HEALTH_INGEST_TOKEN. */
export async function healthKeyMatches(token: string): Promise<boolean> {
  if (!token) return false;
  const env = process.env.HEALTH_INGEST_TOKEN;
  // A key set in the environment must be as long as the other secrets (CRON_SECRET, SETUP_CODE).
  if (env && env.length >= 16) {
    const a = sha(token);
    if (timingSafeEqual(a, sha(env))) return true;
  }
  const stored = await storedHash();
  if (!stored) return false;
  return timingSafeEqual(sha(token), Buffer.from(stored, "hex"));
}

export interface HealthLinkStatus {
  /** A key exists (made in Settings, or set on the server). */
  configured: boolean;
  fromServerSetting: boolean;
  lastReceivedAt: string | null;
  lastKinds: string[];
  /** Health Auto Export's Date Range on the last send, when it says. */
  lastPeriod: string | null;
}

export async function healthLinkStatus(): Promise<HealthLinkStatus> {
  const [stored, row] = await Promise.all([storedHash(), getIntegration("apple_health")]);
  const last = (row?.meta as { lastIngest?: { kinds?: string[]; period?: string | null } } | undefined)?.lastIngest;
  return {
    configured: Boolean(stored || process.env.HEALTH_INGEST_TOKEN),
    fromServerSetting: Boolean(process.env.HEALTH_INGEST_TOKEN),
    lastReceivedAt: row?.lastSyncAt ? row.lastSyncAt.toISOString() : null,
    lastKinds: last?.kinds ?? [],
    lastPeriod: last?.period ?? null,
  };
}

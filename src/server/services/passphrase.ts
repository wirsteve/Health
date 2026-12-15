import { timingSafeEqual } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { hashPassphrase } from "@/server/crypto";

const KEY = "passphrase_hash";
/** Shortest passphrase the setup page accepts. */
export const MIN_PASSPHRASE = 10;

/** The passphrase hash to check a sign-in against: the APP_PASSPHRASE_HASH variable if set, else the one chosen at setup. */
export async function storedPassphraseHash(): Promise<string | null> {
  if (process.env.APP_PASSPHRASE_HASH) return process.env.APP_PASSPHRASE_HASH;
  const [row] = await getDb().select().from(schema.appSettings).where(eq(schema.appSettings.key, KEY));
  return row?.value ?? null;
}

/** True until a passphrase exists. Setup also needs SETUP_CODE on the server. */
export async function needsSetup(): Promise<boolean> {
  return !process.env.APP_PASSPHRASE_HASH && !!process.env.SETUP_CODE && (await storedPassphraseHash()) === null;
}

export function setupCodeMatches(code: string): boolean {
  const want = process.env.SETUP_CODE;
  if (!want || want.length < 16) return false;
  const a = Buffer.from(code);
  const b = Buffer.from(want);
  return a.length === b.length && timingSafeEqual(a, b);
}

export type ClaimResult = "ok" | "bad_code" | "too_short" | "taken";

/**
 * First sign-in on a hosted copy: whoever holds the one-time setup code picks
 * the passphrase. Works once; after that the code does nothing.
 */
export async function claimPassphrase(code: string, passphrase: string): Promise<ClaimResult> {
  if (!setupCodeMatches(code)) return "bad_code";
  if (passphrase.trim().length < MIN_PASSPHRASE) return "too_short";
  if (process.env.APP_PASSPHRASE_HASH) return "taken";
  const inserted = await getDb()
    .insert(schema.appSettings)
    .values({ key: KEY, value: hashPassphrase(passphrase) })
    .onConflictDoNothing()
    .returning({ key: schema.appSettings.key });
  return inserted.length ? "ok" : "taken";
}

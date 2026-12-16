import { eq, isNotNull } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { decrypt, encrypt, keyedHash, parseKey } from "@/server/crypto";
import { labIdentity } from "./labs";
import type { LabResult } from "@/integrations/fhir-labs";

export interface RotationResult {
  /** Fields re-encrypted with the new key. */
  rotated: number;
  /** Fields that were already encrypted with the new key (a repeated run). */
  alreadyNew: number;
  dryRun: boolean;
}

/**
 * Re-encrypts every encrypted field (private health, lab results and integration credentials) from
 * `oldKeyB64` to `newKeyB64` in one transaction. Nothing is written if any field can be
 * read with neither key, or in a dry run. Safe to run again: fields already under the
 * new key are skipped. Stop the app and worker first so nothing writes with the old key
 * in the meantime.
 */
export async function rotateEncryptionKey(oldKeyB64: string | undefined, newKeyB64: string | undefined, opts: { dryRun?: boolean } = {}): Promise<RotationResult> {
  const oldKey = parseKey(oldKeyB64, "The old key");
  const newKey = parseKey(newKeyB64, "The new key");
  if (oldKey.equals(newKey)) throw new Error("The old and new keys are the same.");
  const dryRun = opts.dryRun ?? false;
  const result: RotationResult = { rotated: 0, alreadyNew: 0, dryRun };

  const reencrypt = (payload: string, where: string): string | null => {
    let plain: string;
    try {
      plain = decrypt(payload, oldKey);
    } catch {
      try {
        decrypt(payload, newKey);
        result.alreadyNew++;
        return null;
      } catch {
        throw new Error(`${where} can't be decrypted with either key. Nothing was changed.`);
      }
    }
    result.rotated++;
    return encrypt(plain, newKey);
  };

  await getDb().transaction(async (tx) => {
    const health = await tx.select({ id: schema.privateHealth.id, enc: schema.privateHealth.payloadEnc }).from(schema.privateHealth).for("update");
    const creds = await tx.select({ id: schema.integrations.id, enc: schema.integrations.credentialsEnc }).from(schema.integrations).where(isNotNull(schema.integrations.credentialsEnc)).for("update");
    const updates: Array<() => Promise<unknown>> = [];
    for (const r of health) {
      const next = reencrypt(r.enc, `Private health record ${r.id}`);
      if (next) updates.push(() => tx.update(schema.privateHealth).set({ payloadEnc: next }).where(eq(schema.privateHealth.id, r.id)));
    }
    for (const r of creds) {
      const next = reencrypt(r.enc!, `Credentials for the ${r.id} connection`);
      if (next) updates.push(() => tx.update(schema.integrations).set({ credentialsEnc: next }).where(eq(schema.integrations.id, r.id)));
    }
    // Lab results: re-encrypt, and recompute the keyed duplicate check under the new key.
    const labs = await tx.select({ id: schema.labResults.id, enc: schema.labResults.payloadEnc }).from(schema.labResults).for("update");
    for (const r of labs) {
      const next = reencrypt(r.enc, `Lab result ${r.id}`);
      if (!next) continue;
      const lab = JSON.parse(decrypt(next, newKey)) as LabResult;
      const dedupeKey = keyedHash(labIdentity(lab), newKey);
      updates.push(() => tx.update(schema.labResults).set({ payloadEnc: next, dedupeKey }).where(eq(schema.labResults.id, r.id)));
    }
    if (dryRun) return;
    for (const u of updates) await u();
  });
  return result;
}

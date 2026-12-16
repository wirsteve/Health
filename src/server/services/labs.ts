import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { decryptJson, encryptJson, keyedHash } from "@/server/crypto";
import type { LabResult } from "@/integrations/fhir-labs";

/** The identity of a result for de-duplication: the same test, day, result and unit. */
export function labIdentity(l: Pick<LabResult, "date" | "name" | "value" | "valueText" | "unit">): string {
  return [l.date, l.name.toLowerCase(), l.value ?? l.valueText ?? "", (l.unit ?? "").toLowerCase()].join("|");
}

/** Store lab results encrypted; a result already stored is skipped. Returns how many were new. */
export async function storeLabs(labs: LabResult[]): Promise<{ added: number }> {
  if (!labs.length) return { added: 0 };
  const rows = labs.map((l) => ({ date: l.date, dedupeKey: keyedHash(labIdentity(l)), payloadEnc: encryptJson(l) }));
  let added = 0;
  const db = getDb();
  for (let i = 0; i < rows.length; i += 500) {
    const inserted = await db.insert(schema.labResults).values(rows.slice(i, i + 500)).onConflictDoNothing().returning({ id: schema.labResults.id });
    added += inserted.length;
  }
  return { added };
}

/** Every stored lab result, newest first. */
export async function listLabs(): Promise<LabResult[]> {
  const rows = await getDb().select().from(schema.labResults).orderBy(desc(schema.labResults.date), desc(schema.labResults.id));
  return rows.map((r) => decryptJson<LabResult>(r.payloadEnc));
}

export async function labCount(): Promise<number> {
  const rows = await getDb().select({ id: schema.labResults.id }).from(schema.labResults);
  return rows.length;
}

/** Remove every stored lab result (the owner's choice in Settings). */
export async function deleteLabs(): Promise<number> {
  const rows = await getDb().delete(schema.labResults).returning({ id: schema.labResults.id });
  return rows.length;
}

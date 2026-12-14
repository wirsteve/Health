import { getDb, schema } from "@/db/client";

/** Append-only audit trail of sensitive actions (never contains secrets or health details). */
export async function audit(action: string, detail: Record<string, unknown> = {}): Promise<void> {
  await getDb().insert(schema.auditLog).values({ action, detail });
}

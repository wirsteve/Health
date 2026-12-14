import { desc } from "drizzle-orm";
import { getDb, schema } from "@/db/client";

export interface DecisionInput {
  date: string;
  domain: "training" | "nutrition" | "safety" | "meals" | "program";
  title: string;
  rationale: string | string[];
  change?: Record<string, unknown>;
  evidence?: string[];
  createdBy?: "engine" | "user" | "coach";
}

/** Every program change is recorded with a plain-language rationale and its evidence. */
export async function logDecision(d: DecisionInput) {
  const rows = await getDb()
    .insert(schema.decisions)
    .values({
      date: d.date,
      domain: d.domain,
      title: d.title,
      rationale: Array.isArray(d.rationale) ? d.rationale.join("\n") : d.rationale,
      change: d.change ?? {},
      evidence: d.evidence ?? [],
      createdBy: d.createdBy ?? "engine",
    })
    .returning();
  return rows[0]!;
}

export async function listDecisions(limit = 50) {
  return getDb().select().from(schema.decisions).orderBy(desc(schema.decisions.createdAt)).limit(limit);
}

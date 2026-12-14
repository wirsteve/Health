import { getDb, schema } from "@/db/client";
import type { HealthImportResult } from "@/integrations/types";
import { importAppleHealthExport } from "@/integrations/apple-health";
import { normalizeIngest } from "@/integrations/apple-health-ingest";
import { matchWorkouts } from "./training";
import { audit } from "./audit";

/** Store parsed Apple Health data. Workouts already imported from Peloton are not duplicated. */
export async function storeHealthImport(r: HealthImportResult, source = "apple_health") {
  const db = getDb();
  let weights = 0;
  for (const w of r.weights) {
    const existing = await db.query.weightEntries.findFirst({ where: (t, { and, eq }) => and(eq(t.date, w.date), eq(t.source, source)) });
    if (existing) continue;
    await db.insert(schema.weightEntries).values({ date: w.date, weightKg: w.weightKg, source });
    weights++;
  }
  for (const m of r.metrics) {
    await db.insert(schema.healthMetrics).values({ date: m.date, kind: m.kind, value: m.value, source }).onConflictDoUpdate({ target: [schema.healthMetrics.date, schema.healthMetrics.kind, schema.healthMetrics.source], set: { value: m.value } });
  }
  let workouts = 0;
  const pelotonish = await db.select({ s: schema.workouts.startedAt }).from(schema.workouts);
  const near = (d: Date) => pelotonish.some((p) => Math.abs(p.s.getTime() - d.getTime()) < 10 * 60 * 1000);
  for (const w of r.workouts) {
    if (/peloton/i.test(w.sourceName ?? "") || near(w.startedAt)) continue; // Peloton data is richer; avoid double counting
    const res = await db
      .insert(schema.workouts)
      .values({ source, externalId: w.externalId, startedAt: w.startedAt, durationSec: w.durationSec, discipline: w.discipline, caloriesEst: w.caloriesEst, distanceKm: w.distanceKm, avgHr: w.avgHr, title: w.sourceName ? `${w.discipline} (${w.sourceName})` : null })
      .onConflictDoNothing()
      .returning({ id: schema.workouts.id });
    workouts += res.length;
  }
  await matchWorkouts();
  await audit("health.import", { source, weights, metrics: r.metrics.length, workouts });
  return { weights, metrics: r.metrics.length, workouts, stats: r.stats };
}

export async function importExportFile(buf: Buffer, isZip: boolean) {
  const since = new Date(Date.now() - 365 * 86_400_000);
  const r = await importAppleHealthExport(buf, { isZip, since });
  return storeHealthImport(r);
}

export async function ingestJson(payload: unknown) {
  return storeHealthImport(normalizeIngest(payload), "apple_health");
}

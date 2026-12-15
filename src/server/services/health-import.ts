import { getDb, schema } from "@/db/client";
import type { HealthImportResult } from "@/integrations/types";
import { importAppleHealthExport } from "@/integrations/apple-health";
import { normalizeIngest } from "@/integrations/apple-health-ingest";
import { matchWorkouts } from "./training";
import { audit } from "./audit";
import { getIntegration, upsertIntegration } from "./integrations";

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
  const known = await db.select({ s: schema.workouts.startedAt }).from(schema.workouts);
  const near = (d: Date) => known.some((p) => Math.abs(p.s.getTime() - d.getTime()) < 10 * 60 * 1000);
  // With the Peloton connection on, its sync brings these rides with richer data (output, class); without it,
  // Apple Health is the only way they arrive. A later Peloton sync upgrades these rows in place (upsertWorkouts).
  const pelotonOn = (await getIntegration("peloton"))?.enabled ?? false;
  for (const w of r.workouts) {
    if ((pelotonOn && /peloton/i.test(w.sourceName ?? "")) || near(w.startedAt)) continue; // avoid double counting
    const res = await db
      .insert(schema.workouts)
      .values({ source, externalId: w.externalId, startedAt: w.startedAt, durationSec: w.durationSec, discipline: w.discipline, caloriesEst: w.caloriesEst, distanceKm: w.distanceKm, avgHr: w.avgHr, title: w.sourceName ? `${w.discipline} (${w.sourceName})` : null })
      .onConflictDoNothing()
      .returning({ id: schema.workouts.id });
    workouts += res.length;
    if (res.length) known.push({ s: w.startedAt });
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

/** Data pushed by the iPhone Shortcut or Health Auto Export. Records when it last arrived, for the Settings status line. */
export async function ingestJson(payload: unknown, today?: string) {
  const r = normalizeIngest(payload, today);
  const saved = await storeHealthImport(r, "apple_health");
  const kinds = [...new Set([...(r.weights.length ? ["weight"] : []), ...r.metrics.map((m) => m.kind), ...(r.workouts.length ? ["workouts"] : [])])];
  await upsertIntegration("apple_health", { enabled: true, status: "connected", lastSyncAt: new Date(), lastError: null, meta: { lastIngest: { kinds, days: [...new Set([...r.weights.map((w) => w.date), ...r.metrics.map((m) => m.date)])].length } } });
  return saved;
}

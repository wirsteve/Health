import { eq, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import type { HealthImportResult } from "@/integrations/types";
import { importAppleHealthExport } from "@/integrations/apple-health";
import { normalizeIngest } from "@/integrations/apple-health-ingest";
import { matchWorkouts } from "./training";
import { isHistorySend } from "@/core/analytics/data-quality";
import { RULE } from "@/core/analytics/reconcile";

const TOTAL_KINDS = Object.keys(RULE).filter((k) => RULE[k] === "total");
import { markHistorySent } from "./data-quality";
import { today as profileToday } from "./profile";
import { audit } from "./audit";
import { getIntegration, upsertIntegration } from "./integrations";

/**
 * Store parsed Apple Health data. Workouts already imported from Peloton are not duplicated.
 * `wholeDaysBefore`: the send carries complete totals for every day before this date (an export file, or a
 * Health Auto Export range other than "Since Last Sync"), so those totals replace what's stored, letting a
 * corrected day go down. Without it, totals only ever rise (a partial send can't shrink a day).
 */
export async function storeHealthImport(r: HealthImportResult, source = "apple_health", wholeDaysBefore?: string) {
  const db = getDb();
  // Bulk writes: a year of history from Health Auto Export's Manual Upload is ~10,000 rows, too many for one query each.
  const have = new Set((await db.select({ d: schema.weightEntries.date }).from(schema.weightEntries).where(eq(schema.weightEntries.source, source))).map((r) => r.d));
  const newWeights = new Map<string, number>();
  for (const w of r.weights) if (!have.has(w.date) && !newWeights.has(w.date)) newWeights.set(w.date, w.weightKg);
  const weightRows = [...newWeights].map(([date, weightKg]) => ({ date, weightKg, source }));
  for (let i = 0; i < weightRows.length; i += 1000) await db.insert(schema.weightEntries).values(weightRows.slice(i, i + 1000));
  const weights = weightRows.length;
  // One row per day and kind (the last value sent wins), so a batch never updates the same row twice.
  const metricRows = [...new Map(r.metrics.map((m) => [`${m.date}|${m.kind}`, { date: m.date, kind: m.kind, value: m.value, source }])).values()];
  for (let i = 0; i < metricRows.length; i += 1000) {
    await db
      .insert(schema.healthMetrics)
      .values(metricRows.slice(i, i + 1000))
      // Daily totals never go down for the same source (a send covering part of a day can't replace the whole day), except for
      // days the send is known to carry whole; readings take the newer value (core/analytics/reconcile.ts storedValue).
      .onConflictDoUpdate({
        target: [schema.healthMetrics.date, schema.healthMetrics.kind, schema.healthMetrics.source],
        set: {
          value: sql`case when excluded.kind in (${sql.join(TOTAL_KINDS.map((k) => sql`${k}`), sql`, `)}) and ${wholeDaysBefore ? sql`excluded.date >= ${wholeDaysBefore}` : sql`true`} then greatest(${schema.healthMetrics.value}, excluded.value) else excluded.value end`,
          createdAt: sql`now()`,
        },
      });
  }
  let workouts = 0;
  const newWorkoutIds: number[] = [];
  const known = await db.select({ s: schema.workouts.startedAt }).from(schema.workouts);
  const near = (d: Date) => known.some((p) => Math.abs(p.s.getTime() - d.getTime()) < 10 * 60 * 1000);
  // With the Peloton connection on, its sync brings these rides with richer data (output, class); without it,
  // Apple Health is the only way they arrive. A later Peloton sync upgrades these rows in place (upsertWorkouts).
  // Only while that sync actually works: a lapsed Peloton sign-in must not also drop the Apple Health copy.
  const peloton = await getIntegration("peloton");
  const pelotonOn = (peloton?.enabled ?? false) && peloton?.status === "connected";
  for (const w of r.workouts) {
    if ((pelotonOn && /peloton/i.test(w.sourceName ?? "")) || near(w.startedAt)) continue; // avoid double counting
    const res = await db
      .insert(schema.workouts)
      .values({ source, externalId: w.externalId, startedAt: w.startedAt, durationSec: w.durationSec, discipline: w.discipline, caloriesEst: w.caloriesEst, distanceKm: w.distanceKm, avgHr: w.avgHr, title: w.sourceName ? `${w.discipline} (${w.sourceName})` : null })
      .onConflictDoNothing()
      .returning({ id: schema.workouts.id });
    workouts += res.length;
    newWorkoutIds.push(...res.map((x) => x.id));
    if (res.length) known.push({ s: w.startedAt });
  }
  await matchWorkouts();
  // A send reaching back past the last week is a history fill (Manual Upload or the export file): stop asking for one.
  if (isHistorySend([...r.weights.map((w) => w.date), ...r.metrics.map((m) => m.date)], await profileToday())) await markHistorySent();
  await audit("health.import", { source, weights, metrics: r.metrics.length, workouts });
  return { weights, metrics: r.metrics.length, workouts, newWorkoutIds, stats: r.stats };
}

export async function importExportFile(buf: Buffer, isZip: boolean) {
  const since = new Date(Date.now() - 365 * 86_400_000);
  const r = await importAppleHealthExport(buf, { isZip, since });
  return storeHealthImport(r, "apple_health", await profileToday());
}

/** Data pushed by the iPhone Shortcut or Health Auto Export. Records when it last arrived, for the Settings status line. */
/** `period` is Health Auto Export's automation-period header (its Date Range setting), kept to warn about settings that send days in pieces. */
export async function ingestJson(payload: unknown, today?: string, period?: string | null) {
  const r = normalizeIngest(payload, today);
  // A dated range ("Default", "Previous 7 Days"…) sends whole days; "Since Last Sync" and the Shortcut (no header) may send pieces.
  const whole = period && !/since/i.test(period) ? today ?? (await profileToday()) : undefined;
  const saved = await storeHealthImport(r, "apple_health", whole);
  const kinds = [...new Set([...(r.weights.length ? ["weight"] : []), ...r.metrics.map((m) => m.kind), ...(r.workouts.length ? ["workouts"] : [])])];
  await upsertIntegration("apple_health", { enabled: true, status: "connected", lastSyncAt: new Date(), lastError: null, meta: { lastIngest: { kinds, days: [...new Set([...r.weights.map((w) => w.date), ...r.metrics.map((m) => m.date)])].length, period: period ? period.slice(0, 40) : null } } });
  return saved;
}

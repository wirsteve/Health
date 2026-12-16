import { and, gte, lte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { addDays } from "@/core/dates";
import { findConflicts, QUALITY_WINDOW_DAYS, STREAMS, streamQuality, syncFreshness, type Conflict, type StreamKey, type StreamQuality, type SyncFreshness, type SourceReading } from "@/core/analytics/data-quality";
import { getProfile, today } from "./profile";
import { healthLinkStatus } from "./health-link";

/** Where a reading came from, in words. */
export const SOURCE_LABEL: Record<string, string> = {
  ingest: "Apple Health sync",
  apple_health: "Apple Health history import",
  manual: "entered by hand",
  peloton: "Peloton",
  peloton_csv: "Peloton file",
  fixture: "demo data",
};

const METRIC_STREAM: Record<string, StreamKey> = {
  steps: "steps",
  sleep_hours: "sleep",
  resting_hr: "resting_hr",
  hrv_sdnn: "hrv",
  active_kcal: "active_kcal",
  diet_kcal: "food_log",
};

export interface DataQuality {
  sync: SyncFreshness;
  streams: StreamQuality[];
  conflicts: Conflict[];
}

/** What's arriving, what's missing or stale, and where sources disagree, over the last two weeks. */
export async function dataQuality(): Promise<DataQuality> {
  const db = getDb();
  const [t, profile, link] = await Promise.all([today(), getProfile(), healthLinkStatus()]);
  const from = addDays(t, -(QUALITY_WINDOW_DAYS + 7));
  const [metrics, weights, foods, workouts] = await Promise.all([
    db.select().from(schema.healthMetrics).where(and(gte(schema.healthMetrics.date, from), lte(schema.healthMetrics.date, t))),
    db.select().from(schema.weightEntries).where(and(gte(schema.weightEntries.date, from), lte(schema.weightEntries.date, t))),
    db.select({ date: schema.foodLogs.date }).from(schema.foodLogs).where(and(gte(schema.foodLogs.date, from), lte(schema.foodLogs.date, t))),
    db.select({ startedAt: schema.workouts.startedAt }).from(schema.workouts).where(gte(schema.workouts.startedAt, new Date(`${from}T00:00:00Z`))),
  ]);

  const dates: Record<StreamKey, string[]> = { weight: [], steps: [], sleep: [], resting_hr: [], hrv: [], active_kcal: [], food_log: [], workouts: [] };
  for (const m of metrics) {
    const s = METRIC_STREAM[m.kind];
    if (s) dates[s].push(m.date);
  }
  for (const w of weights) dates.weight.push(w.date);
  for (const f of foods) dates.food_log.push(f.date);
  for (const w of workouts) dates.workouts.push(w.startedAt.toLocaleDateString("en-CA", { timeZone: profile.timezone }));

  // First weigh-in per source and day, as the trend uses.
  const firstWeight = new Map<string, SourceReading>();
  for (const w of [...weights].sort((a, b) => a.id - b.id)) {
    const k = `${w.date}|${w.source}`;
    if (!firstWeight.has(k)) firstWeight.set(k, { date: w.date, kind: "weight_kg", source: w.source, value: w.weightKg });
  }
  const recent = addDays(t, -QUALITY_WINDOW_DAYS);
  const readings: SourceReading[] = [
    ...metrics.filter((m) => m.date >= recent).map((m) => ({ date: m.date, kind: m.kind, source: m.source, value: m.value })),
    ...[...firstWeight.values()].filter((w) => w.date >= recent),
  ];

  return {
    sync: syncFreshness(link.configured, link.lastReceivedAt, Date.now()),
    streams: STREAMS.map((r) => streamQuality(r, dates[r.key], t)),
    conflicts: findConflicts(readings),
  };
}

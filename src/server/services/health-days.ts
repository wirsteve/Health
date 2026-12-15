import { and, gte, lte } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { addDays } from "@/core/dates";
import { today } from "./profile";

/** One day of Apple Health numbers, as stored by the sync. Missing values are null. */
export interface HealthDay {
  date: string;
  steps: number | null;
  sleepHours: number | null;
  restingHeartRate: number | null;
  hrvMs: number | null;
  activeKcal: number | null;
  vo2max: number | null;
  bodyFatPct: number | null;
}

const KINDS: Record<string, keyof Omit<HealthDay, "date">> = {
  steps: "steps",
  sleep_hours: "sleepHours",
  resting_hr: "restingHeartRate",
  hrv_sdnn: "hrvMs",
  active_kcal: "activeKcal",
  vo2max: "vo2max",
  body_fat_pct: "bodyFatPct",
};
const ONE_DECIMAL = new Set(["sleepHours", "vo2max", "bodyFatPct"]);

/**
 * The last `days` days of Apple Health numbers, newest first, only days that
 * have at least one. When several sources wrote the same day (a Shortcut and
 * Health Auto Export, say), the larger, more complete value is kept.
 */
export async function healthDays(days: number): Promise<HealthDay[]> {
  const t = await today();
  const from = addDays(t, -days + 1);
  const rows = await getDb()
    .select()
    .from(schema.healthMetrics)
    .where(and(gte(schema.healthMetrics.date, from), lte(schema.healthMetrics.date, t)));
  const byDay = new Map<string, HealthDay>();
  for (const m of rows) {
    const key = KINDS[m.kind];
    if (!key) continue;
    const d = byDay.get(m.date) ?? { date: m.date, steps: null, sleepHours: null, restingHeartRate: null, hrvMs: null, activeKcal: null, vo2max: null, bodyFatPct: null };
    const v = ONE_DECIMAL.has(key) ? Math.round(m.value * 10) / 10 : Math.round(m.value);
    d[key] = Math.max(d[key] ?? 0, v);
    byDay.set(m.date, d);
  }
  return [...byDay.values()].sort((a, b) => b.date.localeCompare(a.date));
}

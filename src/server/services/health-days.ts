import { and, gte, inArray, lte } from "drizzle-orm";
import { reconcile, type Reconciled } from "@/core/analytics/reconcile";
import { getDb, schema } from "@/db/client";
import { addDays } from "@/core/dates";
import { today } from "./profile";
import { bodySignals, BASELINE_DAYS, type BodySignals } from "@/core/training/body-signals";

/** One day of Apple Health numbers, as stored by the sync. Missing values are null. */
export interface HealthDay {
  date: string;
  steps: number | null;
  sleepHours: number | null;
  sleepDeepHours: number | null;
  sleepRemHours: number | null;
  restingHeartRate: number | null;
  hrvMs: number | null;
  activeKcal: number | null;
  restingKcal: number | null;
  exerciseMin: number | null;
  standHours: number | null;
  distanceKm: number | null;
  vo2max: number | null;
  bodyFatPct: number | null;
  leanMassKg: number | null;
  waistCm: number | null;
  walkingHeartRate: number | null;
  heartRateRecovery: number | null;
  respiratoryRate: number | null;
  bloodOxygenPct: number | null;
  wristTempC: number | null;
  bpSystolic: number | null;
  bpDiastolic: number | null;
  waterMl: number | null;
}

type Field = keyof Omit<HealthDay, "date">;

const KINDS: Record<string, Field> = {
  steps: "steps",
  sleep_hours: "sleepHours",
  sleep_deep_h: "sleepDeepHours",
  sleep_rem_h: "sleepRemHours",
  resting_hr: "restingHeartRate",
  hrv_sdnn: "hrvMs",
  active_kcal: "activeKcal",
  resting_kcal: "restingKcal",
  exercise_min: "exerciseMin",
  stand_hours: "standHours",
  distance_km: "distanceKm",
  vo2max: "vo2max",
  body_fat_pct: "bodyFatPct",
  lean_mass_kg: "leanMassKg",
  waist_cm: "waistCm",
  walking_hr: "walkingHeartRate",
  hr_recovery: "heartRateRecovery",
  resp_rate: "respiratoryRate",
  spo2_pct: "bloodOxygenPct",
  wrist_temp_c: "wristTempC",
  bp_systolic: "bpSystolic",
  bp_diastolic: "bpDiastolic",
  diet_water_ml: "waterMl",
};
const DECIMALS: Partial<Record<Field, number>> = {
  sleepHours: 1,
  sleepDeepHours: 1,
  sleepRemHours: 1,
  vo2max: 1,
  bodyFatPct: 1,
  leanMassKg: 1,
  waistCm: 1,
  respiratoryRate: 1,
  bloodOxygenPct: 1,
  wristTempC: 2,
  distanceKm: 2,
};

const emptyDay = (date: string): HealthDay => ({
  date,
  ...(Object.fromEntries(Object.values(KINDS).map((f) => [f, null])) as Omit<HealthDay, "date">),
});

/** Reconciled daily values (one per day and kind, see core/analytics/reconcile.ts) between two dates, optionally for some kinds only. */
export async function reconciledMetrics(from: string, to: string, kinds?: string[]): Promise<Reconciled[]> {
  const conds = [gte(schema.healthMetrics.date, from), lte(schema.healthMetrics.date, to)];
  if (kinds?.length) conds.push(inArray(schema.healthMetrics.kind, kinds));
  const rows = await getDb()
    .select()
    .from(schema.healthMetrics)
    .where(and(...conds));
  return reconcile(rows.map((r) => ({ date: r.date, kind: r.kind, value: r.value, source: r.source, writtenAt: r.createdAt.getTime() })));
}

/** One kind as a dated series, oldest first. */
export async function metricSeries(kind: string, from: string, to: string): Promise<Array<{ date: string; value: number; source: string }>> {
  return (await reconciledMetrics(from, to, [kind])).map((r) => ({ date: r.date, value: r.value, source: r.source })).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The last `days` days of Apple Health numbers, newest first, only days that
 * have at least one. Several sources for one day are reconciled by kind:
 * totals keep the most complete, readings the most trusted source, and a
 * total below its floor counts as not recorded (D-058).
 */
export async function healthDays(days: number): Promise<HealthDay[]> {
  const t = await today();
  const byDay = new Map<string, HealthDay>();
  for (const m of await reconciledMetrics(addDays(t, -days + 1), t)) {
    const key = KINDS[m.kind];
    if (!key) continue;
    const d = byDay.get(m.date) ?? emptyDay(m.date);
    const f = 10 ** (DECIMALS[key] ?? 0);
    d[key] = Math.round(m.value * f) / f;
    byDay.set(m.date, d);
  }
  return [...byDay.values()].sort((a, b) => b.date.localeCompare(a.date));
}

/** Today's HRV, resting heart rate and sleep against the owner's last 30 days (an estimate; see core/training/body-signals.ts). */
export async function todaysBodySignals(): Promise<BodySignals> {
  const [t, days] = await Promise.all([today(), healthDays(BASELINE_DAYS + 1)]);
  return bodySignals(
    days.map((d) => ({ date: d.date, hrvMs: d.hrvMs, restingHr: d.restingHeartRate, sleepHours: d.sleepHours })),
    t,
  );
}

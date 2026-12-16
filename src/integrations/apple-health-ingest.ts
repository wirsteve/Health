/**
 * JSON push ingest for Apple Health data (Shortcuts or Health Auto Export).
 * Kept apart from the export.xml parser so the browser-only pocket page,
 * which uses the parser, does not bundle the validation library.
 */
import { z } from "zod";
import { DailyAggregator, LB_TO_KG, parseAppleDate, toKcal, toKm } from "./apple-health";
import type { HealthImportResult } from "./types";
import { EXTRA_BY_HAE } from "./apple-health-metrics";
import { isFlatHealth, parseFlatHealth } from "./apple-health-flat";

// ---------------------------------------------------------------------------
// JSON push ingest (Shortcuts / Health Auto Export)
// ---------------------------------------------------------------------------
const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}/, "date must start with YYYY-MM-DD");
const Point = z.object({ date: DateStr, value: z.number().finite() });

const SimpleIngestSchema = z
  .object({
    weights: z.array(z.object({ date: DateStr, value: z.number().finite(), unit: z.enum(["lb", "kg"]) })).max(100_000).optional(),
    restingHeartRate: z.array(Point).max(100_000).optional(),
    sleepHours: z.array(Point).max(100_000).optional(),
    steps: z.array(Point).max(100_000).optional(),
    hrv: z.array(Point).max(100_000).optional(),
    activeEnergy: z.array(Point).max(100_000).optional(),
  })
  .refine((o) => Object.values(o).some((v) => v !== undefined), { message: "payload has no recognised metrics" });

const HaeDatum = z.looseObject({
  date: DateStr,
  qty: z.number().finite().optional(),
  totalSleep: z.number().finite().optional(),
  asleep: z.number().finite().optional(),
  deep: z.number().finite().optional(),
  rem: z.number().finite().optional(),
  systolic: z.number().finite().optional(),
  diastolic: z.number().finite().optional(),
  value: z.string().optional(),
  source: z.string().optional(),
  sleepEnd: z.string().optional(),
});

const Qty = z.looseObject({ qty: z.number().finite(), units: z.string().optional() });

/** A Health Auto Export workout, version 2 (id, duration in seconds) or version 1 (start and end only). */
const HaeWorkout = z.looseObject({
  id: z.string().optional(),
  name: z.string(),
  start: z.string(),
  end: z.string().optional(),
  duration: z.number().finite().optional(),
  source: z.union([z.string(), z.looseObject({ name: z.string().optional() })]).optional(),
  activeEnergyBurned: Qty.optional(),
  activeEnergy: z.union([Qty, z.array(z.looseObject({ qty: z.number().finite().optional() }))]).optional(),
  distance: Qty.optional(),
  avgHeartRate: Qty.optional(),
  heartRate: z.looseObject({ avg: Qty.optional() }).optional(),
  heartRateData: z.array(z.looseObject({ qty: z.number().finite().optional(), Avg: z.number().finite().optional() })).optional(),
});

const HaeIngestSchema = z.looseObject({
  data: z
    .looseObject({
      metrics: z
        .array(
          z.looseObject({
            name: z.string(),
            units: z.string().optional(),
            data: z.array(HaeDatum).max(500_000),
          }),
        )
        .optional(),
      workouts: z.array(HaeWorkout).max(50_000).optional(),
    })
    .refine((d) => d.metrics !== undefined || d.workouts !== undefined, { message: "payload has no metrics or workouts" }),
});

export const HealthIngestSchema = z.union([HaeIngestSchema, SimpleIngestSchema]);
export type HealthIngestPayload = z.infer<typeof HealthIngestSchema>;

/** The app's discipline for a workout name such as "Indoor Cycling" or "Traditional Strength Training". */
export function disciplineFromName(name: string): string {
  const n = name.toLowerCase();
  if (/cycl|bik|spin/.test(n)) return "cycling";
  if (/walk|hik/.test(n)) return "walking";
  if (/run|jog/.test(n)) return "running";
  if (/yoga/.test(n)) return "yoga";
  if (/strength|core training|weight/.test(n)) return "strength";
  if (/flexib|stretch|cool ?down|pilates/.test(n)) return "stretching";
  if (/mind|meditat|breath/.test(n)) return "meditation";
  if (/hiit|interval|cardio|elliptical|rower|rowing|stair/.test(n)) return "cardio";
  return "other";
}

type Workout = HealthImportResult["workouts"][number];

/** One Health Auto Export workout in the app's shape, or null when its times don't make sense. */
export function workoutFromHae(w: z.infer<typeof HaeWorkout>): Workout | null {
  const start = parseAppleDate(w.start) ?? (Number.isFinite(Date.parse(w.start)) ? { date: w.start.slice(0, 10), ms: Date.parse(w.start) } : null);
  if (!start) return null;
  const end = w.end ? parseAppleDate(w.end) : null;
  const durationSec = Math.round(w.duration && w.duration > 0 ? w.duration : end ? (end.ms - start.ms) / 1000 : NaN);
  if (!Number.isFinite(durationSec) || durationSec <= 0 || durationSec > 24 * 3600) return null;
  const energy = w.activeEnergyBurned ?? (w.activeEnergy && !Array.isArray(w.activeEnergy) ? w.activeEnergy : null);
  const series = Array.isArray(w.activeEnergy) ? w.activeEnergy.reduce((a, p) => a + (p.qty ?? 0), 0) : null;
  const kcal = energy ? toKcal(energy.qty, energy.units) : series;
  const km = w.distance ? toKm(w.distance.qty, w.distance.units) : null;
  const hrs = (w.heartRateData ?? []).map((p) => p.Avg ?? p.qty).filter((n): n is number => n != null);
  const hr = w.avgHeartRate?.qty ?? w.heartRate?.avg?.qty ?? (hrs.length ? hrs.reduce((a, b) => a + b, 0) / hrs.length : null);
  const sourceName = typeof w.source === "string" ? w.source : (w.source?.name ?? null);
  return {
    externalId: `hae-${w.id ?? `${start.ms}-${w.name}`}`.slice(0, 120),
    startedAt: new Date(start.ms),
    durationSec,
    discipline: disciplineFromName(w.name),
    caloriesEst: kcal != null && kcal > 0 && kcal < 10_000 ? Math.round(kcal) : null,
    distanceKm: km != null && km > 0 && km < 1000 ? Math.round(km * 100) / 100 : null,
    avgHr: hr != null && hr >= 25 && hr <= 220 ? Math.round(hr) : null,
    sourceName: sourceName ? `${w.name}, ${sourceName}` : w.name,
  };
}

function weightToKg(value: number, unit: string | undefined): number {
  const u = (unit ?? "kg").toLowerCase();
  if (u === "lb" || u === "lbs") return value * LB_TO_KG;
  if (u === "g") return value / 1000;
  return value;
}

/**
 * Validate and normalise a pushed JSON payload: Health Auto Export, the list
 * format, or the flat one-day format a simple Shortcut sends (dated `today`
 * unless it says otherwise). Throws when the shape is wrong.
 */
export function normalizeIngest(payload: unknown, today?: string): HealthImportResult {
  if (today && isFlatHealth(payload) && !("data" in payload) && !Object.values(payload).some(Array.isArray)) return parseFlatHealth(payload, today);
  const parsed = HealthIngestSchema.parse(payload);
  const agg = new DailyAggregator();
  const stats = { recordsSeen: 0, recordsUsed: 0, skipped: 0 };
  const take = (ok: boolean) => {
    stats.recordsSeen += 1;
    if (ok) stats.recordsUsed += 1;
    else stats.skipped += 1;
  };
  const dateOf = (s: string) => s.slice(0, 10);
  const msOf = (s: string) => {
    const ms = parseAppleDate(s)?.ms ?? Date.parse(s);
    return Number.isFinite(ms) ? ms : 0;
  };

  if ("data" in parsed) {
    for (const w of parsed.data.workouts ?? []) {
      const one = workoutFromHae(w);
      take(one !== null);
      if (one) agg.workouts.push(one);
    }
    for (const metric of parsed.data.metrics ?? []) {
      const units = metric.units;
      for (const d of metric.data) {
        const date = dateOf(d.date);
        switch (metric.name) {
          case "weight_body_mass":
            take(d.qty != null && agg.addWeight(date, msOf(d.date), weightToKg(d.qty, units)));
            break;
          case "resting_heart_rate":
            take(d.qty != null && agg.addAverage("resting_hr", date, d.qty));
            break;
          case "heart_rate_variability":
            take(d.qty != null && agg.addAverage("hrv_sdnn", date, d.qty));
            break;
          case "vo2_max":
            take(d.qty != null && agg.addAverage("vo2max", date, d.qty));
            break;
          case "body_fat_percentage":
            // Sent as a percentage (24.5) or a fraction (0.245) depending on the app version.
            take(d.qty != null && agg.addAverage("body_fat_pct", date, d.qty <= 1 ? d.qty * 100 : d.qty));
            break;
          case "step_count":
            take(d.qty != null && agg.addSourceSum("steps", date, "ingest", d.qty));
            break;
          case "active_energy":
            take(d.qty != null && agg.addSourceSum("active_kcal", date, "ingest", toKcal(d.qty, units)));
            break;
          // Food a diary app such as MyFitnessPal wrote to Health (shown, not used for recalibration: D-049).
          case "dietary_energy": {
            const kcal = d.qty == null ? null : toKcal(d.qty, units);
            take(kcal != null && kcal >= 0 && kcal <= 15_000 && agg.addSourceSum("diet_kcal", date, "ingest", Math.round(kcal)));
            break;
          }
          case "protein":
          case "carbohydrates":
          case "total_fat":
          case "fiber": {
            const kind = ({ protein: "diet_protein_g", carbohydrates: "diet_carbs_g", total_fat: "diet_fat_g", fiber: "diet_fiber_g" } as const)[metric.name];
            take(d.qty != null && d.qty >= 0 && d.qty <= 2_000 && agg.addSourceSum(kind, date, "ingest", Math.round(d.qty * 10) / 10));
            break;
          }
          case "sleep_analysis": {
            if (d.value && /awake|in ?bed/i.test(d.value)) {
              take(false);
              break;
            }
            const hours = d.totalSleep ?? d.asleep ?? d.qty;
            const factor = units && /^min/i.test(units) ? 1 / 60 : 1;
            // A night belongs to the morning you wake up, as in the export file reader.
            const night = d.sleepEnd && /^\d{4}-\d{2}-\d{2}/.test(d.sleepEnd) ? dateOf(d.sleepEnd) : date;
            take(hours != null && agg.addSleepHours(night, hours * factor));
            // Totalled nights carry deep and REM hours; single samples name their stage.
            if (d.deep != null) agg.addSleepStageHours(night, "deep", d.deep * factor);
            if (d.rem != null) agg.addSleepStageHours(night, "rem", d.rem * factor);
            if (d.qty != null && d.value && /^deep$/i.test(d.value)) agg.addSleepStageHours(date, "deep", d.qty * factor);
            if (d.qty != null && d.value && /^rem$/i.test(d.value)) agg.addSleepStageHours(date, "rem", d.qty * factor);
            break;
          }
          case "blood_pressure": {
            const sys = d.systolic != null && agg.addAverage("bp_systolic", date, d.systolic);
            const dia = d.diastolic != null && agg.addAverage("bp_diastolic", date, d.diastolic);
            take(sys && dia);
            break;
          }
          default: {
            const extra = EXTRA_BY_HAE.get(metric.name);
            if (!extra) break; // other metrics are ignored, not counted
            if (d.qty == null) {
              take(false);
              break;
            }
            const v = extra.m.convert(d.qty, units);
            take(extra.mode === "average" ? agg.addAverage(extra.m.kind, date, v) : agg.addSourceSum(extra.m.kind, date, "ingest", v));
          }
        }
      }
    }
  } else {
    for (const w of parsed.weights ?? []) take(agg.addWeight(dateOf(w.date), msOf(w.date), weightToKg(w.value, w.unit)));
    for (const p of parsed.restingHeartRate ?? []) take(agg.addAverage("resting_hr", dateOf(p.date), p.value));
    for (const p of parsed.hrv ?? []) take(agg.addAverage("hrv_sdnn", dateOf(p.date), p.value));
    for (const p of parsed.steps ?? []) take(agg.addSourceSum("steps", dateOf(p.date), "ingest", p.value));
    for (const p of parsed.activeEnergy ?? []) take(agg.addSourceSum("active_kcal", dateOf(p.date), "ingest", p.value));
    for (const p of parsed.sleepHours ?? []) take(agg.addSleepHours(dateOf(p.date), p.value));
  }
  return agg.result(stats);
}

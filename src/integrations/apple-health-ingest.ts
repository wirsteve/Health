/**
 * JSON push ingest for Apple Health data (Shortcuts or Health Auto Export).
 * Kept apart from the export.xml parser so the browser-only pocket page,
 * which uses the parser, does not bundle the validation library.
 */
import { z } from "zod";
import { DailyAggregator, LB_TO_KG, parseAppleDate, toKcal } from "./apple-health";
import type { HealthImportResult } from "./types";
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
  value: z.string().optional(),
  source: z.string().optional(),
});

const HaeIngestSchema = z.looseObject({
  data: z.looseObject({
    metrics: z.array(
      z.looseObject({
        name: z.string(),
        units: z.string().optional(),
        data: z.array(HaeDatum).max(500_000),
      }),
    ),
  }),
});

export const HealthIngestSchema = z.union([HaeIngestSchema, SimpleIngestSchema]);
export type HealthIngestPayload = z.infer<typeof HealthIngestSchema>;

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
    for (const metric of parsed.data.metrics) {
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
            take(hours != null && agg.addSleepHours(date, hours * factor));
            break;
          }
          default:
            break; // other metrics are ignored, not counted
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

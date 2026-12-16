/**
 * Source reconciliation: one value per day and kind, from however many rows
 * different sources wrote. Every consumer (Today, Progress, readiness, body
 * signals, the data check, nutrition) goes through this, so they all agree.
 *
 * Rules by kind of number (D-058):
 *  - Daily totals (steps, active energy, exercise minutes, food...): each source
 *    is a separate snapshot of the same Apple Health total, so the largest is the
 *    most complete; a source that sends a day in pieces can't shrink it.
 *  - Sleep: a source that de-duplicates watch and phone (Health Auto Export, the
 *    export file) wins over one that may add them up (a Shortcut summing samples).
 *  - Readings (resting heart rate, HRV, vitals, body composition): never the
 *    largest; the most trusted source, then the most recent write.
 *  - Below a floor, a total means "not recorded", not zero: a day with 40 steps
 *    is a phone left on a desk, and 0 food calories is an empty log.
 */
import type { ISODate } from "../types";

export type ReconcileRule = "total" | "sleep" | "reading";

/** How each stored kind is reconciled. Kinds not listed are readings. */
export const RULE: Record<string, ReconcileRule> = {
  steps: "total",
  active_kcal: "total",
  resting_kcal: "total",
  exercise_min: "total",
  stand_hours: "total",
  distance_km: "total",
  diet_kcal: "total",
  diet_protein_g: "total",
  diet_carbs_g: "total",
  diet_fat_g: "total",
  diet_fiber_g: "total",
  diet_sodium_mg: "total",
  diet_satfat_g: "total",
  diet_sugar_g: "total",
  diet_water_ml: "total",
  sleep_hours: "sleep",
  sleep_deep_h: "sleep",
  sleep_rem_h: "sleep",
};

export const ruleFor = (kind: string): ReconcileRule => RULE[kind] ?? "reading";

/**
 * Below these, a daily total is treated as "not recorded". Resting energy is
 * always present when a watch is worn, so a tiny value means it wasn't.
 */
export const NOT_RECORDED_BELOW: Record<string, number> = {
  steps: 100,
  active_kcal: 1,
  resting_kcal: 300,
  sleep_hours: 0.5,
  diet_kcal: 1,
};

/** Most trusted first. Health Auto Export and the export file both store as apple_health; "ingest" is an older Shortcut path. */
export const SOURCE_PRIORITY = ["apple_health", "manual", "ingest", "peloton", "peloton_csv", "fixture"];
const rank = (source: string) => {
  const i = SOURCE_PRIORITY.indexOf(source);
  return i === -1 ? SOURCE_PRIORITY.length : i;
};

export interface MetricRow {
  date: ISODate;
  kind: string;
  value: number;
  source: string;
  /** When the row was written, ms since epoch (the most recent write wins a tie). */
  writtenAt?: number;
}

export interface Reconciled {
  date: ISODate;
  kind: string;
  value: number;
  source: string;
  /** How many sources had a usable value for this day. */
  sources: number;
}

/** Is this value a real measurement, or the absence of one? */
export function isRecorded(kind: string, value: number): boolean {
  if (!Number.isFinite(value)) return false;
  const floor = NOT_RECORDED_BELOW[kind];
  return floor == null ? true : value >= floor;
}

/** The value to use for one day and kind, or null when no source recorded it. */
export function reconcileOne(rows: MetricRow[]): Reconciled | null {
  const usable = rows.filter((r) => isRecorded(r.kind, r.value));
  if (!usable.length) return null;
  const first = usable[0]!;
  const rule = ruleFor(first.kind);
  const sorted = [...usable].sort((a, b) => {
    if (rule === "total") return b.value - a.value || rank(a.source) - rank(b.source);
    return rank(a.source) - rank(b.source) || (b.writtenAt ?? 0) - (a.writtenAt ?? 0);
  });
  const pick = sorted[0]!;
  return { date: first.date, kind: first.kind, value: pick.value, source: pick.source, sources: new Set(usable.map((r) => r.source)).size };
}

/** Every day and kind in `rows`, reconciled. */
export function reconcile(rows: MetricRow[]): Reconciled[] {
  const groups = new Map<string, MetricRow[]>();
  for (const r of rows) {
    const k = `${r.date}|${r.kind}`;
    const g = groups.get(k);
    if (g) g.push(r);
    else groups.set(k, [r]);
  }
  const out: Reconciled[] = [];
  for (const g of groups.values()) {
    const r = reconcileOne(g);
    if (r) out.push(r);
  }
  return out;
}

/**
 * When the same source re-sends a day: daily totals never go down (a send
 * covering only part of the day mustn't replace the whole day), readings take
 * the newer value.
 */
export function storedValue(kind: string, existing: number | null, incoming: number): number {
  if (existing == null || ruleFor(kind) !== "total") return incoming;
  return Math.max(existing, incoming);
}

export interface WeightRow {
  date: ISODate;
  weightKg: number;
  source: string;
  /** Insertion order: the earlier row is the earlier weigh-in of the day. */
  id: number;
}

/**
 * One weight per day: a weight typed by hand wins (he chose to record it), then
 * the earliest weigh-in, which is the standard morning reading the trend assumes.
 * Oldest first.
 */
export function reconcileWeights(rows: WeightRow[]): Array<{ date: ISODate; weightKg: number; source: string }> {
  const byDate = new Map<string, WeightRow>();
  for (const r of [...rows].sort((a, b) => a.id - b.id)) {
    const have = byDate.get(r.date);
    if (!have || (r.source === "manual" && have.source !== "manual")) byDate.set(r.date, r);
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date)).map(({ date, weightKg, source }) => ({ date, weightKg, source }));
}

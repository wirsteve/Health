/**
 * Apple Health import:
 *  1. `importAppleHealthExport` — streams an export.zip (or bare export.xml) from the Health
 *     app's "Export All Health Data" through fflate's streaming Unzip + sax (strict mode).
 *     sax never expands DTD-declared entities, attribute values are length-capped, and the
 *     element count is capped, so the internal DTD in export.xml is inert.
 *  2. `normalizeIngest` — JSON push endpoint payloads (iOS Shortcuts, "Health Auto Export").
 *
 * Dates are taken *as written* (the local date in "2024-01-15 07:01:00 -0500"), never
 * re-zoned, so a reading belongs to the day the user experienced it.
 */
import { sha256Hex } from "./sha256";
import sax from "sax";
import { Unzip, UnzipInflate, type UnzipFile } from "fflate";
import { isClinicalRecordPath, labsFromFiles, type LabResult } from "./fhir-labs";
import type { DietKind, HealthImportResult, HealthMetricKind } from "./types";
import { EXTRA_AVERAGE_RANGE, EXTRA_BY_HK, EXTRA_DP, EXTRA_SUM_RANGE, type ExtraAverageKind, type ExtraSumKind } from "./apple-health-metrics";

type Workout = HealthImportResult["workouts"][number];
type SumKind = "steps" | "active_kcal" | DietKind | ExtraSumKind;
type AverageKind = "resting_hr" | "hrv_sdnn" | "vo2max" | "body_fat_pct" | ExtraAverageKind;
/** Sleep stages kept as their own daily totals (hours). */
export type SleepStage = "deep" | "rem";

/** Apple Health dietary types (written by MyFitnessPal, Lose It!, Cronometer, ...). */
const DIET_TYPES: Record<string, DietKind> = {
  HKQuantityTypeIdentifierDietaryEnergyConsumed: "diet_kcal",
  HKQuantityTypeIdentifierDietaryProtein: "diet_protein_g",
  HKQuantityTypeIdentifierDietaryCarbohydrates: "diet_carbs_g",
  HKQuantityTypeIdentifierDietaryFatTotal: "diet_fat_g",
  HKQuantityTypeIdentifierDietaryFiber: "diet_fiber_g",
};

function toGrams(value: number, unit: string | undefined): number {
  const u = (unit ?? "g").toLowerCase();
  return u === "g" ? value : u === "mg" ? value / 1000 : u === "kg" ? value * 1000 : u === "oz" ? value * 28.349523125 : NaN;
}

export const LB_TO_KG = 0.45359237;
const KJ_PER_KCAL = 4.184;
const MAX_ELEMENTS = 5_000_000;
const MAX_ATTR_LEN = 2048;
const MAX_PARSE_ERRORS = 1000;
const SLEEP_SESSION_GAP_MS = 3 * 3600_000;
const MAX_CLINICAL_FILES = 20_000;
const MAX_CLINICAL_BYTES = 512 * 1024;

export const RANGES = {
  weightKg: [30, 300],
  hr: [25, 220],
  hrv: [1, 400],
  vo2max: [10, 90],
  bodyFatPct: [3, 70],
  sleepHours: [0, 16],
  steps: [0, 100_000],
  activeKcal: [0, 10_000],
  dietKcal: [0, 15_000],
  dietGrams: [0, 2_000],
} as const satisfies Record<string, readonly [number, number]>;

const AVERAGE_RANGE: Record<AverageKind, readonly [number, number]> = {
  resting_hr: RANGES.hr,
  hrv_sdnn: RANGES.hrv,
  vo2max: RANGES.vo2max,
  body_fat_pct: RANGES.bodyFatPct,
  ...EXTRA_AVERAGE_RANGE,
};

function sumRange(kind: SumKind): readonly [number, number] {
  if (kind === "steps") return RANGES.steps;
  if (kind === "active_kcal") return RANGES.activeKcal;
  if (kind === "diet_kcal") return RANGES.dietKcal;
  if (kind in EXTRA_SUM_RANGE) return EXTRA_SUM_RANGE[kind as ExtraSumKind];
  return RANGES.dietGrams;
}

/** Decimal places a stored value keeps. */
function places(kind: string): number {
  if (kind in EXTRA_DP) return EXTRA_DP[kind]!;
  return kind.endsWith("_g") ? 1 : 0;
}

const inRange = (v: number, [lo, hi]: readonly [number, number]) => Number.isFinite(v) && v >= lo && v <= hi;
const round = (n: number, dp: number) => Math.round(n * 10 ** dp) / 10 ** dp;

// ---------------------------------------------------------------------------
// Date helpers
// ---------------------------------------------------------------------------
const APPLE_DATE = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?))?\s*(Z|[+-]\d{2}:?\d{2})?$/;

/** Parse "2024-01-15 07:01:00 -0500" (or ISO) to { date: "2024-01-15", ms }. */
export function parseAppleDate(s: string | undefined | null): { date: string; ms: number } | null {
  if (!s) return null;
  const m = APPLE_DATE.exec(s.trim());
  if (!m) return null;
  const date = m[1]!;
  const time = m[2] ?? "00:00:00";
  let tz = m[3] ?? "Z";
  if (tz !== "Z" && !tz.includes(":")) tz = `${tz.slice(0, 3)}:${tz.slice(3)}`;
  const ms = Date.parse(`${date}T${time.length === 5 ? `${time}:00` : time}${tz}`);
  if (!Number.isFinite(ms)) return null;
  return { date, ms };
}

// ---------------------------------------------------------------------------
// Aggregation shared by the XML importer and JSON ingest
// ---------------------------------------------------------------------------
export class DailyAggregator {
  private weights = new Map<string, { ms: number; kg: number }>();
  private averages = new Map<string, { sum: number; n: number }>(); // `${kind}|${date}`
  private sourceSums = new Map<string, Map<string, number>>(); // `${kind}|${date}` -> source -> sum
  private sleepIntervals = new Map<string, Array<{ start: number; end: number; endDate: string }>>(); // source -> intervals
  private stageIntervals = new Map<string, Array<{ start: number; end: number; stage: SleepStage }>>(); // source -> staged intervals
  private directSleep = new Map<string, number>(); // date -> hours (already aggregated sources)
  private directStages = new Map<string, number>(); // `${stage}|${date}` -> hours
  workouts: Workout[] = [];

  addWeight(date: string, ms: number, kg: number): boolean {
    if (!inRange(kg, RANGES.weightKg)) return false;
    const cur = this.weights.get(date);
    if (!cur || ms < cur.ms) this.weights.set(date, { ms, kg });
    return true;
  }

  addAverage(kind: AverageKind, date: string, value: number): boolean {
    if (!inRange(value, AVERAGE_RANGE[kind])) return false;
    const k = `${kind}|${date}`;
    const cur = this.averages.get(k) ?? { sum: 0, n: 0 };
    cur.sum += value;
    cur.n += 1;
    this.averages.set(k, cur);
    return true;
  }

  addSourceSum(kind: SumKind, date: string, source: string, value: number): boolean {
    if (!Number.isFinite(value) || value < 0) return false;
    const k = `${kind}|${date}`;
    let bySource = this.sourceSums.get(k);
    if (!bySource) this.sourceSums.set(k, (bySource = new Map()));
    bySource.set(source, (bySource.get(source) ?? 0) + value);
    return true;
  }

  addSleepInterval(source: string, start: number, end: number, endDate: string, stage?: SleepStage): boolean {
    if (!(end > start) || end - start > 24 * 3600_000) return false;
    let list = this.sleepIntervals.get(source);
    if (!list) this.sleepIntervals.set(source, (list = []));
    list.push({ start, end, endDate });
    if (stage) {
      let staged = this.stageIntervals.get(source);
      if (!staged) this.stageIntervals.set(source, (staged = []));
      staged.push({ start, end, stage });
    }
    return true;
  }

  /** Hours of one sleep stage already totalled for a night (Health Auto Export). */
  addSleepStageHours(date: string, stage: SleepStage, hours: number): boolean {
    if (!Number.isFinite(hours) || hours < 0) return false;
    const k = `${stage}|${date}`;
    this.directStages.set(k, (this.directStages.get(k) ?? 0) + hours);
    return true;
  }

  addSleepHours(date: string, hours: number): boolean {
    if (!Number.isFinite(hours) || hours < 0) return false;
    this.directSleep.set(date, (this.directSleep.get(date) ?? 0) + hours);
    return true;
  }

  /**
   * Per source: merge overlapping asleep intervals, group into sessions, attribute to wake-up date.
   * Stage hours (deep, REM) follow the session they fall in, so a stage before midnight
   * counts toward the same night as the rest of that sleep.
   */
  private sleepByDate(): { total: Map<string, number>; stages: Map<string, number> } {
    const best = new Map<string, number>();
    const bestStages = new Map<string, number>(); // `${stage}|${date}` -> hours
    for (const [source, list] of this.sleepIntervals) {
      list.sort((a, b) => a.start - b.start);
      const merged: Array<{ start: number; end: number; endDate: string }> = [];
      for (const iv of list) {
        const last = merged[merged.length - 1];
        if (last && iv.start <= last.end) {
          if (iv.end > last.end) {
            last.end = iv.end;
            last.endDate = iv.endDate;
          }
        } else {
          merged.push({ ...iv });
        }
      }
      const perDate = new Map<string, number>();
      const sessions: Array<{ ms: number; endDate: string; firstStart: number; lastEnd: number }> = [];
      for (const b of merged) {
        const session = sessions[sessions.length - 1];
        if (session && b.start - session.lastEnd <= SLEEP_SESSION_GAP_MS) {
          session.ms += b.end - b.start;
          session.lastEnd = b.end;
          session.endDate = b.endDate;
        } else {
          sessions.push({ ms: b.end - b.start, endDate: b.endDate, firstStart: b.start, lastEnd: b.end });
        }
      }
      for (const s of sessions) perDate.set(s.endDate, (perDate.get(s.endDate) ?? 0) + s.ms);
      for (const [date, ms] of perDate) best.set(date, Math.max(best.get(date) ?? 0, ms / 3600_000));

      const perStage = new Map<string, number>();
      for (const iv of this.stageIntervals.get(source) ?? []) {
        const s = sessions.find((x) => iv.start >= x.firstStart && iv.start <= x.lastEnd);
        if (!s) continue;
        const k = `${iv.stage}|${s.endDate}`;
        perStage.set(k, (perStage.get(k) ?? 0) + (iv.end - iv.start));
      }
      for (const [k, ms] of perStage) bestStages.set(k, Math.max(bestStages.get(k) ?? 0, ms / 3600_000));
    }
    for (const [date, h] of this.directSleep) best.set(date, Math.max(best.get(date) ?? 0, h));
    for (const [k, h] of this.directStages) bestStages.set(k, Math.max(bestStages.get(k) ?? 0, h));
    return { total: best, stages: bestStages };
  }

  result(stats: HealthImportResult["stats"]): HealthImportResult {
    const metrics: HealthImportResult["metrics"] = [];
    for (const [k, { sum, n }] of this.averages) {
      const [kind, date] = k.split("|") as [AverageKind, string];
      metrics.push({ date, kind, value: round(sum / n, Math.max(1, places(kind))) });
    }
    for (const [k, bySource] of this.sourceSums) {
      const [kind, date] = k.split("|") as [SumKind, string];
      // Each source keeps its own total; the largest wins, so phone + watch (or two food apps) never double up.
      const max = Math.max(...bySource.values());
      if (!inRange(max, sumRange(kind))) {
        stats.skipped += 1;
        continue;
      }
      metrics.push({ date, kind, value: round(max, places(kind)) });
    }
    const sleep = this.sleepByDate();
    for (const [date, hours] of sleep.total) {
      if (!inRange(hours, RANGES.sleepHours)) {
        stats.skipped += 1;
        continue;
      }
      metrics.push({ date, kind: "sleep_hours", value: round(hours, 2) });
    }
    for (const [k, hours] of sleep.stages) {
      const [stage, date] = k.split("|") as [SleepStage, string];
      if (!inRange(hours, RANGES.sleepHours)) continue;
      const kind: HealthMetricKind = stage === "deep" ? "sleep_deep_h" : "sleep_rem_h";
      metrics.push({ date, kind, value: round(hours, 2) });
    }
    metrics.sort((a, b) => (a.date === b.date ? a.kind.localeCompare(b.kind) : a.date.localeCompare(b.date)));
    const weights = [...this.weights.entries()]
      .map(([date, { kg }]) => ({ date, weightKg: round(kg, 2) }))
      .sort((a, b) => a.date.localeCompare(b.date));
    const workouts = [...this.workouts].sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
    return { weights, metrics, workouts, stats };
  }
}

// ---------------------------------------------------------------------------
// Workouts
// ---------------------------------------------------------------------------
export const DISCIPLINES: Record<string, string> = {
  HKWorkoutActivityTypeCycling: "cycling",
  HKWorkoutActivityTypeWalking: "walking",
  HKWorkoutActivityTypeRunning: "running",
  HKWorkoutActivityTypeYoga: "yoga",
  HKWorkoutActivityTypeTraditionalStrengthTraining: "strength",
  HKWorkoutActivityTypeFunctionalStrengthTraining: "strength",
  HKWorkoutActivityTypeFlexibility: "stretching",
  HKWorkoutActivityTypeMindAndBody: "meditation",
};

export function toKcal(value: number, unit: string | undefined): number {
  return unit && /kj/i.test(unit) ? value / KJ_PER_KCAL : value; // "kcal" | "Cal"
}

export function toKm(value: number, unit: string | undefined): number | null {
  switch ((unit ?? "km").toLowerCase()) {
    case "km":
      return value;
    case "m":
      return value / 1000;
    case "mi":
      return value * 1.609344;
    case "yd":
      return value * 0.0009144;
    case "ft":
      return value * 0.0003048;
    default:
      return null;
  }
}

function toSeconds(value: number, unit: string | undefined): number {
  switch ((unit ?? "min").toLowerCase()) {
    case "s":
    case "sec":
      return value;
    case "hr":
    case "h":
      return value * 3600;
    default:
      return value * 60;
  }
}

interface PendingWorkout {
  attrs: Record<string, string>;
  energyKcal: number | null;
  distanceKm: number | null;
  avgHr: number | null;
}

function finishWorkout(w: PendingWorkout): Workout | null {
  const a = w.attrs;
  const start = parseAppleDate(a.startDate);
  if (!start) return null;
  const end = parseAppleDate(a.endDate);
  const durVal = Number(a.duration);
  let durationSec = Number.isFinite(durVal) && durVal > 0 ? toSeconds(durVal, a.durationUnit) : end ? (end.ms - start.ms) / 1000 : NaN;
  if (!Number.isFinite(durationSec) || durationSec <= 0 || durationSec > 24 * 3600) return null;
  durationSec = Math.round(durationSec);

  let caloriesEst = w.energyKcal;
  const te = Number(a.totalEnergyBurned);
  if (caloriesEst == null && Number.isFinite(te) && te > 0) caloriesEst = toKcal(te, a.totalEnergyBurnedUnit);
  let distanceKm = w.distanceKm;
  const td = Number(a.totalDistance);
  if (distanceKm == null && Number.isFinite(td) && td > 0) distanceKm = toKm(td, a.totalDistanceUnit);

  const type = a.workoutActivityType ?? "unknown";
  const hash = sha256Hex(`${a.startDate}|${type}|${a.duration ?? durationSec}`).slice(0, 20);
  return {
    externalId: `ah-${hash}`,
    startedAt: new Date(start.ms),
    durationSec,
    discipline: DISCIPLINES[type] ?? "other",
    caloriesEst: caloriesEst != null && caloriesEst > 0 && caloriesEst < 10_000 ? Math.round(caloriesEst) : null,
    distanceKm: distanceKm != null && distanceKm > 0 && distanceKm < 1000 ? round(distanceKm, 2) : null,
    avgHr: w.avgHr != null && inRange(w.avgHr, RANGES.hr) ? Math.round(w.avgHr) : null,
    sourceName: a.sourceName ?? null,
  };
}

// ---------------------------------------------------------------------------
// XML streaming
// ---------------------------------------------------------------------------
const SLEEP_ASLEEP = /^HKCategoryValueSleepAnalysisAsleep/;

class ExportXmlHandler {
  readonly agg = new DailyAggregator();
  readonly stats = { recordsSeen: 0, recordsUsed: 0, skipped: 0 };
  private parser: sax.SAXParser;
  private decoder = new TextDecoder("utf-8");
  private elements = 0;
  private errors = 0;
  private workout: PendingWorkout | null = null;
  private sinceMs: number | null;

  constructor(since?: Date) {
    this.sinceMs = since ? since.getTime() : null;
    // strict=true; no custom entities are ever registered, so DTD entity declarations are inert.
    this.parser = sax.parser(true, { trim: false, normalize: false, position: false });
    this.parser.onopentag = (node) => this.open(node as sax.Tag);
    this.parser.onclosetag = (name) => this.close(name);
    this.parser.onerror = (err) => {
      this.errors += 1;
      if (this.errors > MAX_PARSE_ERRORS) throw new Error(`Apple Health export is not valid XML: ${err.message.split("\n")[0]}`);
      // Recover: clear the error and keep going (e.g. a stray unknown entity).
      (this.parser as unknown as { error: Error | null }).error = null;
    };
  }

  write(chunk: Uint8Array): void {
    const text = this.decoder.decode(chunk, { stream: true });
    if (text) this.parser.write(text);
  }

  end(): void {
    const tail = this.decoder.decode();
    if (tail) this.parser.write(tail);
    try {
      this.parser.close();
    } catch {
      // Truncated file: keep what was parsed.
    }
  }

  private keep(ms: number): boolean {
    return this.sinceMs == null || ms >= this.sinceMs;
  }

  private open(node: sax.Tag): void {
    this.elements += 1;
    if (this.elements > MAX_ELEMENTS) throw new Error("Apple Health export has too many records (limit 5,000,000)");
    const attrs = node.attributes as Record<string, string>;
    for (const k in attrs) {
      if ((attrs[k]?.length ?? 0) > MAX_ATTR_LEN) {
        if (node.name === "Record" || node.name === "Workout") {
          this.stats.recordsSeen += 1;
          this.stats.skipped += 1;
        }
        return;
      }
    }
    switch (node.name) {
      case "Record":
        this.stats.recordsSeen += 1;
        this.record(attrs);
        return;
      case "Workout":
        this.stats.recordsSeen += 1;
        this.workout = { attrs, energyKcal: null, distanceKm: null, avgHr: null };
        return;
      case "WorkoutStatistics":
        if (this.workout) this.workoutStat(attrs);
        return;
      default:
        return;
    }
  }

  private close(name: string): void {
    if (name !== "Workout" || !this.workout) return;
    const w = finishWorkout(this.workout);
    this.workout = null;
    if (!w || !this.keep(w.startedAt.getTime())) {
      this.stats.skipped += 1;
      return;
    }
    this.agg.workouts.push(w);
    this.stats.recordsUsed += 1;
  }

  private workoutStat(a: Record<string, string>): void {
    const w = this.workout!;
    const sum = Number(a.sum);
    switch (a.type) {
      case "HKQuantityTypeIdentifierActiveEnergyBurned":
        if (Number.isFinite(sum)) w.energyKcal = toKcal(sum, a.unit);
        break;
      case "HKQuantityTypeIdentifierDistanceWalkingRunning":
      case "HKQuantityTypeIdentifierDistanceCycling":
      case "HKQuantityTypeIdentifierDistanceSwimming":
      case "HKQuantityTypeIdentifierDistanceWheelchair":
        if (Number.isFinite(sum)) w.distanceKm = toKm(sum, a.unit);
        break;
      case "HKQuantityTypeIdentifierHeartRate": {
        const avg = Number(a.average);
        if (Number.isFinite(avg)) w.avgHr = avg;
        break;
      }
    }
  }

  private record(a: Record<string, string>): void {
    const type = a.type;
    let used = false;
    let relevant = true;
    const start = parseAppleDate(a.startDate);
    const source = a.sourceName ?? "unknown";
    const value = Number(a.value);

    switch (type) {
      case "HKQuantityTypeIdentifierBodyMass": {
        if (!start || !this.keep(start.ms)) break;
        const unit = (a.unit ?? "").toLowerCase();
        const kg = unit === "lb" ? value * LB_TO_KG : unit === "kg" ? value : unit === "g" ? value / 1000 : NaN;
        used = this.agg.addWeight(start.date, start.ms, kg);
        break;
      }
      case "HKQuantityTypeIdentifierRestingHeartRate":
        if (start && this.keep(start.ms)) used = this.agg.addAverage("resting_hr", start.date, value);
        break;
      case "HKQuantityTypeIdentifierHeartRateVariabilitySDNN":
        if (start && this.keep(start.ms)) used = this.agg.addAverage("hrv_sdnn", start.date, value);
        break;
      case "HKQuantityTypeIdentifierVO2Max":
        if (start && this.keep(start.ms)) used = this.agg.addAverage("vo2max", start.date, value);
        break;
      case "HKQuantityTypeIdentifierBodyFatPercentage":
        // Stored as a fraction (0.282) with unit "%".
        if (start && this.keep(start.ms)) used = this.agg.addAverage("body_fat_pct", start.date, value <= 1 ? value * 100 : value);
        break;
      case "HKQuantityTypeIdentifierStepCount":
        if (start && this.keep(start.ms) && value <= RANGES.steps[1]) used = this.agg.addSourceSum("steps", start.date, source, value);
        break;
      case "HKQuantityTypeIdentifierActiveEnergyBurned":
        if (start && this.keep(start.ms)) used = this.agg.addSourceSum("active_kcal", start.date, source, toKcal(value, a.unit));
        break;
      case "HKQuantityTypeIdentifierDietaryEnergyConsumed":
        if (start && this.keep(start.ms)) used = this.agg.addSourceSum("diet_kcal", start.date, source, toKcal(value, a.unit));
        break;
      case "HKQuantityTypeIdentifierDietaryProtein":
      case "HKQuantityTypeIdentifierDietaryCarbohydrates":
      case "HKQuantityTypeIdentifierDietaryFatTotal":
      case "HKQuantityTypeIdentifierDietaryFiber":
        if (start && this.keep(start.ms)) used = this.agg.addSourceSum(DIET_TYPES[type]!, start.date, source, toGrams(value, a.unit));
        break;
      case "HKCategoryTypeIdentifierSleepAnalysis": {
        if (!SLEEP_ASLEEP.test(a.value ?? "")) {
          relevant = false; // InBed / Awake
          break;
        }
        const end = parseAppleDate(a.endDate);
        const stage = a.value === "HKCategoryValueSleepAnalysisAsleepDeep" ? "deep" : a.value === "HKCategoryValueSleepAnalysisAsleepREM" ? "rem" : undefined;
        if (start && end && this.keep(end.ms)) used = this.agg.addSleepInterval(source, start.ms, end.ms, end.date, stage);
        break;
      }
      case "HKCategoryTypeIdentifierAppleStandHour":
        if (a.value !== "HKCategoryValueAppleStandHourStood") {
          relevant = false;
          break;
        }
        if (start && this.keep(start.ms)) used = this.agg.addSourceSum("stand_hours", start.date, source, 1);
        break;
      default: {
        const extra = type ? EXTRA_BY_HK.get(type) : undefined;
        if (!extra) {
          relevant = false;
          break;
        }
        if (!start || !this.keep(start.ms)) break;
        const v = extra.m.convert(value, a.unit);
        used = extra.mode === "average" ? this.agg.addAverage(extra.m.kind, start.date, v) : this.agg.addSourceSum(extra.m.kind, start.date, source, v);
      }
    }
    if (used) this.stats.recordsUsed += 1;
    else if (relevant) this.stats.skipped += 1;
  }
}

/** Anything the importer can read: a whole file, a Node stream, or (in a browser) chunks from File.stream(). */
export type HealthExportInput = Uint8Array | NodeJS.ReadableStream | AsyncIterable<Uint8Array | string>;

// No `Buffer` here, so the importer also runs in a browser (the pocket page).
async function* chunksOf(input: HealthExportInput): AsyncGenerator<Uint8Array> {
  if (input instanceof Uint8Array) {
    const CHUNK = 1 << 20;
    for (let i = 0; i < input.length; i += CHUNK) yield input.subarray(i, i + CHUNK);
    return;
  }
  for await (const c of input as AsyncIterable<Uint8Array | string>) {
    yield typeof c === "string" ? new TextEncoder().encode(c) : c;
  }
}

/**
 * Import an Apple Health export (export.zip or export.xml).
 * `stats.recordsSeen` counts every <Record>/<Workout>; `recordsUsed` those that contributed;
 * `skipped` relevant ones rejected (bad value, out of range, before `since`).
 */
export async function importAppleHealthExport(
  input: HealthExportInput,
  opts: { isZip?: boolean; since?: Date; labs?: boolean } = {},
): Promise<HealthImportResult & { labs?: LabResult[] }> {
  const handler = new ExportXmlHandler(opts.since);
  let isZip = opts.isZip;
  let unzip: Unzip | null = null;
  let foundXml = false;
  let pendingError: unknown = null;
  const clinical: string[] = [];

  /** Clinical records (lab results) only when asked: a few small JSON files, each capped. */
  const readClinical = (file: UnzipFile) => {
    if (clinical.length >= MAX_CLINICAL_FILES) return;
    const parts: Uint8Array[] = [];
    let size = 0;
    file.ondata = (err, data, final) => {
      if (err || size > MAX_CLINICAL_BYTES) return;
      size += data.length;
      parts.push(data);
      if (final && size <= MAX_CLINICAL_BYTES) {
        const all = new Uint8Array(size);
        let at = 0;
        for (const p of parts) {
          all.set(p, at);
          at += p.length;
        }
        clinical.push(new TextDecoder().decode(all));
      }
    };
    file.start();
  };

  const setupZip = () => {
    unzip = new Unzip((file) => {
      const name = file.name.replace(/\\/g, "/");
      if (opts.labs && isClinicalRecordPath(name)) return readClinical(file);
      if (foundXml || !/(^|\/)export\.xml$/i.test(name)) return; // ignore export_cda.xml, ECG csv, routes, ...
      foundXml = true;
      file.ondata = (err, data, final) => {
        if (pendingError) return;
        if (err) {
          pendingError = err;
          return;
        }
        try {
          handler.write(data);
          if (final) handler.end();
        } catch (e) {
          pendingError = e;
        }
      };
      file.start();
    });
    unzip.register(UnzipInflate);
  };

  for await (const chunk of chunksOf(input)) {
    if (isZip === undefined) {
      isZip = chunk.length >= 4 && chunk[0] === 0x50 && chunk[1] === 0x4b && chunk[2] === 0x03 && chunk[3] === 0x04;
    }
    if (isZip) {
      if (!unzip) setupZip();
      (unzip as unknown as Unzip).push(chunk, false);
    } else {
      handler.write(chunk);
    }
    if (pendingError) throw pendingError;
  }
  if (isZip) {
    if (unzip) (unzip as Unzip).push(new Uint8Array(0), true);
    if (pendingError) throw pendingError;
    if (!foundXml) throw new Error("No export.xml found in the Apple Health archive");
  } else {
    handler.end();
  }
  const result = handler.agg.result(handler.stats);
  return opts.labs ? { ...result, labs: labsFromFiles(clinical) } : result;
}

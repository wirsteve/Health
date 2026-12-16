/**
 * The Apple Health numbers read beyond the original few: one table shared by
 * the export.xml parser and the Health Auto Export push, so both name, convert
 * and range-check a reading the same way.
 *
 * `hae` lists the metric names Health Auto Export may use. They are the Health
 * app's display names in snake_case; where the app has used more than one
 * spelling, every known one is listed. An unknown name is ignored, never guessed.
 */

export type ExtraAverageKind =
  | "walking_hr"
  | "hr_recovery"
  | "resp_rate"
  | "spo2_pct"
  | "wrist_temp_c"
  | "bp_systolic"
  | "bp_diastolic"
  | "lean_mass_kg"
  | "waist_cm";

export type ExtraSumKind =
  | "resting_kcal"
  | "exercise_min"
  | "stand_hours"
  | "distance_km"
  | "diet_sodium_mg"
  | "diet_satfat_g"
  | "diet_sugar_g"
  | "diet_water_ml";

type Convert = (value: number, unit: string | undefined) => number;

interface Metric<K> {
  kind: K;
  /** Health Auto Export metric names. */
  hae: string[];
  /** export.xml record type. */
  hk?: string;
  convert: Convert;
  range: readonly [number, number];
  /** Decimal places kept. */
  dp: number;
}

const u = (unit: string | undefined, fallback: string) => (unit ?? fallback).trim().toLowerCase().replace(/\s+/g, "_");

const same: Convert = (v) => v;
const kcal: Convert = (v, unit) => (/kj/i.test(unit ?? "") ? v / 4.184 : v);
const kg: Convert = (v, unit) => ({ kg: v, lb: v * 0.45359237, lbs: v * 0.45359237, g: v / 1000 })[u(unit, "kg")] ?? NaN;
const cm: Convert = (v, unit) => ({ cm: v, m: v * 100, mm: v / 10, in: v * 2.54, ft: v * 30.48 })[u(unit, "cm")] ?? NaN;
const km: Convert = (v, unit) => ({ km: v, m: v / 1000, mi: v * 1.609344, yd: v * 0.0009144, ft: v * 0.0003048 })[u(unit, "km")] ?? NaN;
const minutes: Convert = (v, unit) => ({ min: v, s: v / 60, sec: v / 60, hr: v * 60, h: v * 60 })[u(unit, "min")] ?? NaN;
const ml: Convert = (v, unit) =>
  ({ ml: v, l: v * 1000, fl_oz: v * 29.5735, fl_oz_us: v * 29.5735, "fl_oz(us)": v * 29.5735, cup: v * 236.588, cup_us: v * 236.588 })[u(unit, "ml")] ?? NaN;
const mg: Convert = (v, unit) => ({ mg: v, g: v * 1000, mcg: v / 1000, µg: v / 1000 })[u(unit, "mg")] ?? NaN;
const grams: Convert = (v, unit) => ({ g: v, mg: v / 1000, kg: v * 1000, oz: v * 28.349523125 })[u(unit, "g")] ?? NaN;
/** Apple stores a percentage as a fraction (0.97); some exports send 97. */
const percent: Convert = (v) => (v <= 1 ? v * 100 : v);
const celsius: Convert = (v, unit) => (/f/i.test(unit ?? "") ? ((v - 32) * 5) / 9 : v);

export const EXTRA_AVERAGES: Metric<ExtraAverageKind>[] = [
  { kind: "walking_hr", hae: ["walking_heart_rate_average", "walking_heart_rate"], hk: "HKQuantityTypeIdentifierWalkingHeartRateAverage", convert: same, range: [30, 200], dp: 0 },
  { kind: "hr_recovery", hae: ["cardio_recovery", "heart_rate_recovery", "heart_rate_recovery_one_minute"], hk: "HKQuantityTypeIdentifierHeartRateRecoveryOneMinute", convert: same, range: [1, 100], dp: 0 },
  { kind: "resp_rate", hae: ["respiratory_rate"], hk: "HKQuantityTypeIdentifierRespiratoryRate", convert: same, range: [4, 60], dp: 1 },
  { kind: "spo2_pct", hae: ["blood_oxygen_saturation", "oxygen_saturation", "blood_oxygen"], hk: "HKQuantityTypeIdentifierOxygenSaturation", convert: percent, range: [70, 100], dp: 1 },
  { kind: "wrist_temp_c", hae: ["apple_sleeping_wrist_temperature", "sleeping_wrist_temperature", "wrist_temperature"], hk: "HKQuantityTypeIdentifierAppleSleepingWristTemperature", convert: celsius, range: [30, 42], dp: 2 },
  { kind: "bp_systolic", hae: [], hk: "HKQuantityTypeIdentifierBloodPressureSystolic", convert: same, range: [60, 260], dp: 0 },
  { kind: "bp_diastolic", hae: [], hk: "HKQuantityTypeIdentifierBloodPressureDiastolic", convert: same, range: [30, 160], dp: 0 },
  { kind: "lean_mass_kg", hae: ["lean_body_mass"], hk: "HKQuantityTypeIdentifierLeanBodyMass", convert: kg, range: [20, 200], dp: 1 },
  { kind: "waist_cm", hae: ["waist_circumference"], hk: "HKQuantityTypeIdentifierWaistCircumference", convert: cm, range: [40, 250], dp: 1 },
];

export const EXTRA_SUMS: Metric<ExtraSumKind>[] = [
  { kind: "resting_kcal", hae: ["basal_energy_burned", "resting_energy", "basal_energy"], hk: "HKQuantityTypeIdentifierBasalEnergyBurned", convert: kcal, range: [0, 6_000], dp: 0 },
  { kind: "exercise_min", hae: ["apple_exercise_time", "exercise_time", "exercise_minutes"], hk: "HKQuantityTypeIdentifierAppleExerciseTime", convert: minutes, range: [0, 1_440], dp: 0 },
  // In export.xml stand hours are a category (one record per hour stood), handled by the parser.
  { kind: "stand_hours", hae: ["apple_stand_hour", "stand_hours"], convert: same, range: [0, 24], dp: 0 },
  { kind: "distance_km", hae: ["walking_running_distance", "distance_walking_running"], hk: "HKQuantityTypeIdentifierDistanceWalkingRunning", convert: km, range: [0, 200], dp: 2 },
  { kind: "diet_sodium_mg", hae: ["sodium", "dietary_sodium"], hk: "HKQuantityTypeIdentifierDietarySodium", convert: mg, range: [0, 30_000], dp: 0 },
  { kind: "diet_satfat_g", hae: ["saturated_fat", "dietary_fat_saturated"], hk: "HKQuantityTypeIdentifierDietaryFatSaturated", convert: grams, range: [0, 1_000], dp: 1 },
  { kind: "diet_sugar_g", hae: ["dietary_sugar", "sugar"], hk: "HKQuantityTypeIdentifierDietarySugar", convert: grams, range: [0, 2_000], dp: 1 },
  { kind: "diet_water_ml", hae: ["dietary_water", "water"], hk: "HKQuantityTypeIdentifierDietaryWater", convert: ml, range: [0, 15_000], dp: 0 },
];

export type ExtraMetric = { mode: "average"; m: Metric<ExtraAverageKind> } | { mode: "sum"; m: Metric<ExtraSumKind> };

function index(key: (m: Metric<string>) => string[]): Map<string, ExtraMetric> {
  const map = new Map<string, ExtraMetric>();
  for (const m of EXTRA_AVERAGES) for (const k of key(m)) map.set(k, { mode: "average", m });
  for (const m of EXTRA_SUMS) for (const k of key(m)) map.set(k, { mode: "sum", m });
  return map;
}

/** Extra metrics by Health Auto Export name. */
export const EXTRA_BY_HAE = index((m) => m.hae);
/** Extra metrics by export.xml record type. */
export const EXTRA_BY_HK = index((m) => (m.hk ? [m.hk] : []));

export const EXTRA_AVERAGE_RANGE = Object.fromEntries(EXTRA_AVERAGES.map((m) => [m.kind, m.range])) as Record<ExtraAverageKind, readonly [number, number]>;
export const EXTRA_SUM_RANGE = Object.fromEntries(EXTRA_SUMS.map((m) => [m.kind, m.range])) as Record<ExtraSumKind, readonly [number, number]>;
export const EXTRA_DP: Record<string, number> = Object.fromEntries([...EXTRA_AVERAGES, ...EXTRA_SUMS].map((m) => [m.kind, m.dp]));

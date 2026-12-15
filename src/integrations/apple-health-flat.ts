/**
 * The simple one-day format an iPhone Shortcut sends (or copies) from Apple
 * Health: a flat object such as
 *
 *   { "weight": "201.4 lb", "steps": "8,412", "sleep": 25200, "resting_hr": 61, "calories": "1,850 kcal", "protein": "96 g" }
 *
 * Shortcuts often turn numbers into text with units or thousands separators,
 * so every value may be a number or text; the first number in the text is
 * used. Values outside believable ranges are skipped, not stored. No
 * validation library, so the phone app can bundle it.
 */
import { DailyAggregator, LB_TO_KG } from "./apple-health";
import type { HealthImportResult } from "./types";

/** Keys a Shortcut may use, each with the names people are likely to type. */
const KEYS = {
  weight: ["weight", "weight_lb", "weight_kg", "body_mass", "bodymass"],
  steps: ["steps", "step_count", "stepcount"],
  sleep: ["sleep", "sleep_hours", "sleep_minutes", "sleep_seconds", "sleep_analysis"],
  restingHr: ["resting_hr", "resting_heart_rate", "restinghr", "rhr"],
  hrv: ["hrv", "heart_rate_variability"],
  activeKcal: ["active_kcal", "active_energy", "active_calories", "move"],
  // Food a diary app such as MyFitnessPal wrote to Health.
  dietKcal: ["calories", "food_calories", "calories_eaten", "dietary_energy", "energy_consumed"],
  protein: ["protein", "protein_g", "dietary_protein"],
  carbs: ["carbs", "carbs_g", "carbohydrates"],
  fat: ["fat", "fat_g", "total_fat"],
  fiber: ["fiber", "fibre", "fiber_g"],
} as const;
const ALL_KEYS = new Set<string>(Object.values(KEYS).flat());

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** The first number in a value: 201.4, "201.4 lb", "8,412" or "61 count/min". */
export function numberIn(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v !== "string") return null;
  const m = /-?\d+(?:\.\d+)?/.exec(v.replace(/(\d),(?=\d{3}\b)/g, "$1"));
  return m ? Number(m[0]) : null;
}

/**
 * The parts of a value that may hold several samples: a JSON array, or the
 * text a Shortcut writes when a list of Health samples goes in one field (one
 * sample per line). A single value comes back as one part.
 */
export function partsOf(v: unknown): unknown[] {
  if (Array.isArray(v)) return v.flatMap(partsOf);
  if (typeof v === "string" && /[\r\n]/.test(v)) return v.split(/\r?\n|\r/).map((l) => l.trim()).filter((l) => l !== "");
  return [v];
}

/** The total of every sample in a value (see `partsOf`), or null when none is a number. */
export function sumIn(v: unknown): number | null {
  const ns = partsOf(v).map(numberIn).filter((n): n is number => n !== null);
  return ns.length ? ns.reduce((a, b) => a + b, 0) : null;
}

/** Sleep in hours from hours, minutes or seconds: the key or the size of the number decides. */
export function sleepHoursFrom(key: string, v: unknown): number | null {
  const n = numberIn(v);
  if (n === null || n < 0) return null;
  const text = typeof v === "string" ? v.toLowerCase() : "";
  if (key === "sleep_seconds" || /\bs(ec|econds?)?\b/.test(text)) return n / 3600;
  if (key === "sleep_minutes" || /\bmin/.test(text)) return n / 60;
  if (key === "sleep_hours" || /\bh(r|rs|ours?)?\b/.test(text)) return n;
  // A bare number: more than a day's hours is minutes, more than a day's minutes is seconds.
  return n > 1440 ? n / 3600 : n > 24 ? n / 60 : n;
}

/** True when the object looks like the flat format (at least one known key). */
export function isFlatHealth(o: unknown): o is Record<string, unknown> {
  return typeof o === "object" && o !== null && !Array.isArray(o) && Object.keys(o).some((k) => ALL_KEYS.has(norm(k)));
}

const norm = (k: string) => k.trim().toLowerCase().replace(/[\s-]+/g, "_");

/**
 * One day's numbers. `date` in the object (YYYY-MM-DD) wins; otherwise
 * `today`. Throws when nothing usable is in it, so the sender sees why.
 */
export function parseFlatHealth(raw: unknown, today: string): HealthImportResult {
  if (!isFlatHealth(raw)) throw new Error("No Apple Health numbers found. Expected keys such as weight, steps, sleep or resting_hr.");
  const o = Object.fromEntries(Object.entries(raw).map(([k, v]) => [norm(k), v]));
  const date = typeof o.date === "string" && ISO.test(o.date.slice(0, 10)) ? o.date.slice(0, 10) : today;
  const agg = new DailyAggregator();
  const stats = { recordsSeen: 0, recordsUsed: 0, skipped: 0 };
  const take = (ok: boolean) => {
    stats.recordsSeen += 1;
    if (ok) stats.recordsUsed += 1;
    else stats.skipped += 1;
  };
  const first = (names: readonly string[]) => names.find((k) => o[k] !== undefined && o[k] !== null && o[k] !== "");

  const wk = first(KEYS.weight);
  if (wk) {
    const n = numberIn(o[wk]);
    const text = `${typeof o[wk] === "string" ? o[wk] : ""} ${typeof o.weight_unit === "string" ? o.weight_unit : ""}`.toLowerCase();
    const kg = wk === "weight_kg" || /\bkg\b/.test(text);
    take(n !== null && agg.addWeight(date, 0, kg ? n : n * LB_TO_KG));
  }
  const sk = first(KEYS.steps);
  if (sk) {
    const n = sumIn(o[sk]);
    take(n !== null && n <= 100_000 && agg.addSourceSum("steps", date, "shortcut", Math.round(n)));
  }
  const slk = first(KEYS.sleep);
  if (slk) {
    const hs = partsOf(o[slk]).map((p) => sleepHoursFrom(slk, p)).filter((n): n is number => n !== null);
    const h = hs.length ? hs.reduce((a, b) => a + b, 0) : null;
    take(h !== null && h <= 16 && agg.addSleepHours(date, Math.round(h * 100) / 100));
  }
  const rk = first(KEYS.restingHr);
  if (rk) {
    const n = numberIn(o[rk]);
    take(n !== null && agg.addAverage("resting_hr", date, n));
  }
  const hk = first(KEYS.hrv);
  if (hk) {
    const n = numberIn(o[hk]);
    take(n !== null && agg.addAverage("hrv_sdnn", date, n));
  }
  const ak = first(KEYS.activeKcal);
  if (ak) {
    const n = sumIn(o[ak]);
    take(n !== null && n <= 10_000 && agg.addSourceSum("active_kcal", date, "shortcut", n));
  }
  const ck = first(KEYS.dietKcal);
  if (ck) {
    const n = sumIn(o[ck]);
    const kj = typeof o[ck] === "string" && /\bkj\b/i.test(o[ck] as string);
    const kcal = n === null ? null : kj ? n / 4.184 : n;
    take(kcal !== null && kcal <= 15_000 && agg.addSourceSum("diet_kcal", date, "shortcut", Math.round(kcal)));
  }
  for (const [names, kind] of [[KEYS.protein, "diet_protein_g"], [KEYS.carbs, "diet_carbs_g"], [KEYS.fat, "diet_fat_g"], [KEYS.fiber, "diet_fiber_g"]] as const) {
    const k = first(names);
    if (!k) continue;
    const n = sumIn(o[k]);
    take(n !== null && n <= 2_000 && agg.addSourceSum(kind, date, "shortcut", Math.round(n * 10) / 10));
  }
  const r = agg.result(stats);
  if (!r.weights.length && !r.metrics.length) throw new Error("The Apple Health numbers were missing or outside believable ranges, so nothing was saved.");
  return r;
}

/**
 * What the phone app's "Paste from Apple Health" button reads: the JSON a
 * Shortcut copies, or plain lines such as "steps: 8412" if the Shortcut
 * copied text instead.
 */
export function parseHealthText(text: string, today: string): HealthImportResult {
  const t = text.trim();
  if (!t) throw new Error("Nothing to paste. Run the Apple Health shortcut first, then try again.");
  let raw: unknown = null;
  try {
    raw = JSON.parse(t);
  } catch {
    const o: Record<string, string> = {};
    for (const line of t.split(/\r?\n/)) {
      const m = /^\s*"?([A-Za-z][\w \-]*?)"?\s*[:=]\s*"?(.*?)"?,?\s*$/.exec(line);
      if (m) o[m[1]!] = m[2]!;
    }
    raw = o;
  }
  return parseFlatHealth(raw, today);
}

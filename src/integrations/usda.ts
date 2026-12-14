/**
 * USDA FoodData Central (FDC) client: search + food detail, normalized to FoodRecord.
 *
 * - Base: https://api.nal.usda.gov/fdc, auth via `?api_key=` query parameter.
 * - Nutrient values are per 100 g (Foundation, SR Legacy, Survey/FNDDS, and Branded
 *   `foodNutrients`); Branded `labelNutrients` are per serving.
 * - Three nutrient shapes are normalized: search (`nutrientId`/`value`), full detail
 *   (`nutrient.id`/`amount`) and abridged (`number`/`amount`).
 * - The API key is never logged and is scrubbed from any thrown error message.
 */
import type { Nutrients } from "@/core/types";
import { detectAllergens } from "@/core/meals/allergens";
import type { FetchLike, FoodRecord } from "./types";

const FDC_BASE = "https://api.nal.usda.gov/fdc/v1";
const TIMEOUT_MS = 10_000;
const KJ_PER_KCAL = 4.184;

export type FdcDataType = "Foundation" | "SR Legacy" | "Survey (FNDDS)" | "Branded";

export interface UsdaOptions {
  apiKey: string;
  fetchImpl?: FetchLike;
}

export interface UsdaSearchOptions extends UsdaOptions {
  pageSize?: number;
  dataTypes?: FdcDataType[];
}

const ID = {
  energyKcal: 1008,
  energyAtwaterSpecific: 2048,
  energyAtwaterGeneral: 2047,
  energyKj: 1062,
  protein: 1003,
  fat: 1004,
  carbs: 1005,
  fiber: 1079,
  sugarsNlea: 2000,
  sugarsTotal: 1063,
  addedSugars: 1235,
  satFat: 1258,
  sodium: 1093,
} as const;

/** Legacy nutrient *numbers* (abridged format) -> nutrient ids. */
const NUMBER_TO_ID: Record<string, number> = {
  "208": ID.energyKcal,
  "958": ID.energyAtwaterSpecific,
  "957": ID.energyAtwaterGeneral,
  "268": ID.energyKj,
  "203": ID.protein,
  "204": ID.fat,
  "205": ID.carbs,
  "291": ID.fiber,
  "269": ID.sugarsNlea,
  "539": ID.addedSugars,
  "606": ID.satFat,
  "307": ID.sodium,
};

const ALL_KEYS: Array<keyof Nutrients> = ["kcal", "proteinG", "carbsG", "fatG", "fiberG", "satFatG", "sodiumMg", "sugarG", "addedSugarG"];
const REQUIRED: Array<keyof Nutrients> = ["kcal", "proteinG", "carbsG", "fatG"];

function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function round(n: number, dp = 2): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

/** Remove the API key (raw, URL-encoded, or as an api_key= param) from a message. */
function scrub(message: string, apiKey: string): string {
  let out = message.replace(/api_key=[^&\s"']*/gi, "api_key=***");
  if (apiKey) {
    for (const variant of new Set([apiKey, encodeURIComponent(apiKey)])) {
      if (variant) out = out.split(variant).join("***");
    }
  }
  return out;
}

export class UsdaError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "UsdaError";
  }
}

async function fdcRequest(path: string, opts: UsdaOptions, init: { method: "GET" | "POST"; query?: Record<string, string>; body?: unknown }): Promise<unknown | null> {
  if (!opts.apiKey) throw new UsdaError("USDA FoodData Central API key is not configured");
  const fetchImpl = opts.fetchImpl ?? (globalThis.fetch as FetchLike);
  const params = new URLSearchParams(init.query ?? {});
  params.set("api_key", opts.apiKey);
  const url = `${FDC_BASE}${path}?${params.toString()}`;

  let res: Response;
  try {
    res = await fetchImpl(url, {
      method: init.method,
      headers: { Accept: "application/json", ...(init.body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const name = (e as Error)?.name;
    if (name === "TimeoutError" || name === "AbortError") throw new UsdaError("USDA FoodData Central request timed out");
    throw new UsdaError(scrub(`USDA FoodData Central request failed: ${(e as Error)?.message ?? String(e)}`, opts.apiKey));
  }

  if (res.status === 404) return null;
  if (res.status === 429) throw new UsdaError("rate_limited", 429);
  if (res.status === 401 || res.status === 403) throw new UsdaError("USDA FoodData Central rejected the API key", res.status);
  if (!res.ok) throw new UsdaError(`USDA FoodData Central error: HTTP ${res.status}`, res.status);

  const text = await res.text();
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // api.data.gov sometimes returns rate-limit pages as HTTP 200 + HTML.
    throw new UsdaError("USDA FoodData Central returned a non-JSON response (possibly rate limited)", res.status);
  }
}

/** Collapse all nutrient shapes into id -> value (first occurrence wins). */
function nutrientMap(list: unknown): Map<number, { value: number; unit: string | null }> {
  const out = new Map<number, { value: number; unit: string | null }>();
  if (!Array.isArray(list)) return out;
  for (const raw of list) {
    if (!raw || typeof raw !== "object") continue;
    const r = raw as Record<string, unknown>;
    const nested = (r.nutrient && typeof r.nutrient === "object" ? r.nutrient : null) as Record<string, unknown> | null;
    let id = num(r.nutrientId) ?? num(nested?.id);
    if (id == null) {
      const number = str(r.nutrientNumber) ?? str(r.number) ?? str(nested?.number);
      if (number) id = NUMBER_TO_ID[number] ?? null;
    }
    const value = num(r.value) ?? num(r.amount);
    if (id == null || value == null) continue;
    const unit = str(r.unitName) ?? str(nested?.unitName);
    if (!out.has(id)) out.set(id, { value, unit });
  }
  return out;
}

function per100FromNutrients(list: unknown): Record<keyof Nutrients, number | null> {
  const m = nutrientMap(list);
  const get = (...ids: number[]): number | null => {
    for (const id of ids) {
      const v = m.get(id);
      if (v) return v.value;
    }
    return null;
  };
  let kcal: number | null = null;
  for (const id of [ID.energyKcal, ID.energyAtwaterSpecific, ID.energyAtwaterGeneral]) {
    const v = m.get(id);
    if (v) {
      kcal = v.unit && /kj/i.test(v.unit) ? v.value / KJ_PER_KCAL : v.value;
      break;
    }
  }
  if (kcal == null) {
    const kj = m.get(ID.energyKj);
    if (kj) kcal = kj.value / KJ_PER_KCAL;
  }
  return {
    kcal,
    proteinG: get(ID.protein),
    carbsG: get(ID.carbs),
    fatG: get(ID.fat),
    fiberG: get(ID.fiber),
    sugarG: get(ID.sugarsNlea, ID.sugarsTotal),
    addedSugarG: get(ID.addedSugars),
    satFatG: get(ID.satFat),
    sodiumMg: get(ID.sodium),
  };
}

function fromLabel(label: unknown): Record<keyof Nutrients, number | null> | null {
  if (!label || typeof label !== "object") return null;
  const l = label as Record<string, unknown>;
  const v = (k: string): number | null => {
    const e = l[k];
    if (e && typeof e === "object") return num((e as Record<string, unknown>).value);
    return num(e);
  };
  const out = {
    kcal: v("calories"),
    proteinG: v("protein"),
    carbsG: v("carbohydrates"),
    fatG: v("fat"),
    fiberG: v("fiber"),
    sugarG: v("sugars"),
    addedSugarG: v("addedSugars") ?? v("addedSugar"),
    satFatG: v("saturatedFat"),
    sodiumMg: v("sodium"),
  };
  return Object.values(out).some((x) => x != null) ? out : null;
}

function finalize(v: Record<keyof Nutrients, number | null>): { nutrients: Nutrients; missing: string[] } {
  const missing: string[] = [];
  const out: Record<string, number | null> = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  for (const k of ALL_KEYS) {
    const val = v[k];
    if (val == null) {
      missing.push(k);
      if (!REQUIRED.includes(k)) out[k] = null;
    } else {
      out[k] = k === "kcal" || k === "sodiumMg" ? Math.round(val) : round(val, 2);
    }
  }
  return { nutrients: out as unknown as Nutrients, missing };
}

const MAY_CONTAIN = /\b(may contain|may also contain|contains? traces|produced (in|on)|processed (in|on)|manufactured (in|on)|made (in|on) (a )?(facility|equipment|shared))\b/i;

function allergensFromIngredients(text: string | null): { contains: string[]; traces: string[] } {
  if (!text) return { contains: [], traces: [] };
  const idx = text.search(MAY_CONTAIN);
  const main = idx >= 0 ? text.slice(0, idx) : text;
  const tail = idx >= 0 ? text.slice(idx) : "";
  const contains = detectAllergens(main).contains;
  const traces = tail ? detectAllergens(tail).contains.filter((a) => !contains.includes(a)) : [];
  return { contains, traces };
}

function titleCase(s: string): string {
  // FDC descriptions for branded foods are often ALL CAPS.
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

/** Map a search hit or a detail record to a FoodRecord. */
export function mapFdcFood(food: Record<string, unknown>): FoodRecord {
  const dataType = str(food.dataType);
  const per100Raw = per100FromNutrients(food.foodNutrients);
  const per100 = finalize(per100Raw);
  const per100Any = ALL_KEYS.some((k) => per100Raw[k] != null);
  const label = dataType === "Branded" ? fromLabel(food.labelNutrients) : null;

  const servingSize = num(food.servingSize);
  const servingUnitRaw = str(food.servingSizeUnit);
  const servingUnit = servingUnitRaw ? (/^(g|grm)$/i.test(servingUnitRaw) ? "g" : /^(ml|mlt)$/i.test(servingUnitRaw) ? "ml" : servingUnitRaw.toLowerCase()) : null;
  const household = str(food.householdServingFullText);

  let chosen = per100;
  let servingDesc = "100 g";
  let servingGrams: number | null = 100;
  let confidence: FoodRecord["confidence"] = "database";
  if (label) {
    chosen = finalize(label);
    confidence = "label";
    const sizeText = servingSize != null && servingUnit ? `${round(servingSize, 1)} ${servingUnit}` : null;
    servingDesc = household && sizeText ? `${household} (${sizeText})` : (household ?? sizeText ?? "1 serving");
    servingGrams = servingSize != null && servingUnit === "g" ? servingSize : null;
  }

  const ingredientsText = str(food.ingredients);
  const allergens = allergensFromIngredients(ingredientsText);
  const fdcId = num(food.fdcId);

  return {
    ...chosen.nutrients,
    name: titleCase(str(food.description) ?? `FDC ${fdcId ?? "food"}`),
    brand: str(food.brandName) ?? str(food.brandOwner),
    barcode: str(food.gtinUpc),
    source: "usda",
    sourceId: fdcId != null ? String(fdcId) : null,
    servingDesc,
    servingGrams,
    per100g: per100Any ? per100.nutrients : null,
    allergens: allergens.contains,
    allergenTraces: allergens.traces,
    ingredientsText,
    confidence,
    missing: chosen.missing,
  };
}

/** Search FDC. Returns mapped foods (search hits carry per-100 g nutrients only). */
export async function searchFoods(query: string, opts: UsdaSearchOptions): Promise<FoodRecord[]> {
  const q = query.trim();
  if (!q) return [];
  const pageSize = Math.min(Math.max(Math.floor(opts.pageSize ?? 10), 1), 200);
  const body: Record<string, unknown> = { query: q, pageSize, pageNumber: 1 };
  if (opts.dataTypes?.length) body.dataType = opts.dataTypes;
  const json = await fdcRequest("/foods/search", opts, { method: "POST", body });
  if (!json || typeof json !== "object") return [];
  const foods = (json as { foods?: unknown }).foods;
  if (!Array.isArray(foods)) return [];
  return foods.filter((f): f is Record<string, unknown> => !!f && typeof f === "object").map(mapFdcFood);
}

/** Food details by FDC id. Returns null when not found. */
export async function getFood(fdcId: number | string, opts: UsdaOptions): Promise<FoodRecord | null> {
  const id = String(fdcId).trim();
  if (!/^\d{1,10}$/.test(id)) throw new UsdaError("Invalid FDC id");
  const json = await fdcRequest(`/food/${id}`, opts, { method: "GET" });
  if (!json || typeof json !== "object") return null;
  return mapFdcFood(json as Record<string, unknown>);
}

/**
 * Open Food Facts barcode lookup.
 *
 * - API: GET https://world.openfoodfacts.org/api/v2/product/{barcode}.json?fields=...
 *   (commas in `fields` must NOT be URL-escaped).
 * - A descriptive User-Agent ("AppName/Version (contact)") is mandatory.
 * - Rate limit: ~15 product reads / minute / IP. Callers should cache by barcode.
 * - Data is ODbL; fine to cache privately, attribution required if redistributed.
 *
 * Unknown nutrient values are reported in `missing` and never invented. Because
 * `Nutrients` requires numeric kcal/protein/carbs/fat, those four fall back to 0 *and* are
 * listed in `missing` so the UI can show "unknown"; optional nutrients are `null`.
 */
import type { Nutrients } from "@/core/types";
import type { FetchLike, FoodRecord } from "./types";

const OFF_BASE = "https://world.openfoodfacts.org/api/v2/product/";
const OFF_FIELDS = [
  "code",
  "product_name",
  "brands",
  "serving_size",
  "serving_quantity",
  "nutriments",
  "allergens_tags",
  "traces_tags",
  "ingredients_text",
  "nutrition_data_per",
].join(",");
const TIMEOUT_MS = 10_000;
const KJ_PER_KCAL = 4.184;

type NutrientKey = keyof Nutrients;

/** OFF nutriment base name -> our field, plus a multiplier from OFF units (g) to ours. */
const NUTRIENT_MAP: Array<{ key: Exclude<NutrientKey, "kcal">; off: string; factor: number }> = [
  { key: "proteinG", off: "proteins", factor: 1 },
  { key: "carbsG", off: "carbohydrates", factor: 1 },
  { key: "fatG", off: "fat", factor: 1 },
  { key: "fiberG", off: "fiber", factor: 1 },
  { key: "satFatG", off: "saturated-fat", factor: 1 },
  { key: "sodiumMg", off: "sodium", factor: 1000 },
  { key: "sugarG", off: "sugars", factor: 1 },
  { key: "addedSugarG", off: "added-sugars", factor: 1 },
];

const REQUIRED: NutrientKey[] = ["kcal", "proteinG", "carbsG", "fatG"];
const ALL_KEYS: NutrientKey[] = ["kcal", "proteinG", "carbsG", "fatG", "fiberG", "satFatG", "sodiumMg", "sugarG", "addedSugarG"];

const ALLERGEN_TAGS: Record<string, string> = {
  "en:peanuts": "peanut",
  "en:nuts": "tree_nut",
  "en:almonds": "tree_nut",
  "en:hazelnuts": "tree_nut",
  "en:cashew-nuts": "tree_nut",
  "en:walnuts": "tree_nut",
  "en:pecan-nuts": "tree_nut",
  "en:pistachio-nuts": "tree_nut",
  "en:macadamia-nuts": "tree_nut",
  "en:brazil-nuts": "tree_nut",
  "en:milk": "milk",
  "en:eggs": "egg",
  "en:gluten": "gluten",
  "en:wheat": "wheat",
  "en:soybeans": "soy",
  "en:fish": "fish",
  "en:crustaceans": "shellfish",
  "en:molluscs": "shellfish",
  "en:sesame-seeds": "sesame",
};

const WHEAT_WORDS = /\b(wheat|spelt|durum|semolina|farro|kamut|einkorn|emmer)\b/i;

/** Accepts a number or numeric string; anything else -> null. */
function num(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v.trim().replace(",", "."));
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function round(n: number, dp = 2): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

export function mapOffAllergenTags(tags: unknown, ingredientsText: string | null): string[] {
  if (!Array.isArray(tags)) return [];
  const out = new Set<string>();
  for (const t of tags) {
    if (typeof t !== "string") continue;
    const mapped = ALLERGEN_TAGS[t.toLowerCase()];
    if (mapped) out.add(mapped);
    if (mapped === "wheat") out.add("gluten");
    if (mapped === "gluten" && ingredientsText && WHEAT_WORDS.test(ingredientsText)) out.add("wheat");
  }
  return [...out];
}

function isValidBarcode(barcode: string): boolean {
  return /^\d{8,14}$/.test(barcode);
}

/** Energy in kcal for a suffix ("_serving" | "_100g"), converting from kJ if needed. */
function energyKcal(n: Record<string, unknown>, suffix: string): number | null {
  const kcal = num(n[`energy-kcal${suffix}`]);
  if (kcal != null) return kcal;
  const kj = num(n[`energy-kj${suffix}`]) ?? num(n[`energy${suffix}`]); // OFF "energy" is kJ
  return kj != null ? kj / KJ_PER_KCAL : null;
}

function sodiumG(n: Record<string, unknown>, suffix: string): number | null {
  const sodium = num(n[`sodium${suffix}`]);
  if (sodium != null) return sodium;
  const salt = num(n[`salt${suffix}`]);
  return salt != null ? salt / 2.5 : null;
}

/** Raw values (our units) for one basis, null where unknown. */
function readBasis(n: Record<string, unknown>, suffix: string): Record<NutrientKey, number | null> {
  const out = { kcal: energyKcal(n, suffix) } as Record<NutrientKey, number | null>;
  for (const m of NUTRIENT_MAP) {
    const raw = m.off === "sodium" ? sodiumG(n, suffix) : num(n[`${m.off}${suffix}`]);
    out[m.key] = raw != null ? raw * m.factor : null;
  }
  return out;
}

function hasAny(v: Record<NutrientKey, number | null>): boolean {
  return ALL_KEYS.some((k) => v[k] != null);
}

function toNutrients(v: Record<NutrientKey, number | null>): { nutrients: Nutrients; missing: string[] } {
  const missing: string[] = [];
  const nutrients: Nutrients = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  for (const k of ALL_KEYS) {
    const val = v[k];
    if (val == null) {
      missing.push(k);
      if (!REQUIRED.includes(k)) (nutrients as unknown as Record<string, number | null>)[k] = null;
    } else {
      (nutrients as unknown as Record<string, number>)[k] = k === "kcal" || k === "sodiumMg" ? Math.round(val) : round(val, 2);
    }
  }
  return { nutrients, missing };
}

async function offFetch(url: string, fetchImpl: FetchLike, userAgent: string): Promise<Response> {
  try {
    return await fetchImpl(url, {
      method: "GET",
      headers: { "User-Agent": userAgent, Accept: "application/json" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const name = (e as Error)?.name;
    if (name === "TimeoutError" || name === "AbortError") throw new Error("Open Food Facts request timed out");
    throw new Error(`Open Food Facts request failed: ${(e as Error)?.message ?? String(e)}`);
  }
}

/**
 * Look up a packaged food by barcode. Returns null when the product is unknown.
 * Throws Error("rate_limited") on HTTP 429.
 */
export async function lookupBarcode(
  barcode: string,
  opts: { fetchImpl?: FetchLike; userAgent: string },
): Promise<FoodRecord | null> {
  const code = barcode.trim();
  if (!isValidBarcode(code)) throw new Error("Invalid barcode: expected 8-14 digits");
  if (!opts.userAgent?.trim()) throw new Error("Open Food Facts requires a User-Agent");
  const fetchImpl = opts.fetchImpl ?? (globalThis.fetch as FetchLike);

  // Commas in `fields` must stay unescaped.
  const url = `${OFF_BASE}${code}.json?fields=${OFF_FIELDS}`;
  const res = await offFetch(url, fetchImpl, opts.userAgent);
  if (res.status === 429) throw new Error("rate_limited");
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Open Food Facts error: HTTP ${res.status}`);

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new Error("Open Food Facts returned an unexpected (non-JSON) response");
  }
  if (!body || typeof body !== "object") return null;
  const env = body as { status?: unknown; product?: unknown };
  if (num(env.status) === 0 || !env.product || typeof env.product !== "object") return null;
  const p = env.product as Record<string, unknown>;

  const n = (p.nutriments && typeof p.nutriments === "object" ? p.nutriments : {}) as Record<string, unknown>;
  const per100Raw = readBasis(n, "_100g");
  const servingRaw = readBasis(n, "_serving");
  const servingQty = num(p.serving_quantity);
  const servingSize = typeof p.serving_size === "string" && p.serving_size.trim() ? p.serving_size.trim() : null;

  // Fill per-serving gaps from per-100g when the serving weight is known.
  if (servingQty != null && servingQty > 0) {
    for (const k of ALL_KEYS) {
      const v100 = per100Raw[k];
      if (servingRaw[k] == null && v100 != null) servingRaw[k] = (v100 * servingQty) / 100;
    }
  }
  const useServing = hasAny(servingRaw);

  const chosen = useServing ? servingRaw : per100Raw;
  const { nutrients, missing } = toNutrients(chosen);
  const per100g = hasAny(per100Raw) ? toNutrients(per100Raw).nutrients : null;

  const ingredientsText = typeof p.ingredients_text === "string" && p.ingredients_text.trim() ? p.ingredients_text.trim() : null;
  const brands = typeof p.brands === "string" ? p.brands.split(",")[0]?.trim() || null : null;
  const name = typeof p.product_name === "string" && p.product_name.trim() ? p.product_name.trim() : `Product ${code}`;

  let servingDesc = "100 g";
  let servingGrams: number | null = 100;
  if (useServing) {
    servingDesc = servingSize ?? (servingQty != null ? `${servingQty} g` : "1 serving");
    servingGrams = servingQty != null && servingQty > 0 ? servingQty : null;
  }

  return {
    ...nutrients,
    name,
    brand: brands,
    barcode: typeof p.code === "string" && p.code ? p.code : code,
    source: "off",
    sourceId: typeof p.code === "string" && p.code ? p.code : code,
    servingDesc,
    servingGrams,
    per100g,
    allergens: mapOffAllergenTags(p.allergens_tags, ingredientsText),
    allergenTraces: mapOffAllergenTags(p.traces_tags, ingredientsText),
    ingredientsText,
    confidence: "label",
    missing,
  };
}

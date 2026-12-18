import { eq, ilike } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { lookupBarcode } from "@/integrations/openfoodfacts";
import { searchFoods as usdaSearch } from "@/integrations/usda";
import type { FoodRecord, LlmImage } from "@/integrations/types";
import { getLlm } from "@/integrations/llm";
import { checkItems, LABEL_REMINDER } from "@/core/meals/allergens";
import { COMMON_FOODS } from "@/core/food/common-foods";
import { getPermissions } from "./integrations";
import { getProfile } from "./profile";
import type { LogItemInput } from "./nutrition";

export type FoodRow = typeof schema.foods.$inferSelect;

function rowToRecord(r: FoodRow): FoodRecord {
  return {
    name: r.name,
    brand: r.brand,
    barcode: r.barcode,
    source: r.source as FoodRecord["source"],
    sourceId: r.sourceId,
    servingDesc: r.servingDesc,
    servingGrams: r.servingGrams,
    per100g: null,
    kcal: r.kcal,
    proteinG: r.proteinG,
    carbsG: r.carbsG,
    fatG: r.fatG,
    fiberG: r.fiberG ?? undefined,
    satFatG: r.satFatG ?? undefined,
    sodiumMg: r.sodiumMg ?? undefined,
    sugarG: r.sugarG ?? undefined,
    addedSugarG: r.addedSugarG ?? undefined,
    allergens: r.allergens,
    allergenTraces: r.allergenTraces,
    ingredientsText: r.ingredientsText,
    confidence: r.source === "off" || r.source === "label_photo" ? "label" : r.source === "usda" ? "database" : "estimate",
    missing: [],
  };
}

export async function saveFood(f: FoodRecord) {
  const values = {
    name: f.name,
    brand: f.brand,
    barcode: f.barcode,
    source: f.source,
    sourceId: f.sourceId,
    servingDesc: f.servingDesc,
    servingGrams: f.servingGrams,
    kcal: f.kcal,
    proteinG: f.proteinG,
    carbsG: f.carbsG,
    fatG: f.fatG,
    fiberG: f.fiberG ?? null,
    satFatG: f.satFatG ?? null,
    sodiumMg: f.sodiumMg ?? null,
    sugarG: f.sugarG ?? null,
    addedSugarG: f.addedSugarG ?? null,
    allergens: f.allergens,
    allergenTraces: f.allergenTraces,
    ingredientsText: f.ingredientsText,
  };
  if (f.barcode) {
    const [row] = await getDb().insert(schema.foods).values(values).onConflictDoUpdate({ target: schema.foods.barcode, set: values }).returning();
    return row!;
  }
  const [row] = await getDb().insert(schema.foods).values(values).returning();
  return row!;
}

/** Household allergen check for a packaged/database food. */
export async function allergenCheck(f: Pick<FoodRecord, "name" | "allergens" | "allergenTraces" | "ingredientsText">) {
  const profile = await getProfile();
  const excluded = profile.dietary.householdAllergens;
  const check = checkItems([{ name: `${f.name} ${f.ingredientsText ?? ""}`, knownAllergens: f.allergens, traces: f.allergenTraces, checkLabel: true }], excluded);
  return {
    safe: check.allowed,
    warnings: check.flags.filter((x) => x.level !== "verify_label").map((x) => x.reason),
    reminders: [LABEL_REMINDER],
  };
}

export async function barcodeLookup(barcode: string) {
  const code = barcode.replace(/\D/g, "");
  const local = await getDb().select().from(schema.foods).where(eq(schema.foods.barcode, code));
  if (local[0]) {
    const rec = rowToRecord(local[0]);
    return { found: true as const, food: rec, foodId: local[0].id, allergen: await allergenCheck(rec), source: "saved" };
  }
  const perms = await getPermissions("openfoodfacts");
  if (!perms.barcodeLookup) return { found: false as const, error: "Barcode lookup is turned off in Settings." };
  try {
    const rec = await lookupBarcode(code, { userAgent: process.env.OFF_USER_AGENT || "PersonalCoach/0.1 (self-hosted personal app)" });
    if (!rec) return { found: false as const, error: "Product not found in Open Food Facts. Try a label photo or manual entry." };
    const row = await saveFood(rec);
    return { found: true as const, food: rec, foodId: row.id, allergen: await allergenCheck(rec), source: "openfoodfacts" };
  } catch (e) {
    const msg = (e as Error).message === "rate_limited" ? "Open Food Facts is busy — try again in a minute." : `Lookup failed: ${(e as Error).message}`;
    return { found: false as const, error: msg };
  }
}

/** Manual search: saved foods + built-in common foods + USDA (if a key is configured). */
export async function searchFoods(q: string) {
  const query = q.trim();
  if (query.length < 2) return { results: [], usdaAvailable: Boolean(process.env.USDA_FDC_API_KEY) };
  const saved = await getDb().select().from(schema.foods).where(ilike(schema.foods.name, `%${query}%`)).limit(10);
  const lower = query.toLowerCase();
  const common = COMMON_FOODS.filter((f) => f.name.toLowerCase().includes(lower) || f.aliases.some((a) => a.includes(lower))).slice(0, 10);
  let usda: FoodRecord[] = [];
  let usdaError: string | null = null;
  const key = process.env.USDA_FDC_API_KEY;
  if (key && (await getPermissions("usda")).search) {
    try {
      usda = await usdaSearch(query, { apiKey: key, pageSize: 10 });
    } catch (e) {
      usdaError = (e as Error).message;
    }
  }
  const results = [
    ...saved.map((r) => ({ kind: "saved" as const, id: String(r.id), food: rowToRecord(r) })),
    ...common.map((c) => ({
      kind: "common" as const,
      id: c.key,
      food: { name: c.name, brand: null, barcode: null, source: "builtin", sourceId: c.key, servingDesc: c.portion.description, servingGrams: c.portion.grams ?? null, per100g: null, ...c.nutrients, allergens: c.allergens, allergenTraces: [], ingredientsText: null, confidence: "estimate", missing: [] } as FoodRecord,
    })),
    ...usda.map((u) => ({ kind: "usda" as const, id: u.sourceId ?? u.name, food: u })),
  ];
  return { results, usdaAvailable: Boolean(key), usdaError };
}

export function recordToLogItem(f: FoodRecord, servings: number, foodId?: number): LogItemInput {
  const s = servings;
  const uncertainty = f.missing.length ? [`Not provided by source: ${f.missing.join(", ")}`] : [];
  return {
    description: `${f.brand ? `${f.brand} ` : ""}${f.name} (${s === 1 ? "" : `${s} × `}${f.servingDesc})`,
    quantity: s,
    unit: "serving",
    foodId: foodId ?? null,
    kcal: f.kcal * s,
    proteinG: f.proteinG * s,
    carbsG: f.carbsG * s,
    fatG: f.fatG * s,
    fiberG: f.fiberG != null ? f.fiberG * s : undefined,
    satFatG: f.satFatG != null ? f.satFatG * s : undefined,
    sodiumMg: f.sodiumMg != null ? f.sodiumMg * s : undefined,
    addedSugarG: f.addedSugarG != null ? f.addedSugarG * s : undefined,
    confidence: f.confidence,
    uncertainty,
  };
}

// ---------------------------------------------------------------------------
// Vision (meal photos & nutrition labels) — requires a configured LLM with permission.
// ---------------------------------------------------------------------------
const ITEM_SCHEMA = {
  type: "object",
  properties: {
    items: {
      type: "array",
      items: {
        type: "object",
        properties: {
          description: { type: "string" },
          portion: { type: "string" },
          kcal: { type: "number" },
          proteinG: { type: "number" },
          carbsG: { type: "number" },
          fatG: { type: "number" },
          fiberG: { type: "number" },
          sodiumMg: { type: "number" },
          satFatG: { type: "number" },
          addedSugarG: { type: "number" },
          uncertainty: { type: "string" },
        },
        required: ["description", "portion", "kcal", "proteinG", "carbsG", "fatG", "fiberG", "sodiumMg", "satFatG", "addedSugarG", "uncertainty"],
        additionalProperties: false,
      },
    },
    notes: { type: "string" },
  },
  required: ["items", "notes"],
  additionalProperties: false,
} as const;

interface VisionItems {
  items: Array<{ description: string; portion: string; kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG: number; sodiumMg: number; satFatG: number; addedSugarG: number; uncertainty: string }>;
  notes: string;
}

async function visionAllowed() {
  const llm = getLlm();
  const perms = await getPermissions("llm");
  if (!llm) return { llm: null, error: "Photo estimates need an AI provider. Configure one in .env, or log the meal by description or search instead." };
  if (!perms.photoEstimates) return { llm: null, error: "Photo estimates are turned off in Settings → Integrations." };
  return { llm, error: null };
}

const sane = (n: number, max: number) => (Number.isFinite(n) && n >= 0 ? Math.min(n, max) : 0);

/** Meal photo → itemized ESTIMATE. Always labelled photo_estimate; portions are always uncertain. */
export async function estimateFromPhoto(image: LlmImage, hint?: string): Promise<{ items: LogItemInput[]; notes: string } | { error: string }> {
  const { llm, error } = await visionAllowed();
  if (!llm) return { error: error! };
  const r = await llm.json<VisionItems>({
    system: "You estimate the nutrition of foods in a meal photo for a personal food log. Identify each distinct food, estimate a realistic portion using visual cues (plate size, utensils), and give nutrient estimates per item from typical USDA values. Be honest about uncertainty. Never invent foods you can't see. If the image doesn't show food, return no items.",
    prompt: `Estimate this meal.${hint ? ` The user says: "${hint.slice(0, 300)}"` : ""} Return JSON only.`,
    images: [image],
    schema: ITEM_SCHEMA as unknown as Record<string, unknown>,
  });
  return {
    items: r.items.slice(0, 12).map((i) => ({
      description: `${i.description} (${i.portion})`,
      kcal: sane(i.kcal, 3000),
      proteinG: sane(i.proteinG, 250),
      carbsG: sane(i.carbsG, 400),
      fatG: sane(i.fatG, 250),
      fiberG: sane(i.fiberG, 80),
      sodiumMg: sane(i.sodiumMg, 8000),
      satFatG: sane(i.satFatG, 100),
      addedSugarG: sane(i.addedSugarG, 200),
      confidence: "photo_estimate" as const,
      uncertainty: ["Portion estimated from a photo", ...(i.uncertainty ? [i.uncertainty] : [])],
    })),
    notes: r.notes,
  };
}

const LABEL_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    servingDesc: { type: "string" },
    servingGrams: { type: ["number", "null"] },
    kcal: { type: "number" },
    proteinG: { type: "number" },
    carbsG: { type: "number" },
    fatG: { type: "number" },
    fiberG: { type: ["number", "null"] },
    satFatG: { type: ["number", "null"] },
    sodiumMg: { type: ["number", "null"] },
    sugarG: { type: ["number", "null"] },
    addedSugarG: { type: ["number", "null"] },
    ingredientsText: { type: ["string", "null"] },
    allergenStatement: { type: ["string", "null"] },
    readable: { type: "boolean" },
  },
  required: ["name", "servingDesc", "servingGrams", "kcal", "proteinG", "carbsG", "fatG", "fiberG", "satFatG", "sodiumMg", "sugarG", "addedSugarG", "ingredientsText", "allergenStatement", "readable"],
  additionalProperties: false,
} as const;

/** Nutrition-facts label photo → per-serving values transcribed from the label (user confirms before saving). */
export async function readLabelPhoto(image: LlmImage) {
  const { llm, error } = await visionAllowed();
  if (!llm) return { error: error! };
  const r = await llm.json<{ name: string; servingDesc: string; servingGrams: number | null; kcal: number; proteinG: number; carbsG: number; fatG: number; fiberG: number | null; satFatG: number | null; sodiumMg: number | null; sugarG: number | null; addedSugarG: number | null; ingredientsText: string | null; allergenStatement: string | null; readable: boolean }>({
    system: "Transcribe a US Nutrition Facts label exactly as printed, per ONE serving. Do not estimate missing values — use null. Also transcribe the ingredient list and any allergen statement ('Contains…', 'May contain…', 'Made in a facility…') verbatim if visible. Set readable=false if the label can't be read.",
    prompt: "Read this nutrition label. Return JSON only.",
    images: [image],
    schema: LABEL_SCHEMA as unknown as Record<string, unknown>,
  });
  if (!r.readable) return { error: "The label wasn't readable. Try a closer, well-lit photo, or enter the numbers manually." };
  const text = `${r.ingredientsText ?? ""} ${r.allergenStatement ?? ""}`.toLowerCase();
  const allergens: string[] = [];
  const traces: string[] = [];
  const mayPart = text.split(/may contain|made in a facility|processed in a facility|shared equipment/)[1] ?? "";
  if (/peanut/.test(text.replace(mayPart, ""))) allergens.push("peanut");
  if (/tree nut|almond|cashew|walnut|pecan|hazelnut|pistachio|macadamia/.test(text.replace(mayPart, ""))) allergens.push("tree_nut");
  if (/peanut/.test(mayPart)) traces.push("peanut");
  if (/tree nut|almond|cashew|walnut|pecan|hazelnut|pistachio|macadamia/.test(mayPart)) traces.push("tree_nut");
  const food: FoodRecord = {
    name: r.name || "Labelled food",
    brand: null,
    barcode: null,
    source: "label_photo",
    sourceId: null,
    servingDesc: r.servingDesc || "1 serving",
    servingGrams: r.servingGrams,
    per100g: null,
    kcal: r.kcal,
    proteinG: r.proteinG,
    carbsG: r.carbsG,
    fatG: r.fatG,
    fiberG: r.fiberG ?? undefined,
    satFatG: r.satFatG ?? undefined,
    sodiumMg: r.sodiumMg ?? undefined,
    sugarG: r.sugarG ?? undefined,
    addedSugarG: r.addedSugarG ?? undefined,
    allergens,
    allergenTraces: traces,
    ingredientsText: r.ingredientsText,
    confidence: "label",
    missing: (["fiberG", "satFatG", "sodiumMg", "addedSugarG"] as const).filter((k) => r[k] == null),
  };
  return { food, allergen: await allergenCheck(food), note: "Transcribed from your photo — please double-check the numbers before saving." };
}

/** Free text the deterministic parser couldn't match → LLM estimate (clearly an estimate). */
export async function estimateFromText(text: string): Promise<{ items: LogItemInput[]; notes: string } | { error: string }> {
  if (!(await getPermissions("llm")).textEstimates) return { error: "AI food text estimates are off in Settings." };
  const llm = getLlm();
  if (!llm) return { error: "No AI provider configured — use search or enter the numbers manually." };
  const r = await llm.json<VisionItems>({
    system: "You estimate nutrition for foods described in plain language, for a personal food log. Use typical USDA or chain-restaurant published values. If a portion isn't stated, assume a typical adult portion and say so in `uncertainty`. Never add foods that weren't mentioned.",
    prompt: `Foods: "${text.slice(0, 500)}". Return JSON only.`,
    schema: ITEM_SCHEMA as unknown as Record<string, unknown>,
  });
  return {
    items: r.items.slice(0, 12).map((i) => ({
      description: `${i.description} (${i.portion})`,
      kcal: sane(i.kcal, 3000),
      proteinG: sane(i.proteinG, 250),
      carbsG: sane(i.carbsG, 400),
      fatG: sane(i.fatG, 250),
      fiberG: sane(i.fiberG, 80),
      sodiumMg: sane(i.sodiumMg, 8000),
      satFatG: sane(i.satFatG, 100),
      addedSugarG: sane(i.addedSugarG, 200),
      confidence: "estimate" as const,
      uncertainty: [i.uncertainty || "AI estimate from description"],
    })),
    notes: r.notes,
  };
}

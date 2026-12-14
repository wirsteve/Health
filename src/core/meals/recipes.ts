import type { IngredientInfo, Nutrients, Recipe, RecipeDef, RecipeIngredient } from "../types";
import { INGREDIENTS } from "./ingredients";
import { RECIPE_DEFS } from "./recipes-data";
import { checkItems } from "./allergens";
import { round } from "../units";

const MASS: Record<string, number> = { g: 1, gram: 1, grams: 1, kg: 1000, oz: 28.3495, ounce: 28.3495, ounces: 28.3495, lb: 453.592, lbs: 453.592, pound: 453.592, pounds: 453.592 };

export function normalizeUnit(unit: string): string {
  const u = unit.trim().toLowerCase().replace(/\.$/, "");
  const map: Record<string, string> = {
    cups: "cup", c: "cup", tablespoon: "tbsp", tablespoons: "tbsp", tbsps: "tbsp", tbs: "tbsp", teaspoon: "tsp", teaspoons: "tsp", tsps: "tsp",
    cloves: "clove", slices: "slice", cans: "can", pieces: "each", piece: "each", whole: "each", medium: "each", large: "each", small: "each",
    milliliter: "ml", milliliters: "ml", mls: "ml", liter: "l", liters: "l", pinch: "pinch", pinches: "pinch", bunches: "bunch", heads: "head", stalks: "stalk", leaves: "leaf",
  };
  return map[u] ?? u;
}

export function toGrams(ing: IngredientInfo, qty: number, unit: string): number | null {
  const u = normalizeUnit(unit);
  if (u in MASS) return qty * MASS[u]!;
  if (u === "l" && ing.unitGrams.ml) return qty * 1000 * ing.unitGrams.ml;
  const g = ing.unitGrams[u];
  if (g !== undefined) return qty * g;
  return null;
}

const ZERO: Nutrients = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, satFatG: 0, sodiumMg: 0, sugarG: 0, addedSugarG: 0 };

export function scaleNutrients(n: Nutrients, factor: number): Nutrients {
  return {
    kcal: n.kcal * factor,
    proteinG: n.proteinG * factor,
    carbsG: n.carbsG * factor,
    fatG: n.fatG * factor,
    fiberG: (n.fiberG ?? 0) * factor,
    satFatG: (n.satFatG ?? 0) * factor,
    sodiumMg: (n.sodiumMg ?? 0) * factor,
    sugarG: (n.sugarG ?? 0) * factor,
    addedSugarG: (n.addedSugarG ?? 0) * factor,
  };
}

export function addNutrients(a: Nutrients, b: Nutrients): Nutrients {
  return {
    kcal: a.kcal + b.kcal,
    proteinG: a.proteinG + b.proteinG,
    carbsG: a.carbsG + b.carbsG,
    fatG: a.fatG + b.fatG,
    fiberG: (a.fiberG ?? 0) + (b.fiberG ?? 0),
    satFatG: (a.satFatG ?? 0) + (b.satFatG ?? 0),
    sodiumMg: (a.sodiumMg ?? 0) + (b.sodiumMg ?? 0),
    sugarG: (a.sugarG ?? 0) + (b.sugarG ?? 0),
    addedSugarG: (a.addedSugarG ?? 0) + (b.addedSugarG ?? 0),
  };
}

export function roundNutrients(n: Nutrients): Nutrients {
  return {
    kcal: Math.round(n.kcal),
    proteinG: round(n.proteinG, 1),
    carbsG: round(n.carbsG, 1),
    fatG: round(n.fatG, 1),
    fiberG: round(n.fiberG ?? 0, 1),
    satFatG: round(n.satFatG ?? 0, 1),
    sodiumMg: Math.round(n.sodiumMg ?? 0),
    sugarG: round(n.sugarG ?? 0, 1),
    addedSugarG: round(n.addedSugarG ?? 0, 1),
  };
}

export function ingredientNutrients(ri: RecipeIngredient, table: Record<string, IngredientInfo> = INGREDIENTS): { nutrients: Nutrients; grams: number | null; warning?: string } {
  const ing = table[ri.ingredientKey];
  if (!ing) return { nutrients: ZERO, grams: null, warning: `Unknown ingredient ${ri.ingredientKey}` };
  const grams = toGrams(ing, ri.qty, ri.unit);
  if (grams === null) return { nutrients: ZERO, grams: null, warning: `Can't convert ${ri.unit} for ${ing.name}` };
  return { nutrients: scaleNutrients(ing.per100g, grams / 100), grams };
}

/** Compute per-serving nutrition (estimate) and allergen flags for a recipe definition. */
export function buildRecipe(def: RecipeDef, excludedAllergens: string[] = ["peanut", "tree_nut"], table: Record<string, IngredientInfo> = INGREDIENTS): Recipe & { warnings: string[] } {
  let total: Nutrients = { ...ZERO };
  const warnings: string[] = [];
  for (const ri of def.ingredients) {
    if (ri.optional) continue;
    const r = ingredientNutrients(ri, table);
    if (r.warning) warnings.push(r.warning);
    total = addNutrients(total, r.nutrients);
  }
  const check = checkItems(
    def.ingredients.map((ri) => {
      const ing = table[ri.ingredientKey];
      return { name: ing?.name ?? ri.ingredientKey, key: ri.ingredientKey, knownAllergens: ing?.allergens ?? [], checkLabel: ing?.checkLabel };
    }),
    excludedAllergens,
  );
  return {
    ...def,
    nutritionPerServing: roundNutrients(scaleNutrients(total, 1 / def.servings)),
    nutritionConfidence: "estimate",
    allergenFlags: check.flags,
    warnings,
  };
}

export function allRecipes(excludedAllergens: string[] = ["peanut", "tree_nut"]): Recipe[] {
  return RECIPE_DEFS.map((d) => buildRecipe(d, excludedAllergens));
}

/** True when a recipe is safe for a household with these exclusions (no "contains"/"may_contain" flags). */
export function isRecipeAllowed(r: Pick<Recipe, "allergenFlags">, excludedAllergens: string[]): boolean {
  return !r.allergenFlags.some((f) => excludedAllergens.includes(f.allergen) && (f.level === "contains" || f.level === "may_contain"));
}

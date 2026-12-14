/**
 * Consolidated grocery list from a meal plan, minus pantry, grouped by store department.
 */
import type { GroceryDepartment, IngredientInfo } from "../types";
import type { MealPlan, PlannableRecipe } from "./planner";
import { INGREDIENTS } from "./ingredients";
import { normalizeUnit, toGrams } from "./recipes";
import { round } from "../units";

export interface GroceryItem {
  key: string;
  name: string;
  department: GroceryDepartment;
  quantity: number;
  unit: string;
  display: string;
  grams: number | null;
  recipes: string[];
  checkLabel: boolean;
  inPantry: boolean;
  checked: boolean;
}

export const DEPARTMENT_ORDER: GroceryDepartment[] = ["produce", "meat_seafood", "dairy_eggs", "bakery", "frozen", "canned", "pantry", "condiments", "spices", "beverages", "other"];
export const DEPARTMENT_LABEL: Record<GroceryDepartment, string> = {
  produce: "Produce",
  meat_seafood: "Meat & seafood",
  dairy_eggs: "Dairy & eggs",
  bakery: "Bread & bakery",
  frozen: "Frozen",
  canned: "Canned goods",
  pantry: "Pantry & grains",
  condiments: "Condiments & sauces",
  spices: "Spices",
  beverages: "Beverages",
  other: "Other",
};

function friendly(ing: IngredientInfo, grams: number, unitsSeen: Map<string, number>): { quantity: number; unit: string; display: string } {
  // If the recipes used a single count-like unit, keep it (e.g. "3 each" → "3 onions").
  if (unitsSeen.size === 1) {
    const [unit, qty] = [...unitsSeen.entries()][0]!;
    if (["each", "can", "clove", "slice", "head", "bunch"].includes(unit)) {
      const q = Math.ceil(qty * 2) / 2;
      const label = unit === "each" ? "" : ` ${unit}${q > 1 ? "s" : ""}`;
      return { quantity: q, unit, display: `${q}${label}` };
    }
    if (["cup", "tbsp", "tsp", "ml"].includes(unit)) return { quantity: round(qty, 2), unit, display: `${round(qty, 2)} ${unit}` };
  }
  if (ing.department === "meat_seafood" || grams >= 450) {
    const lb = Math.ceil((grams / 453.592) * 4) / 4;
    return { quantity: lb, unit: "lb", display: `${lb} lb` };
  }
  if (ing.department === "spices") return { quantity: 1, unit: "jar", display: "check you have it" };
  const oz = Math.ceil(grams / 28.3495);
  return { quantity: oz, unit: "oz", display: `${oz} oz` };
}

export function buildGroceryList(plan: MealPlan, recipes: PlannableRecipe[], pantry: Array<{ name: string; key?: string }>, table: Record<string, IngredientInfo> = INGREDIENTS): GroceryItem[] {
  const agg = new Map<string, { grams: number; units: Map<string, number>; recipes: Set<string>; unknownUnits: boolean }>();
  const bySlug = new Map(recipes.map((r) => [r.slug, r]));
  const cooked: Array<{ slug: string; factor: number }> = [];
  for (const d of plan.days)
    for (const m of d.meals) {
      if (!m.slug) continue;
      const r = bySlug.get(m.slug);
      if (!r) continue;
      if (m.kind === "cook") cooked.push({ slug: m.slug, factor: (m.servingsToCook ?? r.servings) / r.servings });
    }
  // Prepped breakfasts/lunches/snacks: cook once for the week, scaled to how many times they appear.
  const preppedCounts = new Map<string, number>();
  for (const d of plan.days) for (const m of d.meals) if (m.slug && m.kind === "prepped") preppedCounts.set(m.slug, (preppedCounts.get(m.slug) ?? 0) + 1);
  for (const [slug, count] of preppedCounts) {
    const r = bySlug.get(slug);
    if (r) cooked.push({ slug, factor: Math.max(1, Math.ceil(count / r.servings)) });
  }

  for (const c of cooked) {
    const r = bySlug.get(c.slug)!;
    for (const ri of r.ingredients) {
      if (ri.optional) continue;
      const ing = table[ri.ingredientKey];
      if (!ing) continue;
      const entry = agg.get(ri.ingredientKey) ?? { grams: 0, units: new Map(), recipes: new Set(), unknownUnits: false };
      const g = toGrams(ing, ri.qty * c.factor, ri.unit);
      if (g === null) entry.unknownUnits = true;
      else entry.grams += g;
      const u = normalizeUnit(ri.unit);
      entry.units.set(u, (entry.units.get(u) ?? 0) + ri.qty * c.factor);
      entry.recipes.add(r.title);
      agg.set(ri.ingredientKey, entry);
    }
  }

  const pantryHas = (key: string, name: string) =>
    pantry.some((p) => (p.key && p.key === key) || name.toLowerCase().includes(p.name.toLowerCase()) || p.name.toLowerCase().includes(name.toLowerCase()));

  const items: GroceryItem[] = [];
  for (const [key, e] of agg) {
    const ing = table[key]!;
    const f = friendly(ing, e.grams, e.units);
    const inPantry = pantryHas(key, ing.name);
    items.push({ key, name: ing.name, department: ing.department, quantity: f.quantity, unit: f.unit, display: f.display, grams: e.grams ? Math.round(e.grams) : null, recipes: [...e.recipes], checkLabel: Boolean(ing.checkLabel), inPantry, checked: inPantry });
  }
  return items.sort((a, b) => DEPARTMENT_ORDER.indexOf(a.department) - DEPARTMENT_ORDER.indexOf(b.department) || a.name.localeCompare(b.name));
}

export function groupByDepartment(items: GroceryItem[]): Array<{ department: GroceryDepartment; label: string; items: GroceryItem[] }> {
  return DEPARTMENT_ORDER.map((d) => ({ department: d, label: DEPARTMENT_LABEL[d], items: items.filter((i) => i.department === d) })).filter((g) => g.items.length);
}

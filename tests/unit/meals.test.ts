import { describe, it, expect } from "vitest";
import { allRecipes, buildRecipe, toGrams, isRecipeAllowed } from "@/core/meals/recipes";
import { RECIPE_DEFS } from "@/core/meals/recipes-data";
import { INGREDIENTS } from "@/core/meals/ingredients";
import { generateMealPlan, rankByPantry, familyServings } from "@/core/meals/planner";
import { buildGroceryList, groupByDepartment } from "@/core/meals/grocery";
import { detectAllergens } from "@/core/meals/allergens";

const recipes = allRecipes();
const prefs = { householdAdults: 2, householdChildren: 2, weeknightMaxMinutes: 45, dislikes: [], excludedAllergens: ["peanut", "tree_nut"], favorites: [], recentlyUsed: [], pantry: [], adultCalorieTarget: 1900, adultProteinTarget: 125 };

describe("recipe library", () => {
  it("every ingredient exists and every unit converts", () => {
    for (const d of RECIPE_DEFS) for (const i of d.ingredients) {
      const ing = INGREDIENTS[i.ingredientKey];
      expect(ing, `${d.slug}: ${i.ingredientKey}`).toBeDefined();
      expect(toGrams(ing!, i.qty, i.unit), `${d.slug}: ${i.qty} ${i.unit} ${i.ingredientKey}`).not.toBeNull();
    }
  });
  it("no recipe contains peanuts or tree nuts (hard household rule)", () => {
    for (const r of recipes) {
      expect(isRecipeAllowed(r, ["peanut", "tree_nut"]), r.slug).toBe(true);
      const text = `${r.title} ${r.description} ${r.ingredients.map((i) => INGREDIENTS[i.ingredientKey]!.name).join(" ")}`;
      expect(detectAllergens(text).contains.filter((a) => a === "peanut" || a === "tree_nut"), r.slug).toHaveLength(0);
    }
  });
  it("computes plausible per-serving nutrition", () => {
    for (const r of recipes) {
      const n = r.nutritionPerServing;
      expect(n.kcal, r.slug).toBeGreaterThan(80);
      expect(n.kcal, r.slug).toBeLessThan(900);
      // Atwater sanity: kcal ≈ 4P + 4C + 9F within 20%
      const atwater = n.proteinG * 4 + n.carbsG * 4 + n.fatG * 9;
      expect(Math.abs(atwater - n.kcal) / n.kcal, r.slug).toBeLessThan(0.2);
    }
    const dinners = recipes.filter((r) => r.mealTypes.includes("dinner"));
    expect(dinners.length).toBeGreaterThanOrEqual(12);
    expect(dinners.filter((d) => d.nutritionPerServing.proteinG >= 25).length / dinners.length).toBeGreaterThan(0.7);
  });
  it("recipes include temperatures, storage and reheating", () => {
    for (const r of recipes) {
      expect(r.storage.length, r.slug).toBeGreaterThan(5);
      expect(r.reheating.length, r.slug).toBeGreaterThan(3);
    }
    expect(recipes.some((r) => r.steps.join(" ").includes("165°F"))).toBe(true);
  });
  it("covers healthier versions of familiar meals", () => {
    const classics = new Set(recipes.map((r) => r.healthierVersionOf).filter(Boolean));
    for (const c of ["pizza", "pasta", "burgers", "tacos", "casserole"]) expect(classics.has(c), c).toBe(true);
  });
  it("rejects an AI-style recipe containing nuts", () => {
    const def = { ...RECIPE_DEFS[0]!, slug: "bad", ingredients: [...RECIPE_DEFS[0]!.ingredients] };
    const fake = { ...INGREDIENTS, almond_test: { key: "almond_test", name: "Sliced almonds", department: "pantry" as const, per100g: { kcal: 579, proteinG: 21, carbsG: 22, fatG: 50 }, unitGrams: { cup: 92 }, allergens: ["tree_nut"], source: "test" } };
    def.ingredients.push({ ingredientKey: "almond_test", qty: 0.25, unit: "cup" });
    const r = buildRecipe(def, ["peanut", "tree_nut"], fake);
    expect(isRecipeAllowed(r, ["peanut", "tree_nut"])).toBe(false);
  });
});

describe("meal planner", () => {
  const plan = generateMealPlan(recipes, "2026-12-14", prefs);
  it("plans 7 days × 4 meals", () => {
    expect(plan.days).toHaveLength(7);
    for (const d of plan.days) expect(d.meals.map((m) => m.meal)).toEqual(["breakfast", "lunch", "dinner", "snack"]);
  });
  it("uses leftovers for lunches and keeps weeknight dinners quick", () => {
    expect(plan.days.flatMap((d) => d.meals).filter((m) => m.kind === "leftovers").length).toBeGreaterThanOrEqual(2);
    for (const d of plan.days.slice(0, 4)) {
      const dinner = d.meals.find((m) => m.meal === "dinner")!;
      if (dinner.kind !== "cook") continue;
      const r = recipes.find((x) => x.slug === dinner.slug)!;
      expect(r.prepMin + r.cookMin <= 45 || (r.tags.includes("slow_cooker") && r.prepMin <= 20), r.slug).toBe(true);
    }
  });
  it("cooks enough for the family plus leftovers", () => {
    const cooks = plan.days.flatMap((d) => d.meals).filter((m) => m.kind === "cook");
    for (const c of cooks) expect(c.servingsToCook!).toBeGreaterThanOrEqual(Math.ceil(familyServings(2, 2)));
  });
  it("never applies calorie targets to children", () => {
    expect(plan.notes.join(" ")).toMatch(/no calorie targets are applied to them/);
  });
  it("is deterministic for a given week", () => {
    expect(generateMealPlan(recipes, "2026-12-14", prefs)).toEqual(plan);
  });
  it("respects dislikes", () => {
    const p = generateMealPlan(recipes, "2026-12-14", { ...prefs, dislikes: ["salmon", "shrimp"] });
    const titles = p.days.flatMap((d) => d.meals).map((m) => m.title.toLowerCase());
    expect(titles.some((t) => t.includes("salmon") || t.includes("shrimp"))).toBe(false);
  });
});

describe("grocery list", () => {
  const plan = generateMealPlan(recipes, "2026-12-14", prefs);
  it("consolidates and groups by department", () => {
    const items = buildGroceryList(plan, recipes, []);
    expect(items.length).toBeGreaterThan(10);
    const keys = items.map((i) => i.key);
    expect(new Set(keys).size).toBe(keys.length);
    const groups = groupByDepartment(items);
    expect(groups[0]!.department).toBe("produce");
  });
  it("marks pantry items as already owned", () => {
    const items = buildGroceryList(plan, recipes, [{ name: "olive oil" }]);
    const oil = items.find((i) => i.name.toLowerCase().includes("olive oil"));
    if (oil) expect(oil.inPantry).toBe(true);
  });
  it("ranks recipes by pantry coverage", () => {
    const ranked = rankByPantry(recipes, ["chicken_breast", "brown_rice", "broccoli"]);
    expect(ranked[0]!.coverage).toBeGreaterThanOrEqual(ranked[ranked.length - 1]!.coverage);
  });
});

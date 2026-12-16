import { and, asc, desc, eq, gte, inArray } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { allRecipes, buildRecipe, isRecipeAllowed } from "@/core/meals/recipes";
import { generateMealPlan, rankByPantry, type MealPlan, type PlannableRecipe } from "@/core/meals/planner";
import { buildGroceryList, groupByDepartment, type GroceryItem } from "@/core/meals/grocery";
import { checkItems, LABEL_REMINDER } from "@/core/meals/allergens";
import { getIngredient } from "@/core/meals/ingredients";
import { addDays, weekStart as mondayOf } from "@/core/dates";
import type { Recipe, RecipeDef, AllergenFlag, MealType, Nutrients } from "@/core/types";
import type { ImportedRecipe } from "@/integrations/types";
import { getProfile, today as todayDate } from "./profile";
import { currentTargets } from "./nutrition";
import { logDecision } from "./decisions";

export type RecipeRow = typeof schema.recipes.$inferSelect;

/** Insert/refresh the built-in recipe library (idempotent). */
export async function seedRecipes() {
  const db = getDb();
  const profile = await getProfile();
  const recipes = allRecipes(profile.dietary.householdAllergens);
  for (const r of recipes) {
    const values = recipeValues(r, "builtin");
    await db.insert(schema.recipes).values(values).onConflictDoUpdate({
      target: schema.recipes.slug,
      set: { ...values, favorite: undefined, rating: undefined, archived: undefined },
    });
  }
  return recipes.length;
}

function recipeValues(r: Recipe, source: string, sourceUrl?: string) {
  return {
    slug: r.slug,
    title: r.title,
    description: r.description,
    mealTypes: r.mealTypes,
    tags: r.tags,
    servings: r.servings,
    prepMin: r.prepMin,
    cookMin: r.cookMin,
    ingredients: r.ingredients as unknown as Record<string, unknown>[],
    steps: r.steps,
    equipment: r.equipment,
    storage: r.storage,
    reheating: r.reheating,
    nutritionPerServing: r.nutritionPerServing as unknown as Record<string, number>,
    nutritionConfidence: r.nutritionConfidence,
    allergenFlags: r.allergenFlags as unknown as Record<string, unknown>[],
    healthierVersionOf: r.healthierVersionOf ?? null,
    source,
    sourceUrl: sourceUrl ?? null,
  };
}

export function rowToRecipe(r: RecipeRow): Recipe & { id: number; favorite: boolean; rating: number | null; source: string; sourceUrl: string | null } {
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    description: r.description,
    mealTypes: r.mealTypes as MealType[],
    tags: r.tags,
    servings: r.servings,
    prepMin: r.prepMin,
    cookMin: r.cookMin,
    ingredients: r.ingredients as unknown as Recipe["ingredients"],
    steps: r.steps,
    equipment: r.equipment,
    storage: r.storage ?? "",
    reheating: r.reheating ?? "",
    healthierVersionOf: r.healthierVersionOf ?? undefined,
    nutritionPerServing: r.nutritionPerServing as unknown as Nutrients,
    nutritionConfidence: r.nutritionConfidence as Recipe["nutritionConfidence"],
    allergenFlags: r.allergenFlags as unknown as AllergenFlag[],
    favorite: r.favorite,
    rating: r.rating,
    source: r.source,
    sourceUrl: r.sourceUrl,
  };
}

export async function listRecipes(opts: { includeArchived?: boolean } = {}) {
  const db = getDb();
  let rows = await db.select().from(schema.recipes).orderBy(asc(schema.recipes.title));
  if (!rows.length) {
    await seedRecipes();
    rows = await db.select().from(schema.recipes).orderBy(asc(schema.recipes.title));
  }
  const profile = await getProfile();
  return rows
    .filter((r) => opts.includeArchived || !r.archived)
    .map(rowToRecipe)
    .map((r) => ({ ...r, allowed: isRecipeAllowed(r, profile.dietary.householdAllergens) }));
}

export async function getRecipe(slug: string) {
  const rows = await getDb().select().from(schema.recipes).where(eq(schema.recipes.slug, slug));
  return rows[0] ? rowToRecipe(rows[0]) : null;
}

export async function setRecipeFeedback(slug: string, patch: { favorite?: boolean; rating?: number | null; archived?: boolean }) {
  await getDb().update(schema.recipes).set(patch).where(eq(schema.recipes.slug, slug));
}

/** Imported recipes: nutrition is computed only from ingredients we can identify; the rest is flagged. */
export async function saveImportedRecipe(imp: ImportedRecipe) {
  const profile = await getProfile();
  const excluded = profile.dietary.householdAllergens;
  const matched = imp.ingredients.filter((i) => i.ingredientKey && getIngredient(i.ingredientKey) && i.qty != null);
  const unmatched = imp.ingredients.filter((i) => !matched.includes(i));
  const servings = imp.servings && imp.servings > 0 ? imp.servings : 4;
  const def: RecipeDef = {
    slug: `imported-${slugify(imp.title)}-${Date.now().toString(36)}`,
    title: imp.title,
    description: imp.description || `Imported from ${safeHost(imp.sourceUrl)}`,
    mealTypes: ["dinner"],
    tags: ["imported"],
    servings,
    prepMin: imp.prepMin ?? 15,
    cookMin: imp.cookMin ?? 30,
    ingredients: matched.map((i) => ({ ingredientKey: i.ingredientKey!, qty: i.qty!, unit: i.unit ?? "each", note: i.line })),
    steps: imp.steps,
    equipment: [],
    storage: "Refrigerate leftovers in a sealed container within 2 hours; eat within 3–4 days.",
    reheating: "Reheat until steaming hot (165°F).",
  };
  const built = buildRecipe(def, excluded);
  const textCheck = checkItems(imp.ingredientLines.map((l) => ({ name: l })), excluded);
  const flags = [...built.allergenFlags, ...textCheck.flags];
  const declared = imp.declaredNutrition && imp.declaredNutrition.kcal ? { ...built.nutritionPerServing, ...imp.declaredNutrition } : null;
  const recipe: Recipe = {
    ...built,
    ingredients: imp.ingredients.map((i) => ({ ingredientKey: i.ingredientKey ?? `unmatched:${i.name}`, qty: i.qty ?? 0, unit: i.unit ?? "", note: i.line })) as Recipe["ingredients"],
    nutritionPerServing: declared ?? built.nutritionPerServing,
    nutritionConfidence: "estimate",
    allergenFlags: flags,
  };
  const values = recipeValues(recipe, "import", imp.sourceUrl);
  const [row] = await getDb().insert(schema.recipes).values(values).returning();
  const warnings = [
    ...(unmatched.length ? [`${unmatched.length} ingredient(s) couldn't be matched to nutrition data, so the nutrition estimate leaves them out: ${unmatched.map((u) => u.name).slice(0, 6).join(", ")}.`] : []),
    ...(declared ? ["Nutrition shown is what the recipe website declared (not verified)."] : []),
    ...(!isRecipeAllowed(recipe, excluded) ? ["This recipe contains an ingredient your household avoids. It won't be used in meal plans."] : []),
  ];
  return { recipe: rowToRecipe(row!), warnings };
}
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const safeHost = (u: string) => {
  try {
    return new URL(u).hostname;
  } catch {
    return "text";
  }
};

// ---------------------------------------------------------------------------
// Pantry
// ---------------------------------------------------------------------------
export async function listPantry() {
  return getDb().select().from(schema.pantryItems).orderBy(asc(schema.pantryItems.name));
}
export async function addPantryItem(item: { name: string; quantity?: number | null; unit?: string | null; department?: string | null; expiresOn?: string | null }) {
  const [row] = await getDb().insert(schema.pantryItems).values({ name: item.name.trim(), quantity: item.quantity ?? null, unit: item.unit ?? null, department: item.department ?? null, expiresOn: item.expiresOn ?? null }).returning();
  return row!;
}
export async function removePantryItem(id: number) {
  await getDb().delete(schema.pantryItems).where(eq(schema.pantryItems.id, id));
}
function pantryKeys(items: Array<{ name: string }>) {
  return items.map((p) => p.name.toLowerCase().trim().replace(/\s+/g, "_"));
}

/** "Use what I have": recipes ranked by pantry coverage, expiring items first. */
export async function suggestFromPantry(limit = 8) {
  const pantry = await listPantry();
  const recipes = (await listRecipes()).filter((r) => r.allowed);
  const keys = pantryKeys(pantry);
  const soon = addDays(await todayDate(), 3);
  const expiring = pantry.filter((p) => p.expiresOn && p.expiresOn <= soon).map((p) => p.name.toLowerCase());
  const ranked = rankByPantry(recipes, keys).slice(0, limit * 2);
  return ranked
    .map((r) => ({ slug: r.recipe.slug, title: r.recipe.title, coverage: Math.round(r.coverage * 100), missing: r.missing.map((k) => getIngredient(k)?.name ?? k), usesExpiring: expiring.filter((e) => r.recipe.ingredients.some((i) => i.ingredientKey.includes(e.replace(/\s+/g, "_")))) }))
    .sort((a, b) => b.usesExpiring.length - a.usesExpiring.length || b.coverage - a.coverage)
    .slice(0, limit);
}

// ---------------------------------------------------------------------------
// Weekly plan & grocery list
// ---------------------------------------------------------------------------
export async function getMealPlan(weekStartDate: string): Promise<MealPlan | null> {
  const rows = await getDb().select().from(schema.mealPlans).where(eq(schema.mealPlans.weekStart, weekStartDate));
  return (rows[0]?.plan as unknown as MealPlan) ?? null;
}

export async function generateWeekMealPlan(weekStartDate?: string, opts: { force?: boolean } = {}) {
  const db = getDb();
  const ws = weekStartDate ?? mondayOf(await todayDate());
  if (!opts.force) {
    const existing = await getMealPlan(ws);
    if (existing) return existing;
  }
  const profile = await getProfile();
  const recipes = (await listRecipes()).filter((r) => r.allowed);
  const targets = await currentTargets(ws);
  const pantry = await listPantry();
  const recentPlans = await db.select().from(schema.mealPlans).where(gte(schema.mealPlans.weekStart, addDays(ws, -14))).orderBy(desc(schema.mealPlans.weekStart));
  const recentlyUsed = recentPlans
    .filter((p) => p.weekStart !== ws)
    .flatMap((p) => ((p.plan as unknown as MealPlan).days ?? []).flatMap((d) => d.meals.map((m) => m.slug)))
    .filter((s): s is string => Boolean(s));
  const plan = generateMealPlan(recipes as PlannableRecipe[], ws, {
    householdAdults: profile.household.adults,
    householdChildren: profile.household.children,
    weeknightMaxMinutes: profile.dietary.weeknightMaxMinutes,
    dislikes: profile.dietary.dislikes,
    excludedAllergens: profile.dietary.householdAllergens,
    favorites: recipes.filter((r) => r.favorite).map((r) => r.slug),
    recentlyUsed,
    pantry: pantryKeys(pantry),
    adultCalorieTarget: targets?.calories,
    adultProteinTarget: targets?.proteinG,
  });
  await db.insert(schema.mealPlans).values({ weekStart: ws, plan: plan as unknown as Record<string, unknown> }).onConflictDoUpdate({ target: schema.mealPlans.weekStart, set: { plan: plan as unknown as Record<string, unknown>, createdAt: new Date() } });
  await buildAndSaveGroceryList(ws, plan);
  await logDecision({ date: await todayDate(), domain: "meals", title: `Meal plan for the week of ${new Date(`${ws}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`, rationale: plan.notes });
  return plan;
}

/** Swap one planned meal for another recipe. */
export async function swapMeal(ws: string, date: string, meal: MealType, slug: string) {
  const plan = await getMealPlan(ws);
  if (!plan) throw new Error("No plan for that week");
  const recipe = await getRecipe(slug);
  if (!recipe) throw new Error("Recipe not found");
  const profile = await getProfile();
  if (!isRecipeAllowed(recipe, profile.dietary.householdAllergens)) throw new Error("That recipe contains an ingredient your household avoids.");
  const day = plan.days.find((d) => d.date === date);
  const m = day?.meals.find((x) => x.meal === meal);
  if (!m) throw new Error("Meal not found in plan");
  Object.assign(m, { slug, title: recipe.title, kind: "cook", note: "Swapped by you" });
  await getDb().update(schema.mealPlans).set({ plan: plan as unknown as Record<string, unknown> }).where(eq(schema.mealPlans.weekStart, ws));
  await buildAndSaveGroceryList(ws, plan);
  return plan;
}

export async function buildAndSaveGroceryList(ws: string, plan?: MealPlan) {
  const p = plan ?? (await getMealPlan(ws));
  if (!p) return [];
  const slugs = [...new Set(p.days.flatMap((d) => d.meals.map((m) => m.slug)).filter((s): s is string => Boolean(s)))];
  const rows = slugs.length ? await getDb().select().from(schema.recipes).where(inArray(schema.recipes.slug, slugs)) : [];
  const recipes = rows.map(rowToRecipe);
  const pantry = await listPantry();
  const items = buildGroceryList(p, recipes as PlannableRecipe[], pantry.map((x) => ({ name: x.name, key: x.name.toLowerCase().replace(/\s+/g, "_") })));
  await getDb().insert(schema.groceryLists).values({ weekStart: ws, items: items as unknown as Record<string, unknown>[] }).onConflictDoUpdate({ target: schema.groceryLists.weekStart, set: { items: items as unknown as Record<string, unknown>[], createdAt: new Date() } });
  return items;
}

export async function getGroceryList(ws: string) {
  const rows = await getDb().select().from(schema.groceryLists).where(eq(schema.groceryLists.weekStart, ws));
  const items = (rows[0]?.items as unknown as GroceryItem[]) ?? [];
  return { weekStart: ws, groups: groupByDepartment(items), labelReminder: LABEL_REMINDER, total: items.length };
}

export async function setGroceryChecked(ws: string, key: string, checked: boolean) {
  const rows = await getDb().select().from(schema.groceryLists).where(eq(schema.groceryLists.weekStart, ws));
  const items = (rows[0]?.items as unknown as GroceryItem[]) ?? [];
  for (const i of items) if (i.key === key) i.checked = checked;
  await getDb().update(schema.groceryLists).set({ items: items as unknown as Record<string, unknown>[] }).where(eq(schema.groceryLists.weekStart, ws));
}

export async function addCustomGrocery(ws: string, name: string) {
  const rows = await getDb().select().from(schema.groceryLists).where(and(eq(schema.groceryLists.weekStart, ws)));
  const items = (rows[0]?.items as unknown as GroceryItem[]) ?? [];
  const check = checkItems([{ name }], (await getProfile()).dietary.householdAllergens);
  items.push({ key: `custom:${name.toLowerCase()}:${items.length}`, name, department: "other", quantity: 1, unit: "", display: name, grams: null, recipes: [], checkLabel: check.flags.length > 0, inPantry: false, checked: false });
  await getDb().insert(schema.groceryLists).values({ weekStart: ws, items: items as unknown as Record<string, unknown>[] }).onConflictDoUpdate({ target: schema.groceryLists.weekStart, set: { items: items as unknown as Record<string, unknown>[] } });
  return { allergenWarnings: check.flags.map((f) => f.reason) };
}

export async function todaysMeals(date: string) {
  const plan = await getMealPlan(mondayOf(date));
  return plan?.days.find((d) => d.date === date) ?? null;
}

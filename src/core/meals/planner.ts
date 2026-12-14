/**
 * Weekly family meal planner (deterministic). Built for a working parent:
 * - 4–5 cooked dinners, with leftovers feeding the next day's lunch
 * - weeknight dinners within the time limit (slow-cooker allowed with short prep)
 * - 2 make-ahead breakfasts prepped on Sunday
 * - household allergen exclusions are hard filters
 * - adult calorie targets are applied to the user's portions ONLY — never to children
 */
import type { ISODate, MealType, Nutrients, Recipe } from "../types";
import { addDays, dateRange, weekday } from "../dates";
import { isRecipeAllowed, scaleNutrients, addNutrients, roundNutrients } from "./recipes";

export type PlannableRecipe = Pick<Recipe, "slug" | "title" | "mealTypes" | "tags" | "servings" | "prepMin" | "cookMin" | "nutritionPerServing" | "allergenFlags" | "ingredients">;

export interface PlanPrefs {
  householdAdults: number;
  householdChildren: number;
  weeknightMaxMinutes: number;
  dislikes: string[]; // keywords to avoid in titles/ingredients
  excludedAllergens: string[];
  favorites: string[]; // slugs
  recentlyUsed: string[]; // slugs used in the last 2 weeks
  pantry: string[]; // ingredient keys/names on hand
  /** The user's daily calorie target — used only to size the user's own portions. */
  adultCalorieTarget?: number;
  adultProteinTarget?: number;
  cookNights?: number; // default 5
}

export interface PlannedMeal {
  meal: MealType;
  slug: string | null;
  title: string;
  kind: "cook" | "leftovers" | "prepped" | "simple" | "flex";
  servingsToCook?: number;
  /** The user's portion in recipe servings (e.g. 1, 1.5). */
  adultPortion: number;
  note?: string;
}

export interface PlannedDay {
  date: ISODate;
  meals: PlannedMeal[];
  adultEstimate: Nutrients;
  advice: string[];
}

export interface MealPlan {
  weekStart: ISODate;
  days: PlannedDay[];
  prepDay: { date: ISODate; tasks: string[] };
  notes: string[];
}

function rng(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const PROTEINS = ["chicken", "turkey", "beef", "pork", "salmon", "tuna", "shrimp", "tofu", "egg", "bean", "lentil"];
const proteinOf = (r: PlannableRecipe) => {
  const text = `${r.title} ${r.ingredients.map((i) => i.ingredientKey).join(" ")}`.toLowerCase();
  return PROTEINS.find((p) => text.includes(p)) ?? "other";
};
const totalMin = (r: PlannableRecipe) => r.prepMin + r.cookMin;

/** Family-size servings eaten at one meal: adults 1 each, kids ~0.6 each. */
export function familyServings(adults: number, children: number): number {
  return adults + children * 0.6;
}

export function generateMealPlan(recipes: PlannableRecipe[], weekStartDate: ISODate, prefs: PlanPrefs): MealPlan {
  const rand = rng(weekStartDate);
  const notes: string[] = [];
  const dislikeRe = prefs.dislikes.length ? new RegExp(prefs.dislikes.map((d) => d.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "i") : null;
  const usable = recipes.filter(
    (r) => isRecipeAllowed(r, prefs.excludedAllergens) && !(dislikeRe && dislikeRe.test(`${r.title} ${r.ingredients.map((i) => i.ingredientKey).join(" ")}`)),
  );

  const score = (r: PlannableRecipe) => {
    let s = rand();
    if (prefs.favorites.includes(r.slug)) s += 0.6;
    if (prefs.recentlyUsed.includes(r.slug)) s -= 0.8;
    if (r.tags.includes("kid_friendly")) s += 0.3;
    if (r.tags.includes("reheats_well")) s += 0.2;
    if (prefs.pantry.length) {
      const have = r.ingredients.filter((i) => prefs.pantry.some((p) => i.ingredientKey.includes(p) || p.includes(i.ingredientKey))).length;
      s += (have / Math.max(1, r.ingredients.length)) * 0.5;
    }
    return s;
  };

  const days = dateRange(weekStartDate, 7);
  const dinners = usable.filter((r) => r.mealTypes.includes("dinner")).sort((a, b) => score(b) - score(a));
  const lunches = usable.filter((r) => r.mealTypes.includes("lunch")).sort((a, b) => score(b) - score(a));
  const breakfasts = usable.filter((r) => r.mealTypes.includes("breakfast") && (r.tags.includes("make_ahead") || totalMin(r) <= 15)).sort((a, b) => score(b) - score(a));
  const snacks = usable.filter((r) => r.mealTypes.includes("snack")).sort((a, b) => score(b) - score(a));

  const cookNights = prefs.cookNights ?? 5;
  const famServ = familyServings(prefs.householdAdults, prefs.householdChildren);

  // Choose dinners: Mon–Thu within the weeknight limit (or slow-cooker with short prep), Sat can be longer, Fri = leftovers/flex, Sun = prep day dinner.
  const chosen: Array<PlannableRecipe | null> = [];
  const usedProteins: string[] = [];
  const usedSlugs = new Set<string>();
  const pickDinner = (maxMinutes: number) => {
    const cand = dinners.find((r) => {
      if (usedSlugs.has(r.slug)) return false;
      const quick = totalMin(r) <= maxMinutes || (r.tags.includes("slow_cooker") && r.prepMin <= 20);
      if (!quick) return false;
      const p = proteinOf(r);
      return usedProteins[usedProteins.length - 1] !== p;
    }) ?? dinners.find((r) => !usedSlugs.has(r.slug) && totalMin(r) <= maxMinutes + 15);
    if (cand) {
      usedSlugs.add(cand.slug);
      usedProteins.push(proteinOf(cand));
    }
    return cand ?? null;
  };

  // Day indices: 0=Mon ... 6=Sun
  const cookPlan: boolean[] = [true, true, false, true, false, true, true]; // Wed & Fri use leftovers
  if (cookNights >= 6) cookPlan[2] = true;
  if (cookNights <= 4) cookPlan[5] = false;
  for (let i = 0; i < 7; i++) {
    if (!cookPlan[i]) {
      chosen.push(null);
      continue;
    }
    const isWeekend = i >= 5;
    chosen.push(pickDinner(isWeekend ? 75 : prefs.weeknightMaxMinutes));
  }
  if (chosen.filter(Boolean).length < 3) notes.push("Not many recipes fit your filters — add favorite recipes or relax the weeknight time limit to get more variety.");

  const brk = breakfasts.slice(0, 2);
  const lunchFallback = lunches.slice(0, 2);

  const outDays: PlannedDay[] = [];
  const prepTasks: string[] = [];
  brk.forEach((b) => prepTasks.push(`Make ${b.title} (${b.servings} servings) for weekday breakfasts.`));
  if (lunchFallback[0]) prepTasks.push(`Make ${lunchFallback[0].title} for lunches on days without leftovers.`);
  prepTasks.push("Wash and chop vegetables for the first half of the week.");

  let leftoverFromYesterday: PlannableRecipe | null = null;
  let leftoverServings = 0;
  for (let i = 0; i < 7; i++) {
    const date = days[i]!;
    const meals: PlannedMeal[] = [];
    // Breakfast
    const b = brk.length ? brk[i % brk.length]! : null;
    meals.push(b ? { meal: "breakfast", slug: b.slug, title: b.title, kind: "prepped", adultPortion: 1 } : { meal: "breakfast", slug: null, title: "Greek yogurt with berries and a slice of whole-grain toast", kind: "simple", adultPortion: 1 });

    // Lunch: leftovers when available, else make-ahead lunch
    if (leftoverFromYesterday && leftoverServings >= 1) {
      meals.push({ meal: "lunch", slug: leftoverFromYesterday.slug, title: `Leftover ${leftoverFromYesterday.title}`, kind: "leftovers", adultPortion: 1, note: "Pack last night's leftovers." });
      leftoverServings -= 1;
    } else if (lunchFallback.length) {
      const l = lunchFallback[i % lunchFallback.length]!;
      meals.push({ meal: "lunch", slug: l.slug, title: l.title, kind: "prepped", adultPortion: 1 });
    } else {
      meals.push({ meal: "lunch", slug: null, title: "Turkey and veggie wrap with fruit", kind: "simple", adultPortion: 1 });
    }

    // Dinner
    const d = chosen[i];
    if (d) {
      const leftoversWanted = cookPlan[i + 1] === false || i === 6 ? famServ : 1.5;
      const servingsToCook = Math.max(d.servings, Math.ceil(famServ + leftoversWanted));
      const scaled = servingsToCook > d.servings * 1.25 ? Math.ceil(servingsToCook / d.servings) * d.servings : d.servings;
      meals.push({ meal: "dinner", slug: d.slug, title: d.title, kind: "cook", servingsToCook: scaled, adultPortion: 1, note: d.tags.includes("slow_cooker") ? "Start in the slow cooker in the morning." : undefined });
      leftoverFromYesterday = d;
      leftoverServings = scaled - famServ;
    } else {
      const prev = leftoverFromYesterday;
      if (prev && leftoverServings >= famServ * 0.8) {
        meals.push({ meal: "dinner", slug: prev.slug, title: `Leftovers night: ${prev.title}`, kind: "leftovers", adultPortion: 1, note: "Reheat leftovers — no cooking tonight." });
        leftoverServings -= famServ;
      } else {
        meals.push({ meal: "dinner", slug: null, title: weekday(date) === 5 ? "Flex night: homemade flatbread pizzas or your family's favorite takeout (see 'healthier takeout' tips)" : "Flex night: eggs, toast and a big salad, or freezer leftovers", kind: "flex", adultPortion: 1 });
      }
      leftoverFromYesterday = null;
      leftoverServings = 0;
    }

    // Snack
    const s = snacks.length ? snacks[i % snacks.length]! : null;
    meals.push(s ? { meal: "snack", slug: s.slug, title: s.title, kind: "prepped", adultPortion: 1 } : { meal: "snack", slug: null, title: "Apple and a cheese stick", kind: "simple", adultPortion: 1 });

    // The user's estimate and portion advice
    let est: Nutrients = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, satFatG: 0, sodiumMg: 0, sugarG: 0, addedSugarG: 0 };
    for (const m of meals) {
      const r = m.slug ? usable.find((x) => x.slug === m.slug) : null;
      if (r) est = addNutrients(est, scaleNutrients(r.nutritionPerServing, m.adultPortion));
      else est = addNutrients(est, { kcal: m.meal === "snack" ? 180 : 450, proteinG: m.meal === "snack" ? 9 : 25, carbsG: 40, fatG: 15, fiberG: 5 });
    }
    const advice: string[] = [];
    if (prefs.adultCalorieTarget) {
      const gap = prefs.adultCalorieTarget - est.kcal;
      if (gap > 350) {
        const dinner = meals.find((m) => m.meal === "dinner" && m.slug);
        if (dinner) {
          dinner.adultPortion = 1.5;
          const r = usable.find((x) => x.slug === dinner.slug)!;
          est = addNutrients(est, scaleNutrients(r.nutritionPerServing, 0.5));
          advice.push("Have a 1½-serving portion at dinner to reach your target.");
        } else advice.push("Add a snack such as Greek yogurt or a piece of fruit with cheese to reach your target.");
      } else if (gap < -250) {
        advice.push("This day runs above your target — fill half your dinner plate with vegetables and keep the starch portion modest.");
      }
    }
    if (prefs.adultProteinTarget && est.proteinG < prefs.adultProteinTarget * 0.8) advice.push("Protein is on the low side — add an egg, Greek yogurt, or extra chicken.");
    outDays.push({ date, meals, adultEstimate: roundNutrients(est), advice });
  }

  notes.push("Children eat the same family meals to their appetite — no calorie targets are applied to them.");
  notes.push("Nutrition shown is your estimated portion. Values are estimates from typical ingredient data.");
  return { weekStart: weekStartDate, days: outDays, prepDay: { date: addDays(weekStartDate, -1), tasks: prepTasks }, notes };
}

/** Rank recipes by how much of their (non-staple) ingredient list is already in the pantry. */
export function rankByPantry(recipes: PlannableRecipe[], pantryKeys: string[], staples: string[] = ["salt", "black_pepper", "olive_oil", "canola_oil", "cooking_spray", "water", "garlic_powder", "onion_powder"]): Array<{ recipe: PlannableRecipe; coverage: number; missing: string[] }> {
  const have = (k: string) => pantryKeys.some((p) => p === k || k.includes(p) || p.includes(k));
  return recipes
    .map((r) => {
      const needed = r.ingredients.filter((i) => !i.optional && !staples.includes(i.ingredientKey));
      const missing = needed.filter((i) => !have(i.ingredientKey)).map((i) => i.ingredientKey);
      return { recipe: r, coverage: needed.length ? (needed.length - missing.length) / needed.length : 1, missing };
    })
    .sort((a, b) => b.coverage - a.coverage || a.missing.length - b.missing.length);
}

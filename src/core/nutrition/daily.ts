import type { Nutrients } from "../types";
import type { NutritionTargets } from "./targets";

export interface DayTotals extends Required<Pick<Nutrients, "kcal" | "proteinG" | "carbsG" | "fatG">> {
  fiberG: number;
  satFatG: number;
  sodiumMg: number;
  addedSugarG: number;
  estimatedShare: number; // fraction of kcal from estimate/photo_estimate entries
}

export function sumNutrients(
  items: Array<Nutrients & { confidence?: string }>,
): DayTotals {
  const t: DayTotals = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0, satFatG: 0, sodiumMg: 0, addedSugarG: 0, estimatedShare: 0 };
  let estKcal = 0;
  for (const i of items) {
    t.kcal += i.kcal;
    t.proteinG += i.proteinG;
    t.carbsG += i.carbsG;
    t.fatG += i.fatG;
    t.fiberG += i.fiberG ?? 0;
    t.satFatG += i.satFatG ?? 0;
    t.sodiumMg += i.sodiumMg ?? 0;
    t.addedSugarG += i.addedSugarG ?? 0;
    if (i.confidence === "estimate" || i.confidence === "photo_estimate") estKcal += i.kcal;
  }
  t.estimatedShare = t.kcal > 0 ? estKcal / t.kcal : 0;
  for (const k of ["kcal", "proteinG", "carbsG", "fatG", "fiberG", "satFatG", "sodiumMg", "addedSugarG"] as const) t[k] = Math.round(t[k]);
  return t;
}

export interface Remaining {
  kcal: number;
  proteinG: number;
  fiberG: number;
  sodiumMg: number;
  satFatG: number;
  addedSugarG: number;
}

export function remaining(targets: Pick<NutritionTargets, "calories" | "proteinG" | "fiberG" | "sodiumMaxMg" | "satFatMaxG" | "addedSugarMaxG">, totals: DayTotals): Remaining {
  return {
    kcal: targets.calories - totals.kcal,
    proteinG: targets.proteinG - totals.proteinG,
    fiberG: targets.fiberG - totals.fiberG,
    sodiumMg: targets.sodiumMaxMg - totals.sodiumMg,
    satFatG: targets.satFatMaxG - totals.satFatG,
    addedSugarG: targets.addedSugarMaxG - totals.addedSugarG,
  };
}

/**
 * Practical, forward-looking advice based on what has already been eaten.
 * Never shames, never recommends compensatory restriction or extra exercise.
 */
export function practicalAdvice(
  targets: Pick<NutritionTargets, "calories" | "caloriesMax" | "proteinG" | "fiberG" | "sodiumMaxMg" | "satFatMaxG" | "addedSugarMaxG">,
  totals: DayTotals,
  mealsLeft: Array<"breakfast" | "lunch" | "dinner" | "snack">,
): string[] {
  const r = remaining(targets, totals);
  const tips: string[] = [];
  const nextMeal = mealsLeft[0];

  if (totals.kcal === 0) {
    tips.push("Nothing logged yet today. Start with a breakfast that has protein and fiber — it makes the rest of the day easier.");
    return tips;
  }

  if (totals.kcal > targets.caloriesMax) {
    tips.push(
      `You're about ${totals.kcal - targets.calories} kcal over today's target. That's fine — one day doesn't change your trend. ${nextMeal ? `For ${nextMeal}, go for lean protein plus vegetables and skip extra sides or sauces.` : "Tomorrow is a normal day: no skipping meals or extra workouts to 'make up' for it."}`,
    );
  } else if (r.kcal < 300 && mealsLeft.includes("dinner")) {
    tips.push(`About ${Math.max(0, r.kcal)} kcal left with dinner still to go. A big plate of vegetables with a palm-sized portion of lean protein keeps you full for few calories.`);
  } else if (r.kcal > 0 && mealsLeft.length) {
    tips.push(`${r.kcal} kcal left for ${mealsLeft.join(", ")}.`);
  }

  if (r.proteinG > 30 && mealsLeft.length) {
    const per = Math.round(r.proteinG / Math.max(1, mealsLeft.filter((m) => m !== "snack").length || 1));
    tips.push(`Protein is ${r.proteinG} g short — aim for about ${per} g at ${nextMeal ?? "your next meal"} (e.g. chicken, turkey, fish, eggs, Greek yogurt, cottage cheese, beans).`);
  }
  if (r.fiberG > 10 && mealsLeft.length) {
    tips.push("Fiber is low so far — add vegetables, fruit, beans, or a whole grain to your next meal.");
  }
  if (r.sodiumMg < 500 && mealsLeft.length) {
    tips.push("You're near today's sodium limit — choose fresh foods over deli meats, canned soups, or takeout tonight.");
  }
  if (r.satFatG < 3 && mealsLeft.length) {
    tips.push("Saturated fat is near the limit — lean proteins and plant oils are better picks for the rest of today.");
  }
  if (totals.estimatedShare > 0.4) {
    tips.push("A lot of today's log is estimated (photos/descriptions). That's okay — just know the totals are approximate.");
  }
  return tips;
}

/** Rule-based answer for "Can I have X tonight?" style questions. */
export function canIHave(
  itemKcal: number,
  itemLabel: string,
  targets: Pick<NutritionTargets, "calories" | "caloriesMax">,
  totals: DayTotals,
): string {
  const left = targets.calories - totals.kcal;
  if (itemKcal <= left) {
    return `Yes. ${itemLabel} (~${itemKcal} kcal, estimated) fits in the ${left} kcal you have left. Pair it with a side salad or vegetables to make it more filling.`;
  }
  const over = itemKcal - left;
  if (over <= 300) {
    return `Yes — ${itemLabel} (~${itemKcal} kcal) would put you roughly ${over} kcal over today's target. That's well within normal day-to-day variation. Consider a smaller portion and add vegetables; no need to compensate tomorrow.`;
  }
  return `You can — no food is off-limits. ${itemLabel} (~${itemKcal} kcal) would be about ${over} kcal over today. Options: have a smaller portion, share it, or plan it for a day when lunch is lighter. Either way, tomorrow is a normal day.`;
}

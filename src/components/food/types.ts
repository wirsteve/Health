export type Meal = "breakfast" | "lunch" | "dinner" | "snack";
export type Confidence = "measured" | "label" | "database" | "estimate" | "photo_estimate";

export interface LogItem {
  description: string;
  quantity?: number;
  unit?: string;
  foodId?: number | null;
  recipeId?: number | null;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number;
  satFatG?: number;
  sodiumMg?: number;
  addedSugarG?: number;
  confidence: Confidence;
  uncertainty?: string[];
}

export const MEALS: Array<{ value: Meal; label: string }> = [
  { value: "breakfast", label: "Breakfast" },
  { value: "lunch", label: "Lunch" },
  { value: "dinner", label: "Dinner" },
  { value: "snack", label: "Snack" },
];

export const CONFIDENCE_LABEL: Record<Confidence, string> = {
  measured: "measured",
  label: "from label",
  database: "database",
  estimate: "estimate",
  photo_estimate: "photo estimate",
};

export function scaleItem(i: LogItem, f: number): LogItem {
  const m = (v?: number) => (v == null ? undefined : Math.round(v * f * 10) / 10);
  return {
    ...i,
    quantity: Math.round((i.quantity ?? 1) * f * 100) / 100,
    kcal: Math.round(i.kcal * f),
    proteinG: m(i.proteinG) ?? 0,
    carbsG: m(i.carbsG) ?? 0,
    fatG: m(i.fatG) ?? 0,
    fiberG: m(i.fiberG),
    satFatG: m(i.satFatG),
    sodiumMg: i.sodiumMg == null ? undefined : Math.round(i.sodiumMg * f),
    addedSugarG: m(i.addedSugarG),
  };
}

export function defaultMeal(hour = new Date().getHours()): Meal {
  if (hour < 10) return "breakfast";
  if (hour < 14) return "lunch";
  if (hour >= 17 && hour < 21) return "dinner";
  return "snack";
}

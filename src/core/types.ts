/**
 * Shared types for the deterministic core.
 * Everything in src/core is pure TypeScript: no IO, no database, no LLM calls.
 */

export type ISODate = string; // YYYY-MM-DD

/** Nutrient amounts. All optional fields other than energy/macros may be unknown. */
export interface Nutrients {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number | null;
  satFatG?: number | null;
  sodiumMg?: number | null;
  sugarG?: number | null;
  addedSugarG?: number | null;
}

/** How trustworthy a nutrition number is. Shown to the user next to every value. */
export type NutritionConfidence = "measured" | "label" | "database" | "estimate" | "photo_estimate";

export type GroceryDepartment =
  | "produce"
  | "meat_seafood"
  | "dairy_eggs"
  | "bakery"
  | "pantry"
  | "canned"
  | "spices"
  | "frozen"
  | "condiments"
  | "beverages"
  | "other";

/** One entry in the built-in ingredient nutrition table (values per 100 g, edible portion). */
export interface IngredientInfo {
  key: string; // stable id, e.g. "chicken_breast_raw"
  name: string; // display name, e.g. "Boneless skinless chicken breast"
  department: GroceryDepartment;
  per100g: Nutrients;
  /** Gram weights for common household units, e.g. { cup: 240, tbsp: 15, each: 50 }. */
  unitGrams: Record<string, number>;
  /** Allergen tags this ingredient always carries (e.g. "milk", "egg", "wheat", "soy", "fish", "shellfish", "sesame"). Never peanut/tree_nut in the built-in data. */
  allergens: string[];
  /** Packaged products whose recipe varies by brand: label must be checked for nut cross-contact. */
  checkLabel?: boolean;
  /** Source note, e.g. "USDA FDC SR Legacy 171077 (approx.)". */
  source: string;
}

export interface RecipeIngredient {
  ingredientKey: string; // must exist in INGREDIENTS
  qty: number;
  unit: string; // g | ml | cup | tbsp | tsp | each | lb | oz | can | clove | slice ... (must be convertible via unitGrams or mass units)
  note?: string; // "diced", "low-sodium", etc.
  optional?: boolean;
}

export type MealType = "breakfast" | "lunch" | "dinner" | "snack";

export interface RecipeDef {
  slug: string;
  title: string;
  description: string;
  mealTypes: MealType[];
  tags: string[]; // e.g. "kid_friendly", "reheats_well", "leftovers", "freezer_friendly", "high_protein", "high_fiber", "vegetarian", "one_pan", "sheet_pan", "slow_cooker", "no_cook", "make_ahead", "healthier_classic"
  servings: number;
  prepMin: number;
  cookMin: number;
  ingredients: RecipeIngredient[];
  steps: string[]; // include temperatures in °F and doneness cues (e.g. "chicken reaches 165°F")
  equipment: string[];
  storage: string;
  reheating: string;
  healthierVersionOf?: string; // e.g. "pizza", "tacos", "pasta", "burgers", "sandwiches", "casserole"
}

export interface Recipe extends RecipeDef {
  nutritionPerServing: Nutrients;
  nutritionConfidence: NutritionConfidence;
  allergenFlags: AllergenFlag[];
}

export interface AllergenFlag {
  allergen: string;
  level: "contains" | "may_contain" | "verify_label";
  reason: string;
  ingredientKey?: string;
}

// ---------------------------------------------------------------------------
// Training
// ---------------------------------------------------------------------------
export type WorkoutKind = "ride" | "strength" | "mobility" | "walk" | "yoga" | "meditation" | "rest";
export type Intensity = "recovery" | "easy" | "moderate" | "moderate_plus";

export interface ExerciseDef {
  key: string;
  name: string;
  category: "lower" | "upper_push" | "upper_pull" | "core" | "full_body" | "mobility" | "warmup" | "cooldown";
  equipment: "none" | "chair" | "wall" | "floor_mat_optional" | "towel" | "dumbbells" | "kettlebell";
  /** Weighted moves only: which of the user's pairs (or their kettlebell) to use, and whether you hold one dumbbell or one in each hand. */
  load?: { weight: "light" | "heavy" | "kettlebell"; holding: "one" | "pair" };
  /** Plain-language explanation for a complete beginner. */
  whatItIs: string;
  howTo: string[];
  cues: string[];
  commonMistakes: string[];
  easier?: string; // key of regression
  harder?: string; // key of progression
  /** Default prescription for a beginner. */
  dose: { sets: number; reps?: number; seconds?: number; perSide?: boolean };
  muscles: string[];
  safetyNotes?: string[];
  /** Avoid when the user reports these limitations. */
  contraindications?: string[]; // e.g. "knee_pain", "low_back_pain", "shoulder_pain", "wrist_pain"
}

export interface RoutineBlock {
  exerciseKey: string;
  /** What to hold, in words, when a dumbbell version was swapped in (e.g. "one 30 lb dumbbell"). */
  load?: string;
  sets: number;
  reps?: number;
  seconds?: number;
  restSec: number;
  perSide?: boolean;
}

export interface RoutineDef {
  key: string;
  title: string;
  kind: "warmup" | "cooldown" | "strength" | "mobility";
  minutes: number;
  level: number; // 1..6
  blocks: RoutineBlock[];
  notes: string[];
}

export interface GlossaryEntry {
  key: string;
  term: string;
  short: string; // one sentence
  explanation: string; // beginner-friendly, 2-5 sentences
  whyItMatters: string;
  /** Program phase at which the coach proactively introduces this concept. */
  introducePhase: number;
  related: string[];
}

// ---------------------------------------------------------------------------
// Food parsing
// ---------------------------------------------------------------------------
export interface CommonFood {
  key: string;
  name: string;
  aliases: string[]; // lowercase phrases that match, e.g. ["pepperoni pizza", "slice of pepperoni pizza"]
  /** Default portion the nutrients apply to. */
  portion: { unit: string; description: string; grams?: number };
  /** Other unit sizes relative to the default portion, e.g. { glass: 1, cup: 1, oz: 0.125 } */
  unitMultipliers: Record<string, number>;
  nutrients: Nutrients;
  /** True when portion size varies a lot (restaurant pizza slices, bowls of pasta). */
  portionUncertain: boolean;
  allergens: string[];
  checkLabel?: boolean;
  source: string;
}

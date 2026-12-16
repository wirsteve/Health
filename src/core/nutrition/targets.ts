import { clamp, roundTo, round, kgToLb } from "../units";
import { cite } from "../evidence";

export type GoalMode = "lose" | "maintain" | "gain";
export type RatePreference = "gentle" | "moderate";

export interface TargetInputs {
  sex: "male" | "female";
  ageYears: number;
  heightCm: number;
  weightKg: number; // use trend weight when available
  goalWeightKg?: number | null;
  occupationActivity: "sedentary" | "light" | "moderate" | "active";
  /** Planned weekly exercise minutes from the training program (not device calories). */
  plannedExerciseMinPerWeek: number;
  goal?: GoalMode;
  rate?: RatePreference;
  /** Heart-focused mode: AHA-style sodium/sat-fat/added-sugar limits. */
  heartFocus?: boolean;
  clinician?: { sodiumMaxMg?: number; satFatMaxPctKcal?: number; caloriesMin?: number; proteinMaxG?: number };
  /** Measured maintenance from adaptive expenditure engine; overrides the formula when present. */
  adaptiveMaintenance?: { kcal: number; confidence: number } | null;
}

export interface NutritionTargets {
  calories: number;
  caloriesMin: number;
  caloriesMax: number;
  proteinG: number;
  proteinRangeG: [number, number];
  carbsG: number;
  fatG: number;
  fiberG: number;
  satFatMaxG: number;
  sodiumMaxMg: number;
  addedSugarMaxG: number;
  waterMl: number;
  maintenance: number;
  bmr: number;
  deficit: number;
  expectedWeeklyChangeKg: number;
  goal: GoalMode;
  /** Every number here is an estimate until calibrated by real weight-trend data. */
  isEstimate: boolean;
  method: {
    bmrFormula: "mifflin_st_jeor";
    activityFactor: number;
    maintenanceSource: "formula" | "adaptive_blend";
    adaptiveWeight: number;
    proteinBasisKg: number;
  };
  rationale: string[];
  evidence: string[];
}

/** Lowest calorie target this app will ever set without clinician direction. */
export const CALORIE_FLOOR = { male: 1500, female: 1200 } as const;
/** Max daily deficit and max loss rate (fraction of body weight per week). */
export const MAX_DEFICIT_KCAL = 750;
export const MAX_RATE_FRACTION = 0.01;

export function mifflinStJeor(sex: "male" | "female", weightKg: number, heightCm: number, ageYears: number): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * ageYears + (sex === "male" ? 5 : -161);
}

export function activityFactor(occupation: TargetInputs["occupationActivity"], plannedExerciseMinPerWeek: number): number {
  const base = { sedentary: 1.2, light: 1.3, moderate: 1.45, active: 1.6 }[occupation];
  // Beginner training at light-to-moderate intensity adds a modest amount; capped so planned
  // workouts never inflate targets much (device calorie estimates are unreliable).
  const exerciseAdd = clamp((plannedExerciseMinPerWeek / 150) * 0.1, 0, 0.15);
  return round(base + exerciseAdd, 3);
}

/**
 * `opts.calories` sets the calorie target (for example after the weekly change limit); it is still
 * held at the floor, and every number derived from calories (range, macros, fiber, limits, deficit)
 * follows it.
 */
export function computeTargets(input: TargetInputs, opts: { calories?: number } = {}): NutritionTargets {
  const rationale: string[] = [];
  const bmr = mifflinStJeor(input.sex, input.weightKg, input.heightCm, input.ageYears);
  const af = activityFactor(input.occupationActivity, input.plannedExerciseMinPerWeek);
  const formulaMaintenance = bmr * af;

  let maintenance = formulaMaintenance;
  let adaptiveWeight = 0;
  if (input.adaptiveMaintenance && input.adaptiveMaintenance.confidence > 0) {
    adaptiveWeight = clamp(input.adaptiveMaintenance.confidence, 0, 0.85);
    maintenance = adaptiveWeight * input.adaptiveMaintenance.kcal + (1 - adaptiveWeight) * formulaMaintenance;
    rationale.push(
      `Maintenance blends your real intake and weight-trend data (${Math.round(adaptiveWeight * 100)}% weight) with the starting formula estimate.`,
    );
  } else {
    rationale.push(
      "Maintenance is a starting estimate from the Mifflin-St Jeor equation and your activity. It will be recalibrated from your actual weight trend after 2–3 weeks of logging.",
    );
  }

  // Goal mode
  let goal: GoalMode = input.goal ?? "lose";
  const goalKg = input.goalWeightKg ?? null;
  if (goal === "lose" && goalKg !== null && input.weightKg <= goalKg + 0.5) {
    goal = "maintain";
    rationale.push("You are at (or very close to) your goal weight, so targets switch to maintenance.");
  }

  let deficit = 0;
  if (goal === "lose") {
    const fraction = input.rate === "moderate" ? 0.0075 : 0.005;
    let weeklyKg = input.weightKg * fraction;
    // Slow down as the goal gets close.
    if (goalKg !== null && input.weightKg - goalKg < 3) {
      weeklyKg = Math.min(weeklyKg, input.weightKg * 0.0025);
      rationale.push("Close to goal: the deficit is reduced to make the last few pounds gentler and easier to maintain.");
    }
    weeklyKg = Math.min(weeklyKg, input.weightKg * MAX_RATE_FRACTION);
    deficit = Math.min((weeklyKg * 7700) / 7, MAX_DEFICIT_KCAL, maintenance * 0.25);
    rationale.push(
      `A moderate deficit of about ${roundTo(deficit, 25)} kcal/day targets roughly ${round(kgToLb((deficit * 7) / 7700), 1)} lb/week. Faster loss is harder to sustain and costs more muscle.`,
    );
  } else if (goal === "gain") {
    deficit = -250;
  }

  const floor = Math.max(CALORIE_FLOOR[input.sex], input.clinician?.caloriesMin ?? 0);
  let calories = opts.calories ?? maintenance - deficit;
  if (calories < floor) {
    calories = floor;
    rationale.push(`Calories never go below ${floor} kcal/day without clinician direction, even if that means slower progress.`);
  }
  calories = roundTo(calories, 25);
  deficit = Math.round(maintenance - calories);

  // Protein: anchor to goal weight (or current if no goal), ~1.6 g/kg (range 1.4–2.0).
  const proteinBasisKg = goalKg !== null ? Math.min(goalKg, input.weightKg) : Math.min(input.weightKg, 25 * (input.heightCm / 100) ** 2);
  let proteinG = roundTo(clamp(proteinBasisKg * 1.6, 90, 190), 5);
  const proteinRangeG: [number, number] = [roundTo(proteinBasisKg * 1.4, 5), roundTo(proteinBasisKg * 2.0, 5)];
  if (input.clinician?.proteinMaxG) {
    proteinG = Math.min(proteinG, input.clinician.proteinMaxG);
    proteinRangeG[1] = Math.min(proteinRangeG[1], input.clinician.proteinMaxG);
    rationale.push("Protein is capped at your clinician's limit.");
  }
  rationale.push(`Protein around ${proteinG} g/day helps preserve muscle while losing fat and keeps you fuller.`);

  const fatG = roundTo((calories * 0.3) / 9, 5);
  const carbsG = Math.max(0, roundTo((calories - proteinG * 4 - fatG * 9) / 4, 5));
  const fiberG = Math.round(clamp((calories / 1000) * 14, 25, 38));

  const heart = Boolean(input.heartFocus);
  const satPct = input.clinician?.satFatMaxPctKcal ?? (heart ? 6 : 10);
  const satFatMaxG = Math.round((calories * satPct) / 100 / 9);
  const sodiumMaxMg = input.clinician?.sodiumMaxMg ?? (heart ? 1500 : 2300);
  // AHA caps (36 g men / 25 g women) are tighter than 10% of calories at these intakes and match the
  // stricter direction of the 2025–2030 Dietary Guidelines, so they are the default, not only in heart mode.
  const ahaSugarCap = input.sex === "male" ? 36 : 25;
  const addedSugarMaxG = Math.min(ahaSugarCap, Math.round((calories * 0.1) / 4));
  if (heart) rationale.push("Heart-focused limits (AHA) are on for sodium, saturated fat and added sugar.");
  if (input.clinician?.sodiumMaxMg) rationale.push(`Sodium limit follows your clinician: ${input.clinician.sodiumMaxMg} mg/day.`);

  const waterMl = input.sex === "male" ? 3000 : 2200; // ~80% of NASEM total-water AI comes from beverages

  return {
    calories,
    caloriesMin: calories - 100,
    caloriesMax: calories + 100,
    proteinG,
    proteinRangeG,
    carbsG,
    fatG,
    fiberG,
    satFatMaxG,
    sodiumMaxMg,
    addedSugarMaxG,
    waterMl,
    maintenance: Math.round(maintenance),
    bmr: Math.round(bmr),
    deficit,
    expectedWeeklyChangeKg: round((-deficit * 7) / 7700, 2),
    goal,
    isEstimate: true,
    method: {
      bmrFormula: "mifflin_st_jeor",
      activityFactor: af,
      maintenanceSource: adaptiveWeight > 0 ? "adaptive_blend" : "formula",
      adaptiveWeight,
      proteinBasisKg: round(proteinBasisKg, 1),
    },
    rationale,
    evidence: cite("mifflin1990", "frankenfield2005", "obesityGuideline2013", "issnProtein2017", "morton2018", "dga2025", "dga2020", "ahaSugar2009", "nasemWater2005", ...(heart ? ["aha2021", "ahaSodium"] : [])),
  };
}

export type AddBackPolicy = "none" | "partial";

/**
 * How many workout calories to add back to today's target.
 * Default: none — maintenance already includes planned training, and device estimates
 * typically overstate burn. "partial" adds 25% of the estimate beyond what's planned, capped.
 */
export function exerciseAddBack(policy: AddBackPolicy, estimatedWorkoutKcal: number, plannedTypicalKcal = 200): number {
  if (policy === "none") return 0;
  const extra = Math.max(0, estimatedWorkoutKcal - plannedTypicalKcal);
  return Math.min(200, roundTo(extra * 0.25, 25));
}

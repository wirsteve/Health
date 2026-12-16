import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
import { reconciledMetrics } from "./health-days";
import { reconcileWeights } from "@/core/analytics/reconcile";
import { getDb, schema } from "@/db/client";
import { addDays, dateRange, weekStart as mondayOf } from "@/core/dates";
import { computeTargets, type NutritionTargets, type TargetInputs } from "@/core/nutrition/targets";
import { summarizeWeight, computeTrend, type WeightSummary } from "@/core/nutrition/trend";
import { estimateMaintenance, limitTargetChange, explainPlateau, type IntakeDay } from "@/core/nutrition/adaptive";
import { sumNutrients, remaining, practicalAdvice, canIHave, type DayTotals } from "@/core/nutrition/daily";
import { parseFoodText, type ParsedFoodItem } from "@/core/food/parse";
import { checkItems, LABEL_REMINDER } from "@/core/meals/allergens";
import { getLevel, weeklyMinutes } from "@/core/training/levels";
import type { Nutrients } from "@/core/types";
import { getProfile, getPrivateHealth, today as todayDate } from "./profile";
import { getProgramState } from "./training";
import { logDecision } from "./decisions";

export type FoodLogRow = typeof schema.foodLogs.$inferSelect;
export type Meal = "breakfast" | "lunch" | "dinner" | "snack";
export type Confidence = "measured" | "label" | "database" | "estimate" | "photo_estimate";

// ---------------------------------------------------------------------------
// Weight
// ---------------------------------------------------------------------------
export async function addWeight(input: { date?: string; weightKg: number; source?: string; note?: string | null }) {
  if (!(input.weightKg > 25 && input.weightKg < 350)) throw new Error("Weight looks out of range");
  const date = input.date ?? (await todayDate());
  const db = getDb();
  // One manual entry per day: replace rather than duplicate.
  await db.delete(schema.weightEntries).where(and(eq(schema.weightEntries.date, date), eq(schema.weightEntries.source, input.source ?? "manual")));
  const [row] = await db.insert(schema.weightEntries).values({ date, weightKg: input.weightKg, source: input.source ?? "manual", note: input.note ?? null }).returning();
  const profile = await getProfile();
  if (!profile.startWeightKg) {
    const { updateProfile } = await import("./profile");
    await updateProfile({ startWeightKg: input.weightKg });
  }
  return row!;
}

export async function listWeights(days = 120) {
  const t = await todayDate();
  const rows = await getDb().select().from(schema.weightEntries).where(gte(schema.weightEntries.date, addDays(t, -days))).orderBy(asc(schema.weightEntries.date));
  // One point per day, the same choice everywhere (core/analytics/reconcile.ts).
  return reconcileWeights(rows).map(({ date, weightKg }) => ({ date, weightKg }));
}

export async function weightOverview(days = 120): Promise<{ summary: WeightSummary; series: ReturnType<typeof computeTrend> }> {
  const t = await todayDate();
  const pts = await listWeights(days);
  return { summary: summarizeWeight(pts, t), series: computeTrend(pts) };
}

// ---------------------------------------------------------------------------
// Targets
// ---------------------------------------------------------------------------
async function targetInputs(): Promise<TargetInputs> {
  const profile = await getProfile();
  const st = await getProgramState();
  const ph = await getPrivateHealth();
  const { summary } = await weightOverview(60);
  const weightKg = summary.trendKg ?? summary.latestScaleKg ?? profile.startWeightKg;
  if (!weightKg) throw new Error("A current weight is needed before nutrition targets can be set.");
  const s = ph?.data.screening;
  return {
    sex: profile.sex,
    ageYears: profile.ageYears,
    heightCm: profile.heightCm,
    weightKg,
    goalWeightKg: profile.goalWeightKg,
    occupationActivity: profile.occupationActivity,
    plannedExerciseMinPerWeek: weeklyMinutes(getLevel(st.level)),
    goal: profile.goalWeightKg && profile.goalWeightKg < weightKg - 1 ? "lose" : "maintain",
    rate: "gentle",
    heartFocus: Boolean(s && (s.highBloodPressure || s.knownHeartDisease || s.knownKidneyDisease)),
    clinician: profile.clinicianTargets,
    adaptiveMaintenance: null,
  };
}

function rowFromTargets(t: NutritionTargets, effectiveFrom: string) {
  return {
    effectiveFrom,
    calories: t.calories,
    caloriesMin: t.caloriesMin,
    caloriesMax: t.caloriesMax,
    proteinG: t.proteinG,
    carbsG: t.carbsG,
    fatG: t.fatG,
    fiberG: t.fiberG,
    satFatMaxG: t.satFatMaxG,
    sodiumMaxMg: t.sodiumMaxMg,
    addedSugarMaxG: t.addedSugarMaxG,
    waterMl: t.waterMl,
    maintenanceEstimate: t.maintenance,
    method: { ...t.method, isEstimate: t.isEstimate, bmr: t.bmr, deficit: t.deficit, expectedWeeklyChangeKg: t.expectedWeeklyChangeKg, goal: t.goal, proteinRangeG: t.proteinRangeG, evidence: t.evidence } as Record<string, unknown>,
    rationale: t.rationale.join("\n"),
  };
}

export type TargetsRow = typeof schema.nutritionTargets.$inferSelect;

export async function currentTargets(date?: string): Promise<TargetsRow | null> {
  const d = date ?? (await todayDate());
  const rows = await getDb().select().from(schema.nutritionTargets).where(lte(schema.nutritionTargets.effectiveFrom, d)).orderBy(desc(schema.nutritionTargets.effectiveFrom), desc(schema.nutritionTargets.id)).limit(1);
  if (rows[0]) return rows[0];
  try {
    return await setInitialTargets(d);
  } catch {
    return null; // no weight yet
  }
}

/** The stored target in effect on a date (without creating one). */
async function targetAt(date: string): Promise<TargetsRow | null> {
  const rows = await getDb().select().from(schema.nutritionTargets).where(lte(schema.nutritionTargets.effectiveFrom, date)).orderBy(desc(schema.nutritionTargets.effectiveFrom), desc(schema.nutritionTargets.id)).limit(1);
  return rows[0] ?? null;
}

export async function setInitialTargets(date?: string): Promise<TargetsRow> {
  const d = date ?? (await todayDate());
  const t = computeTargets(await targetInputs());
  const [row] = await getDb().insert(schema.nutritionTargets).values(rowFromTargets(t, d)).returning();
  await logDecision({ date: d, domain: "nutrition", title: "Starting nutrition targets", rationale: t.rationale, change: { calories: t.calories, proteinG: t.proteinG }, evidence: t.evidence });
  return row!;
}

/**
 * Weekly recalibration from real intake + weight trend. Changes are capped at
 * ±150 kcal/week, and the formula estimate is only gradually replaced by observed data.
 */
export async function recalibrateTargets(date?: string) {
  const d = date ?? (await todayDate());
  const prev = await currentTargets(d);
  const intake = await intakeDays(addDays(d, -28), addDays(d, -1));
  const weights = await listWeights(60);
  const adaptive = estimateMaintenance(intake, weights, d);
  const inputs = await targetInputs();
  inputs.adaptiveMaintenance = adaptive.observedMaintenance ? { kcal: adaptive.observedMaintenance, confidence: adaptive.confidence } : null;
  const proposed = computeTargets(inputs);
  // The limit is against the target in effect a week ago, so recalculating several times in one
  // week (a profile save, a re-run review) can't add up to more than one week's change.
  const weekAgo = await targetAt(addDays(d, -7));
  const limited = limitTargetChange(weekAgo?.calories ?? prev?.calories ?? null, proposed.calories);
  // Rebuilt from the limited calories so the range, macros and deficit match it, and the floor still holds.
  const finalTargets = limited.limited ? computeTargets(inputs, { calories: limited.calories }) : proposed;
  const rationale = [...finalTargets.rationale, ...adaptive.reasons];
  if (limited.limited) rationale.push(`The change is limited to 150 kcal this week (proposed ${proposed.calories}); adjustments happen gradually.`);
  const changed = !prev || Math.abs(prev.calories - finalTargets.calories) >= 25 || prev.proteinG !== finalTargets.proteinG || prev.sodiumMaxMg !== finalTargets.sodiumMaxMg;
  if (!changed) return { changed: false, targets: prev!, adaptive };
  const row = rowFromTargets(finalTargets, d);
  row.rationale = rationale.join("\n");
  const [saved] = await getDb().insert(schema.nutritionTargets).values(row).returning();
  await logDecision({
    date: d,
    domain: "nutrition",
    title: prev ? `Calorie target ${finalTargets.calories > prev.calories ? "raised" : finalTargets.calories < prev.calories ? "lowered" : "updated"} to ${finalTargets.calories} kcal` : "Nutrition targets set",
    rationale,
    change: { from: prev?.calories ?? null, to: finalTargets.calories, observedMaintenance: adaptive.observedMaintenance, confidence: adaptive.confidence },
    evidence: proposed.evidence,
  });
  return { changed: true, targets: saved!, adaptive };
}

// ---------------------------------------------------------------------------
// Food logging
// ---------------------------------------------------------------------------
export interface LogItemInput extends Nutrients {
  description: string;
  quantity?: number;
  unit?: string;
  foodId?: number | null;
  recipeId?: number | null;
  confidence: Confidence;
  uncertainty?: string[];
}

export async function logFoodItems(input: { date?: string; meal: Meal; method: string; items: LogItemInput[] }) {
  const date = input.date ?? (await todayDate());
  if (!input.items.length) return [];
  return getDb()
    .insert(schema.foodLogs)
    .values(
      input.items.map((i) => ({
        date,
        meal: input.meal,
        description: i.description,
        foodId: i.foodId ?? null,
        recipeId: i.recipeId ?? null,
        quantity: i.quantity ?? 1,
        unit: i.unit ?? "serving",
        kcal: Math.round(i.kcal),
        proteinG: round1(i.proteinG),
        carbsG: round1(i.carbsG),
        fatG: round1(i.fatG),
        fiberG: i.fiberG == null ? null : round1(i.fiberG),
        satFatG: i.satFatG == null ? null : round1(i.satFatG),
        sodiumMg: i.sodiumMg == null ? null : Math.round(i.sodiumMg),
        addedSugarG: i.addedSugarG == null ? null : round1(i.addedSugarG),
        confidence: i.confidence,
        method: input.method,
        uncertainty: i.uncertainty ?? [],
      })),
    )
    .returning();
}
const round1 = (n: number) => Math.round(n * 10) / 10;

export function parsedToLogItem(p: ParsedFoodItem): LogItemInput {
  return {
    description: `${p.quantity === 1 ? "" : `${p.quantity} × `}${p.food.name}`.trim(),
    quantity: p.quantity,
    unit: p.unit,
    ...p.nutrients,
    confidence: "estimate",
    uncertainty: p.uncertainty,
  };
}

/** Deterministic natural-language parsing. Unmatched phrases are returned for LLM/manual follow-up. */
export function previewText(text: string) {
  const r = parseFoodText(text);
  return { items: r.items.map(parsedToLogItem), unmatched: r.unmatched, allergenNotes: allergenNotesFor(r.items.map((i) => i.food.name)) };
}

export function allergenNotesFor(names: string[], known: string[][] = []) {
  const check = checkItems(names.map((n, i) => ({ name: n, knownAllergens: known[i] })), ["peanut", "tree_nut"]);
  return check.flags.map((f) => f.reason);
}

export async function deleteFoodLog(id: number) {
  await getDb().delete(schema.foodLogs).where(eq(schema.foodLogs.id, id));
}

export async function updateFoodLog(id: number, patch: Partial<Pick<FoodLogRow, "meal" | "description" | "quantity" | "kcal" | "proteinG" | "carbsG" | "fatG" | "fiberG" | "sodiumMg" | "satFatG" | "addedSugarG" | "confidence">>) {
  const [row] = await getDb().update(schema.foodLogs).set(patch).where(eq(schema.foodLogs.id, id)).returning();
  return row;
}

export async function logsForDate(date: string) {
  return getDb().select().from(schema.foodLogs).where(eq(schema.foodLogs.date, date)).orderBy(asc(schema.foodLogs.createdAt));
}

export async function waterForDate(date: string) {
  const r = await getDb().select({ ml: sql<number>`coalesce(sum(${schema.waterLogs.ml}), 0)::int` }).from(schema.waterLogs).where(eq(schema.waterLogs.date, date));
  return r[0]?.ml ?? 0;
}
export async function addWater(ml: number, date?: string) {
  const d = date ?? (await todayDate());
  await getDb().insert(schema.waterLogs).values({ date: d, ml: Math.round(ml) });
  return waterForDate(d);
}

const MEAL_ORDER: Meal[] = ["breakfast", "lunch", "dinner", "snack"];

export interface DaySummary {
  date: string;
  logs: FoodLogRow[];
  totals: DayTotals;
  targets: TargetsRow | null;
  remaining: ReturnType<typeof remaining> | null;
  advice: string[];
  waterMl: number;
  mealsLogged: Meal[];
}

export async function daySummary(date?: string, localHour?: number): Promise<DaySummary> {
  const d = date ?? (await todayDate());
  const logs = await logsForDate(d);
  const totals = sumNutrients(logs.map(toNutrients));
  const targets = await currentTargets(d);
  const mealsLogged = [...new Set(logs.map((l) => l.meal))] as Meal[];
  const hour = localHour ?? 12;
  const mealsLeft = MEAL_ORDER.filter((m) => !mealsLogged.includes(m) && !(m === "breakfast" && hour >= 11) && !(m === "lunch" && hour >= 15));
  const t = targets ? targetsForEngine(targets) : null;
  return {
    date: d,
    logs,
    totals,
    targets,
    remaining: t ? remaining(t, totals) : null,
    advice: t ? practicalAdvice(t, totals, mealsLeft) : ["Add your current weight to get personalized targets."],
    waterMl: await waterForDate(d),
    mealsLogged,
  };
}

export interface HealthFoodDay {
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG: number | null;
}

/**
 * Food totals a diary app (MyFitnessPal, Lose It!, ...) wrote to Apple Health
 * for one day, as they arrived with the last sync. Shown beside the in-app log;
 * they don't feed adaptive expenditure, because an evening sync can miss food
 * logged later that night and an undercounted day would pull targets down (D-049).
 */
export async function healthFoodTotals(date: string): Promise<HealthFoodDay | null> {
  // Reconciled like every other number: several sources keep the most complete total; an empty (0 kcal) day is no data.
  const rows = await reconciledMetrics(date, date, ["diet_kcal", "diet_protein_g", "diet_carbs_g", "diet_fat_g", "diet_fiber_g"]);
  if (!rows.length) return null;
  const best = (kind: string) => rows.find((r) => r.kind === kind)?.value ?? null;
  const out = { kcal: best("diet_kcal"), proteinG: best("diet_protein_g"), carbsG: best("diet_carbs_g"), fatG: best("diet_fat_g"), fiberG: best("diet_fiber_g") };
  return Object.values(out).some((v) => v !== null) ? out : null;
}

export function toNutrients(l: FoodLogRow): Nutrients & { confidence: string } {
  return { kcal: l.kcal, proteinG: l.proteinG, carbsG: l.carbsG, fatG: l.fatG, fiberG: l.fiberG ?? 0, satFatG: l.satFatG ?? 0, sodiumMg: l.sodiumMg ?? 0, addedSugarG: l.addedSugarG ?? 0, confidence: l.confidence };
}

export function targetsForEngine(t: TargetsRow) {
  return { calories: t.calories, caloriesMax: t.caloriesMax, proteinG: t.proteinG, fiberG: t.fiberG, sodiumMaxMg: t.sodiumMaxMg, satFatMaxG: t.satFatMaxG, addedSugarMaxG: t.addedSugarMaxG };
}

export async function canIHaveAnswer(text: string) {
  const parsed = parseFoodText(text);
  const s = await daySummary();
  if (!s.targets) return { answer: "Add your weight first so I can give you targets — but no single food is off-limits.", items: [] };
  if (!parsed.items.length) return { answer: null, items: [] };
  const kcal = parsed.items.reduce((a, i) => a + i.nutrients.kcal, 0);
  const label = parsed.items.map((i) => i.food.name.split("(")[0]!.trim()).join(" + ");
  return { answer: canIHave(Math.round(kcal), label, targetsForEngine(s.targets), s.totals), items: parsed.items.map(parsedToLogItem) };
}

/** Daily intake used by adaptive expenditure. A day counts as complete if ≥2 meals were logged. */
export async function intakeDays(from: string, to: string): Promise<IntakeDay[]> {
  const rows = await getDb().select({ date: schema.foodLogs.date, kcal: schema.foodLogs.kcal, meal: schema.foodLogs.meal }).from(schema.foodLogs).where(and(gte(schema.foodLogs.date, from), lte(schema.foodLogs.date, to)));
  const by = new Map<string, { kcal: number; meals: Set<string> }>();
  for (const r of rows) {
    const e = by.get(r.date) ?? { kcal: 0, meals: new Set() };
    e.kcal += r.kcal;
    e.meals.add(r.meal);
    by.set(r.date, e);
  }
  return dateRange(from, Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1)).map((date) => {
    const e = by.get(date);
    return { date, kcal: e?.kcal ?? 0, complete: Boolean(e && e.meals.size >= 2 && e.kcal >= 800) };
  });
}

export async function nutritionDays(days: number) {
  const t = await todayDate();
  const from = addDays(t, -days);
  const rows = await getDb().select().from(schema.foodLogs).where(and(gte(schema.foodLogs.date, from), lte(schema.foodLogs.date, addDays(t, -1))));
  const by = new Map<string, FoodLogRow[]>();
  for (const r of rows) by.set(r.date, [...(by.get(r.date) ?? []), r]);
  return dateRange(from, days).map((date) => {
    const logs = by.get(date) ?? [];
    const tot = sumNutrients(logs.map(toNutrients));
    return { date, logged: logs.length > 0, kcal: tot.kcal, proteinG: tot.proteinG, fiberG: tot.fiberG, sodiumMg: tot.sodiumMg };
  });
}

/** Deterministic plateau explanation from the user's own data. */
export async function plateauExplanation() {
  const t = await todayDate();
  const { summary } = await weightOverview(60);
  const targets = await currentTargets(t);
  const days = await nutritionDays(21);
  const logged = days.filter((d) => d.logged);
  const unlogged = days.filter((d) => !d.logged);
  const weekendGaps = unlogged.filter((d) => [0, 6].includes(new Date(`${d.date}T12:00:00Z`).getUTCDay())).length;
  const st = await getProgramState();
  const sleep = await getDb().select({ h: schema.checkins.sleepHours }).from(schema.checkins).where(gte(schema.checkins.date, addDays(t, -14)));
  const sl = sleep.map((s) => s.h).filter((x): x is number => x != null);
  return explainPlateau({
    weeklyRateKg: summary.weeklyRateKg,
    direction: summary.direction,
    avgIntake: logged.length ? logged.reduce((a, d) => a + d.kcal, 0) / logged.length : null,
    targetCalories: targets?.calories ?? 0,
    loggingCoverage: logged.length / Math.max(1, days.length),
    weekendGapRatio: unlogged.length ? weekendGaps / unlogged.length : 0,
    programWeeks: st.programWeek,
    avgSleepHours: sl.length ? sl.reduce((a, b) => a + b, 0) / sl.length : null,
    avgSodiumMg: logged.length ? logged.reduce((a, d) => a + d.sodiumMg, 0) / logged.length : null,
  });
}

// ---------------------------------------------------------------------------
// Favorites & repeat meals
// ---------------------------------------------------------------------------
export async function saveFavoriteFromLogs(name: string, logIds: number[]) {
  const db = getDb();
  const rows = (await db.select().from(schema.foodLogs)).filter((r) => logIds.includes(r.id));
  if (!rows.length) throw new Error("No log entries selected");
  const [fav] = await db
    .insert(schema.favoriteMeals)
    .values({
      name,
      meal: rows[0]!.meal,
      items: rows.map((r) => ({ description: r.description, quantity: r.quantity, unit: r.unit, kcal: r.kcal, proteinG: r.proteinG, carbsG: r.carbsG, fatG: r.fatG, fiberG: r.fiberG, satFatG: r.satFatG, sodiumMg: r.sodiumMg, addedSugarG: r.addedSugarG, confidence: r.confidence })),
    })
    .returning();
  return fav!;
}

export async function listFavorites() {
  return getDb().select().from(schema.favoriteMeals).orderBy(desc(schema.favoriteMeals.timesUsed));
}

export async function logFavorite(id: number, meal: Meal, date?: string) {
  const db = getDb();
  const [fav] = await db.select().from(schema.favoriteMeals).where(eq(schema.favoriteMeals.id, id));
  if (!fav) throw new Error("Favorite not found");
  await db.update(schema.favoriteMeals).set({ timesUsed: fav.timesUsed + 1 }).where(eq(schema.favoriteMeals.id, id));
  return logFoodItems({
    date,
    meal,
    method: "favorite",
    items: fav.items.map((i) => ({ ...i, fiberG: i.fiberG ?? undefined, satFatG: i.satFatG ?? undefined, sodiumMg: i.sodiumMg ?? undefined, addedSugarG: i.addedSugarG ?? undefined, confidence: i.confidence as Confidence })),
  });
}

/** Copy yesterday's (or any date's) meal. */
export async function repeatMeal(fromDate: string, meal: Meal, toDate?: string) {
  const rows = (await logsForDate(fromDate)).filter((r) => r.meal === meal);
  if (!rows.length) return [];
  return logFoodItems({
    date: toDate,
    meal,
    method: "repeat",
    items: rows.map((r) => ({ description: r.description, quantity: r.quantity, unit: r.unit, kcal: r.kcal, proteinG: r.proteinG, carbsG: r.carbsG, fatG: r.fatG, fiberG: r.fiberG ?? undefined, satFatG: r.satFatG ?? undefined, sodiumMg: r.sodiumMg ?? undefined, addedSugarG: r.addedSugarG ?? undefined, confidence: r.confidence as Confidence, uncertainty: r.uncertainty, foodId: r.foodId, recipeId: r.recipeId })),
  });
}

export async function recentFoods(limit = 20) {
  const rows = await getDb().select().from(schema.foodLogs).orderBy(desc(schema.foodLogs.createdAt)).limit(200);
  const seen = new Set<string>();
  const out: FoodLogRow[] = [];
  for (const r of rows) {
    const k = r.description.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

export { LABEL_REMINDER, mondayOf };

/**
 * Contracts for replaceable integration adapters. The app depends only on these
 * interfaces; any adapter can be swapped (live API, fixture, file import) without
 * touching the rest of the code.
 */
import type { Nutrients } from "@/core/types";

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

// ---------------------------------------------------------------------------
// Peloton
// ---------------------------------------------------------------------------
export interface PelotonTokens {
  accessToken: string;
  refreshToken?: string | null;
  /** epoch milliseconds */
  expiresAt: number;
  userId: string;
}

export interface PelotonWorkoutRecord {
  externalId: string;
  startedAt: Date;
  durationSec: number;
  /** Peloton fitness_discipline: cycling | strength | stretching | yoga | walking | running | meditation | cardio | ... */
  discipline: string;
  title: string | null;
  instructor: string | null;
  classId: string | null; // ride id; null for "Just Ride"/freestyle
  classDurationSec: number | null;
  difficulty: number | null;
  classTypes: string[];
  totalOutputKj: number | null;
  avgOutputW: number | null;
  avgCadence: number | null;
  avgResistance: number | null;
  avgHr: number | null;
  maxHr: number | null;
  distanceKm: number | null;
  caloriesEst: number | null;
  /** Compact extra data (e.g. HR zone durations, segment list) — no raw time series. */
  metrics: Record<string, unknown>;
}

export interface PelotonClassRecord {
  id: string;
  title: string;
  instructorId: string | null;
  instructorName: string | null;
  durationSec: number;
  discipline: string;
  difficultyEstimate: number | null;
  difficultyRating: number | null;
  classTypes: string[];
  description: string | null;
  imageUrl: string | null;
  originalAirTime: Date | null;
  isExplicit: boolean;
  url: string;
  joinToken: string | null;
}

export interface BrowseQuery {
  discipline: string; // browse_category, e.g. "cycling"
  durationSec?: number;
  classTypeNames?: string[];
  limit?: number;
  page?: number;
  sortBy?: "popularity" | "original_air_time" | "top_rated" | "trending";
}

export interface PelotonClient {
  readonly mode: "live" | "fixture";
  login(usernameOrEmail: string, password: string): Promise<PelotonTokens>;
  refresh(tokens: PelotonTokens): Promise<PelotonTokens>;
  getMe(tokens: PelotonTokens): Promise<{ id: string; username: string | null; ftp: number | null; estimatedFtp: number | null }>;
  /** Most recent first. `since` filters by start time. Includes per-workout summary metrics. */
  listWorkouts(tokens: PelotonTokens, opts: { since?: Date; limit?: number }): Promise<PelotonWorkoutRecord[]>;
  browseClasses(tokens: PelotonTokens, q: BrowseQuery): Promise<PelotonClassRecord[]>;
  /** Replaces the user's stack with these classes, in order. Requires explicit user permission. */
  setStack(tokens: PelotonTokens, classes: Array<{ id: string; joinToken: string | null }>): Promise<{ numClasses: number }>;
}

export class PelotonError extends Error {
  constructor(
    message: string,
    public readonly code: "invalid_credentials" | "mfa_required" | "client_blocked" | "rate_limited" | "unauthorized" | "network" | "unexpected_response" | "not_supported",
    public readonly status?: number,
  ) {
    super(message);
    this.name = "PelotonError";
  }
}

// ---------------------------------------------------------------------------
// Food data
// ---------------------------------------------------------------------------
export interface FoodRecord extends Nutrients {
  name: string;
  brand: string | null;
  barcode: string | null;
  source: "off" | "usda" | "label_photo" | "estimate" | "custom" | "builtin";
  sourceId: string | null;
  /** The nutrient values above apply to this serving. */
  servingDesc: string;
  servingGrams: number | null;
  per100g: Nutrients | null;
  /** Normalized allergen tags: peanut | tree_nut | milk | egg | wheat | gluten | soy | fish | shellfish | sesame */
  allergens: string[];
  allergenTraces: string[];
  ingredientsText: string | null;
  confidence: "label" | "database" | "estimate";
  /** Fields the source didn't provide (so the UI can say "unknown", not 0). */
  missing: string[];
}

// ---------------------------------------------------------------------------
// Recipe import
// ---------------------------------------------------------------------------
export interface ImportedRecipe {
  title: string;
  description: string;
  servings: number | null;
  prepMin: number | null;
  cookMin: number | null;
  ingredientLines: string[];
  ingredients: Array<{ line: string; qty: number | null; unit: string | null; name: string; ingredientKey: string | null }>;
  steps: string[];
  sourceUrl: string;
  imageUrl: string | null;
  /** Per-serving nutrition if the page declared it (schema.org NutritionInformation). */
  declaredNutrition: Partial<Nutrients> | null;
}

// ---------------------------------------------------------------------------
// Apple Health
// ---------------------------------------------------------------------------
/** Daily food totals another app (such as MyFitnessPal) wrote to Apple Health. */
export type DietKind = "diet_kcal" | "diet_protein_g" | "diet_carbs_g" | "diet_fat_g" | "diet_fiber_g";

/** Every daily number the Apple Health readers store, by `health_metrics.kind`. */
export const HEALTH_METRIC_KINDS = [
  "resting_hr",
  "hrv_sdnn",
  "vo2max",
  "body_fat_pct",
  "sleep_hours",
  "sleep_deep_h",
  "sleep_rem_h",
  "steps",
  "active_kcal",
  "resting_kcal",
  "exercise_min",
  "stand_hours",
  "distance_km",
  "walking_hr",
  "hr_recovery",
  "resp_rate",
  "spo2_pct",
  "wrist_temp_c",
  "bp_systolic",
  "bp_diastolic",
  "lean_mass_kg",
  "waist_cm",
  "diet_kcal",
  "diet_protein_g",
  "diet_carbs_g",
  "diet_fat_g",
  "diet_fiber_g",
  "diet_sodium_mg",
  "diet_satfat_g",
  "diet_sugar_g",
  "diet_water_ml",
] as const;
export type HealthMetricKind = (typeof HEALTH_METRIC_KINDS)[number];

export interface HealthImportResult {
  weights: Array<{ date: string; weightKg: number }>;
  metrics: Array<{ date: string; kind: HealthMetricKind; value: number }>;
  workouts: Array<{ externalId: string; startedAt: Date; durationSec: number; discipline: string; caloriesEst: number | null; distanceKm: number | null; avgHr: number | null; sourceName: string | null }>;
  stats: { recordsSeen: number; recordsUsed: number; skipped: number };
}

// ---------------------------------------------------------------------------
// LLM
// ---------------------------------------------------------------------------
export interface LlmMessage {
  role: "user" | "assistant";
  content: string;
}

export interface LlmImage {
  mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  base64: string;
}

export interface LlmProvider {
  readonly name: string;
  readonly model: string;
  chat(opts: { system: string; messages: LlmMessage[]; maxTokens?: number }): Promise<string>;
  /** Returns parsed JSON validated by the caller. Images optional (vision). */
  json<T>(opts: { system: string; prompt: string; images?: LlmImage[]; schema: Record<string, unknown>; maxTokens?: number }): Promise<T>;
}

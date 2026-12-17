/**
 * Database schema (PostgreSQL via Drizzle ORM).
 *
 * Single-user application: the "profile" table holds one row (id = 1).
 * Sensitive medical information lives ONLY in `private_health.payload_enc` and
 * `lab_results.payload_enc`
 * (AES-256-GCM, see src/server/crypto.ts). Integration credentials live only in
 * `integrations.credentials_enc`.
 */
import {
  pgTable,
  serial,
  integer,
  text,
  real,
  boolean,
  timestamp,
  date,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// ---------------------------------------------------------------------------
// Profile & preferences (non-sensitive; medical data is in private_health)
// ---------------------------------------------------------------------------
export const profile = pgTable("profile", {
  id: integer("id").primaryKey().default(1),
  name: text("name").notNull().default(""),
  birthYear: integer("birth_year"),
  ageYears: integer("age_years").notNull().default(40),
  sex: text("sex").$type<"male" | "female">().notNull().default("male"),
  heightCm: real("height_cm").notNull().default(175),
  startWeightKg: real("start_weight_kg"),
  goalWeightKg: real("goal_weight_kg"),
  goalWeightConfirmed: boolean("goal_weight_confirmed").notNull().default(false),
  units: text("units").$type<"imperial" | "metric">().notNull().default("imperial"),
  timezone: text("timezone").notNull().default("America/New_York"),
  experience: text("experience").notNull().default("beginner"),
  occupationActivity: text("occupation_activity").$type<"sedentary" | "light" | "moderate" | "active">().notNull().default("sedentary"),
  /** Equipment the user actually has. Peloton Bike+ is assumed; everything else must be confirmed. */
  equipment: jsonb("equipment").$type<string[]>().notNull().default(["peloton_bike_plus"]),
  /** Availability: days of week (0=Sun) and typical minutes per session, preferred time. */
  schedule: jsonb("schedule").$type<SchedulePrefs>().notNull().default({
    availableDays: [1, 2, 3, 4, 5, 6],
    typicalMinutes: 30,
    busyDayMinutes: 15,
    preferredTime: "morning",
    restDay: 0,
  }),
  dietary: jsonb("dietary").$type<DietaryPrefs>().notNull().default({
    likes: [],
    dislikes: [],
    restrictions: [],
    householdAllergens: ["peanut", "tree_nut"],
    cookingSkill: "basic",
    weeknightMaxMinutes: 40,
    budget: "moderate",
  }),
  household: jsonb("household").$type<Household>().notNull().default({ adults: 2, children: 2, childAges: [] }),
  trainingPrefs: jsonb("training_prefs").$type<TrainingPrefs>().notNull().default({
    favoriteInstructors: [],
    dislikedInstructors: [],
    musicGenres: [],
    dislikedWorkouts: [],
    explicitOk: true,
  }),
  notificationPrefs: jsonb("notification_prefs").$type<NotificationPrefs>().notNull().default({
    morningTime: "06:30",
    eveningTime: "20:30",
    weeklyDay: 0,
    weeklyTime: "17:00",
    channels: { push: true, webhook: false },
    quietHours: { start: "21:30", end: "06:00" },
  }),
  /** Clinician-directed nutrition overrides (e.g. sodium limit). Values only — no diagnoses here. */
  clinicianTargets: jsonb("clinician_targets").$type<ClinicianTargets>().notNull().default({}),
  onboardingStep: integer("onboarding_step").notNull().default(0),
  onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export interface SchedulePrefs {
  availableDays: number[];
  typicalMinutes: number;
  busyDayMinutes: number;
  preferredTime: "morning" | "midday" | "evening";
  restDay: number;
  /** Monday of a week set to "busy": every session is cut to busyDayMinutes (D-063). */
  busyWeekOf?: string | null;
  /** When the workout usually happens (core/training/adherence.ts WORKOUT_CUES) and the reminder time. */
  workoutCue?: { key: string; time: string } | null;
}
export interface DietaryPrefs {
  likes: string[];
  dislikes: string[];
  restrictions: string[];
  householdAllergens: string[];
  cookingSkill: "basic" | "comfortable" | "confident";
  weeknightMaxMinutes: number;
  budget: "tight" | "moderate" | "flexible";
}
export interface Household {
  adults: number;
  children: number;
  childAges: number[];
}
export interface TrainingPrefs {
  favoriteInstructors: string[];
  dislikedInstructors: string[];
  musicGenres: string[];
  dislikedWorkouts: string[];
  explicitOk: boolean;
  /** Dumbbell pairs owned, in pounds (training/equipment.ts). */
  dumbbellsLb?: number[];
  /** The kettlebell owned, in pounds (training/equipment.ts). */
  kettlebellLb?: number | null;
  /** Peloton class types beyond cycling to offer (training/variety.ts). Unset means all. */
  pelotonExtras?: Array<"yoga" | "walk" | "cardio" | "arms" | "meditation">;
}
export interface NotificationPrefs {
  morningTime: string;
  eveningTime: string;
  weeklyDay: number;
  weeklyTime: string;
  channels: { push: boolean; webhook: boolean };
  quietHours: { start: string; end: string };
}
export interface ClinicianTargets {
  sodiumMaxMg?: number;
  satFatMaxPctKcal?: number;
  caloriesMin?: number;
  proteinMaxG?: number;
  note?: string;
}

/** Encrypted medical history / medications / limitations / screening answers. */
export const privateHealth = pgTable("private_health", {
  id: integer("id").primaryKey().default(1),
  payloadEnc: text("payload_enc").notNull(),
  /** Non-identifying derived flags needed by deterministic safety rules. */
  clearanceRecommended: boolean("clearance_recommended").notNull().default(false),
  clearanceObtained: boolean("clearance_obtained").notNull().default(false),
  screeningCompletedAt: timestamp("screening_completed_at", { withTimezone: true }),
  updatedAt: updatedAt(),
});

// ---------------------------------------------------------------------------
// Body & recovery
// ---------------------------------------------------------------------------
export const weightEntries = pgTable(
  "weight_entries",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    weightKg: real("weight_kg").notNull(),
    source: text("source").notNull().default("manual"),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("weight_date_idx").on(t.date)],
);

export const checkins = pgTable(
  "checkins",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    kind: text("kind").$type<"morning" | "evening" | "post_workout">().notNull(),
    sleepHours: real("sleep_hours"),
    sleepQuality: integer("sleep_quality"),
    energy: integer("energy"),
    soreness: integer("soreness"),
    sorenessAreas: jsonb("soreness_areas").$type<string[]>(),
    stress: integer("stress"),
    hunger: integer("hunger"),
    rpe: integer("rpe"),
    pain: boolean("pain").notNull().default(false),
    symptoms: jsonb("symptoms").$type<string[]>().notNull().default([]),
    notes: text("notes"),
    workoutId: integer("workout_id"),
    /** Morning check-ins: the readiness the check-in applied (green/yellow/red/hold) and its message, so later screens show the same call. */
    readiness: text("readiness").$type<"green" | "yellow" | "red" | "hold">(),
    readinessNote: text("readiness_note"),
    createdAt: createdAt(),
  },
  (t) => [index("checkins_date_idx").on(t.date)],
);

/** Why a planned workout didn't happen, one tap each (D-063). Feeds the coach's memory of obstacles. */
export const obstacles = pgTable(
  "obstacles",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    plannedWorkoutId: integer("planned_workout_id"),
    reason: text("reason").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("obstacles_planned_idx").on(t.plannedWorkoutId), index("obstacles_date_idx").on(t.date)],
);

export const healthMetrics = pgTable(
  "health_metrics",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    kind: text("kind").notNull(), // resting_hr | hrv_sdnn | sleep_hours | steps | active_kcal | diet_kcal | diet_protein_g | diet_carbs_g | diet_fat_g | diet_fiber_g
    value: real("value").notNull(),
    source: text("source").notNull().default("apple_health"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("health_metric_unique").on(t.date, t.kind, t.source)],
);

/**
 * Lab results from Apple Health clinical records (opt-in). Everything but the date is in
 * `payload_enc` (AES-256-GCM). `dedupe_key` is an HMAC under the encryption key, so it reveals
 * nothing about the result. Shown for reference only; never used in training or nutrition decisions.
 */
export const labResults = pgTable(
  "lab_results",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    payloadEnc: text("payload_enc").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("lab_results_dedupe").on(t.dedupeKey)],
);

// ---------------------------------------------------------------------------
// Training
// ---------------------------------------------------------------------------
export const programState = pgTable("program_state", {
  id: integer("id").primaryKey().default(1),
  phase: integer("phase").notNull().default(1),
  level: integer("level").notNull().default(1),
  programWeek: integer("program_week").notNull().default(1),
  phaseStartedOn: date("phase_started_on"),
  programStartedOn: date("program_started_on"),
  weeklyMinutesTarget: integer("weekly_minutes_target").notNull().default(75),
  levelStartedOn: date("level_started_on"),
  lastDeloadWeek: date("last_deload_week"),
  deloadNextWeek: boolean("deload_next_week").notNull().default(false),
  lastReviewedWeek: date("last_reviewed_week"),
  ftpWatts: integer("ftp_watts"),
  ftpEstimated: boolean("ftp_estimated").notNull().default(true),
  safetyHold: boolean("safety_hold").notNull().default(false),
  safetyHoldReason: text("safety_hold_reason"),
  conceptsTaught: jsonb("concepts_taught").$type<string[]>().notNull().default([]),
  updatedAt: updatedAt(),
});

export const plannedWorkouts = pgTable(
  "planned_workouts",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    slot: integer("slot").notNull().default(0),
    kind: text("kind").notNull(), // ride | strength | mobility | walk | yoga | rest | meditation
    title: text("title").notNull(),
    targetMinutes: integer("target_minutes").notNull(),
    intensity: text("intensity").notNull(), // recovery | easy | moderate | moderate_plus
    rpeTarget: text("rpe_target").notNull(),
    detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
    classSearch: jsonb("class_search").$type<Record<string, unknown>>(),
    recommendedClassId: text("recommended_class_id"),
    status: text("status").notNull().default("planned"), // planned | completed | skipped | moved | swapped
    completedWorkoutId: integer("completed_workout_id"),
    rationale: text("rationale"),
    programWeek: integer("program_week"),
    phase: integer("phase"),
    createdBy: text("created_by").notNull().default("engine"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("planned_date_idx").on(t.date)],
);

/** How each move felt in a planned session ("easy" | "right" | "hard"); sets the next session's dose (D-046). */
export const moveFeedback = pgTable(
  "move_feedback",
  {
    id: serial("id").primaryKey(),
    plannedWorkoutId: integer("planned_workout_id")
      .notNull()
      .references(() => plannedWorkouts.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    exerciseKey: text("exercise_key").notNull(),
    feel: text("feel").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("move_feedback_unique").on(t.plannedWorkoutId, t.exerciseKey), index("move_feedback_date_idx").on(t.date)],
);

/** Sets logged in a guided workout (D-065): what was actually done, set by set. */
export const setLogs = pgTable(
  "set_logs",
  {
    id: serial("id").primaryKey(),
    plannedWorkoutId: integer("planned_workout_id")
      .notNull()
      .references(() => plannedWorkouts.id, { onDelete: "cascade" }),
    date: date("date").notNull(),
    exerciseKey: text("exercise_key").notNull(),
    setIndex: integer("set_index").notNull(),
    reps: integer("reps"),
    seconds: integer("seconds"),
    easier: boolean("easier").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("set_logs_unique").on(t.plannedWorkoutId, t.exerciseKey, t.setIndex), index("set_logs_exercise_idx").on(t.exerciseKey, t.date)],
);

export const workouts = pgTable(
  "workouts",
  {
    id: serial("id").primaryKey(),
    externalId: text("external_id"),
    source: text("source").notNull(), // peloton | peloton_csv | manual | apple_health | fixture
    startedAt: timestamp("started_at", { withTimezone: true }).notNull(),
    durationSec: integer("duration_sec").notNull(),
    discipline: text("discipline").notNull(),
    title: text("title"),
    instructor: text("instructor"),
    classId: text("class_id"),
    classDurationSec: integer("class_duration_sec"),
    difficulty: real("difficulty"),
    totalOutputKj: real("total_output_kj"),
    avgOutputW: real("avg_output_w"),
    avgCadence: real("avg_cadence"),
    avgResistance: real("avg_resistance"),
    avgHr: real("avg_hr"),
    maxHr: real("max_hr"),
    distanceKm: real("distance_km"),
    caloriesEst: real("calories_est"),
    rpe: integer("rpe"),
    notes: text("notes"),
    metrics: jsonb("metrics").$type<Record<string, unknown>>(),
    plannedWorkoutId: integer("planned_workout_id"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("workouts_external_unique").on(t.source, t.externalId), index("workouts_started_idx").on(t.startedAt)],
);

/** Cache of REAL Peloton classes fetched from the Peloton API. Never populated with invented classes. */
export const pelotonClasses = pgTable(
  "peloton_classes",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    instructorId: text("instructor_id"),
    instructorName: text("instructor_name"),
    durationSec: integer("duration_sec").notNull(),
    discipline: text("discipline").notNull(),
    difficultyEstimate: real("difficulty_estimate"),
    difficultyRating: real("difficulty_rating"),
    classTypes: jsonb("class_types").$type<string[]>().notNull().default([]),
    description: text("description"),
    imageUrl: text("image_url"),
    originalAirTime: timestamp("original_air_time", { withTimezone: true }),
    isExplicit: boolean("is_explicit").notNull().default(false),
    url: text("url").notNull(),
    source: text("source").notNull().default("peloton_api"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("peloton_classes_disc_idx").on(t.discipline, t.durationSec)],
);

// ---------------------------------------------------------------------------
// Nutrition
// ---------------------------------------------------------------------------
export const nutritionTargets = pgTable("nutrition_targets", {
  id: serial("id").primaryKey(),
  effectiveFrom: date("effective_from").notNull(),
  calories: integer("calories").notNull(),
  caloriesMin: integer("calories_min").notNull(),
  caloriesMax: integer("calories_max").notNull(),
  proteinG: integer("protein_g").notNull(),
  carbsG: integer("carbs_g").notNull(),
  fatG: integer("fat_g").notNull(),
  fiberG: integer("fiber_g").notNull(),
  satFatMaxG: integer("sat_fat_max_g").notNull(),
  sodiumMaxMg: integer("sodium_max_mg").notNull(),
  addedSugarMaxG: integer("added_sugar_max_g").notNull(),
  waterMl: integer("water_ml").notNull(),
  maintenanceEstimate: integer("maintenance_estimate").notNull(),
  method: jsonb("method").$type<Record<string, unknown>>().notNull(),
  rationale: text("rationale").notNull(),
  createdAt: createdAt(),
});

export const foods = pgTable(
  "foods",
  {
    id: serial("id").primaryKey(),
    name: text("name").notNull(),
    brand: text("brand"),
    barcode: text("barcode"),
    source: text("source").notNull(), // builtin | usda | off | custom | label_photo | estimate
    sourceId: text("source_id"),
    servingDesc: text("serving_desc").notNull(),
    servingGrams: real("serving_grams"),
    kcal: real("kcal").notNull(),
    proteinG: real("protein_g").notNull().default(0),
    carbsG: real("carbs_g").notNull().default(0),
    fatG: real("fat_g").notNull().default(0),
    fiberG: real("fiber_g"),
    satFatG: real("sat_fat_g"),
    sodiumMg: real("sodium_mg"),
    sugarG: real("sugar_g"),
    addedSugarG: real("added_sugar_g"),
    allergens: jsonb("allergens").$type<string[]>().notNull().default([]),
    allergenTraces: jsonb("allergen_traces").$type<string[]>().notNull().default([]),
    ingredientsText: text("ingredients_text"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("foods_barcode_unique").on(t.barcode), index("foods_name_idx").on(t.name)],
);

export const foodLogs = pgTable(
  "food_logs",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    meal: text("meal").$type<"breakfast" | "lunch" | "dinner" | "snack">().notNull(),
    description: text("description").notNull(),
    foodId: integer("food_id"),
    recipeId: integer("recipe_id"),
    quantity: real("quantity").notNull().default(1),
    unit: text("unit").notNull().default("serving"),
    kcal: real("kcal").notNull(),
    proteinG: real("protein_g").notNull().default(0),
    carbsG: real("carbs_g").notNull().default(0),
    fatG: real("fat_g").notNull().default(0),
    fiberG: real("fiber_g"),
    satFatG: real("sat_fat_g"),
    sodiumMg: real("sodium_mg"),
    addedSugarG: real("added_sugar_g"),
    /** measured | label | database | estimate | photo_estimate */
    confidence: text("confidence").notNull(),
    method: text("method").notNull(),
    uncertainty: jsonb("uncertainty").$type<string[]>().notNull().default([]),
    createdAt: createdAt(),
  },
  (t) => [index("food_logs_date_idx").on(t.date)],
);

export const favoriteMeals = pgTable("favorite_meals", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  meal: text("meal"),
  items: jsonb("items").$type<FavoriteItem[]>().notNull(),
  timesUsed: integer("times_used").notNull().default(0),
  createdAt: createdAt(),
});
export interface FavoriteItem {
  description: string;
  quantity: number;
  unit: string;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  fiberG?: number | null;
  satFatG?: number | null;
  sodiumMg?: number | null;
  addedSugarG?: number | null;
  confidence: string;
}

export const waterLogs = pgTable("water_logs", {
  id: serial("id").primaryKey(),
  date: date("date").notNull(),
  ml: integer("ml").notNull(),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Meals, recipes, pantry, groceries
// ---------------------------------------------------------------------------
export const recipes = pgTable("recipes", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  mealTypes: jsonb("meal_types").$type<string[]>().notNull().default([]),
  tags: jsonb("tags").$type<string[]>().notNull().default([]),
  servings: integer("servings").notNull(),
  prepMin: integer("prep_min").notNull(),
  cookMin: integer("cook_min").notNull(),
  ingredients: jsonb("ingredients").$type<Record<string, unknown>[]>().notNull(),
  steps: jsonb("steps").$type<string[]>().notNull(),
  equipment: jsonb("equipment").$type<string[]>().notNull().default([]),
  storage: text("storage"),
  reheating: text("reheating"),
  nutritionPerServing: jsonb("nutrition_per_serving").$type<Record<string, number>>().notNull(),
  nutritionConfidence: text("nutrition_confidence").notNull().default("estimate"),
  allergenFlags: jsonb("allergen_flags").$type<Record<string, unknown>[]>().notNull().default([]),
  healthierVersionOf: text("healthier_version_of"),
  source: text("source").notNull().default("builtin"),
  sourceUrl: text("source_url"),
  favorite: boolean("favorite").notNull().default(false),
  rating: integer("rating"),
  archived: boolean("archived").notNull().default(false),
  createdAt: createdAt(),
});

export const mealPlans = pgTable("meal_plans", {
  id: serial("id").primaryKey(),
  weekStart: date("week_start").notNull().unique(),
  plan: jsonb("plan").$type<Record<string, unknown>>().notNull(),
  createdAt: createdAt(),
});

export const pantryItems = pgTable("pantry_items", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  quantity: real("quantity"),
  unit: text("unit"),
  department: text("department"),
  expiresOn: date("expires_on"),
  updatedAt: updatedAt(),
});

export const groceryLists = pgTable("grocery_lists", {
  id: serial("id").primaryKey(),
  weekStart: date("week_start").notNull().unique(),
  items: jsonb("items").$type<Record<string, unknown>[]>().notNull(),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Coaching intelligence
// ---------------------------------------------------------------------------
export const coachMessages = pgTable(
  "coach_messages",
  {
    id: serial("id").primaryKey(),
    role: text("role").$type<"user" | "assistant">().notNull(),
    content: text("content").notNull(),
    meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("coach_messages_created_idx").on(t.createdAt)],
);

export const memories = pgTable("memories", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(), // preference | dislike | injury | schedule | food_like | food_dislike | instructor | goal | note
  content: text("content").notNull(),
  source: text("source").notNull().default("user"),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const decisions = pgTable(
  "decisions",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    domain: text("domain").notNull(), // training | nutrition | safety | meals | program
    title: text("title").notNull(),
    rationale: text("rationale").notNull(),
    change: jsonb("change").$type<Record<string, unknown>>().notNull().default({}),
    evidence: jsonb("evidence").$type<string[]>().notNull().default([]),
    createdBy: text("created_by").notNull().default("engine"),
    createdAt: createdAt(),
  },
  (t) => [index("decisions_date_idx").on(t.date)],
);

export const briefings = pgTable(
  "briefings",
  {
    id: serial("id").primaryKey(),
    date: date("date").notNull(),
    kind: text("kind").$type<"morning" | "evening" | "weekly" | "post_workout">().notNull(),
    content: jsonb("content").$type<Record<string, unknown>>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("briefings_unique").on(t.date, t.kind)],
);

// ---------------------------------------------------------------------------
// Integrations, notifications, audit
// ---------------------------------------------------------------------------
export const integrations = pgTable("integrations", {
  id: text("id").primaryKey(), // peloton | usda | openfoodfacts | llm | apple_health | webhook
  enabled: boolean("enabled").notNull().default(false),
  permissions: jsonb("permissions").$type<Record<string, boolean>>().notNull().default({}),
  credentialsEnc: text("credentials_enc"),
  status: text("status").notNull().default("disconnected"),
  lastSyncAt: timestamp("last_sync_at", { withTimezone: true }),
  lastError: text("last_error"),
  meta: jsonb("meta").$type<Record<string, unknown>>().notNull().default({}),
  updatedAt: updatedAt(),
});

export const pushSubscriptions = pgTable("push_subscriptions", {
  id: serial("id").primaryKey(),
  endpoint: text("endpoint").notNull().unique(),
  keys: jsonb("keys").$type<{ p256dh: string; auth: string }>().notNull(),
  createdAt: createdAt(),
});

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull(),
  url: text("url"),
  channel: text("channel").notNull(),
  status: text("status").notNull(),
  read: boolean("read").notNull().default(false),
  createdAt: createdAt(),
});

export const auditLog = pgTable("audit_log", {
  id: serial("id").primaryKey(),
  action: text("action").notNull(),
  detail: jsonb("detail").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: createdAt(),
});

// ---------------------------------------------------------------------------
// Sign-in sessions. The cookie is a signed token whose `jti` must match a row
// here that is neither revoked nor expired, so signing out really ends it.
// Only a coarse device label is kept (no IP address, no full user agent).
// ---------------------------------------------------------------------------
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    device: text("device").notNull().default(""),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("sessions_expires_idx").on(t.expiresAt)],
);

// ---------------------------------------------------------------------------
// Claude connector (MCP) sign-ins. One row per app the owner allowed. Codes and
// refresh tokens are stored only as SHA-256 hashes; access tokens are short-lived
// signed tokens that name this row, so revoking it cuts every token at once.
// ---------------------------------------------------------------------------
export const connectorGrants = pgTable(
  "connector_grants",
  {
    id: text("id").primaryKey(),
    clientId: text("client_id").notNull(),
    clientName: text("client_name").notNull().default(""),
    redirectUri: text("redirect_uri").notNull(),
    codeHash: text("code_hash"),
    codeChallenge: text("code_challenge"),
    codeExpiresAt: timestamp("code_expires_at", { withTimezone: true }),
    refreshHash: text("refresh_hash"),
    createdAt: createdAt(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [uniqueIndex("connector_grants_code_idx").on(t.codeHash), uniqueIndex("connector_grants_refresh_idx").on(t.refreshHash)],
);

// ---------------------------------------------------------------------------
// Small server settings that must survive redeploys, such as the passphrase
// hash chosen through the one-time setup link. Never holds a plain secret.
// ---------------------------------------------------------------------------
export const appSettings = pgTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: updatedAt(),
});

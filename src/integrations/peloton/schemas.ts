/**
 * Zod schemas for the Peloton API responses we consume.
 *
 * Design rules:
 * - Never fail on unknown fields (loose objects everywhere): Peloton adds fields often.
 * - Scalars are parsed leniently: a wrong type or `null` becomes `null` instead of
 *   failing the whole response.
 * - Arrays drop items that don't match instead of failing.
 * - Only identifiers we can't work without (workout id, ride id, access token) are required.
 */
import { z } from "zod";

// ---------------------------------------------------------------------------
// Lenient scalar helpers
// ---------------------------------------------------------------------------
/** Finite number (numeric strings accepted) or null. */
export const looseNum = z.unknown().optional().transform((v): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
});

/** String (numbers stringified) or null. */
export const looseStr = z.unknown().optional().transform((v): string | null => {
  if (typeof v === "string") return v;
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return null;
});

/** Boolean or null. */
export const looseBool = z.unknown().optional().transform((v): boolean | null => (typeof v === "boolean" ? v : null));

/** Array that silently drops items failing `item`; missing/invalid array → []. */
export function looseArray<T extends z.ZodType>(item: T) {
  return z.unknown().optional().transform((v): Array<z.output<T>> => {
    if (!Array.isArray(v)) return [];
    const out: Array<z.output<T>> = [];
    for (const x of v) {
      const r = item.safeParse(x);
      if (r.success) out.push(r.data);
    }
    return out;
  });
}

/** Optional nested object: invalid/missing → null. */
export function looseObj<T extends z.ZodType>(schema: T) {
  return z.unknown().optional().transform((v): z.output<T> | null => {
    if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
    const r = schema.safeParse(v);
    return r.success ? r.data : null;
  });
}

/** Record<string, number> with non-numeric values dropped; invalid → null. */
export const looseNumRecord = z.unknown().optional().transform((v): Record<string, number> | null => {
  if (v === null || typeof v !== "object" || Array.isArray(v)) return null;
  const out: Record<string, number> = {};
  for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
    if (typeof val === "number" && Number.isFinite(val)) out[k] = val;
  }
  return out;
});

const idStr = z.union([z.string().min(1), z.number().transform((n) => String(n))]);

// ---------------------------------------------------------------------------
// Auth (auth.onepeloton.com/oauth/token)
// ---------------------------------------------------------------------------
export const TokenResponseSchema = z.looseObject({
  access_token: z.string().min(1),
  refresh_token: looseStr,
  id_token: looseStr,
  expires_in: looseNum,
  token_type: looseStr,
  scope: looseStr,
});
export type TokenResponse = z.output<typeof TokenResponseSchema>;

export const OAuthErrorSchema = z.looseObject({
  error: looseStr,
  error_description: looseStr,
});

export const JwtPayloadSchema = z.looseObject({
  exp: looseNum,
  sub: looseStr,
  "http://onepeloton.com/user_id": looseStr,
});

// ---------------------------------------------------------------------------
// /api/me
// ---------------------------------------------------------------------------
export const MeSchema = z.looseObject({
  id: idStr,
  username: looseStr,
  first_name: looseStr,
  last_name: looseStr,
  total_workouts: looseNum,
  cycling_ftp: looseNum,
  estimated_cycling_ftp: looseNum,
  cycling_workout_ftp: looseNum,
  cycling_ftp_source: looseStr,
  default_max_heart_rate: looseNum,
  customized_max_heart_rate: looseNum,
});
export type PelotonMe = z.output<typeof MeSchema>;

// ---------------------------------------------------------------------------
// Instructor / ride
// ---------------------------------------------------------------------------
export const InstructorSchema = z.looseObject({
  id: looseStr,
  name: looseStr,
  first_name: looseStr,
  last_name: looseStr,
  image_url: looseStr,
});
export type PelotonInstructor = z.output<typeof InstructorSchema>;

export const RideSchema = z.looseObject({
  id: idStr,
  title: looseStr,
  description: looseStr,
  image_url: looseStr,
  duration: looseNum,
  length: looseNum,
  instructor_id: looseStr,
  instructor: looseObj(InstructorSchema),
  fitness_discipline: looseStr,
  fitness_discipline_display_name: looseStr,
  difficulty_estimate: looseNum,
  overall_estimate: looseNum,
  difficulty_rating_avg: looseNum,
  difficulty_level: looseStr,
  class_type_ids: looseArray(z.string()),
  original_air_time: looseNum,
  is_explicit: looseBool,
  content_format: looseStr,
  is_archived: looseBool,
  is_live_in_studio_only: looseBool,
  availability: looseObj(z.looseObject({ is_available: looseBool, reason: looseStr })),
  join_tokens: looseObj(z.looseObject({ on_demand: looseStr })),
});
export type PelotonRide = z.output<typeof RideSchema>;

// ---------------------------------------------------------------------------
// Workouts
// ---------------------------------------------------------------------------
export const WorkoutSchema = z.looseObject({
  id: idStr,
  user_id: looseStr,
  status: looseStr,
  fitness_discipline: looseStr,
  device_type: looseStr,
  name: looseStr,
  title: looseStr,
  created_at: looseNum,
  start_time: looseNum,
  end_time: looseNum,
  timezone: looseStr,
  /** joules */
  total_work: looseNum,
  ride: looseObj(RideSchema),
  ftp_info: looseObj(z.looseObject({ ftp: looseNum, ftp_source: looseStr })),
  total_heart_rate_zone_durations: looseNumRecord,
  average_effort_score: looseNum,
});
export type PelotonWorkout = z.output<typeof WorkoutSchema>;

export const PagedWorkoutsSchema = z.looseObject({
  data: looseArray(WorkoutSchema),
  limit: looseNum,
  page: looseNum,
  total: looseNum,
  count: looseNum,
  page_count: looseNum,
  show_previous: looseBool,
  show_next: looseBool,
  sort_by: looseStr,
});

// ---------------------------------------------------------------------------
// Performance graph
// ---------------------------------------------------------------------------
export const SummarySchema = z.looseObject({
  slug: z.string(),
  display_name: looseStr,
  display_unit: looseStr,
  value: looseNum,
});

export const HrZoneSchema = z.looseObject({
  slug: looseStr,
  display_name: looseStr,
  range: looseStr,
  duration: looseNum,
  min_value: looseNum,
  max_value: looseNum,
});

/** `values[]` time series is passed through but never copied into our records. */
export const PerfMetricSchema = z.looseObject({
  slug: z.string(),
  display_name: looseStr,
  display_unit: looseStr,
  average_value: looseNum,
  max_value: looseNum,
  missing_data_duration: looseNum,
  zones: looseArray(HrZoneSchema),
});

export const PerformanceGraphSchema = z.looseObject({
  duration: looseNum,
  summaries: looseArray(SummarySchema),
  average_summaries: looseArray(SummarySchema),
  metrics: looseArray(PerfMetricSchema),
  effort_zones: looseObj(
    z.looseObject({
      total_effort_points: looseNum,
      heart_rate_zone_durations: looseNumRecord,
    }),
  ),
});
export type PerformanceGraph = z.output<typeof PerformanceGraphSchema>;

// ---------------------------------------------------------------------------
// Browse: /api/v2/ride/archived (+ sidecar vocabularies)
// ---------------------------------------------------------------------------
export const ClassTypeSchema = z.looseObject({
  id: idStr,
  name: z.string(),
  display_name: looseStr,
  fitness_discipline: looseStr,
  is_active: looseBool,
  list_order: looseNum,
});
export type PelotonClassType = z.output<typeof ClassTypeSchema>;

export const SidecarInstructorSchema = z.looseObject({
  id: idStr,
  name: looseStr,
});

export const ArchivedRidesSchema = z.looseObject({
  data: looseArray(RideSchema),
  page: looseNum,
  page_count: looseNum,
  total: looseNum,
  count: looseNum,
  limit: looseNum,
  show_next: looseBool,
  class_types: looseArray(ClassTypeSchema),
  instructors: looseArray(SidecarInstructorSchema),
});
export type ArchivedRides = z.output<typeof ArchivedRidesSchema>;

/**
 * /api/ride/metadata_mappings — response shape is undocumented (the spec types it as
 * `object`). We only look for a `class_types` array of {id, name}; anything else → [].
 */
export const MetadataMappingsSchema = z.looseObject({
  class_types: looseArray(ClassTypeSchema),
});

// ---------------------------------------------------------------------------
// GraphQL (Stack)
// ---------------------------------------------------------------------------
export const GraphQlResponseSchema = z.looseObject({
  data: looseObj(
    z.looseObject({
      modifyStack: looseObj(z.looseObject({ numClasses: looseNum, __typename: looseStr })),
    }),
  ),
  errors: looseArray(z.looseObject({ message: looseStr })),
});

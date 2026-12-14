import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { decryptJson, encryptJson } from "@/server/crypto";
import { EMPTY_SCREENING, evaluateScreening, type ExerciseConstraints, type ScreeningAnswers, type ScreeningResult } from "@/core/safety/screening";
import { todayIn } from "@/core/dates";
import { audit } from "./audit";

export type Profile = typeof schema.profile.$inferSelect;
export type ProfileUpdate = Partial<Omit<Profile, "id" | "createdAt" | "updatedAt">>;

export async function getProfile(): Promise<Profile> {
  const db = getDb();
  const rows = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
  if (rows[0]) return rows[0];
  await db.insert(schema.profile).values({ id: 1, timezone: process.env.APP_TIMEZONE ?? "America/New_York" }).onConflictDoNothing();
  const again = await db.select().from(schema.profile).where(eq(schema.profile.id, 1));
  return again[0]!;
}

export async function updateProfile(patch: ProfileUpdate): Promise<Profile> {
  await getProfile();
  const rows = await getDb()
    .update(schema.profile)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(schema.profile.id, 1))
    .returning();
  return rows[0]!;
}

export async function today(): Promise<string> {
  const p = await getProfile();
  return todayIn(p.timezone);
}

// ---------------------------------------------------------------------------
// Private health information (encrypted at rest, never sent to the frontend
// except to the owner on the private settings page, never logged).
// ---------------------------------------------------------------------------
export interface PrivateHealth {
  screening: ScreeningAnswers;
  medicalHistory: string;
  medications: string;
  exerciseLimitations: string;
  sleep: { typicalHours: number | null; quality: number | null; notes: string };
  diet: { typicalDay: string; drinks: string; notes: string };
  currentActivity: { stepsPerDay: number | null; description: string };
  clinicianNotes: string;
}

export const EMPTY_PRIVATE_HEALTH: PrivateHealth = {
  screening: EMPTY_SCREENING,
  medicalHistory: "",
  medications: "",
  exerciseLimitations: "",
  sleep: { typicalHours: null, quality: null, notes: "" },
  diet: { typicalDay: "", drinks: "", notes: "" },
  currentActivity: { stepsPerDay: null, description: "" },
  clinicianNotes: "",
};

export async function getPrivateHealth(): Promise<{ data: PrivateHealth; clearanceRecommended: boolean; clearanceObtained: boolean; screeningCompletedAt: Date | null } | null> {
  const rows = await getDb().select().from(schema.privateHealth).where(eq(schema.privateHealth.id, 1));
  const row = rows[0];
  if (!row) return null;
  const data = { ...EMPTY_PRIVATE_HEALTH, ...decryptJson<PrivateHealth>(row.payloadEnc) };
  data.screening = { ...EMPTY_SCREENING, ...data.screening };
  return { data, clearanceRecommended: row.clearanceRecommended, clearanceObtained: row.clearanceObtained, screeningCompletedAt: row.screeningCompletedAt };
}

export async function savePrivateHealth(data: PrivateHealth, opts: { clearanceObtained?: boolean } = {}): Promise<ScreeningResult> {
  const result = evaluateScreening(data.screening);
  const existing = await getDb().select({ c: schema.privateHealth.clearanceObtained }).from(schema.privateHealth).where(eq(schema.privateHealth.id, 1));
  const clearanceObtained = opts.clearanceObtained ?? existing[0]?.c ?? false;
  const values = {
    id: 1,
    payloadEnc: encryptJson(data),
    clearanceRecommended: result.clearanceRecommended,
    clearanceObtained,
    screeningCompletedAt: new Date(),
    updatedAt: new Date(),
  };
  await getDb().insert(schema.privateHealth).values(values).onConflictDoUpdate({ target: schema.privateHealth.id, set: values });
  await audit("private_health.saved", { screeningLevel: result.level });
  await syncSafetyHold(result, clearanceObtained);
  return result;
}

export async function setClearanceObtained(obtained: boolean): Promise<void> {
  await getDb().update(schema.privateHealth).set({ clearanceObtained: obtained, updatedAt: new Date() }).where(eq(schema.privateHealth.id, 1));
  await audit("private_health.clearance", { obtained });
  const ph = await getPrivateHealth();
  if (ph) await syncSafetyHold(evaluateScreening(ph.data.screening), obtained);
}

export interface SafetyStatus {
  screening: ScreeningResult | null;
  constraints: ExerciseConstraints;
  clearanceObtained: boolean;
  /** Deterministic: exercise recommendations are suspended. */
  hold: boolean;
  holdReason: string | null;
}

const DEFAULT_CONSTRAINTS: ExerciseConstraints = { maxIntensity: "moderate", avoidHeartRateTargets: false, avoidBreathHolding: false, avoidHighImpact: true, limitations: [] };

/** Effective exercise constraints. Screening not done yet → light only. */
export async function getSafetyStatus(): Promise<SafetyStatus> {
  const ph = await getPrivateHealth();
  const state = (await getDb().select().from(schema.programState).where(eq(schema.programState.id, 1)))[0];
  if (!ph) {
    return {
      screening: null,
      constraints: { ...DEFAULT_CONSTRAINTS, maxIntensity: "light" },
      clearanceObtained: false,
      hold: state?.safetyHold ?? false,
      holdReason: state?.safetyHoldReason ?? null,
    };
  }
  const screening = evaluateScreening(ph.data.screening);
  const constraints = { ...screening.constraints };
  if (screening.clearanceRecommended && !ph.clearanceObtained) constraints.maxIntensity = "light";
  return { screening, constraints, clearanceObtained: ph.clearanceObtained, hold: state?.safetyHold ?? false, holdReason: state?.safetyHoldReason ?? null };
}

async function syncSafetyHold(result: ScreeningResult, clearanceObtained: boolean) {
  const db = getDb();
  await db.insert(schema.programState).values({ id: 1 }).onConflictDoNothing();
  if (result.level === "stop_and_see_clinician" && !clearanceObtained) {
    await db.update(schema.programState).set({ safetyHold: true, safetyHoldReason: "screening", updatedAt: new Date() }).where(eq(schema.programState.id, 1));
  } else {
    // Only lift holds that the screening created; symptom holds are lifted explicitly by the user.
    const st = (await db.select().from(schema.programState).where(eq(schema.programState.id, 1)))[0];
    if (st?.safetyHold && st.safetyHoldReason === "screening") {
      await db.update(schema.programState).set({ safetyHold: false, safetyHoldReason: null, updatedAt: new Date() }).where(eq(schema.programState.id, 1));
    }
  }
}

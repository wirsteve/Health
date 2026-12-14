import { z } from "zod";
import { route, body } from "@/server/api";
import { getPrivateHealth, savePrivateHealth, EMPTY_PRIVATE_HEALTH } from "@/server/services/profile";
import { evaluateScreening } from "@/core/safety/screening";

export const GET = route(async () => {
  const ph = await getPrivateHealth();
  return { data: ph?.data ?? EMPTY_PRIVATE_HEALTH, exists: Boolean(ph), clearanceObtained: ph?.clearanceObtained ?? false, screening: ph ? evaluateScreening(ph.data.screening) : null };
});

const s = z.string().max(4000);
const Screening = z.object({
  currentlyActive: z.boolean(),
  knownHeartDisease: z.boolean(),
  knownDiabetes: z.boolean(),
  knownKidneyDisease: z.boolean(),
  chestPainWithExertion: z.boolean(),
  shortnessOfBreathAtRestOrMild: z.boolean(),
  dizzinessOrFainting: z.boolean(),
  palpitations: z.boolean(),
  ankleSwelling: z.boolean(),
  calfPainWhenWalking: z.boolean(),
  knownHeartMurmur: z.boolean(),
  unusualFatigue: z.boolean(),
  highBloodPressure: z.boolean(),
  highBloodPressureControlled: z.boolean().optional(),
  bloodPressureMedication: z.boolean(),
  heartRateAffectingMedication: z.boolean(),
  jointProblems: z.array(z.enum(["knee", "hip", "low_back", "shoulder", "wrist", "neck", "ankle"])).max(7),
  recentSurgeryOrInjury: z.boolean(),
  pregnant: z.boolean().optional(),
  doctorSaidOnlySupervisedExercise: z.boolean(),
  otherConditions: s.optional(),
  medications: s.optional(),
});
const PrivateHealth = z.object({
  screening: Screening,
  medicalHistory: s,
  medications: s,
  exerciseLimitations: s,
  sleep: z.object({ typicalHours: z.number().min(0).max(16).nullable(), quality: z.number().int().min(1).max(5).nullable(), notes: s }),
  diet: z.object({ typicalDay: s, drinks: s, notes: s }),
  currentActivity: z.object({ stepsPerDay: z.number().int().min(0).max(60000).nullable(), description: s }),
  clinicianNotes: s,
});

export const PUT = route(async (req) => {
  const data = await body(req, PrivateHealth);
  const result = await savePrivateHealth(data);
  return { screening: result };
});

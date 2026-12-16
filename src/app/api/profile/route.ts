import { z } from "zod";
import { route, body } from "@/server/api";
import { getProfile, updateProfile } from "@/server/services/profile";
import { isValidTimeZone } from "@/lib/timezone";

export const GET = route(async () => getProfile());

const Patch = z
  .object({
    name: z.string().min(1).max(60),
    ageYears: z.number().int().min(18).max(100),
    sex: z.enum(["male", "female"]),
    heightCm: z.number().min(120).max(230),
    goalWeightKg: z.number().min(40).max(250).nullable(),
    goalWeightConfirmed: z.boolean(),
    units: z.enum(["imperial", "metric"]),
    timezone: z.string().min(3).max(60).refine(isValidTimeZone, "Unknown time zone"),
    occupationActivity: z.enum(["sedentary", "light", "moderate", "active"]),
    equipment: z.array(z.string().max(40)).max(20),
    schedule: z.object({ availableDays: z.array(z.number().int().min(0).max(6)).max(7), typicalMinutes: z.number().int().min(10).max(120), busyDayMinutes: z.number().int().min(5).max(60), preferredTime: z.enum(["morning", "midday", "evening"]), restDay: z.number().int().min(0).max(6) }),
    dietary: z.object({ likes: z.array(z.string().max(60)).max(50), dislikes: z.array(z.string().max(60)).max(50), restrictions: z.array(z.string().max(60)).max(20), householdAllergens: z.array(z.string().max(30)).max(12), cookingSkill: z.enum(["basic", "comfortable", "confident"]), weeknightMaxMinutes: z.number().int().min(10).max(120), budget: z.enum(["tight", "moderate", "flexible"]) }),
    household: z.object({ adults: z.number().int().min(1).max(8), children: z.number().int().min(0).max(10), childAges: z.array(z.number().int().min(0).max(18)).max(10) }),
    trainingPrefs: z.object({ favoriteInstructors: z.array(z.string().max(60)).max(30), dislikedInstructors: z.array(z.string().max(60)).max(30), musicGenres: z.array(z.string().max(40)).max(20), dislikedWorkouts: z.array(z.string().max(40)).max(20), explicitOk: z.boolean(), dumbbellsLb: z.array(z.number().int().min(1).max(100)).max(14).optional(), kettlebellLb: z.number().int().min(1).max(100).nullable().optional(), pelotonExtras: z.array(z.enum(["yoga", "walk", "cardio", "arms", "meditation"])).max(5).optional() }),
    notificationPrefs: z.object({ morningTime: z.string().regex(/^\d\d:\d\d$/), eveningTime: z.string().regex(/^\d\d:\d\d$/), weeklyDay: z.number().int().min(0).max(6), weeklyTime: z.string().regex(/^\d\d:\d\d$/), channels: z.object({ push: z.boolean(), webhook: z.boolean() }), quietHours: z.object({ start: z.string().regex(/^\d\d:\d\d$/), end: z.string().regex(/^\d\d:\d\d$/) }) }),
    clinicianTargets: z.object({ sodiumMaxMg: z.number().int().min(500).max(5000).optional(), satFatMaxPctKcal: z.number().min(3).max(15).optional(), caloriesMin: z.number().int().min(1000).max(4000).optional(), proteinMaxG: z.number().int().min(20).max(300).optional(), note: z.string().max(300).optional() }),
    onboardingStep: z.number().int().min(0).max(20),
  })
  .partial();

export const PATCH = route(async (req) => {
  const patch = await body(req, Patch);
  const p = await updateProfile(patch);
  // Schedule, gear, class choices and clinician changes affect the plan and targets.
  if (patch.schedule || patch.trainingPrefs || patch.equipment || patch.clinicianTargets || patch.goalWeightKg !== undefined) {
    const { today } = await import("@/server/services/profile");
    const t = await today();
    if ((patch.schedule || patch.trainingPrefs || patch.equipment) && p.onboardingCompletedAt) {
      const { regenerateWeek } = await import("@/server/services/training");
      const { weekStart } = await import("@/core/dates");
      await regenerateWeek(weekStart(t), patch.schedule ? "Schedule changed" : "Equipment or class choices changed");
    }
    if ((patch.clinicianTargets || patch.goalWeightKg !== undefined) && p.onboardingCompletedAt) {
      const { recalibrateTargets } = await import("@/server/services/nutrition");
      await recalibrateTargets(t).catch(() => undefined);
    }
  }
  return p;
});

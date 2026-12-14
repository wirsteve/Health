import { z } from "zod";
import { route, body } from "@/server/api";
import { logManualWorkout, recentWorkouts } from "@/server/services/training";

export const GET = route(async () => recentWorkouts(120));

export const POST = route(async (req) => {
  const w = await body(
    req,
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      plannedWorkoutId: z.number().int().nullable().optional(),
      discipline: z.enum(["cycling", "strength", "stretching", "yoga", "walking", "running", "meditation", "cardio", "other"]),
      minutes: z.number().min(1).max(300),
      title: z.string().max(120).optional(),
      rpe: z.number().int().min(1).max(10).nullable().optional(),
      notes: z.string().max(1000).nullable().optional(),
      totalOutputKj: z.number().min(0).max(5000).nullable().optional(),
      avgHr: z.number().min(30).max(230).nullable().optional(),
      distanceKm: z.number().min(0).max(300).nullable().optional(),
    }),
  );
  return logManualWorkout(w);
});

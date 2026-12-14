import { z } from "zod";
import { route, body } from "@/server/api";
import { recordCheckin } from "@/server/services/training";
import { SYMPTOM_CODES } from "@/core/safety/symptoms";

const codes = SYMPTOM_CODES.map((c) => c.id) as [string, ...string[]];
const n = (min: number, max: number) => z.number().min(min).max(max).nullable().optional();

export const POST = route(async (req) => {
  const c = await body(
    req,
    z.object({
      kind: z.enum(["morning", "evening", "post_workout"]),
      sleepHours: n(0, 16),
      sleepQuality: n(1, 5),
      energy: n(1, 5),
      soreness: n(0, 10),
      sorenessAreas: z.array(z.string().max(30)).max(12).nullable().optional(),
      stress: n(1, 5),
      hunger: n(1, 5),
      rpe: n(1, 10),
      pain: z.boolean().optional(),
      symptoms: z.array(z.enum(codes)).max(12).optional(),
      notes: z.string().max(1000).nullable().optional(),
      workoutId: z.number().int().nullable().optional(),
    }),
  );
  return recordCheckin(c);
});

export const GET = route(async () => ({ symptoms: SYMPTOM_CODES }));

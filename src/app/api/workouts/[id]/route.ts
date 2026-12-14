import { z } from "zod";
import { eq } from "drizzle-orm";
import { route, body } from "@/server/api";
import { getDb, schema } from "@/db/client";
import { recordCheckin } from "@/server/services/training";

/** Rate a completed workout (RPE + soreness) — the post-workout check-in. */
export const PATCH = route(async (req, p) => {
  const id = Number(p.id);
  const r = await body(req, z.object({ rpe: z.number().int().min(1).max(10), soreness: z.number().int().min(0).max(10).optional(), pain: z.boolean().optional(), notes: z.string().max(1000).optional() }));
  await getDb().update(schema.workouts).set({ rpe: r.rpe }).where(eq(schema.workouts.id, id));
  return recordCheckin({ kind: "post_workout", workoutId: id, rpe: r.rpe, soreness: r.soreness ?? null, pain: r.pain, notes: r.notes ?? null });
});

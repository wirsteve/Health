import { z } from "zod";
import { after } from "next/server";
import { route, body } from "@/server/api";
import { finishGuided } from "@/server/services/guided";
import { noteNewWorkouts } from "@/server/services/briefings";
import { safeErrorMessage } from "@/server/errors";

const Key = z.string().min(1).max(64).regex(/^[a-z0-9_]+$/);
const Finish = z.object({
  plannedId: z.number().int().positive(),
  minutes: z.number().min(1).max(180),
  rpe: z.number().int().min(1).max(10).nullable(),
  sets: z
    .array(z.object({ exerciseKey: Key, set: z.number().int().min(1).max(20), reps: z.number().int().min(0).max(200).nullable(), seconds: z.number().int().min(0).max(1800).nullable(), easier: z.boolean() }))
    .max(200),
  feels: z.record(Key, z.enum(["easy", "right", "hard"])),
});

/** A finished guided workout: sets, how each move felt, and the workout itself (D-065). */
export const POST = route(async (req) => {
  const f = await body(req, Finish);
  const r = await finishGuided(f);
  // The note after a workout, as for one that arrives from Apple Health or Peloton (D-062).
  after(() => noteNewWorkouts([r.workoutId]).then(() => undefined, (e) => console.error("[finish] workout note failed:", safeErrorMessage(e))));
  return r;
});

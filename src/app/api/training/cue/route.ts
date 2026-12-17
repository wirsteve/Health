import { z } from "zod";
import { route } from "@/server/api";
import { setWorkoutCue } from "@/server/services/back-on-track";

/** When the workout usually happens; the coach reminds then (D-063). */
export const POST = route(async (req) => {
  const b = z.object({ key: z.string().max(40).nullable(), time: z.string().regex(/^\d{2}:\d{2}$/).optional() }).parse(await req.json());
  return { cue: await setWorkoutCue(b.key, b.time) };
});

import { z } from "zod";
import { route, body, HttpError } from "@/server/api";
import { FeelError, setMoveFeel } from "@/server/services/training";

const Feel = z.object({
  plannedId: z.number().int().positive(),
  exerciseKey: z.string().min(1).max(64).regex(/^[a-z0-9_]+$/),
  feel: z.enum(["easy", "right", "hard"]).nullable(),
});

/** How a move felt in a session; the next session's dose follows (D-046). */
export const POST = route(async (req) => {
  const f = await body(req, Feel);
  try {
    return await setMoveFeel(f.plannedId, f.exerciseKey, f.feel);
  } catch (e) {
    if (e instanceof FeelError) throw new HttpError(e.message === "Workout not found" ? 404 : 400, e.message);
    throw e;
  }
});

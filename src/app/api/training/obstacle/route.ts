import { z } from "zod";
import { route } from "@/server/api";
import { OBSTACLES } from "@/core/training/obstacles";
import { recordObstacle } from "@/server/services/back-on-track";

const Body = z.object({ plannedId: z.number().int().positive(), reason: z.enum(OBSTACLES.map((o) => o.key) as [string, ...string[]]) });

/** "What got in the way?" for a planned workout that didn't happen (D-063). */
export const POST = route(async (req) => {
  const b = Body.parse(await req.json());
  return { reply: await recordObstacle(b.plannedId, b.reason as (typeof OBSTACLES)[number]["key"]) };
});

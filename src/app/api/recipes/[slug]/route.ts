import { z } from "zod";
import { route, body, HttpError } from "@/server/api";
import { getRecipe, setRecipeFeedback } from "@/server/services/meals";

export const GET = route(async (_req, p) => {
  const r = await getRecipe(p.slug!);
  if (!r) throw new HttpError(404, "Recipe not found");
  return r;
});

export const PATCH = route(async (req, p) => {
  const patch = await body(req, z.object({ favorite: z.boolean().optional(), rating: z.number().int().min(1).max(5).nullable().optional(), archived: z.boolean().optional() }));
  await setRecipeFeedback(p.slug!, patch);
  return { ok: true };
});

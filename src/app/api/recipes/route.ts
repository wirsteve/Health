import { z } from "zod";
import { route, body, HttpError } from "@/server/api";
import { listRecipes, saveImportedRecipe } from "@/server/services/meals";
import { importRecipeFromUrl, parseRecipeText, RecipeImportError } from "@/integrations/recipe-import";
import { rateLimit } from "@/server/rate-limit";

export const GET = route(async () => listRecipes());

export const POST = route(async (req) => {
  const b = await body(req, z.union([z.object({ url: z.string().url().max(2000) }), z.object({ text: z.string().min(20).max(50_000) })]));
  if (!rateLimit("recipe-import", 20, 60 * 60 * 1000).ok) throw new HttpError(429, "Import limit reached for this hour.");
  try {
    const imp = "url" in b ? await importRecipeFromUrl(b.url) : parseRecipeText(b.text);
    return saveImportedRecipe(imp);
  } catch (e) {
    if (e instanceof RecipeImportError) throw new HttpError(400, e.message);
    throw e;
  }
});

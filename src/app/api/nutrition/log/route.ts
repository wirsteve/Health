import { z } from "zod";
import { route, body } from "@/server/api";
import { logFoodItems } from "@/server/services/nutrition";

const num = z.number().min(0).max(20000);
export const Item = z.object({
  description: z.string().min(1).max(300),
  quantity: z.number().min(0).max(100).optional(),
  unit: z.string().max(40).optional(),
  foodId: z.number().int().nullable().optional(),
  recipeId: z.number().int().nullable().optional(),
  kcal: num,
  proteinG: num,
  carbsG: num,
  fatG: num,
  fiberG: num.optional(),
  satFatG: num.optional(),
  sodiumMg: num.optional(),
  addedSugarG: num.optional(),
  sugarG: num.optional(),
  confidence: z.enum(["measured", "label", "database", "estimate", "photo_estimate"]),
  uncertainty: z.array(z.string().max(300)).max(10).optional(),
});

export const POST = route(async (req) => {
  const b = await body(req, z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), meal: z.enum(["breakfast", "lunch", "dinner", "snack"]), method: z.enum(["text", "barcode", "photo", "label", "search", "manual", "recipe", "restaurant", "favorite", "repeat", "coach"]), items: z.array(Item).min(1).max(30) }));
  return logFoodItems(b);
});

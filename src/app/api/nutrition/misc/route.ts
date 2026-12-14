import { z } from "zod";
import { route, body } from "@/server/api";
import { addWater, addWeight, repeatMeal, saveFavoriteFromLogs, logFavorite, listFavorites, recentFoods, recalibrateTargets, canIHaveAnswer } from "@/server/services/nutrition";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const meal = z.enum(["breakfast", "lunch", "dinner", "snack"]);
const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("water"), ml: z.number().int().min(-1000).max(2000), date: date.optional() }),
  z.object({ action: z.literal("weight"), weightKg: z.number().min(25).max(350), date: date.optional(), note: z.string().max(200).optional() }),
  z.object({ action: z.literal("repeat"), fromDate: date, meal, toDate: date.optional() }),
  z.object({ action: z.literal("save_favorite"), name: z.string().min(1).max(80), logIds: z.array(z.number().int()).min(1).max(30) }),
  z.object({ action: z.literal("log_favorite"), id: z.number().int(), meal, date: date.optional() }),
  z.object({ action: z.literal("recalibrate") }),
  z.object({ action: z.literal("can_i_have"), text: z.string().min(2).max(300) }),
]);

export const POST = route(async (req) => {
  const a = await body(req, Action);
  switch (a.action) {
    case "water":
      return { waterMl: await addWater(a.ml, a.date) };
    case "weight":
      return addWeight(a);
    case "repeat":
      return repeatMeal(a.fromDate, a.meal, a.toDate);
    case "save_favorite":
      return saveFavoriteFromLogs(a.name, a.logIds);
    case "log_favorite":
      return logFavorite(a.id, a.meal, a.date);
    case "recalibrate":
      return recalibrateTargets();
    case "can_i_have":
      return canIHaveAnswer(a.text);
  }
});

export const GET = route(async () => ({ favorites: await listFavorites(), recent: await recentFoods(20) }));

import { route, qs } from "@/server/api";
import { searchFoods, recordToLogItem } from "@/server/services/foods";
import { allergenNotesFor } from "@/server/services/nutrition";

export const GET = route(async (req) => {
  const r = await searchFoods(qs(req, "q") ?? "");
  return {
    ...r,
    results: r.results.map((x) => ({
      ...x,
      logItem: recordToLogItem(x.food, 1, x.kind === "saved" ? Number(x.id) : undefined),
      allergenNotes: allergenNotesFor([`${x.food.name} ${x.food.ingredientsText ?? ""}`], [x.food.allergens ?? []]),
    })),
  };
});

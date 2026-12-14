import { z } from "zod";
import { route, body, qs, ISO_DATE } from "@/server/api";
import { generateWeekMealPlan, getMealPlan, swapMeal, suggestFromPantry, getGroceryList, setGroceryChecked, addCustomGrocery, buildAndSaveGroceryList } from "@/server/services/meals";
import { today } from "@/server/services/profile";
import { weekStart } from "@/core/dates";

export const GET = route(async (req) => {
  const w = qs(req, "week");
  const ws = w && ISO_DATE.test(w) ? weekStart(w) : weekStart(await today());
  const plan = (await getMealPlan(ws)) ?? (await generateWeekMealPlan(ws));
  return { plan, grocery: await getGroceryList(ws), useWhatIHave: await suggestFromPantry(6) };
});

const d = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("generate"), weekStart: d.optional() }),
  z.object({ action: z.literal("swap"), weekStart: d, date: d, meal: z.enum(["breakfast", "lunch", "dinner", "snack"]), slug: z.string().max(120) }),
  z.object({ action: z.literal("grocery_check"), weekStart: d, key: z.string().max(200), checked: z.boolean() }),
  z.object({ action: z.literal("grocery_add"), weekStart: d, name: z.string().min(1).max(100) }),
  z.object({ action: z.literal("grocery_rebuild"), weekStart: d }),
]);

export const POST = route(async (req) => {
  const a = await body(req, Action);
  switch (a.action) {
    case "generate":
      return generateWeekMealPlan(a.weekStart ? weekStart(a.weekStart) : undefined, { force: true });
    case "swap":
      return swapMeal(a.weekStart, a.date, a.meal, a.slug);
    case "grocery_check":
      await setGroceryChecked(a.weekStart, a.key, a.checked);
      return { ok: true };
    case "grocery_add":
      return addCustomGrocery(a.weekStart, a.name);
    case "grocery_rebuild":
      return buildAndSaveGroceryList(a.weekStart);
  }
});

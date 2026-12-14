import { z } from "zod";
import { route, body } from "@/server/api";
import { deleteFoodLog, updateFoodLog } from "@/server/services/nutrition";

export const DELETE = route(async (_req, p) => {
  await deleteFoodLog(Number(p.id));
  return { ok: true };
});

export const PATCH = route(async (req, p) => {
  const patch = await body(req, z.object({ meal: z.enum(["breakfast", "lunch", "dinner", "snack"]).optional(), quantityFactor: z.number().min(0.1).max(10).optional() }));
  if (patch.quantityFactor) {
    const { getDb, schema } = await import("@/db/client");
    const { eq } = await import("drizzle-orm");
    const [row] = await getDb().select().from(schema.foodLogs).where(eq(schema.foodLogs.id, Number(p.id)));
    if (!row) return { ok: false };
    const f = patch.quantityFactor;
    const m = (x: number | null) => (x == null ? null : Math.round(x * f * 10) / 10);
    return updateFoodLog(row.id, { quantity: row.quantity * f, kcal: Math.round(row.kcal * f), proteinG: m(row.proteinG)!, carbsG: m(row.carbsG)!, fatG: m(row.fatG)!, fiberG: m(row.fiberG), satFatG: m(row.satFatG), sodiumMg: m(row.sodiumMg), addedSugarG: m(row.addedSugarG), meal: patch.meal });
  }
  return updateFoodLog(Number(p.id), { meal: patch.meal });
});

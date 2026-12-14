import { z } from "zod";
import { route, body } from "@/server/api";
import { addPantryItem, listPantry, removePantryItem } from "@/server/services/meals";

export const GET = route(async () => listPantry());
export const POST = route(async (req) => addPantryItem(await body(req, z.object({ name: z.string().min(1).max(80), quantity: z.number().min(0).max(10000).nullable().optional(), unit: z.string().max(20).nullable().optional(), expiresOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional() }))));
export const DELETE = route(async (req) => {
  const { id } = await body(req, z.object({ id: z.number().int() }));
  await removePantryItem(id);
  return { ok: true };
});

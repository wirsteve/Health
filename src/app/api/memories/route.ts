import { z } from "zod";
import { route, body } from "@/server/api";
import { addMemory, forgetMemory, listMemories } from "@/server/services/coach";

export const GET = route(async () => listMemories());
export const POST = route(async (req) => {
  const b = await body(req, z.object({ content: z.string().min(2).max(500), kind: z.string().max(30).optional() }));
  return addMemory(b.content, b.kind ?? "note");
});
export const DELETE = route(async (req) => {
  const { id } = await body(req, z.object({ id: z.number().int() }));
  await forgetMemory(id);
  return { ok: true };
});

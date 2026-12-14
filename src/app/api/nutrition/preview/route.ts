import { z } from "zod";
import { route, body } from "@/server/api";
import { previewText } from "@/server/services/nutrition";
import { estimateFromText } from "@/server/services/foods";

/** Natural-language → itemized estimate. Deterministic parser first; LLM only for what it couldn't match. */
export const POST = route(async (req) => {
  const { text } = await body(req, z.object({ text: z.string().min(2).max(1000) }));
  const p = previewText(text);
  let notes: string | null = null;
  if (p.unmatched.length) {
    const r = await estimateFromText(p.unmatched.join(", "));
    if ("items" in r) {
      p.items.push(...r.items);
      notes = r.notes || null;
      p.unmatched = [];
    }
  }
  return { ...p, notes };
});

import { type NextRequest } from "next/server";
import { route, HttpError } from "@/server/api";
import { estimateFromPhoto, readLabelPhoto, recordToLogItem, saveFood, allergenCheck } from "@/server/services/foods";
import { allergenNotesFor } from "@/server/services/nutrition";
import { rateLimit } from "@/server/rate-limit";
import type { LlmImage } from "@/integrations/types";

const TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

/** multipart/form-data: image (file), mode ("meal" | "label"), hint (optional). Images are not stored. */
export const POST = route(async (req: NextRequest) => {
  if (!rateLimit("vision", 30, 60 * 60 * 1000).ok) throw new HttpError(429, "Photo limit reached for this hour.");
  const form = await req.formData();
  const file = form.get("image");
  const mode = form.get("mode") === "label" ? "label" : "meal";
  if (!(file instanceof File)) throw new HttpError(400, "Attach a photo.");
  if (!TYPES.has(file.type)) throw new HttpError(400, "Use a JPEG, PNG or WebP photo.");
  if (file.size > 8 * 1024 * 1024) throw new HttpError(400, "Photo is too large (max 8 MB).");
  const image: LlmImage = { mediaType: file.type as LlmImage["mediaType"], base64: Buffer.from(await file.arrayBuffer()).toString("base64") };
  if (mode === "label") {
    const r = await readLabelPhoto(image);
    if ("error" in r) return r;
    const row = await saveFood(r.food);
    return { ...r, foodId: row.id, logItem: recordToLogItem(r.food, 1, row.id), allergen: await allergenCheck(r.food) };
  }
  const hint = typeof form.get("hint") === "string" ? String(form.get("hint")).slice(0, 300) : undefined;
  const r = await estimateFromPhoto(image, hint);
  if ("error" in r) return r;
  return { ...r, allergenNotes: allergenNotesFor(r.items.map((i) => i.description)) };
});

import { route, HttpError } from "@/server/api";
import { barcodeLookup, recordToLogItem } from "@/server/services/foods";

export const GET = route(async (_req, p) => {
  const code = String(p.code ?? "").replace(/\D/g, "");
  if (code.length < 8 || code.length > 14) throw new HttpError(400, "A barcode has 8–14 digits.");
  const r = await barcodeLookup(code);
  if (!r.found) return r;
  return { ...r, logItem: recordToLogItem(r.food, 1, r.foodId) };
});

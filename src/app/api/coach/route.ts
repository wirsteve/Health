import { z } from "zod";
import { route, body, HttpError } from "@/server/api";
import { chat, history, clearHistory } from "@/server/services/coach";
import { rateLimit } from "@/server/rate-limit";

export const GET = route(async () => history(60));
export const POST = route(async (req) => {
  if (!rateLimit("coach", 60, 60 * 60 * 1000).ok) throw new HttpError(429, "Message limit reached for this hour.");
  const { message } = await body(req, z.object({ message: z.string().min(1).max(2000) }));
  return chat(message);
});
export const DELETE = route(async () => {
  await clearHistory();
  return { ok: true };
});

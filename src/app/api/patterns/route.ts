import { z } from "zod";
import { route } from "@/server/api";
import { currentPatterns, dismissPattern, restorePatterns } from "@/server/services/patterns";

/** What the coach has noticed (D-064). */
export const GET = route(async () => ({ patterns: await currentPatterns() }));

/** "That's not right": hide a pattern for 90 days. */
export const POST = route(async (req) => {
  const b = z.object({ key: z.string().min(1).max(80) }).parse(await req.json());
  await dismissPattern(b.key);
  return { ok: true };
});

/** Show every pattern again. */
export const DELETE = route(async () => {
  await restorePatterns();
  return { ok: true };
});

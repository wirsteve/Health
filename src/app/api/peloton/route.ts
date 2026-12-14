import { z } from "zod";
import { route, body } from "@/server/api";
import { connectWithPassword, connectWithToken, disconnect, syncWorkouts, refreshCatalog, pushStack, importCsv, pelotonStatus } from "@/server/services/peloton";
import { postWorkoutBriefing } from "@/server/services/briefings";
import { rateLimit } from "@/server/rate-limit";
import { HttpError } from "@/server/api";

export const GET = route(async () => pelotonStatus());

const Action = z.discriminatedUnion("action", [
  z.object({ action: z.literal("connect"), username: z.string().min(1).max(200), password: z.string().min(1).max(200) }),
  z.object({ action: z.literal("connect_token"), token: z.string().min(20).max(5000) }),
  z.object({ action: z.literal("disconnect") }),
  z.object({ action: z.literal("sync") }),
  z.object({ action: z.literal("catalog") }),
  z.object({ action: z.literal("stack"), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }),
  z.object({ action: z.literal("csv"), text: z.string().min(10).max(5_000_000) }),
]);

export const POST = route(async (req) => {
  const a = await body(req, Action);
  if (["connect", "connect_token", "sync", "catalog"].includes(a.action) && !rateLimit(`peloton:${a.action}`, 6, 10 * 60 * 1000).ok) throw new HttpError(429, "Please wait a few minutes before trying again.");
  switch (a.action) {
    case "connect":
      return connectWithPassword(a.username, a.password);
    case "connect_token":
      return connectWithToken(a.token);
    case "disconnect":
      await disconnect();
      return { ok: true };
    case "sync": {
      const r = await syncWorkouts();
      if (r.ok) for (const id of r.newWorkoutIds) await postWorkoutBriefing(id);
      return r;
    }
    case "catalog":
      return refreshCatalog();
    case "stack":
      return pushStack(a.date);
    case "csv":
      return importCsv(a.text);
  }
});

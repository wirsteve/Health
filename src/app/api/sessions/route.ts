import { z } from "zod";
import { route, body, HttpError } from "@/server/api";
import { currentSessionId } from "@/server/current-session";
import { endOtherSessions, endSession, listSessions } from "@/server/services/sessions";
import { audit } from "@/server/services/audit";

export const GET = route(async () => ({ sessions: await listSessions(await currentSessionId()) }));

export const POST = route(async (req) => {
  const b = await body(req, z.discriminatedUnion("action", [z.object({ action: z.literal("end"), id: z.string().min(1).max(64) }), z.object({ action: z.literal("end-others") })]));
  const current = await currentSessionId();
  if (b.action === "end") {
    if (b.id === current) throw new HttpError(400, "Use Sign out to end this device's session.");
    if (!(await endSession(b.id))) throw new HttpError(404, "That session has already ended.");
    await audit("auth.session_ended", {}).catch(() => undefined);
    return { ok: true, ended: 1 };
  }
  const ended = await endOtherSessions(current);
  await audit("auth.sessions_ended", { count: ended }).catch(() => undefined);
  return { ok: true, ended };
});

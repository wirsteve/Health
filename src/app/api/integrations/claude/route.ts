import type { NextRequest } from "next/server";
import { z } from "zod";
import { body, route } from "@/server/api";
import { revokeGrant, turnOffConnector } from "@/server/services/connector";

/** Settings: disconnect one Claude sign-in, or turn the connector off (ends them all). */
export const POST = route(async (req: NextRequest) => {
  const b = await body(req, z.discriminatedUnion("action", [z.object({ action: z.literal("disconnect"), id: z.string().max(40) }), z.object({ action: z.literal("off") })]));
  if (b.action === "off") await turnOffConnector();
  else await revokeGrant(b.id);
  return { ok: true };
});

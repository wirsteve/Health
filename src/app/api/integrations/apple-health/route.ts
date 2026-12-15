import { z } from "zod";
import { route, body } from "@/server/api";
import { createHealthKey, healthLinkStatus, revokeHealthKey } from "@/server/services/health-link";

const Action = z.object({ action: z.enum(["create", "revoke"]) });

/** Make or remove the key the iPhone Shortcut sends. The key is returned once and stored only as a hash. */
export const POST = route(async (req) => {
  const { action } = await body(req, Action);
  if (action === "revoke") {
    await revokeHealthKey();
    return { ok: true, status: await healthLinkStatus() };
  }
  const key = await createHealthKey();
  return { ok: true, key, url: new URL("/api/ingest/health", req.nextUrl.origin).toString(), status: await healthLinkStatus() };
});

export const GET = route(async () => healthLinkStatus());

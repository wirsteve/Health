import type { NextRequest } from "next/server";
import { z } from "zod";
import { HttpError, body, route } from "@/server/api";
import { isAllowedRedirectUri, isValidChallenge, verifyClientId } from "@/server/oauth";
import { createAuthorizationCode } from "@/server/services/connector";

/**
 * The owner's answer on the consent page (signed in; same-origin only).
 * Returns the address to send the browser back to Claude with.
 */
const Body = z.object({
  client_id: z.string().max(2000),
  redirect_uri: z.string().max(300),
  code_challenge: z.string().max(100),
  state: z.string().max(500).optional(),
  decision: z.enum(["allow", "deny"]),
});

export const POST = route(async (req: NextRequest) => {
  const b = await body(req, Body);
  const client = verifyClientId(b.client_id);
  if (!client || !client.redirectUris.includes(b.redirect_uri) || !isAllowedRedirectUri(b.redirect_uri)) throw new HttpError(400, "This sign-in request isn't valid. Start again from Claude.");
  if (!isValidChallenge(b.code_challenge)) throw new HttpError(400, "This sign-in request isn't valid. Start again from Claude.");
  const back = new URL(b.redirect_uri);
  if (b.decision === "deny") {
    back.searchParams.set("error", "access_denied");
  } else {
    const code = await createAuthorizationCode({ clientId: b.client_id, clientName: client.name, redirectUri: b.redirect_uri, codeChallenge: b.code_challenge });
    back.searchParams.set("code", code);
  }
  if (b.state) back.searchParams.set("state", b.state);
  return { redirect: back.toString() };
});

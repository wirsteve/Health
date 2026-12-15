import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isAllowedRedirectUri, signClientId } from "@/server/oauth";

/**
 * Dynamic client registration (RFC 7591) for the Claude connector. Only
 * Claude's callback addresses and loopback addresses are accepted, so a
 * sign-in code can never be sent to anyone else.
 */
const Body = z.object({
  redirect_uris: z.array(z.string().max(300)).min(1).max(5),
  client_name: z.string().max(80).optional(),
  token_endpoint_auth_method: z.string().optional(),
});

const fail = (error: string, description: string) => NextResponse.json({ error, error_description: description }, { status: 400, headers: { "Cache-Control": "no-store" } });

export async function POST(req: NextRequest) {
  let parsed;
  try {
    parsed = Body.safeParse(await req.json());
  } catch {
    return fail("invalid_client_metadata", "Expected a JSON body.");
  }
  if (!parsed.success) return fail("invalid_client_metadata", "redirect_uris is required.");
  const b = parsed.data;
  if (b.token_endpoint_auth_method && b.token_endpoint_auth_method !== "none") return fail("invalid_client_metadata", "Only public clients (token_endpoint_auth_method none) are supported.");
  const bad = b.redirect_uris.find((u) => !isAllowedRedirectUri(u));
  if (bad) return fail("invalid_redirect_uri", "Only Claude's callback address or a loopback address on this computer is allowed.");
  const name = (b.client_name ?? "Claude").trim().slice(0, 80) || "Claude";
  return NextResponse.json(
    {
      client_id: signClientId({ name, redirectUris: b.redirect_uris }),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      client_name: name,
      redirect_uris: b.redirect_uris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: "read",
    },
    { status: 201, headers: { "Cache-Control": "no-store" } },
  );
}

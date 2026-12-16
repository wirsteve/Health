import { NextResponse, type NextRequest } from "next/server";
import { safeErrorMessage } from "@/server/errors";
import { ACCESS_TOKEN_TTL_SEC, MCP_PATH, publicOrigin, signAccessToken, verifyClientId } from "@/server/oauth";
import { GrantError, exchangeCode, rotateRefreshToken } from "@/server/services/connector";

/** OAuth token endpoint for the Claude connector (authorization code with PKCE, and refresh). */

const headers = { "Cache-Control": "no-store", Pragma: "no-cache" };
const fail = (error: string, description: string, status = 400) => NextResponse.json({ error, error_description: description }, { status, headers });

async function params(req: NextRequest): Promise<URLSearchParams | null> {
  try {
    if ((req.headers.get("content-type") ?? "").includes("application/json")) {
      const o = (await req.json()) as Record<string, unknown>;
      return new URLSearchParams(Object.entries(o).filter(([, v]) => typeof v === "string") as [string, string][]);
    }
    return new URLSearchParams(await req.text());
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const p = await params(req);
  if (!p) return fail("invalid_request", "Couldn't read the request.");
  const clientId = p.get("client_id") ?? "";
  if (!verifyClientId(clientId)) return fail("invalid_client", "Unknown client. Register again.", 401);
  const origin = publicOrigin(req.headers, req.nextUrl.origin);
  try {
    let r: { grantId: string; refreshToken: string };
    switch (p.get("grant_type")) {
      case "authorization_code":
        r = await exchangeCode({ code: p.get("code") ?? "", codeVerifier: p.get("code_verifier") ?? "", redirectUri: p.get("redirect_uri") ?? "", clientId });
        break;
      case "refresh_token":
        r = await rotateRefreshToken({ refreshToken: p.get("refresh_token") ?? "", clientId });
        break;
      default:
        return fail("unsupported_grant_type", "Use authorization_code or refresh_token.");
    }
    const accessToken = await signAccessToken(r.grantId, `${origin}${MCP_PATH}`, origin);
    return NextResponse.json({ access_token: accessToken, token_type: "Bearer", expires_in: ACCESS_TOKEN_TTL_SEC, refresh_token: r.refreshToken, scope: "read" }, { headers });
  } catch (e) {
    if (e instanceof GrantError) return fail(e.code === "access_denied" ? "invalid_grant" : e.code, e.message);
    console.error("[oauth] token failed:", safeErrorMessage(e));
    return fail("server_error", "Something went wrong. Try again.", 500);
  }
}

import { NextResponse, type NextRequest } from "next/server";
import { safeErrorMessage } from "@/server/errors";
import { handleMcp } from "@/server/mcp";
import { MCP_PATH, publicOrigin, verifyAccessToken } from "@/server/oauth";
import { grantActive } from "@/server/services/connector";
import { CONNECTOR_TOOLS, isNotAllowed } from "@/server/services/connector-tools";

/**
 * The Claude connector: a read-only MCP server. Authenticated with an OAuth
 * access token from /api/oauth/token (never the app's own sign-in cookie).
 */

function unauthorized(origin: string, hadToken: boolean) {
  const meta = `${origin}/.well-known/oauth-protected-resource${MCP_PATH}`;
  return NextResponse.json(
    { error: hadToken ? "invalid_token" : "unauthorized" },
    { status: 401, headers: { "WWW-Authenticate": `Bearer resource_metadata="${meta}"${hadToken ? ', error="invalid_token"' : ""}`, "Cache-Control": "no-store" } },
  );
}

export async function POST(req: NextRequest) {
  const origin = publicOrigin(req.headers, req.nextUrl.origin);
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer\s+(.+)$/i)?.[1]?.trim() ?? "";
  const grantId = token ? await verifyAccessToken(token, `${origin}${MCP_PATH}`) : null;
  if (!grantId || !(await grantActive(grantId))) return unauthorized(origin, Boolean(token));
  if (Number(req.headers.get("content-length") ?? 0) > 1024 * 1024) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
  }
  const out = await handleMcp(body, CONNECTOR_TOOLS, (e) => {
    if (isNotAllowed(e)) return e.message;
    console.error("[mcp] tool failed:", safeErrorMessage(e));
    return null;
  });
  if (out === null) return new NextResponse(null, { status: 202 });
  return NextResponse.json(out, { headers: { "Cache-Control": "no-store" } });
}

/** No server-to-client stream: every reply comes back on the POST. */
export function GET() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}

export function DELETE() {
  return new NextResponse(null, { status: 405, headers: { Allow: "POST" } });
}

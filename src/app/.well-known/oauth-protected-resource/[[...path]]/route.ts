import { NextResponse, type NextRequest } from "next/server";
import { protectedResourceMetadata, publicOrigin } from "@/server/oauth";

/** RFC 9728 metadata: where the MCP endpoint's tokens come from. */
export function GET(req: NextRequest) {
  return NextResponse.json(protectedResourceMetadata(publicOrigin(req.headers, req.nextUrl.origin)), { headers: { "Cache-Control": "public, max-age=3600" } });
}

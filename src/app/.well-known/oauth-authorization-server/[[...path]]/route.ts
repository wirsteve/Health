import { NextResponse, type NextRequest } from "next/server";
import { authServerMetadata, publicOrigin } from "@/server/oauth";

/** RFC 8414 metadata for the Claude connector's sign-in. */
export function GET(req: NextRequest) {
  return NextResponse.json(authServerMetadata(publicOrigin(req.headers, req.nextUrl.origin)), { headers: { "Cache-Control": "public, max-age=3600" } });
}

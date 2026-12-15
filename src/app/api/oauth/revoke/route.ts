import { NextResponse, type NextRequest } from "next/server";
import { revokeByToken } from "@/server/services/connector";

/** RFC 7009 token revocation. Always 200, whether or not the token was known. */
export async function POST(req: NextRequest) {
  try {
    const p = new URLSearchParams(await req.text());
    const t = p.get("token");
    if (t?.startsWith("rt_")) await revokeByToken(t);
  } catch {
    // Unknown or unreadable tokens are not an error (RFC 7009 section 2.2).
  }
  return new NextResponse(null, { status: 200, headers: { "Cache-Control": "no-store" } });
}

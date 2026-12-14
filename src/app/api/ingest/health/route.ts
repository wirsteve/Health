import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { ingestJson } from "@/server/services/health-import";
import { getPermissions } from "@/server/services/integrations";

/**
 * Token-authenticated endpoint for automated Apple Health exports (e.g. the
 * "Health Auto Export" iOS app or an iOS Shortcut). Authorization: Bearer <HEALTH_INGEST_TOKEN>.
 */
export async function POST(req: NextRequest) {
  const expected = process.env.HEALTH_INGEST_TOKEN;
  if (!expected) return NextResponse.json({ error: "Health ingest is not configured" }, { status: 404 });
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await getPermissions("apple_health")).ingest) return NextResponse.json({ error: "Ingest disabled in Settings" }, { status: 403 });
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 20 * 1024 * 1024) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  try {
    const result = await ingestJson(await req.json());
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message.slice(0, 200) : "Invalid payload" }, { status: 400 });
  }
}

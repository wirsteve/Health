import { NextResponse, type NextRequest } from "next/server";
import { ingestJson } from "@/server/services/health-import";
import { healthKeyMatches, healthLinkStatus } from "@/server/services/health-link";
import { getPermissions } from "@/server/services/integrations";
import { today } from "@/server/services/profile";

/**
 * Token-authenticated endpoint for Apple Health data: an iPhone Shortcut (flat
 * JSON such as {"steps": 8412, "weight": "201.4 lb"}) or the "Health Auto Export"
 * app. Authorization: Bearer <the key made in Settings, or HEALTH_INGEST_TOKEN>.
 */
export async function POST(req: NextRequest) {
  if (!(await healthLinkStatus()).configured) return NextResponse.json({ error: "Apple Health sync is not set up. Make a key in Settings first." }, { status: 404 });
  const got = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!(await healthKeyMatches(got))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!(await getPermissions("apple_health")).ingest) return NextResponse.json({ error: "Ingest disabled in Settings" }, { status: 403 });
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 20 * 1024 * 1024) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  try {
    const result = await ingestJson(await req.json(), await today());
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message.slice(0, 200) : "Invalid payload" }, { status: 400 });
  }
}

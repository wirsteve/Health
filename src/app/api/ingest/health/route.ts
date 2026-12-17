import { after, NextResponse, type NextRequest } from "next/server";
import { ingestJson } from "@/server/services/health-import";
import { healthKeyMatches, healthLinkStatus } from "@/server/services/health-link";
import { getPermissions } from "@/server/services/integrations";
import { today } from "@/server/services/profile";
import { isDatabaseError, safeErrorMessage } from "@/server/errors";
import { noteNewWorkouts } from "@/server/services/briefings";
import { heartbeat } from "@/server/services/jobs";

/**
 * Token-authenticated endpoint for Apple Health data: an iPhone Shortcut (flat
 * JSON such as {"steps": 8412, "weight": "201.4 lb"}) or the "Health Auto Export"
 * app. Authorization: Bearer <the key made in Settings, or HEALTH_INGEST_TOKEN>.
 */
/** A year of history from Manual Upload can take a while to store. */
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  if (!(await healthLinkStatus()).configured) return NextResponse.json({ error: "Apple Health sync is not set up. Make a key in Settings first." }, { status: 404 });
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > 20 * 1024 * 1024) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  // A key in the header is checked before the body is read, so a stranger can't make the server parse megabytes.
  const header = (req.headers.get("authorization") ?? "").replace(/^(Authorization:?\s*)?Bearer\s+/i, "").trim();
  if (header && !(await healthKeyMatches(header))) return NextResponse.json({ error: "unauthorized: the key is missing or wrong. Copy it again from Settings, Apple Health." }, { status: 401 });
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Send the numbers as JSON (Request Body: JSON)." }, { status: 400 });
  }
  // The key goes in the Authorization header, or (simpler to set up in Shortcuts) as a "key"
  // field in the JSON body, which is removed before the numbers are read.
  let got = header;
  if (payload && typeof payload === "object" && !Array.isArray(payload) && "key" in payload) {
    const { key, ...rest } = payload as Record<string, unknown>;
    if (!got && typeof key === "string") got = key.replace(/^Bearer\s+/i, "").trim();
    payload = rest;
  }
  if (!(await healthKeyMatches(got))) return NextResponse.json({ error: "unauthorized: the key is missing or wrong. Copy it again from Settings, Apple Health." }, { status: 401 });
  if (!(await getPermissions("apple_health")).ingest) return NextResponse.json({ error: "Ingest disabled in Settings" }, { status: 403 });
  try {
    const { newWorkoutIds, ...result } = await ingestJson(payload, await today(), req.headers.get("automation-period"));
    // Health Auto Export sends every hour, so each send is also the coach's chance to check in (D-062).
    after(async () => {
      try {
        await noteNewWorkouts(newWorkoutIds);
        await heartbeat();
      } catch (e) {
        console.error("[ingest] check-ins failed:", safeErrorMessage(e));
      }
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    if (isDatabaseError(e)) {
      console.error("[ingest] store failed:", safeErrorMessage(e));
      return NextResponse.json({ error: safeErrorMessage(e) }, { status: 500 });
    }
    return NextResponse.json({ error: e instanceof Error ? e.message.slice(0, 200) : "Invalid payload" }, { status: 400 });
  }
}

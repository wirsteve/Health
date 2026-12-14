import { NextResponse } from "next/server";
import { SESSION_COOKIE } from "@/server/session";
import { currentSessionId } from "@/server/current-session";
import { endSession } from "@/server/services/sessions";
import { audit } from "@/server/services/audit";

/** Ends this session on the server, not just in the browser, then clears the cookie. */
export async function POST() {
  const id = await currentSessionId().catch(() => null);
  if (id) {
    await endSession(id);
    await audit("auth.logout", {}).catch(() => undefined);
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}

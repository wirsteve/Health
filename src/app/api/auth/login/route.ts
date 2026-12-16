import { NextResponse, type NextRequest } from "next/server";
import { safeErrorMessage } from "@/server/errors";
import { z } from "zod";
import { verifyPassphrase } from "@/server/crypto";
import { sessionCookieOptions, SESSION_COOKIE } from "@/server/session";
import { startSession } from "@/server/services/sessions";
import { rateLimit } from "@/server/rate-limit";
import { audit } from "@/server/services/audit";
import { authBlocked, recordAuthFailure } from "@/server/services/auth-attempts";
import { storedPassphraseHash } from "@/server/services/passphrase";

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const rl = rateLimit(`login:${ip}`, 8, 15 * 60 * 1000);
  const global = rateLimit("login:all", 30, 15 * 60 * 1000);
  if (!global.ok) return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  if (!rl.ok) return NextResponse.json({ error: `Too many attempts. Try again in ${Math.ceil(rl.retryAfterSec / 60)} min.` }, { status: 429 });
  // The in-memory limit above is per server instance; this one counts across all of them.
  const wait = await authBlocked("login", ip).catch(() => null);
  if (wait) return NextResponse.json({ error: `Too many attempts. Try again in ${wait} min.` }, { status: 429 });
  const parsed = z.object({ passphrase: z.string().min(1).max(500) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter your passphrase." }, { status: 400 });
  const hash = await storedPassphraseHash().catch(() => null);
  if (!hash) return NextResponse.json({ error: "No passphrase is set yet. Open the setup link you were given, or set APP_PASSPHRASE_HASH." }, { status: 500 });
  if (!verifyPassphrase(parsed.data.passphrase, hash)) {
    await recordAuthFailure("login", ip).catch(() => undefined);
    return NextResponse.json({ error: "That passphrase didn't match." }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  let session: Awaited<ReturnType<typeof startSession>>;
  try {
    session = await startSession(req.headers.get("user-agent"));
  } catch (e) {
    console.error("[auth] couldn't start a session:", safeErrorMessage(e));
    return NextResponse.json({ error: "The server couldn't start a session. Check that the database is running and migrations have been applied." }, { status: 503 });
  }
  res.cookies.set(SESSION_COOKIE, session.token, sessionCookieOptions);
  await audit("auth.login", {}).catch(() => undefined);
  return res;
}

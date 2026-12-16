import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { sessionCookieOptions, SESSION_COOKIE } from "@/server/session";
import { startSession } from "@/server/services/sessions";
import { rateLimit } from "@/server/rate-limit";
import { audit } from "@/server/services/audit";
import { authBlocked, recordAuthFailure } from "@/server/services/auth-attempts";
import { claimPassphrase, MIN_PASSPHRASE } from "@/server/services/passphrase";

/** One-time setup: the holder of the setup code chooses the passphrase. Public path; the code is its authentication. */
export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  const rl = rateLimit(`setup:${ip}`, 5, 15 * 60 * 1000);
  if (!rl.ok) return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  if (await authBlocked("setup", ip).catch(() => null)) return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  const parsed = z.object({ code: z.string().min(1).max(200), passphrase: z.string().min(1).max(500) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a passphrase." }, { status: 400 });
  const r = await claimPassphrase(parsed.data.code, parsed.data.passphrase);
  if (r === "bad_code") await recordAuthFailure("setup", ip).catch(() => undefined);
  if (r === "bad_code") return NextResponse.json({ error: "This setup link isn't valid. Use the full link you were given." }, { status: 403 });
  if (r === "too_short") return NextResponse.json({ error: `Use at least ${MIN_PASSPHRASE} characters. A short sentence works well.` }, { status: 400 });
  if (r === "taken") return NextResponse.json({ error: "A passphrase is already set. Sign in instead." }, { status: 409 });
  await audit("auth.setup", {}).catch(() => undefined);
  const session = await startSession(req.headers.get("user-agent"));
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, session.token, sessionCookieOptions);
  return res;
}

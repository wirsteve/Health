import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken, authBypassEnabled } from "@/server/session";

const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/health", "/api/ingest/health", "/manifest.webmanifest", "/sw.js", "/icons", "/offline"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // CSRF defence: state-changing API calls must come from this origin (the token-authenticated
  // health ingest endpoint is called by other apps and is exempt).
  if (pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(req.method) && pathname !== "/api/ingest/health") {
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (origin && host && new URL(origin).host !== host) {
      return NextResponse.json({ error: "cross-origin request blocked" }, { status: 403 });
    }
  }
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) return NextResponse.next();
  if (authBypassEnabled()) return NextResponse.next();

  const ok = await verifySessionToken(req.cookies.get(SESSION_COOKIE)?.value);
  if (ok) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/).*)"],
};

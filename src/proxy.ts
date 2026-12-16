import { NextResponse, type NextRequest } from "next/server";
import { safeErrorMessage } from "@/server/errors";
import { SESSION_COOKIE, authBypassEnabled } from "@/server/session";
import { activeSessionId } from "@/server/services/sessions";

/** Endpoints with their own authentication (a bearer token or key) that other apps call. */
const TOKEN_PATHS = ["/api/ingest/health", "/api/mcp", "/api/oauth/register", "/api/oauth/token", "/api/oauth/revoke"];
const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/auth/setup", "/api/cron", "/api/health", ...TOKEN_PATHS, "/.well-known", "/manifest.webmanifest", "/sw.js", "/icons", "/offline"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  // CSRF defence: state-changing API calls must come from this origin (token-authenticated
  // endpoints that other apps call are exempt; they don't use the sign-in cookie).
  if (pathname.startsWith("/api/") && !["GET", "HEAD", "OPTIONS"].includes(req.method) && !TOKEN_PATHS.includes(pathname)) {
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (origin && host && new URL(origin).host !== host) {
      return NextResponse.json({ error: "cross-origin request blocked" }, { status: 403 });
    }
  }
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) return NextResponse.next();
  if (authBypassEnabled()) return NextResponse.next();

  // The signed cookie must also match a session that hasn't been signed out. If the database
  // can't be reached, fail closed.
  const ok = await activeSessionId(req.cookies.get(SESSION_COOKIE)?.value).catch((e: unknown) => {
    console.error("[proxy] session check failed:", safeErrorMessage(e));
    return null;
  });
  if (ok) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  // Keep the query too: the Claude connector's sign-in page needs it after login.
  url.searchParams.set("next", pathname + req.nextUrl.search);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/).*)"],
};

import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, verifySessionToken, authBypassEnabled } from "@/server/session";

const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/health", "/api/ingest/health", "/manifest.webmanifest", "/sw.js", "/icons", "/offline"];

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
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

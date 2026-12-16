/**
 * Where to go after signing in: only a path on this site. The URL parser drops tabs
 * and newlines, so "/\t/evil.example" would become "//evil.example"; resolving the
 * path against our own origin and comparing origins catches every such trick.
 */
export function safeNextPath(next: string | null | undefined, origin: string, fallback = "/today"): string {
  if (!next || !next.startsWith("/")) return fallback;
  try {
    const u = new URL(next, origin);
    if (u.origin !== new URL(origin).origin) return fallback;
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return fallback;
  }
}

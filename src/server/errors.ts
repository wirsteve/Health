/**
 * Error text that is safe to log or return. Database errors carry the SQL and
 * every bound value (drizzle's "Failed query: … params: …", or Postgres messages
 * that quote the bad input), which can be health data, so they are reduced to
 * the Postgres error code. Everything else keeps its message, without stacks.
 */
const PG_CODE = /^[0-9A-Z]{5}$/;

function pgCode(e: unknown): string | null {
  for (let x: unknown = e, depth = 0; x && typeof x === "object" && depth < 4; x = (x as { cause?: unknown }).cause, depth++) {
    const code = (x as { code?: unknown }).code;
    if (typeof code === "string" && PG_CODE.test(code)) return code;
  }
  return null;
}

export function isDatabaseError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const o = e as { query?: unknown; params?: unknown; severity?: unknown; message?: unknown; name?: unknown };
  if ("query" in o && "params" in o) return true;
  if (o.name === "DrizzleQueryError" || o.name === "DatabaseError") return true;
  if (typeof o.severity === "string" && pgCode(e)) return true;
  return typeof o.message === "string" && o.message.startsWith("Failed query:");
}

/** A message for logs and API responses that never includes query parameters. */
export function safeErrorMessage(e: unknown): string {
  if (isDatabaseError(e)) {
    const code = pgCode(e);
    return `Database error${code ? ` (${code})` : ""}. Try again in a moment.`;
  }
  return e instanceof Error ? e.message : String(e);
}

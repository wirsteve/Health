import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/server/session";
import { activeSessionId } from "@/server/services/sessions";

/** The active session for the current request (route handlers and server components only). */
export async function currentSessionId(): Promise<string | null> {
  const jar = await cookies();
  return activeSessionId(jar.get(SESSION_COOKIE)?.value);
}

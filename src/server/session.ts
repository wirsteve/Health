import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "coach_session";
export const SESSION_MAX_AGE_SEC = 60 * 60 * 24 * 30;
const MAX_AGE_SEC = SESSION_MAX_AGE_SEC;

function secret(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (>= 32 chars)");
  return new TextEncoder().encode(s);
}

/** Signs a cookie token for a session row. The token alone is not enough: see services/sessions.ts. */
export async function createSessionToken(sessionId: string): Promise<string> {
  return new SignJWT({ sub: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setJti(sessionId)
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SEC}s`)
    .sign(secret());
}

/** Checks the signature and expiry and returns the session id, or null. Tokens without an id are refused. */
export async function verifySessionToken(token: string | undefined): Promise<string | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    if (payload.sub !== "owner" || typeof payload.jti !== "string" || !payload.jti) return null;
    return payload.jti;
  } catch {
    return null;
  }
}

export const sessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production" && !process.env.APP_BASE_URL?.startsWith("http://"),
  path: "/",
  maxAge: MAX_AGE_SEC,
};

/** Dev/test bypass — only honored outside production. */
export function authBypassEnabled(): boolean {
  return process.env.ALLOW_INSECURE_DEV_AUTH === "true" && process.env.NODE_ENV !== "production";
}

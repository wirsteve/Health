import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "coach_session";
const MAX_AGE_SEC = 60 * 60 * 24 * 30;

function secret(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (>= 32 chars)");
  return new TextEncoder().encode(s);
}

export async function createSessionToken(): Promise<string> {
  return new SignJWT({ sub: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE_SEC}s`)
    .sign(secret());
}

export async function verifySessionToken(token: string | undefined): Promise<boolean> {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(token, secret(), { algorithms: ["HS256"] });
    return payload.sub === "owner";
  } catch {
    return false;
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

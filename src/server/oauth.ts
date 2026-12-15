import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";

/**
 * OAuth 2.1 helpers for the Claude connector: redirect address rules, PKCE,
 * stateless client ids and short-lived access tokens. No database here; the
 * grants that tokens point at live in services/connector.ts.
 */

export const ACCESS_TOKEN_TTL_SEC = 60 * 60;
export const CODE_TTL_SEC = 5 * 60;
export const REFRESH_TTL_DAYS = 90;
export const MCP_PATH = "/api/mcp";

/** Claude's own callback addresses. Anything else must be a loopback address on this computer. */
const CLAUDE_CALLBACKS = new Set(["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"]);

/**
 * Only Claude's callbacks, and http://localhost or 127.0.0.1 for desktop apps
 * such as Claude Code (RFC 8252). A sign-in code can't be sent anywhere else.
 */
export function isAllowedRedirectUri(uri: string): boolean {
  if (CLAUDE_CALLBACKS.has(uri)) return true;
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.username || u.password || u.hash) return false;
  return u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
}

/** Where the sign-in will be sent, in words for the consent page. */
export function redirectLabel(uri: string): string {
  if (CLAUDE_CALLBACKS.has(uri)) return new URL(uri).hostname;
  return "an app on this computer";
}

const VERIFIER = /^[A-Za-z0-9\-._~]{43,128}$/;
const CHALLENGE = /^[A-Za-z0-9\-_]{43}$/;

export function isValidChallenge(challenge: string): boolean {
  return CHALLENGE.test(challenge);
}

/** PKCE S256: base64url(sha256(verifier)) must equal the challenge sent at the start. */
export function pkceMatches(verifier: string, challenge: string): boolean {
  if (!VERIFIER.test(verifier) || !CHALLENGE.test(challenge)) return false;
  const a = Buffer.from(createHash("sha256").update(verifier).digest("base64url"));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

function rootSecret(): string {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (>= 32 chars)");
  return s;
}

/** A separate key per use, so a token made for one purpose never verifies for another. */
function subkey(purpose: string): Buffer {
  return createHmac("sha256", rootSecret()).update(`connector:${purpose}`).digest();
}

export interface ClientInfo {
  name: string;
  redirectUris: string[];
}

/**
 * Dynamic client registration without storage: the client id carries the app's
 * name and redirect addresses, signed so they can't be changed later.
 */
export function signClientId(info: ClientInfo): string {
  const body = Buffer.from(JSON.stringify({ n: info.name, r: info.redirectUris })).toString("base64url");
  const mac = createHmac("sha256", subkey("client")).update(body).digest("base64url");
  return `c1.${body}.${mac}`;
}

export function verifyClientId(clientId: string): ClientInfo | null {
  const m = /^c1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(clientId);
  if (!m) return null;
  const want = Buffer.from(createHmac("sha256", subkey("client")).update(m[1]!).digest("base64url"));
  const got = Buffer.from(m[2]!);
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const o = JSON.parse(Buffer.from(m[1]!, "base64url").toString("utf8")) as { n?: unknown; r?: unknown };
    if (typeof o.n !== "string" || !Array.isArray(o.r) || !o.r.every((x) => typeof x === "string" && isAllowedRedirectUri(x))) return null;
    return { name: o.n, redirectUris: o.r as string[] };
  } catch {
    return null;
  }
}

/** Short-lived bearer token for the MCP endpoint. It names the grant so revoking the grant ends it. */
export async function signAccessToken(grantId: string, audience: string, issuer: string): Promise<string> {
  return new SignJWT({ gid: grantId, scope: "read" })
    .setProtectedHeader({ alg: "HS256", typ: "at+jwt" })
    .setSubject("connector")
    .setIssuer(issuer)
    .setAudience(audience)
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TOKEN_TTL_SEC}s`)
    .sign(subkey("access"));
}

export async function verifyAccessToken(token: string, audience: string): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(token, subkey("access"), { algorithms: ["HS256"], audience, subject: "connector", typ: "at+jwt" });
    return typeof payload.gid === "string" && payload.gid ? payload.gid : null;
  } catch {
    return null;
  }
}

export const sha256Hex = (s: string) => createHash("sha256").update(s).digest("hex");

/** The address this server is reached at, as the caller sees it (behind Vercel's proxy too). */
export function publicOrigin(headers: Headers, fallback: string): string {
  const host = headers.get("x-forwarded-host") ?? headers.get("host");
  if (!host) return fallback;
  const proto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  return `${proto}://${host}`;
}

export function authServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/connect/authorize`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/register`,
    revocation_endpoint: `${origin}/api/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["read"],
  };
}

export function protectedResourceMetadata(origin: string) {
  return {
    resource: `${origin}${MCP_PATH}`,
    authorization_servers: [origin],
    scopes_supported: ["read"],
    bearer_methods_supported: ["header"],
    resource_name: "Fitness coach",
  };
}

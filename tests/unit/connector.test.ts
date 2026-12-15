import { createHash } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import {
  authServerMetadata,
  isAllowedRedirectUri,
  pkceMatches,
  protectedResourceMetadata,
  publicOrigin,
  signAccessToken,
  signClientId,
  verifyAccessToken,
  verifyClientId,
} from "@/server/oauth";
import { handleMcp, negotiateVersion, SERVER_INSTRUCTIONS, type McpTool } from "@/server/mcp";

beforeAll(() => {
  process.env.SESSION_SECRET = "unit-test-secret-that-is-at-least-32-chars";
});

const CLAUDE = "https://claude.ai/api/mcp/auth_callback";

describe("connector redirect addresses", () => {
  it("allows only Claude's callbacks and loopback addresses", () => {
    expect(isAllowedRedirectUri(CLAUDE)).toBe(true);
    expect(isAllowedRedirectUri("https://claude.com/api/mcp/auth_callback")).toBe(true);
    expect(isAllowedRedirectUri("http://localhost:33418/callback")).toBe(true);
    expect(isAllowedRedirectUri("http://127.0.0.1:5000/cb")).toBe(true);
    for (const bad of [
      "https://claude.ai/somewhere-else",
      "https://evil.example/api/mcp/auth_callback",
      "https://claude.ai.evil.example/api/mcp/auth_callback",
      "http://claude.ai/api/mcp/auth_callback",
      "https://localhost/callback",
      "http://localhost.evil.example/cb",
      "http://user:pw@localhost:3000/cb",
      "javascript:alert(1)",
      "not a url",
    ]) {
      expect(isAllowedRedirectUri(bad), bad).toBe(false);
    }
  });
});

describe("PKCE", () => {
  it("accepts the matching verifier and nothing else", () => {
    const verifier = "a".repeat(20) + "-._~" + "B".repeat(30);
    const challenge = createHash("sha256").update(verifier).digest("base64url");
    expect(pkceMatches(verifier, challenge)).toBe(true);
    expect(pkceMatches(verifier + "x", challenge)).toBe(false);
    expect(pkceMatches("short", challenge)).toBe(false);
    expect(pkceMatches(verifier, verifier)).toBe(false);
  });
});

describe("client ids", () => {
  it("round-trip, and refuse edits or disallowed addresses", () => {
    const id = signClientId({ name: "Claude", redirectUris: [CLAUDE] });
    expect(verifyClientId(id)).toEqual({ name: "Claude", redirectUris: [CLAUDE] });
    const [, body, mac] = id.split(".");
    const forged = Buffer.from(JSON.stringify({ n: "Claude", r: ["https://evil.example/cb"] })).toString("base64url");
    expect(verifyClientId(`c1.${forged}.${mac}`)).toBeNull();
    expect(verifyClientId(`c1.${body}.${mac!.slice(0, -1)}${mac!.endsWith("A") ? "B" : "A"}`)).toBeNull();
    expect(verifyClientId("anything")).toBeNull();
  });
});

describe("access tokens", () => {
  const aud = "https://coach.example/api/mcp";
  it("verify only for the same audience and purpose", async () => {
    const t = await signAccessToken("grant-1", aud, "https://coach.example");
    expect(await verifyAccessToken(t, aud)).toBe("grant-1");
    expect(await verifyAccessToken(t, "https://other.example/api/mcp")).toBeNull();
    const at = t.lastIndexOf(".") + 5; // a character in the middle of the signature
    expect(await verifyAccessToken(t.slice(0, at) + (t[at] === "A" ? "B" : "A") + t.slice(at + 1), aud)).toBeNull();
  });
  it("a sign-in cookie token can't be used as an access token", async () => {
    const { createSessionToken } = await import("@/server/session");
    expect(await verifyAccessToken(await createSessionToken("s1"), aud)).toBeNull();
  });
});

describe("discovery", () => {
  it("uses the address the caller used, behind a proxy too", () => {
    const h = new Headers({ host: "internal:3000", "x-forwarded-host": "coach.example", "x-forwarded-proto": "https" });
    expect(publicOrigin(h, "http://fallback")).toBe("https://coach.example");
    expect(publicOrigin(new Headers({ host: "localhost:3000" }), "x")).toBe("http://localhost:3000");
    const as = authServerMetadata("https://coach.example");
    expect(as.code_challenge_methods_supported).toEqual(["S256"]);
    expect(as.token_endpoint_auth_methods_supported).toEqual(["none"]);
    expect(protectedResourceMetadata("https://coach.example").resource).toBe("https://coach.example/api/mcp");
  });
});

describe("MCP handler", () => {
  const echo: McpTool = {
    name: "echo_days",
    title: "Echo",
    description: "Echo the days",
    input: z.object({ days: z.number().int().min(1).max(30).default(7) }),
    run: async (a) => ({ got: (a as { days: number }).days }),
  };
  const boom: McpTool = { name: "boom", title: "Boom", description: "fails", input: z.object({}), run: async () => { throw new Error("secret internal detail"); } };
  const tools = [echo, boom];

  it("initializes with a supported protocol version and the app's ground rules", async () => {
    const r = (await handleMcp({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "1" } } }, tools)) as { result: { protocolVersion: string; instructions: string; capabilities: unknown } };
    expect(r.result.protocolVersion).toBe("2025-06-18");
    expect(r.result.capabilities).toEqual({ tools: { listChanged: false } });
    expect(r.result.instructions).toBe(SERVER_INSTRUCTIONS);
    expect(negotiateVersion("1999-01-01")).toBe("2025-11-25");
  });

  it("states the app's ground rules: nuts, safety, estimates and real classes only", () => {
    expect(SERVER_INSTRUCTIONS).toMatch(/peanuts and tree nuts/);
    expect(SERVER_INSTRUCTIONS).toMatch(/never call a product nut-free/);
    expect(SERVER_INSTRUCTIONS).toMatch(/chest pain/);
    expect(SERVER_INSTRUCTIONS).toMatch(/estimates/);
    expect(SERVER_INSTRUCTIONS).toMatch(/Peloton class is real only/);
  });

  it("lists read-only tools with JSON Schema inputs", async () => {
    const r = (await handleMcp({ jsonrpc: "2.0", id: 2, method: "tools/list" }, tools)) as { result: { tools: Array<{ name: string; inputSchema: { type: string; properties: Record<string, unknown> }; annotations: { readOnlyHint: boolean } }> } };
    expect(r.result.tools.map((t) => t.name)).toEqual(["echo_days", "boom"]);
    expect(r.result.tools[0]!.inputSchema.type).toBe("object");
    expect(r.result.tools[0]!.inputSchema.properties.days).toBeDefined();
    expect(r.result.tools.every((t) => t.annotations.readOnlyHint)).toBe(true);
  });

  it("calls tools, validates arguments and hides internal errors", async () => {
    const ok = (await handleMcp({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "echo_days", arguments: { days: 3 } } }, tools)) as { result: { structuredContent: unknown; isError?: boolean } };
    expect(ok.result.structuredContent).toEqual({ got: 3 });
    const dflt = (await handleMcp({ jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "echo_days" } }, tools)) as { result: { structuredContent: unknown } };
    expect(dflt.result.structuredContent).toEqual({ got: 7 });
    const bad = (await handleMcp({ jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "echo_days", arguments: { days: 500 } } }, tools)) as { result: { isError: boolean } };
    expect(bad.result.isError).toBe(true);
    const failed = (await handleMcp({ jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "boom", arguments: {} } }, tools)) as { result: { isError: boolean; content: Array<{ text: string }> } };
    expect(failed.result.isError).toBe(true);
    expect(failed.result.content[0]!.text).not.toContain("secret");
    const unknown = (await handleMcp({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name: "nope" } }, tools)) as { error: { code: number } };
    expect(unknown.error.code).toBe(-32602);
  });

  it("answers ping, ignores notifications and rejects unknown methods", async () => {
    expect(await handleMcp({ jsonrpc: "2.0", id: 8, method: "ping" }, tools)).toEqual({ jsonrpc: "2.0", id: 8, result: {} });
    expect(await handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, tools)).toBeNull();
    expect(((await handleMcp({ jsonrpc: "2.0", id: 9, method: "resources/write" }, tools)) as { error: { code: number } }).error.code).toBe(-32601);
    expect(((await handleMcp("nonsense", tools)) as { error: { code: number } }).error.code).toBe(-32700);
  });
});

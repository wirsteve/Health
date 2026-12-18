import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setTestEnv, resetDb } from "./helpers";

setTestEnv();
process.env.SESSION_SECRET ??= "integration-test-secret-at-least-32-characters";

beforeAll(async () => {
  await resetDb();
});
afterAll(async () => {
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

const CALLBACK = "https://claude.ai/api/mcp/auth_callback";
function pkce() {
  const verifier = randomBytes(40).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

describe("Claude connector sign-in", () => {
  it("is off until Allow, then a code works once and only with its verifier", async () => {
    const c = await import("@/server/services/connector");
    const { signClientId } = await import("@/server/oauth");
    const { getDb, schema } = await import("@/db/client");
    const clientId = signClientId({ name: "Claude", redirectUris: [CALLBACK] });

    expect(await c.connectorEnabled()).toBe(false);
    const p = pkce();
    const code = await c.createAuthorizationCode({ clientId, clientName: "Claude", redirectUri: CALLBACK, codeChallenge: p.challenge });
    expect(await c.connectorEnabled()).toBe(true);
    // Only hashes are stored.
    const [row] = await getDb().select().from(schema.connectorGrants);
    expect(row!.codeHash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(code);
    // Not usable until the code is exchanged.
    expect(await c.grantActive(row!.id)).toBe(false);
    expect(await c.listConnectedApps()).toEqual([]);

    const r = await c.exchangeCode({ code, codeVerifier: p.verifier, redirectUri: CALLBACK, clientId });
    expect(r.refreshToken).toMatch(/^rt_/);
    expect(await c.grantActive(r.grantId)).toBe(true);
    await expect(c.exchangeCode({ code, codeVerifier: p.verifier, redirectUri: CALLBACK, clientId })).rejects.toThrow(/unknown, used or expired/);
    expect((await c.listConnectedApps()).map((a) => a.name)).toEqual(["Claude"]);

    // Refresh tokens rotate: the old one stops working.
    const r2 = await c.rotateRefreshToken({ refreshToken: r.refreshToken, clientId });
    expect(r2.grantId).toBe(r.grantId);
    await expect(c.rotateRefreshToken({ refreshToken: r.refreshToken, clientId })).rejects.toThrow(/refresh token/);
    await expect(c.rotateRefreshToken({ refreshToken: r2.refreshToken, clientId: signClientId({ name: "Other", redirectUris: [CALLBACK] }) })).rejects.toThrow();
  });

  it("a wrong verifier or address burns the code", async () => {
    const c = await import("@/server/services/connector");
    const { signClientId } = await import("@/server/oauth");
    const clientId = signClientId({ name: "Claude", redirectUris: [CALLBACK] });
    const p = pkce();
    const code = await c.createAuthorizationCode({ clientId, clientName: "Claude", redirectUri: CALLBACK, codeChallenge: p.challenge });
    await expect(c.exchangeCode({ code, codeVerifier: pkce().verifier, redirectUri: CALLBACK, clientId })).rejects.toThrow(/doesn't match/);
    await expect(c.exchangeCode({ code, codeVerifier: p.verifier, redirectUri: CALLBACK, clientId })).rejects.toThrow(/unknown, used or expired/);
  });

  it("disconnecting or turning off ends access straight away", async () => {
    const c = await import("@/server/services/connector");
    const [app] = await c.listConnectedApps();
    expect(await c.grantActive(app!.id)).toBe(true);
    expect(await c.revokeGrant(app!.id)).toBe(true);
    expect(await c.grantActive(app!.id)).toBe(false);

    const { signClientId } = await import("@/server/oauth");
    const clientId = signClientId({ name: "Claude", redirectUris: [CALLBACK] });
    const p = pkce();
    const code = await c.createAuthorizationCode({ clientId, clientName: "Claude", redirectUri: CALLBACK, codeChallenge: p.challenge });
    const r = await c.exchangeCode({ code, codeVerifier: p.verifier, redirectUri: CALLBACK, clientId });
    await c.turnOffConnector();
    expect(await c.connectorEnabled()).toBe(false);
    expect(await c.grantActive(r.grantId)).toBe(false);
    await expect(c.rotateRefreshToken({ refreshToken: r.refreshToken, clientId })).rejects.toThrow(/turned off/);
  });
});

describe("Claude connector tools", () => {
  it("report the app's own numbers, respect permissions and never include private health notes", async () => {
    const profile = await import("@/server/services/profile");
    const { upsertIntegration } = await import("@/server/services/integrations");
    const { CONNECTOR_TOOLS, isNotAllowed } = await import("@/server/services/connector-tools");
    const { handleMcp } = await import("@/server/mcp");
    const { ingestJson } = await import("@/server/services/health-import");

    await profile.savePrivateHealth({ ...profile.EMPTY_PRIVATE_HEALTH, medications: "PRIVATE-MED-NOTE", medicalHistory: "PRIVATE-HISTORY" });
    const t = await profile.today();
    await ingestJson({ date: t, steps: 8412, weight: "201.4 lb", calories: 1850, protein: 96 }, t);
    await upsertIntegration("claude", { enabled: true });

    const outputs: Record<string, unknown> = {};
    for (const tool of CONNECTOR_TOOLS) outputs[tool.name] = await tool.run(tool.input.parse({}));
    const all = JSON.stringify(outputs);
    expect(all).not.toContain("PRIVATE-MED-NOTE");
    expect(all).not.toContain("PRIVATE-HISTORY");

    const today = outputs.get_today as { date: string; sessions: unknown[]; program: { level: number } };
    expect(today.date).toBe(t);
    expect(today.sessions.length).toBeGreaterThan(0);
    const health = outputs.get_health_trends as { weightUnits: string; days: Array<{ date: string; steps?: number; scaleWeight?: number }> };
    expect(health.weightUnits).toBe("lb");
    expect(health.days.find((d) => d.date === t)).toMatchObject({ steps: 8412, scaleWeight: 201.4 });
    const food = outputs.get_nutrition as { days: Array<{ date: string; fromFoodApp: { kcal: number } | null }> };
    expect(food.days.find((d) => d.date === t)?.fromFoodApp?.kcal).toBe(1850);

    // A class link only ever comes from the Peloton catalog.
    for (const s of today.sessions as Array<{ pelotonClass: { link: string | null; source: string } | null }>) {
      if (s.pelotonClass?.link) expect(s.pelotonClass.source).toBe("Peloton catalog");
    }

    // Turning a permission off stops that tool, with a plain message.
    await upsertIntegration("claude", { permissions: { readHealth: false } });
    const r = (await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_health_trends", arguments: {} } }, CONNECTOR_TOOLS, (e) => (isNotAllowed(e) ? e.message : null))) as { result: { isError: boolean; content: Array<{ text: string }> } };
    expect(r.result.isError).toBe(true);
    expect(r.result.content[0]!.text).toMatch(/turned off for Claude/);
    const progress = (await CONNECTOR_TOOLS.find((x) => x.name === "get_progress")!.run({})) as { weight: unknown };
    expect(progress.weight).toBe("not shared");
  });
});

it.each(["integrations", "everything"] as const)("deleting %s invalidates old grants even after reconnect", async (scope) => {
  const c = await import("@/server/services/connector");
  const { deleteData } = await import("@/server/services/privacy");
  const { signClientId } = await import("@/server/oauth");
  const clientId = signClientId({ name: "Claude", redirectUris: [CALLBACK] });
  const p = pkce();
  const request = { clientId, clientName: "Claude", redirectUri: CALLBACK, codeChallenge: p.challenge };
  const code = await c.createAuthorizationCode(request);
  const grant = await c.exchangeCode({ code, codeVerifier: p.verifier, redirectUri: CALLBACK, clientId });
  expect(await c.grantActive(grant.grantId)).toBe(true);
  await deleteData(scope);
  await c.createAuthorizationCode(request);
  expect(await c.grantActive(grant.grantId)).toBe(false);
  await expect(c.rotateRefreshToken({ refreshToken: grant.refreshToken, clientId })).rejects.toThrow();
});

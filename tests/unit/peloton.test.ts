import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { LivePelotonClient, buildOnDemandJoinToken, decodeJwtPayload, JUST_RIDE_ID } from "@/integrations/peloton/client";
import { FixturePelotonClient, DEMO_USER_ID } from "@/integrations/peloton/fixture-client";
import { parsePelotonCsv, parsePelotonTimestamp, parseCsvRows } from "@/integrations/peloton/csv";
import { createPelotonClient } from "@/integrations/peloton";
import { PelotonError, type PelotonTokens } from "@/integrations/types";

const FIX = path.resolve(import.meta.dirname, "../fixtures/peloton");
const loadJson = (rel: string): Record<string, unknown> => JSON.parse(readFileSync(path.join(FIX, rel), "utf8")) as Record<string, unknown>;
const clone = <T>(x: T): T => structuredClone(x);

const USER_ID = "0123456789abcdef0123456789abcdef";
const TOKENS: PelotonTokens = { accessToken: "test-access", refreshToken: "test-refresh", expiresAt: Date.now() + 3_600_000, userId: USER_ID };

function fakeJwt(payload: Record<string, unknown>): string {
  const enc = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");
  return `${enc({ alg: "RS256", typ: "JWT" })}.${enc(payload)}.fake-signature`;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } });

type Handler = (url: URL, init: RequestInit | undefined) => Response | Promise<Response>;
interface Call {
  url: URL;
  init: RequestInit | undefined;
}

/** Routes by "METHOD host+path" prefix; records calls. */
function mockFetch(routes: Array<[string, Handler]>) {
  const calls: Call[] = [];
  const fetchImpl = vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(input);
    calls.push({ url, init });
    const key = `${init?.method ?? "GET"} ${url.host}${url.pathname}`;
    const route = routes.find(([prefix]) => key.startsWith(prefix));
    if (!route) throw new Error(`unmocked request: ${key}`);
    return route[1](url, init);
  });
  return { fetchImpl, calls };
}

const noSleep = vi.fn(async (_ms: number) => undefined);
const client = (fetchImpl: ReturnType<typeof mockFetch>["fetchImpl"], sleep = noSleep) => new LivePelotonClient({ fetchImpl, sleep, now: () => 1_760_000_000_000 });

// ---------------------------------------------------------------------------
describe("LivePelotonClient auth", () => {
  it("logs in with the password grant and decodes exp + user id from the JWT", async () => {
    const exp = 1_760_172_800;
    const access = fakeJwt({ exp, "http://onepeloton.com/user_id": USER_ID, sub: "auth0|x" });
    const { fetchImpl, calls } = mockFetch([["POST auth.onepeloton.com/oauth/token", () => json({ access_token: access, refresh_token: "rt-1", expires_in: 172800, token_type: "Bearer" })]]);
    const tokens = await client(fetchImpl).login("rider@example.invalid", "s3cret");
    expect(tokens).toEqual({ accessToken: access, refreshToken: "rt-1", expiresAt: exp * 1000, userId: USER_ID });
    expect(calls).toHaveLength(1);
    const body = JSON.parse(String(calls[0]!.init?.body)) as Record<string, string>;
    expect(body).toEqual({
      grant_type: "password",
      client_id: "mgsmWCD0A8Qn6uz6mmqI6qeBNHH9IPwS",
      scope: "openid offline_access",
      username: "rider@example.invalid",
      password: "s3cret",
    });
    expect(calls[0]!.init?.redirect).toBe("manual");
  });

  it("falls back to /api/me for the user id when the claim is missing", async () => {
    const access = fakeJwt({ exp: 1_760_172_800 });
    const { fetchImpl, calls } = mockFetch([
      ["POST auth.onepeloton.com/oauth/token", () => json({ access_token: access, refresh_token: "rt" })],
      ["GET api.onepeloton.com/api/me", () => json(loadJson("ha/me.json"))],
    ]);
    const tokens = await client(fetchImpl).login("u", "p");
    expect(tokens.userId).toBe(USER_ID);
    const meCall = calls[1]!;
    const headers = meCall.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Bearer ${access}`);
    expect(headers["Peloton-Platform"]).toBe("web");
    expect(headers.Accept).toBe("application/json");
    expect(headers["User-Agent"]).toBe("PersonalCoach/0.1");
  });

  it("decodeJwtPayload tolerates malformed tokens", () => {
    expect(decodeJwtPayload("not-a-jwt")).toEqual({ exp: null, userId: null });
  });

  it.each([
    [403, { error: "invalid_grant", error_description: "Wrong email or password." }, "invalid_credentials"],
    [401, { error: "access_denied" }, "invalid_credentials"],
    [403, { error: "mfa_required" }, "mfa_required"],
    [401, { error: "unauthorized_client" }, "client_blocked"],
    [401, { error: "invalid_client" }, "client_blocked"],
    [400, { error: "something_else" }, "unexpected_response"],
  ])("maps HTTP %s %j → %s without leaking the password", async (status, body, code) => {
    const { fetchImpl } = mockFetch([["POST auth.onepeloton.com/oauth/token", () => json(body, status)]]);
    const err = await client(fetchImpl).login("rider", "hunter2-password").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(PelotonError);
    expect((err as PelotonError).code).toBe(code);
    expect((err as PelotonError).message).not.toContain("hunter2");
  });

  it("retries once on 429 honoring Retry-After (capped at 5 s)", async () => {
    let n = 0;
    const access = fakeJwt({ exp: 1_760_172_800, "http://onepeloton.com/user_id": USER_ID });
    const { fetchImpl, calls } = mockFetch([
      ["POST auth.onepeloton.com/oauth/token", () => (n++ === 0 ? json({ error: "too_many_requests" }, 429, { "Retry-After": "30" }) : json({ access_token: access }))],
    ]);
    const sleep = vi.fn(async (_ms: number) => undefined);
    const tokens = await client(fetchImpl, sleep).login("u", "p");
    expect(tokens.userId).toBe(USER_ID);
    expect(calls).toHaveLength(2);
    expect(sleep).toHaveBeenCalledWith(5000);
  });

  it("gives up after one retry → rate_limited", async () => {
    const { fetchImpl, calls } = mockFetch([["POST auth.onepeloton.com/oauth/token", () => json({}, 429, { "Retry-After": "1" })]]);
    const sleep = vi.fn(async (_ms: number) => undefined);
    await expect(client(fetchImpl, sleep).login("u", "p")).rejects.toMatchObject({ code: "rate_limited" });
    expect(calls).toHaveLength(2);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it("maps network failures → network (no password in message)", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed: password=hunter2");
    });
    const err = (await new LivePelotonClient({ fetchImpl }).login("u", "hunter2").catch((e: unknown) => e)) as PelotonError;
    expect(err.code).toBe("network");
    expect(err.message).not.toContain("hunter2");
  });

  it("refresh keeps the old refresh token when none is returned", async () => {
    const access = fakeJwt({ exp: 1_760_200_000 });
    const { fetchImpl, calls } = mockFetch([["POST auth.onepeloton.com/oauth/token", () => json({ access_token: access, expires_in: 172800 })]]);
    const refreshed = await client(fetchImpl).refresh(TOKENS);
    expect(refreshed).toEqual({ accessToken: access, refreshToken: "test-refresh", expiresAt: 1_760_200_000_000, userId: USER_ID });
    expect(JSON.parse(String(calls[0]!.init?.body))).toEqual({ grant_type: "refresh_token", client_id: "mgsmWCD0A8Qn6uz6mmqI6qeBNHH9IPwS", refresh_token: "test-refresh" });
  });

  it("API 401 → unauthorized", async () => {
    const { fetchImpl } = mockFetch([["GET api.onepeloton.com/api/me", () => json({ error_code: 3020, message: "Not logged in" }, 401)]]);
    await expect(client(fetchImpl).getMe(TOKENS)).rejects.toMatchObject({ code: "unauthorized", status: 401 });
  });

  it("retries 5xx once on API calls", async () => {
    let n = 0;
    const { fetchImpl } = mockFetch([["GET api.onepeloton.com/api/me", () => (n++ === 0 ? json({}, 503) : json(loadJson("ha/me.json")))]]);
    const me = await client(fetchImpl).getMe(TOKENS);
    expect(me).toEqual({ id: USER_ID, username: "testrider", ftp: null, estimatedFtp: null });
  });

  it("getMe maps FTP fields", async () => {
    const me = { ...loadJson("ha/me.json"), cycling_ftp: 150, estimated_cycling_ftp: 142, brand_new_field: { x: 1 } };
    const { fetchImpl } = mockFetch([["GET api.onepeloton.com/api/me", () => json(me)]]);
    expect(await client(fetchImpl).getMe(TOKENS)).toEqual({ id: USER_ID, username: "testrider", ftp: 150, estimatedFtp: 142 });
  });
});

// ---------------------------------------------------------------------------
describe("LivePelotonClient.listWorkouts", () => {
  function workoutsFixture() {
    const page = clone(loadJson("ha/api/workouts.json")) as { data: Array<Record<string, unknown>>; show_next: boolean; page_count: number };
    const classWorkout = page.data[0]!;
    const justRide = { ...clone(loadJson("ha/api/workout_just_ride.json")), start_time: 1_759_990_000, end_time: 1_759_991_500, created_at: 1_759_990_000 };
    const noInstructor = clone(classWorkout);
    noInstructor.id = "11112222333344445555666677778888";
    noInstructor.start_time = 1_759_980_000;
    noInstructor.end_time = 1_759_981_200;
    noInstructor.created_at = 1_759_980_000;
    const ride = noInstructor.ride as Record<string, unknown>;
    delete ride.instructor;
    delete ride.instructor_id;
    ride.class_type_ids = ["ct-low-impact"];
    const inProgress = { ...clone(classWorkout), id: "99990000999900009999000099990000", status: "IN_PROGRESS", start_time: 1_759_970_000, created_at: 1_759_970_000 };
    page.data = [classWorkout, justRide, noInstructor, inProgress];
    page.show_next = false;
    page.page_count = 1;
    return page;
  }

  function perfGraph() {
    const g = clone(loadJson("ha/performance_graph.json")) as { metrics: Array<Record<string, unknown>> };
    const hr = g.metrics.find((m) => m.slug === "heart_rate")!;
    hr.zones = [
      { display_name: "Zone 1", slug: "zone1", range: "<120 bpm", duration: 300, min_value: 0, max_value: 119 },
      { display_name: "Zone 2", slug: "zone2", range: "120-137 bpm", duration: 900, min_value: 120, max_value: 137 },
      { display_name: "Zone 3", slug: "zone3", range: "138-156 bpm", duration: 600, min_value: 138, max_value: 156 },
    ];
    return g;
  }

  it("maps class rides, Just Ride, missing instructor and perf graph summaries; skips non-COMPLETE", async () => {
    const { fetchImpl, calls } = mockFetch([
      ["GET api.onepeloton.com/api/user/", () => json(workoutsFixture())],
      ["GET api.onepeloton.com/api/workout/", () => json(perfGraph())],
      ["GET api.onepeloton.com/api/ride/metadata_mappings", () => json({ class_types: [{ id: "ct-low-impact", name: "Low Impact" }] })],
    ]);
    const records = await client(fetchImpl).listWorkouts(TOKENS, { limit: 20 });
    expect(records).toHaveLength(3);

    const listUrl = calls[0]!.url;
    expect(listUrl.pathname).toBe(`/api/user/${USER_ID}/workouts`);
    expect(Object.fromEntries(listUrl.searchParams)).toEqual({ joins: "ride,ride.instructor", limit: "20", page: "0", sort_by: "-created" });
    const perfCalls = calls.filter((c) => c.url.pathname.endsWith("/performance_graph"));
    expect(perfCalls).toHaveLength(3);
    expect(perfCalls[0]!.url.searchParams.get("every_n")).toBe("30");

    const [cls, just, noInstr] = records as [(typeof records)[0], (typeof records)[0], (typeof records)[0]];
    expect(cls).toMatchObject({
      externalId: "fedcba9876543210fedcba9876543210",
      durationSec: 1800,
      discipline: "cycling",
      title: "30 min Synthetic Ride",
      instructor: "Synthetic Instructor",
      classId: "00112233445566778899aabbccddeeff",
      classDurationSec: 1800,
      totalOutputKj: 360,
      avgOutputW: 200,
      avgCadence: 85,
      avgResistance: 42,
      avgHr: 140,
      maxHr: 165,
      caloriesEst: 450,
    });
    expect(cls.startedAt.toISOString()).toBe(new Date(1_760_000_000_000).toISOString());
    expect(cls.distanceKm).toBeCloseTo(10.5 * 1.609344, 2);
    expect(cls.metrics).toMatchObject({ hrZonesSec: { zone1: 300, zone2: 900, zone3: 600 }, activeCaloriesKcal: 380, maxOutputW: 320, deviceType: "home_bike_plus" });
    expect(JSON.stringify(cls.metrics)).not.toContain("values");

    expect(just.classId).toBeNull();
    expect(just.title).toBe("Just Ride");
    expect(just.instructor).toBeNull();
    expect(just.durationSec).toBe(1500);

    expect(noInstr.instructor).toBeNull();
    expect(noInstr.classId).toBe("00112233445566778899aabbccddeeff");
    expect(noInstr.classTypes).toEqual(["Low Impact"]);
    expect(JUST_RIDE_ID).toBe("00000000000000000000000000000000");
  });

  it("pages until `since` is reached and tolerates metadata_mappings failure", async () => {
    const mk = (id: string, start: number) => ({ id, status: "COMPLETE", fitness_discipline: "cycling", start_time: start, end_time: start + 600, created_at: start, ride: { id: "r" + id, title: "t", duration: 600, class_type_ids: ["x"] } });
    const pages = [
      { data: [mk("w1", 1_760_000_000), mk("w2", 1_759_900_000)], page: 0, page_count: 3, show_next: true },
      { data: [mk("w3", 1_759_800_000), mk("w4", 1_759_000_000)], page: 1, page_count: 3, show_next: true },
      { data: [mk("w5", 1_758_000_000)], page: 2, page_count: 3, show_next: false },
    ];
    const { fetchImpl, calls } = mockFetch([
      ["GET api.onepeloton.com/api/user/", (url) => json(pages[Number(url.searchParams.get("page"))])],
      ["GET api.onepeloton.com/api/workout/", () => json({ summaries: [], average_summaries: [], metrics: [] })],
      ["GET api.onepeloton.com/api/ride/metadata_mappings", () => json({ unexpected: "shape" }, 500)],
    ]);
    const records = await client(fetchImpl).listWorkouts(TOKENS, { since: new Date(1_759_500_000_000), limit: 10 });
    expect(records.map((r) => r.externalId)).toEqual(["w1", "w2", "w3"]);
    expect(calls.filter((c) => c.url.pathname.includes("/workouts")).length).toBe(2);
    expect(records[0]!.classTypes).toEqual([]);
    expect(records[0]!.totalOutputKj).toBeNull();
  });

  it("stops at limit", async () => {
    const { fetchImpl } = mockFetch([
      ["GET api.onepeloton.com/api/user/", () => json(workoutsFixture())],
      ["GET api.onepeloton.com/api/workout/", () => json(perfGraph())],
      ["GET api.onepeloton.com/api/ride/metadata_mappings", () => json({})],
    ]);
    const records = await client(fetchImpl).listWorkouts(TOKENS, { limit: 1 });
    expect(records).toHaveLength(1);
  });

  it("keeps a workout when its performance graph fails (non-auth error)", async () => {
    const { fetchImpl } = mockFetch([
      ["GET api.onepeloton.com/api/user/", () => json(loadJson("ha/api/workouts.json"))],
      ["GET api.onepeloton.com/api/workout/", () => json({ message: "nope" }, 404)],
    ]);
    const records = await client(fetchImpl).listWorkouts(TOKENS, { limit: 1 });
    expect(records).toHaveLength(1);
    expect(records[0]!.avgHr).toBeNull();
    expect(records[0]!.metrics.perfGraph).toBe("unavailable");
  });

  it("returns [] for an empty history", async () => {
    const { fetchImpl } = mockFetch([["GET api.onepeloton.com/api/user/", () => json(loadJson("ha/api/workouts_empty.json"))]]);
    expect(await client(fetchImpl).listWorkouts(TOKENS, {})).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
describe("LivePelotonClient.browseClasses", () => {
  const archived = () => json(loadJson("archived_sample.json"));

  it("maps rides with URL, sidecar instructors/class types, join token; excludes unavailable/malformed", async () => {
    const { fetchImpl, calls } = mockFetch([["GET api.onepeloton.com/api/v2/ride/archived", archived]]);
    const classes = await client(fetchImpl).browseClasses(TOKENS, { discipline: "cycling", durationSec: 1200 });
    expect(calls).toHaveLength(1);
    expect(Object.fromEntries(calls[0]!.url.searchParams)).toEqual({
      browse_category: "cycling",
      content_format: "audio,video",
      limit: "20",
      page: "0",
      sort_by: "popularity",
      desc: "true",
      duration: "1200",
    });
    expect(classes.map((c) => c.id)).toEqual(["a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1", "b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2", "d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4"]);
    const [a, b, d] = classes as [(typeof classes)[0], (typeof classes)[0], (typeof classes)[0]];
    expect(a).toMatchObject({
      title: "20 min Synthetic Low Impact Ride",
      instructorId: "1111aaaa1111aaaa1111aaaa1111aaaa",
      instructorName: "Synthetic Instructor One",
      durationSec: 1200,
      discipline: "cycling",
      difficultyEstimate: 5.4321,
      difficultyRating: 5.5,
      classTypes: ["Low Impact"],
      isExplicit: false,
      joinToken: "c3ludGhldGljLWpvaW4tdG9rZW4tYQ==",
      url: "https://members.onepeloton.com/classes/cycling?modal=classDetailsModal&classId=a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1a1",
    });
    expect(a.originalAirTime?.getTime()).toBe(1_760_000_000_000);
    expect(b).toMatchObject({ classTypes: ["Low Impact", "Music"], isExplicit: true, joinToken: null, originalAirTime: null, instructorName: "Synthetic Instructor Two" });
    expect(d).toMatchObject({ instructorId: "3333cccc3333cccc3333cccc3333cccc", instructorName: "Joined Synthetic Instructor", classTypes: ["HIIT & Hills"] });
  });

  it("resolves class type names to class_type_id via the sidecar, then caches", async () => {
    const { fetchImpl, calls } = mockFetch([["GET api.onepeloton.com/api/v2/ride/archived", archived]]);
    const c = client(fetchImpl);
    const first = await c.browseClasses(TOKENS, { discipline: "cycling", classTypeNames: ["music"], sortBy: "top_rated", limit: 10, page: 1 });
    expect(calls).toHaveLength(2);
    expect(calls[0]!.url.searchParams.has("class_type_id")).toBe(false);
    expect(calls[1]!.url.searchParams.get("class_type_id")).toBe("ct000000000000000000000000000002");
    expect(calls[1]!.url.searchParams.get("sort_by")).toBe("top_rated");
    expect(calls[1]!.url.searchParams.get("limit")).toBe("10");
    expect(calls[1]!.url.searchParams.get("page")).toBe("1");
    // Client-side safety filter (the mock ignores class_type_id).
    expect(first.map((x) => x.id)).toEqual(["b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2"]);

    await c.browseClasses(TOKENS, { discipline: "cycling", classTypeNames: ["Music"] });
    expect(calls).toHaveLength(3);
    expect(calls[2]!.url.searchParams.get("class_type_id")).toBe("ct000000000000000000000000000002");
  });

  it("filters client-side when names can't be resolved or several types are requested", async () => {
    const { fetchImpl, calls } = mockFetch([["GET api.onepeloton.com/api/v2/ride/archived", archived]]);
    const c = client(fetchImpl);
    expect(await c.browseClasses(TOKENS, { discipline: "cycling", classTypeNames: ["Nonexistent Type"] })).toEqual([]);
    expect(calls).toHaveLength(1);
    const several = await c.browseClasses(TOKENS, { discipline: "cycling", classTypeNames: ["Music", "HIIT & Hills"] });
    expect(calls).toHaveLength(2);
    expect(calls[1]!.url.searchParams.has("class_type_id")).toBe(false);
    expect(several.map((x) => x.id)).toEqual(["b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2b2", "d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4d4"]);
  });

  it("does not fail on an unexpected but object-shaped response", async () => {
    const { fetchImpl } = mockFetch([["GET api.onepeloton.com/api/v2/ride/archived", () => json({ data: "oops", class_types: null })]]);
    expect(await client(fetchImpl).browseClasses(TOKENS, { discipline: "yoga" })).toEqual([]);
  });

  it("non-JSON body → unexpected_response", async () => {
    const { fetchImpl } = mockFetch([["GET api.onepeloton.com/api/v2/ride/archived", () => new Response("<html>blocked</html>", { status: 200 })]]);
    await expect(client(fetchImpl).browseClasses(TOKENS, { discipline: "yoga" })).rejects.toMatchObject({ code: "unexpected_response" });
  });
});

// ---------------------------------------------------------------------------
describe("LivePelotonClient.setStack", () => {
  it("sends ModifyStack with join tokens, building missing ones in Python json.dumps style", async () => {
    const { fetchImpl, calls } = mockFetch([["POST gql-graphql-gateway.prod.k8s.onepeloton.com/graphql", () => json({ data: { modifyStack: { numClasses: 2, __typename: "StackResponseSuccess" } } })]]);
    const res = await client(fetchImpl).setStack(TOKENS, [
      { id: "a1a1", joinToken: "existing-token" },
      { id: "feedfacefeedfacefeedfacefeedface", joinToken: null },
    ]);
    expect(res).toEqual({ numClasses: 2 });
    const body = JSON.parse(String(calls[0]!.init?.body)) as { operationName: string; query: string; variables: { input: { pelotonClassIdList: string[] } } };
    expect(body.operationName).toBe("ModifyStack");
    expect(body.query).toContain("modifyStack(input: $input)");
    const list = body.variables.input.pelotonClassIdList;
    expect(list[0]).toBe("existing-token");
    expect(Buffer.from(list[1]!, "base64").toString("utf8")).toBe('{"home_peloton_id": null, "ride_id": "feedfacefeedfacefeedfacefeedface", "studio_peloton_id": null, "type": "on_demand"}');
    expect(list[1]).toBe(buildOnDemandJoinToken("feedfacefeedfacefeedfacefeedface"));
    const headers = calls[0]!.init?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer test-access");
    expect(headers["Content-Type"]).toBe("application/json");
  });

  it("maps GraphQL errors → unexpected_response", async () => {
    const { fetchImpl } = mockFetch([["POST gql-graphql-gateway", () => json({ data: null, errors: [{ message: "Not authorized for mutation" }] })]]);
    await expect(client(fetchImpl).setStack(TOKENS, [])).rejects.toMatchObject({ code: "unexpected_response", message: expect.stringContaining("Not authorized") });
  });
});

// ---------------------------------------------------------------------------
describe("parsePelotonCsv", () => {
  const csv = readFileSync(path.join(FIX, "workouts_sample.csv"), "utf8");

  it("parses the sample export", () => {
    const { records, errors } = parsePelotonCsv(csv);
    expect(errors).toEqual([]);
    expect(records).toHaveLength(6);
    const [ride, stretch, live, strength, just, walk] = records as [(typeof records)[0], (typeof records)[0], (typeof records)[0], (typeof records)[0], (typeof records)[0], (typeof records)[0]];

    expect(ride.startedAt.toISOString()).toBe("2024-01-15T11:30:00.000Z"); // EST = UTC-5
    expect(ride).toMatchObject({
      title: "20 min Low Impact Ride, Synthetic Edition",
      discipline: "cycling",
      instructor: "Synthetic Instructor One",
      durationSec: 1200,
      classTypes: ["Low Impact"],
      totalOutputKj: 102,
      avgOutputW: 85,
      avgResistance: 32,
      avgCadence: 78,
      caloriesEst: 115,
      avgHr: 128.4,
      classId: null,
    });
    expect(ride.distanceKm).toBeCloseTo(5.07 * 1.609344, 2);
    expect(ride.externalId).toMatch(/^csv-[0-9a-f]{16}$/);
    expect(ride.metrics).toMatchObject({ source: "csv", liveOrOnDemand: "On Demand", avgSpeed: { value: 15.2, unit: "mph" } });

    expect(stretch).toMatchObject({ discipline: "stretching", avgHr: null, totalOutputKj: null, distanceKm: null, caloriesEst: 30 });
    expect(live.startedAt.toISOString()).toBe("2024-07-04T11:15:00.000Z"); // EDT = UTC-4
    expect(live.title).toBe('30 min "Synthetic" Pop Ride');
    expect(strength.startedAt.toISOString()).toBe("2024-07-05T17:00:00.000Z"); // (-05)
    expect(strength.discipline).toBe("strength");
    expect(just).toMatchObject({ title: "Just Ride", instructor: null, classTypes: [], avgHr: null });
    expect(just.startedAt.toISOString()).toBe("2024-07-06T16:00:00.000Z"); // PDT
    expect(walk).toMatchObject({ discipline: "walking", title: "20 min Power Walk, Beginner" });
    expect(walk.metrics).toMatchObject({ avgIncline: 1.5, avgPace: { value: "19:21", unit: "min/mi" } });

    // Stable ids
    expect(parsePelotonCsv(csv).records.map((r) => r.externalId)).toEqual(records.map((r) => r.externalId));
    expect(new Set(records.map((r) => r.externalId)).size).toBe(6);
  });

  it("tolerates reordered/case-changed/missing columns, km units and CRLF; reports bad rows", () => {
    const text = [
      'calories burned,TITLE,workout timestamp,Fitness Discipline,Distance (km),Extra Column',
      '50,"Ride, short",2024-03-10 08:00 (+05:30),Cycling,4.2,x',
      "10,Broken,not a date,Yoga,,y",
      "",
    ].join("\r\n");
    const { records, errors } = parsePelotonCsv(text);
    expect(records).toHaveLength(1);
    expect(records[0]).toMatchObject({ title: "Ride, short", caloriesEst: 50, distanceKm: 4.2, durationSec: 0, discipline: "cycling" });
    expect(records[0]!.startedAt.toISOString()).toBe("2024-03-10T02:30:00.000Z");
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("Row 3");
  });

  it("rejects a file without the timestamp column", () => {
    const { records, errors } = parsePelotonCsv("a,b\n1,2\n");
    expect(records).toEqual([]);
    expect(errors[0]).toContain("Workout Timestamp");
  });

  it("timestamp parsing covers zones", () => {
    expect(parsePelotonTimestamp("2024-01-15 06:30 (CST)")?.toISOString()).toBe("2024-01-15T12:30:00.000Z");
    expect(parsePelotonTimestamp("2024-06-15 06:30 (MDT)")?.toISOString()).toBe("2024-06-15T12:30:00.000Z");
    expect(parsePelotonTimestamp("2024-01-15 06:30 (GMT)")?.toISOString()).toBe("2024-01-15T06:30:00.000Z");
    expect(parsePelotonTimestamp("2024-01-15 06:30 (+01)")?.toISOString()).toBe("2024-01-15T05:30:00.000Z");
    expect(parsePelotonTimestamp("2024-01-15 06:30 (-0800)")?.toISOString()).toBe("2024-01-15T14:30:00.000Z");
    expect(parsePelotonTimestamp("2024-01-15 06:30")?.toISOString()).toBe("2024-01-15T06:30:00.000Z");
    expect(parsePelotonTimestamp("2024-01-15 06:30 (XYZ)")).toBeNull();
    expect(parsePelotonTimestamp("garbage")).toBeNull();
  });

  it("RFC4180 rows: escaped quotes and newlines inside quotes", () => {
    expect(parseCsvRows('a,"b ""q"", c","line1\nline2"\n1,2,3')).toEqual([
      ["a", 'b "q", c', "line1\nline2"],
      ["1", "2", "3"],
    ]);
  });
});

// ---------------------------------------------------------------------------
describe("FixturePelotonClient", () => {
  const NOW = Date.UTC(2026, 11, 14, 15, 0, 0);
  const fx = new FixturePelotonClient({ now: () => NOW });

  it("login accepts anything except password 'wrong'", async () => {
    const t = await fx.login("demo", "anything");
    expect(t.userId).toBe(DEMO_USER_ID);
    expect(t.expiresAt).toBeGreaterThan(NOW);
    await expect(fx.login("demo", "wrong")).rejects.toMatchObject({ code: "invalid_credentials" });
    expect((await fx.refresh(t)).refreshToken).toBe(t.refreshToken);
  });

  it("returns ~12 deterministic beginner workouts over the last 3 weeks, newest first", async () => {
    const t = await fx.login("demo", "x");
    const ws = await fx.listWorkouts(t, { limit: 50 });
    expect(ws.length).toBe(12);
    expect(await fx.listWorkouts(t, { limit: 50 })).toEqual(ws);
    for (let i = 1; i < ws.length; i++) expect(ws[i - 1]!.startedAt.getTime()).toBeGreaterThan(ws[i]!.startedAt.getTime());
    for (const w of ws) {
      expect(w.startedAt.getTime()).toBeLessThan(NOW);
      expect(w.startedAt.getTime()).toBeGreaterThan(NOW - 22 * 86_400_000);
    }
    const rides = ws.filter((w) => w.discipline === "cycling" && w.avgOutputW !== null);
    for (const r of rides) {
      expect(r.avgOutputW).toBeGreaterThanOrEqual(80);
      expect(r.avgOutputW).toBeLessThanOrEqual(130);
      expect(r.avgHr).toBeGreaterThanOrEqual(120);
      expect(r.avgHr).toBeLessThanOrEqual(145);
    }
    expect(ws.filter((w) => w.title === "Just Ride" && w.classId === null)).toHaveLength(1);
    expect(ws.some((w) => w.discipline === "strength")).toBe(true);
    expect(ws.some((w) => w.discipline === "stretching")).toBe(true);
    expect(ws.filter((w) => w.classId).every((w) => w.title?.startsWith("[DEMO]"))).toBe(true);
    expect(await fx.listWorkouts(t, { since: new Date(NOW - 7.5 * 86_400_000) })).toHaveLength(4);
  });

  it("browses the synthetic catalog", async () => {
    const t = await fx.login("demo", "x");
    const li = await fx.browseClasses(t, { discipline: "cycling", durationSec: 1200, classTypeNames: ["Low Impact"] });
    expect(li.length).toBeGreaterThan(0);
    for (const c of li) {
      expect(c.title).toMatch(/^\[DEMO\]/);
      expect(c.instructorName).toMatch(/^Demo Coach/);
      expect(c.id).toMatch(/^demo-[0-9a-f]+$/);
      expect(c.durationSec).toBe(1200);
      expect(c.url).toContain("/classes/cycling?modal=classDetailsModal&classId=demo-");
    }
    const hiit = await fx.browseClasses(t, { discipline: "cycling", classTypeNames: ["HIIT & Hills"] });
    expect(hiit.every((c) => (c.difficultyEstimate ?? 0) >= 8.5)).toBe(true);
    for (const d of ["strength", "stretching", "yoga", "meditation", "walking"]) {
      expect((await fx.browseClasses(t, { discipline: d })).length).toBeGreaterThan(0);
    }
    expect(await fx.setStack(t, [{ id: "a", joinToken: null }, { id: "b", joinToken: null }])).toEqual({ numClasses: 2 });
  });

  it("createPelotonClient picks the adapter", () => {
    expect(createPelotonClient("disabled")).toBeNull();
    expect(createPelotonClient("fixture")?.mode).toBe("fixture");
    expect(createPelotonClient("live")?.mode).toBe("live");
  });
});

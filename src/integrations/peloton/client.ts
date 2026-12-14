/**
 * Live Peloton adapter (reverse-engineered, unofficial API).
 *
 * Auth: Auth0 resource-owner password grant against auth.onepeloton.com ("flow A" in
 * docs/research/repo-research.md §1). REST calls go to api.onepeloton.com with a bearer
 * token; Stack writes go to the GraphQL gateway (§4).
 *
 * Everything here is tested only against fixtures with an injected fetch. Peloton can
 * change or block any of it without notice, so callers must degrade gracefully on
 * PelotonError.
 *
 * Security: the password is used once in `login` and never stored, logged or included
 * in any error message.
 */
import { pelotonClassUrl } from "@/core/training/classes";
import {
  PelotonError,
  type BrowseQuery,
  type FetchLike,
  type PelotonClassRecord,
  type PelotonClient,
  type PelotonTokens,
  type PelotonWorkoutRecord,
} from "../types";
import {
  ArchivedRidesSchema,
  GraphQlResponseSchema,
  JwtPayloadSchema,
  MeSchema,
  MetadataMappingsSchema,
  OAuthErrorSchema,
  PagedWorkoutsSchema,
  PerformanceGraphSchema,
  TokenResponseSchema,
  type ArchivedRides,
  type PelotonRide,
  type PelotonWorkout,
  type PerformanceGraph,
  type TokenResponse,
} from "./schemas";
import type { z } from "zod";

export const PELOTON_AUTH_TOKEN_URL = "https://auth.onepeloton.com/oauth/token";
export const PELOTON_API_BASE = "https://api.onepeloton.com";
export const PELOTON_GRAPHQL_URL = "https://gql-graphql-gateway.prod.k8s.onepeloton.com/graphql";
/** Peloton's first-party web/mobile Auth0 client id used by flow A clients. */
export const PELOTON_DEFAULT_CLIENT_ID = "mgsmWCD0A8Qn6uz6mmqI6qeBNHH9IPwS";
export const JUST_RIDE_ID = "00000000000000000000000000000000";
const USER_ID_CLAIM = "http://onepeloton.com/user_id";
const USER_AGENT = "PersonalCoach/0.1";
const DEFAULT_TOKEN_TTL_SEC = 172800; // 48 h, used only if the JWT has no exp
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_RETRY_AFTER_MS = 5_000;
const DEFAULT_RETRY_DELAY_MS = 1_000;
const MAX_PAGES = 50;
const MI_TO_KM = 1.609344;

export interface LivePelotonClientOptions {
  fetchImpl?: FetchLike;
  clientId?: string;
  now?: () => number;
  /** Injectable for tests (retry backoff). */
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Decode a JWT payload without verifying its signature (we only read exp/user id). */
export function decodeJwtPayload(jwt: string): { exp: number | null; userId: string | null } {
  try {
    const seg = jwt.split(".")[1];
    if (!seg) return { exp: null, userId: null };
    const json: unknown = JSON.parse(Buffer.from(seg, "base64url").toString("utf8"));
    const r = JwtPayloadSchema.safeParse(json);
    if (!r.success) return { exp: null, userId: null };
    return { exp: r.data.exp, userId: r.data[USER_ID_CLAIM] || null };
  } catch {
    return { exp: null, userId: null };
  }
}

/**
 * Build an on-demand join token the way Peloton's own payloads encode it: base64 of
 * Python `json.dumps` output (", " and ": " separators — NOT JSON.stringify spacing).
 * Prefer `ride.join_tokens.on_demand` when available.
 */
export function buildOnDemandJoinToken(rideId: string): string {
  const json = `{"home_peloton_id": null, "ride_id": ${JSON.stringify(rideId)}, "studio_peloton_id": null, "type": "on_demand"}`;
  return Buffer.from(json, "utf8").toString("base64");
}

function parseRetryAfter(header: string | null, now: number): number {
  if (!header) return DEFAULT_RETRY_DELAY_MS;
  const secs = Number(header);
  let ms: number;
  if (Number.isFinite(secs)) ms = secs * 1000;
  else {
    const at = Date.parse(header);
    ms = Number.isFinite(at) ? at - now : DEFAULT_RETRY_DELAY_MS;
  }
  return Math.max(0, Math.min(MAX_RETRY_AFTER_MS, ms));
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const round = (n: number, digits: number) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};
const positive = (n: number | null | undefined): number | null => (typeof n === "number" && n > 0 ? n : null);

function compact(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === null || v === undefined) continue;
    if (typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0) continue;
    out[k] = v;
  }
  return out;
}

export class LivePelotonClient implements PelotonClient {
  readonly mode = "live" as const;
  private readonly fetchImpl: FetchLike;
  private readonly clientId: string;
  private readonly now: () => number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly timeoutMs: number;
  /** class_type id → name, learned from metadata_mappings and browse sidecars. */
  private readonly classTypeNames = new Map<string, string>();
  /** `${discipline}|${normalized name}` → class_type id, learned from browse sidecars. */
  private readonly classTypeIdsByName = new Map<string, string>();
  private metadataLoaded = false;

  constructor(opts: LivePelotonClientOptions = {}) {
    this.fetchImpl = opts.fetchImpl ?? ((input, init) => fetch(input, init));
    this.clientId = opts.clientId ?? PELOTON_DEFAULT_CLIENT_ID;
    this.now = opts.now ?? Date.now;
    this.sleep = opts.sleep ?? defaultSleep;
    this.timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  }

  // -------------------------------------------------------------------------
  // Transport
  // -------------------------------------------------------------------------
  /** One fetch with timeout; retries once on 429/5xx honoring Retry-After (capped). */
  private async send(url: string, init: RequestInit): Promise<Response> {
    for (let attempt = 0; ; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      let res: Response;
      try {
        res = await this.fetchImpl(url, { ...init, signal: controller.signal });
      } catch (err) {
        const aborted = controller.signal.aborted || (err instanceof Error && err.name === "AbortError");
        // Deliberately do not include request details (the body may hold a password).
        throw new PelotonError(aborted ? "Peloton request timed out" : "Could not reach Peloton (network error)", "network");
      } finally {
        clearTimeout(timer);
      }
      if ((res.status === 429 || res.status >= 500) && attempt === 0) {
        await res.body?.cancel().catch(() => undefined);
        await this.sleep(parseRetryAfter(res.headers.get("retry-after"), this.now()));
        continue;
      }
      return res;
    }
  }

  private apiHeaders(tokens: PelotonTokens): Record<string, string> {
    return {
      Authorization: `Bearer ${tokens.accessToken}`,
      "Peloton-Platform": "web",
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    };
  }

  private async readJson(res: Response): Promise<unknown> {
    const text = await res.text();
    try {
      return text ? (JSON.parse(text) as unknown) : null;
    } catch {
      throw new PelotonError(`Peloton returned a non-JSON response (HTTP ${res.status})`, "unexpected_response", res.status);
    }
  }

  private parse<S extends z.ZodType>(schema: S, json: unknown, what: string, status: number): z.output<S> {
    const r = schema.safeParse(json);
    if (!r.success) {
      const issue = r.error.issues[0];
      const where = issue ? `${issue.path.join(".") || "(root)"}: ${issue.message}` : "invalid";
      throw new PelotonError(`Unexpected Peloton ${what} response (${where})`, "unexpected_response", status);
    }
    return r.data;
  }

  private async apiGet<S extends z.ZodType>(tokens: PelotonTokens, path: string, schema: S, what: string): Promise<z.output<S>> {
    const res = await this.send(`${PELOTON_API_BASE}${path}`, { method: "GET", headers: this.apiHeaders(tokens) });
    this.throwForApiStatus(res, what);
    return this.parse(schema, await this.readJson(res), what, res.status);
  }

  private throwForApiStatus(res: Response, what: string): void {
    if (res.ok) return;
    if (res.status === 401) throw new PelotonError("Peloton session expired or was rejected; please reconnect", "unauthorized", 401);
    if (res.status === 429) throw new PelotonError("Peloton rate limit reached; try again later", "rate_limited", 429);
    throw new PelotonError(`Peloton ${what} request failed (HTTP ${res.status})`, "unexpected_response", res.status);
  }

  // -------------------------------------------------------------------------
  // Auth
  // -------------------------------------------------------------------------
  private async tokenRequest(body: Record<string, string>): Promise<TokenResponse> {
    const res = await this.send(PELOTON_AUTH_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", "User-Agent": USER_AGENT },
      body: JSON.stringify(body),
      redirect: "manual", // never follow redirects on token requests
    });
    let json: unknown = null;
    try {
      const text = await res.text();
      json = text ? (JSON.parse(text) as unknown) : null;
    } catch {
      json = null;
    }
    if (res.ok) {
      const r = TokenResponseSchema.safeParse(json);
      if (!r.success) throw new PelotonError("Peloton login returned an unexpected token response", "unexpected_response", res.status);
      return r.data;
    }
    const err = OAuthErrorSchema.safeParse(json);
    const code = err.success ? (err.data.error ?? "") : "";
    if (code === "mfa_required") {
      throw new PelotonError("This Peloton account has multi-factor authentication enabled, which is not supported", "mfa_required", res.status);
    }
    if (code === "unauthorized_client" || code === "invalid_client") {
      throw new PelotonError("Peloton is no longer accepting this login method (client blocked)", "client_blocked", res.status);
    }
    if (res.status === 429) throw new PelotonError("Too many Peloton login attempts; try again later", "rate_limited", 429);
    if (code === "invalid_grant" || code === "access_denied" || res.status === 401 || res.status === 403) {
      throw new PelotonError("Peloton rejected the username/password (or the saved session)", "invalid_credentials", res.status);
    }
    throw new PelotonError(`Peloton login failed (HTTP ${res.status}${code ? `, ${code}` : ""})`, "unexpected_response", res.status);
  }

  private async tokensFrom(t: TokenResponse, previous?: PelotonTokens): Promise<PelotonTokens> {
    const { exp, userId } = decodeJwtPayload(t.access_token);
    const expiresAt = exp ? exp * 1000 : this.now() + (positive(t.expires_in) ?? DEFAULT_TOKEN_TTL_SEC) * 1000;
    const tokens: PelotonTokens = {
      accessToken: t.access_token,
      refreshToken: t.refresh_token ?? previous?.refreshToken ?? null,
      expiresAt,
      userId: userId ?? previous?.userId ?? "",
    };
    if (!tokens.userId) tokens.userId = (await this.getMe(tokens)).id;
    return tokens;
  }

  async login(usernameOrEmail: string, password: string): Promise<PelotonTokens> {
    const t = await this.tokenRequest({
      grant_type: "password",
      client_id: this.clientId,
      scope: "openid offline_access",
      username: usernameOrEmail,
      password,
    });
    return this.tokensFrom(t);
  }

  async refresh(tokens: PelotonTokens): Promise<PelotonTokens> {
    if (!tokens.refreshToken) throw new PelotonError("No Peloton refresh token saved; please reconnect", "unauthorized");
    const t = await this.tokenRequest({
      grant_type: "refresh_token",
      client_id: this.clientId,
      refresh_token: tokens.refreshToken,
    });
    // Peloton typically does not rotate the refresh token: keep the old one if none returned.
    return this.tokensFrom(t, tokens);
  }

  // -------------------------------------------------------------------------
  // Profile
  // -------------------------------------------------------------------------
  async getMe(tokens: PelotonTokens) {
    const me = await this.apiGet(tokens, "/api/me", MeSchema, "profile");
    return {
      id: me.id,
      username: me.username,
      ftp: positive(me.cycling_ftp),
      estimatedFtp: positive(me.estimated_cycling_ftp),
    };
  }

  // -------------------------------------------------------------------------
  // Workouts
  // -------------------------------------------------------------------------
  async listWorkouts(tokens: PelotonTokens, opts: { since?: Date; limit?: number }): Promise<PelotonWorkoutRecord[]> {
    const limit = Math.max(1, Math.floor(opts.limit ?? 20));
    const sinceMs = opts.since?.getTime();
    const pageSize = Math.min(limit, 50);
    const picked: PelotonWorkout[] = [];
    let done = false;
    for (let page = 0; page < MAX_PAGES && !done; page++) {
      const qs = new URLSearchParams({ joins: "ride,ride.instructor", limit: String(pageSize), page: String(page), sort_by: "-created" });
      const res = await this.apiGet(tokens, `/api/user/${encodeURIComponent(tokens.userId)}/workouts?${qs.toString()}`, PagedWorkoutsSchema, "workout list");
      for (const w of res.data) {
        const startSec = w.start_time ?? w.created_at;
        if (sinceMs !== undefined && startSec !== null && startSec * 1000 < sinceMs) {
          done = true; // sorted newest first: everything after this is older
          break;
        }
        if (w.status !== null && w.status !== "COMPLETE") continue;
        picked.push(w);
        if (picked.length >= limit) {
          done = true;
          break;
        }
      }
      const lastPage = res.data.length === 0 || res.show_next === false || (res.page_count !== null && page + 1 >= res.page_count);
      if (lastPage) done = true;
    }

    if (picked.some((w) => (w.ride?.class_type_ids.length ?? 0) > 0)) await this.loadMetadataMappings(tokens);

    const records: PelotonWorkoutRecord[] = [];
    for (const w of picked) {
      let graph: PerformanceGraph | null = null;
      try {
        graph = await this.apiGet(tokens, `/api/workout/${encodeURIComponent(w.id)}/performance_graph?every_n=30`, PerformanceGraphSchema, "performance graph");
      } catch (err) {
        // Auth/rate-limit problems affect every call: surface them. Otherwise keep the workout without metrics.
        if (err instanceof PelotonError && (err.code === "unauthorized" || err.code === "rate_limited")) throw err;
      }
      records.push(this.mapWorkout(w, graph));
    }
    return records;
  }

  /** Lazily learn class_type id → name. Shape is undocumented; failures are tolerated. */
  private async loadMetadataMappings(tokens: PelotonTokens): Promise<void> {
    if (this.metadataLoaded) return;
    this.metadataLoaded = true;
    try {
      const m = await this.apiGet(tokens, "/api/ride/metadata_mappings", MetadataMappingsSchema, "metadata mappings");
      for (const ct of m.class_types) this.classTypeNames.set(ct.id, ct.name);
    } catch (err) {
      if (err instanceof PelotonError && err.code === "unauthorized") throw err;
      // Unknown shape / not available: workouts simply get classTypes [].
    }
  }

  private mapWorkout(w: PelotonWorkout, g: PerformanceGraph | null): PelotonWorkoutRecord {
    const ride = w.ride;
    const isJustRide = ride?.id === JUST_RIDE_ID;
    const hasClass = !!ride && !isJustRide;
    const startSec = w.start_time ?? w.created_at ?? 0;
    const endSec = w.end_time;
    const durationSec =
      endSec !== null && endSec > startSec ? endSec - startSec : Math.round(ride?.duration ?? g?.duration ?? 0);

    const summary = (slug: string) => g?.summaries.find((s) => s.slug === slug) ?? null;
    const avgSummary = (slug: string) => g?.average_summaries.find((s) => s.slug === slug)?.value ?? null;
    const metric = (slug: string) => g?.metrics.find((m) => m.slug === slug) ?? null;

    const totalOutput = summary("total_output");
    let totalOutputKj: number | null = null;
    if (totalOutput?.value !== null && totalOutput?.value !== undefined) {
      totalOutputKj = totalOutput.display_unit?.toLowerCase() === "j" ? totalOutput.value / 1000 : totalOutput.value;
    } else if (positive(w.total_work)) {
      totalOutputKj = (w.total_work as number) / 1000;
    }

    const dist = summary("distance");
    let distanceKm: number | null = null;
    if (dist?.value !== null && dist?.value !== undefined) {
      const unit = (dist.display_unit ?? "mi").toLowerCase();
      const km = unit === "km" ? dist.value : unit === "m" ? dist.value / 1000 : unit === "ft" ? dist.value * 0.0003048 : dist.value * MI_TO_KM;
      distanceKm = round(km, 3);
    }

    const hr = metric("heart_rate");
    const hrZones: Record<string, number> = {};
    for (const z of hr?.zones ?? []) {
      if (z.slug && z.duration !== null) hrZones[z.slug] = z.duration;
    }
    if (Object.keys(hrZones).length === 0) {
      const src = g?.effort_zones?.heart_rate_zone_durations ?? w.total_heart_rate_zone_durations ?? {};
      for (const [k, v] of Object.entries(src)) {
        const m = /z(\d)/.exec(k);
        if (m) hrZones[`zone${m[1]}`] = v;
      }
    }
    const speed = avgSummary("avg_speed");
    const speedUnit = g?.average_summaries.find((s) => s.slug === "avg_speed")?.display_unit ?? null;

    const metrics = compact({
      deviceType: w.device_type,
      ftp: positive(w.ftp_info?.ftp),
      hrZonesSec: hrZones,
      effortPoints: g?.effort_zones?.total_effort_points ?? null,
      effortScore: w.average_effort_score,
      activeCaloriesKcal: summary("active_calories")?.value ?? null,
      avgSpeed: speed !== null ? { value: speed, unit: speedUnit } : null,
      avgPace: avgSummary("avg_pace"),
      avgIncline: avgSummary("avg_incline"),
      maxOutputW: metric("output")?.max_value ?? null,
      maxCadence: metric("cadence")?.max_value ?? null,
      hrMissingSec: hr?.missing_data_duration ?? null,
      perfGraph: g ? null : "unavailable",
    });

    const classTypes = hasClass ? ride.class_type_ids.map((id) => this.classTypeNames.get(id)).filter((n): n is string => !!n) : [];

    return {
      externalId: w.id,
      startedAt: new Date(startSec * 1000),
      durationSec,
      discipline: (w.fitness_discipline ?? ride?.fitness_discipline ?? "other").toLowerCase(),
      title: isJustRide ? "Just Ride" : (ride?.title ?? w.title ?? w.name ?? null),
      instructor: hasClass ? (ride.instructor?.name ?? null) : null,
      classId: hasClass ? ride.id : null,
      classDurationSec: hasClass ? positive(ride.duration) : null,
      difficulty: hasClass ? (ride.difficulty_estimate ?? ride.difficulty_rating_avg ?? null) : null,
      classTypes,
      totalOutputKj: totalOutputKj !== null ? round(totalOutputKj, 1) : null,
      avgOutputW: avgSummary("avg_output") ?? metric("output")?.average_value ?? null,
      avgCadence: avgSummary("avg_cadence") ?? metric("cadence")?.average_value ?? null,
      avgResistance: avgSummary("avg_resistance") ?? metric("resistance")?.average_value ?? null,
      avgHr: positive(hr?.average_value),
      maxHr: positive(hr?.max_value),
      distanceKm,
      caloriesEst: summary("calories")?.value ?? null,
      metrics,
    };
  }

  // -------------------------------------------------------------------------
  // Browse
  // -------------------------------------------------------------------------
  private archivedQuery(q: BrowseQuery, classTypeId?: string): string {
    const qs = new URLSearchParams({
      browse_category: q.discipline,
      content_format: "audio,video",
      limit: String(q.limit ?? 20),
      page: String(q.page ?? 0),
      sort_by: q.sortBy ?? "popularity",
      desc: "true",
    });
    if (q.durationSec) qs.set("duration", String(q.durationSec));
    if (classTypeId) qs.set("class_type_id", classTypeId);
    return `/api/v2/ride/archived?${qs.toString()}`;
  }

  private learnSidecar(discipline: string, res: ArchivedRides): void {
    for (const ct of res.class_types) {
      this.classTypeNames.set(ct.id, ct.name);
      const ctDiscipline = (ct.fitness_discipline ?? discipline).toLowerCase();
      this.classTypeIdsByName.set(`${ctDiscipline}|${norm(ct.name)}`, ct.id);
      if (ctDiscipline !== discipline) this.classTypeIdsByName.set(`${discipline}|${norm(ct.name)}`, ct.id);
    }
  }

  private resolveClassTypeIds(discipline: string, names: string[]): string[] {
    return names.map((n) => this.classTypeIdsByName.get(`${discipline}|${norm(n)}`)).filter((id): id is string => !!id);
  }

  async browseClasses(tokens: PelotonTokens, q: BrowseQuery): Promise<PelotonClassRecord[]> {
    const discipline = q.discipline.toLowerCase();
    const wanted = (q.classTypeNames ?? []).map(norm).filter(Boolean);
    let res: ArchivedRides | null = null;

    let ids = wanted.length ? this.resolveClassTypeIds(discipline, q.classTypeNames ?? []) : [];
    if (wanted.length && ids.length === 0) {
      // Learn the class_type vocabulary from an unfiltered call's sidecar.
      res = await this.apiGet(tokens, this.archivedQuery(q), ArchivedRidesSchema, "class browse");
      this.learnSidecar(discipline, res);
      ids = this.resolveClassTypeIds(discipline, q.classTypeNames ?? []);
    }
    // Server-side filtering only for a single resolved type (multi-id syntax is unverified);
    // otherwise reuse/fetch the unfiltered list and filter client-side below.
    if (ids.length === 1) {
      res = await this.apiGet(tokens, this.archivedQuery(q, ids[0]), ArchivedRidesSchema, "class browse");
    } else if (!res) {
      res = await this.apiGet(tokens, this.archivedQuery(q), ArchivedRidesSchema, "class browse");
    }
    this.learnSidecar(discipline, res);

    const instructorNames = new Map<string, string>();
    for (const i of res.instructors) if (i.name) instructorNames.set(i.id, i.name);

    const out: PelotonClassRecord[] = [];
    for (const ride of res.data) {
      if (ride.availability?.is_available === false || ride.is_live_in_studio_only === true) continue;
      const rec = this.mapRide(ride, discipline, instructorNames);
      // Safety net in case the server ignored class_type_id or we couldn't resolve names.
      if (wanted.length && !rec.classTypes.some((t) => wanted.includes(norm(t)))) continue;
      out.push(rec);
    }
    return out;
  }

  private mapRide(ride: PelotonRide, fallbackDiscipline: string, instructorNames: Map<string, string>): PelotonClassRecord {
    const discipline = (ride.fitness_discipline ?? fallbackDiscipline).toLowerCase();
    const instructorId = ride.instructor_id ?? ride.instructor?.id ?? null;
    return {
      id: ride.id,
      title: ride.title ?? "Untitled class",
      instructorId,
      instructorName: (instructorId ? instructorNames.get(instructorId) : undefined) ?? ride.instructor?.name ?? null,
      durationSec: Math.round(ride.duration ?? ride.length ?? 0),
      discipline,
      difficultyEstimate: ride.difficulty_estimate,
      difficultyRating: ride.difficulty_rating_avg,
      classTypes: ride.class_type_ids.map((id) => this.classTypeNames.get(id)).filter((n): n is string => !!n),
      description: ride.description,
      imageUrl: ride.image_url,
      originalAirTime: ride.original_air_time !== null ? new Date(ride.original_air_time * 1000) : null,
      isExplicit: ride.is_explicit === true,
      url: pelotonClassUrl(discipline, ride.id),
      joinToken: ride.join_tokens?.on_demand ?? null,
    };
  }

  // -------------------------------------------------------------------------
  // Stack (GraphQL)
  // -------------------------------------------------------------------------
  /**
   * Replace the user's stack. UNVERIFIED against the live API: operation name, document
   * and endpoint come from third-party clients (research §4). The gateway may also require
   * a token issued with `audience=https://api.onepeloton.com/` and scope
   * `peloton-api.members:default`; if so this will fail with unauthorized/unexpected_response.
   */
  async setStack(tokens: PelotonTokens, classes: Array<{ id: string; joinToken: string | null }>): Promise<{ numClasses: number }> {
    const body = {
      operationName: "ModifyStack",
      variables: { input: { pelotonClassIdList: classes.map((c) => c.joinToken ?? buildOnDemandJoinToken(c.id)) } },
      query: "mutation ModifyStack($input: ModifyStackInput!) { modifyStack(input: $input) { numClasses __typename } }",
    };
    const res = await this.send(PELOTON_GRAPHQL_URL, {
      method: "POST",
      headers: { ...this.apiHeaders(tokens), "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    this.throwForApiStatus(res, "stack update");
    const gql = this.parse(GraphQlResponseSchema, await this.readJson(res), "stack update", res.status);
    if (gql.errors.length > 0) {
      const msg = (gql.errors[0]?.message ?? "unknown error").slice(0, 200);
      throw new PelotonError(`Peloton rejected the stack update: ${msg}`, "unexpected_response", res.status);
    }
    const result = gql.data?.modifyStack;
    if (!result) throw new PelotonError("Peloton stack update returned no result", "unexpected_response", res.status);
    return { numClasses: result.numClasses ?? classes.length };
  }
}

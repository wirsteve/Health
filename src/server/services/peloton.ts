import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { createPelotonClient, decodeJwtPayload, parsePelotonCsv, PelotonError, type PelotonClient, type PelotonTokens, type PelotonWorkoutRecord } from "@/integrations/peloton";
import { getCredentials, getIntegration, getPermissions, upsertIntegration } from "./integrations";
import { matchWorkouts, getPlanForDate, attachRecommendations, getProgramState } from "./training";
import { weekStart as mondayOf } from "@/core/dates";
import { today as todayDate } from "./profile";
import { audit } from "./audit";

interface StoredPeloton {
  tokens: PelotonTokens;
  method: "password" | "token" | "fixture";
}

export function pelotonMode(): "live" | "fixture" | "disabled" {
  const m = process.env.PELOTON_MODE;
  return m === "fixture" || m === "disabled" ? m : "live";
}

let clientOverride: PelotonClient | null | undefined;
/** Tests can inject a client. */
export function setPelotonClientOverride(c: PelotonClient | null | undefined) {
  clientOverride = c;
}
function client(): PelotonClient {
  if (clientOverride !== undefined && clientOverride !== null) return clientOverride;
  const c = createPelotonClient(pelotonMode());
  if (!c) throw new PelotonError("Peloton integration is disabled (PELOTON_MODE=disabled).", "not_supported");
  return c;
}
const workoutSource = () => (client().mode === "fixture" ? "fixture" : "peloton");

function friendly(e: unknown): string {
  if (e instanceof PelotonError) {
    switch (e.code) {
      case "invalid_credentials":
        return "Peloton didn't accept that username/password.";
      case "mfa_required":
        return "Your Peloton account uses two-step verification, which this login method can't complete. Use 'Paste a session token' or import your workouts CSV instead.";
      case "client_blocked":
        return "Peloton blocked this login method. Use 'Paste a session token' or the CSV import instead.";
      case "rate_limited":
        return "Peloton is rate-limiting requests. Try again in a few minutes.";
      case "unauthorized":
        return "Your Peloton session expired. Please reconnect.";
      case "network":
        return "Couldn't reach Peloton. Check the server's internet connection.";
      default:
        return `Peloton returned something unexpected (${e.message}).`;
    }
  }
  return e instanceof Error ? e.message : String(e);
}

/** Connect with username/password. The password is used once and never stored. */
export async function connectWithPassword(username: string, password: string) {
  try {
    const c = client();
    const tokens = await c.login(username, password);
    const me = await c.getMe(tokens).catch(() => null);
    await upsertIntegration("peloton", { enabled: true, status: "connected", credentials: { tokens, method: c.mode === "fixture" ? "fixture" : "password" } satisfies StoredPeloton, lastError: null, meta: { mode: c.mode, username: me?.username ?? null } });
    if (me?.ftp) await getDb().update(schema.programState).set({ ftpWatts: Math.round(me.ftp), ftpEstimated: false }).where(eq(schema.programState.id, 1));
    return { ok: true as const, mode: c.mode };
  } catch (e) {
    await upsertIntegration("peloton", { status: "error", lastError: friendly(e) });
    return { ok: false as const, error: friendly(e) };
  }
}

/** Fallback: paste an access token copied from a logged-in browser session (expires; no refresh). */
export async function connectWithToken(accessToken: string) {
  const { exp, userId } = decodeJwtPayload(accessToken.trim());
  if (!userId) return { ok: false as const, error: "That doesn't look like a Peloton session token." };
  const tokens: PelotonTokens = { accessToken: accessToken.trim(), refreshToken: null, expiresAt: (exp ?? Date.now() / 1000 + 3600) * 1000, userId };
  try {
    await client().getMe(tokens);
  } catch (e) {
    return { ok: false as const, error: friendly(e) };
  }
  await upsertIntegration("peloton", { enabled: true, status: "connected", credentials: { tokens, method: "token" } satisfies StoredPeloton, lastError: null, meta: { mode: client().mode } });
  return { ok: true as const, mode: client().mode };
}

export async function disconnect() {
  await upsertIntegration("peloton", { enabled: false, status: "disconnected", credentials: null, lastError: null });
}

async function withTokens<T>(fn: (c: PelotonClient, t: PelotonTokens) => Promise<T>): Promise<T> {
  const stored = await getCredentials<StoredPeloton>("peloton");
  if (!stored) throw new PelotonError("Peloton is not connected.", "unauthorized");
  const c = client();
  let tokens = stored.tokens;
  const save = async (t: PelotonTokens) => upsertIntegration("peloton", { credentials: { ...stored, tokens: t } });
  if (tokens.expiresAt - Date.now() < 60 * 60 * 1000 && tokens.refreshToken) {
    tokens = await c.refresh(tokens);
    await save(tokens);
  }
  try {
    return await fn(c, tokens);
  } catch (e) {
    if (e instanceof PelotonError && e.code === "unauthorized" && tokens.refreshToken) {
      tokens = await c.refresh(tokens);
      await save(tokens);
      return fn(c, tokens);
    }
    throw e;
  }
}

function pelotonFields(r: PelotonWorkoutRecord, source: string) {
  return {
    externalId: r.externalId,
    source,
    startedAt: r.startedAt,
    durationSec: r.durationSec,
    discipline: r.discipline,
    title: r.title,
    instructor: r.instructor,
    classId: r.classId,
    classDurationSec: r.classDurationSec,
    difficulty: r.difficulty,
    totalOutputKj: r.totalOutputKj,
    avgOutputW: r.avgOutputW,
    avgCadence: r.avgCadence,
    avgResistance: r.avgResistance,
    avgHr: r.avgHr,
    maxHr: r.maxHr,
    distanceKm: r.distanceKm,
    caloriesEst: r.caloriesEst,
    metrics: { ...r.metrics, classTypes: r.classTypes },
  };
}

export async function upsertWorkouts(records: PelotonWorkoutRecord[], source: string): Promise<number[]> {
  if (!records.length) return [];
  const db = getDb();
  const existing = await db.select({ id: schema.workouts.externalId }).from(schema.workouts).where(and(eq(schema.workouts.source, source), inArray(schema.workouts.externalId, records.map((r) => r.externalId))));
  const have = new Set(existing.map((e) => e.id));
  const fresh = records.filter((r) => !have.has(r.externalId));
  if (!fresh.length) return [];
  // The same ride may already be here from Apple Health. Upgrade that row in place with Peloton's richer
  // data, so a planned session it completed stays linked, instead of counting the ride twice.
  const fromHealth = await db.select({ id: schema.workouts.id, startedAt: schema.workouts.startedAt }).from(schema.workouts).where(eq(schema.workouts.source, "apple_health"));
  const ids: number[] = [];
  const toInsert: PelotonWorkoutRecord[] = [];
  for (const r of fresh) {
    const i = fromHealth.findIndex((h) => Math.abs(h.startedAt.getTime() - r.startedAt.getTime()) < 10 * 60 * 1000);
    if (i < 0) {
      toInsert.push(r);
      continue;
    }
    const [twin] = fromHealth.splice(i, 1);
    await db.update(schema.workouts).set(pelotonFields(r, source)).where(eq(schema.workouts.id, twin!.id));
    ids.push(twin!.id);
  }
  if (toInsert.length) {
    const rows = await db
      .insert(schema.workouts)
      .values(toInsert.map((r) => pelotonFields(r, source)))
      .onConflictDoNothing()
      .returning({ id: schema.workouts.id });
    ids.push(...rows.map((r) => r.id));
  }
  return ids;
}

/** Import new Peloton workouts, link them to the plan, return the new workout ids. */
export async function syncWorkouts(opts: { days?: number } = {}) {
  const integ = await getIntegration("peloton");
  const perms = await getPermissions("peloton");
  if (!perms.readWorkouts) return { ok: false as const, error: "Reading workouts is turned off in Settings → Integrations." };
  const since = integ?.lastSyncAt ? new Date(integ.lastSyncAt.getTime() - 2 * 86_400_000) : new Date(Date.now() - (opts.days ?? 120) * 86_400_000);
  try {
    const records = await withTokens((c, t) => c.listWorkouts(t, { since, limit: 200 }));
    const ids = await upsertWorkouts(records, workoutSource());
    const matched = await matchWorkouts();
    await upsertIntegration("peloton", { status: "connected", lastSyncAt: new Date(), lastError: null });
    return { ok: true as const, imported: ids.length, newWorkoutIds: ids, matched };
  } catch (e) {
    const msg = friendly(e);
    await upsertIntegration("peloton", { status: e instanceof PelotonError && e.code === "unauthorized" ? "reauth_required" : "error", lastError: msg });
    return { ok: false as const, error: msg };
  }
}

const CATALOG_PLAN: Array<{ discipline: string; durations: number[] }> = [
  { discipline: "cycling", durations: [5, 10, 15, 20, 30, 45, 60] },
  { discipline: "strength", durations: [5, 10, 15, 20, 30] },
  { discipline: "stretching", durations: [5, 10, 15, 20] },
  { discipline: "yoga", durations: [10, 15, 20, 30] },
  { discipline: "walking", durations: [10, 20, 30] },
  { discipline: "meditation", durations: [5, 10] },
];

/** Refresh the cache of REAL classes from Peloton (or demo classes in fixture mode, clearly labelled). */
export async function refreshCatalog() {
  const perms = await getPermissions("peloton");
  if (!perms.readClasses) return { ok: false as const, error: "Class browsing is turned off in Settings → Integrations." };
  const db = getDb();
  const source = client().mode === "fixture" ? "fixture" : "peloton_api";
  let count = 0;
  const errors: string[] = [];
  for (const { discipline, durations } of CATALOG_PLAN) {
    for (const d of durations) {
      try {
        const classes = await withTokens((c, t) => c.browseClasses(t, { discipline, durationSec: d * 60, limit: 40, sortBy: "popularity" }));
        for (const k of classes) {
          const values = {
            id: k.id,
            title: k.title,
            instructorId: k.instructorId,
            instructorName: k.instructorName,
            durationSec: k.durationSec,
            discipline: discipline,
            difficultyEstimate: k.difficultyEstimate,
            difficultyRating: k.difficultyRating,
            classTypes: k.classTypes,
            description: k.description,
            imageUrl: k.imageUrl,
            originalAirTime: k.originalAirTime,
            isExplicit: k.isExplicit,
            url: k.url,
            source,
            fetchedAt: new Date(),
          };
          await db.insert(schema.pelotonClasses).values(values).onConflictDoUpdate({ target: schema.pelotonClasses.id, set: values });
          count++;
        }
      } catch (e) {
        errors.push(`${discipline} ${d} min: ${friendly(e)}`);
        if (e instanceof PelotonError && (e.code === "unauthorized" || e.code === "rate_limited")) break;
      }
    }
  }
  // Never mix demo classes into a live catalog.
  if (source === "peloton_api") await db.delete(schema.pelotonClasses).where(eq(schema.pelotonClasses.source, "fixture"));
  await upsertIntegration("peloton", { meta: { catalogRefreshedAt: new Date().toISOString(), catalogCount: count } , lastError: errors.length ? errors.slice(0, 3).join("; ") : null });
  await attachRecommendations(mondayOf(await todayDate()));
  return { ok: errors.length === 0 || count > 0, count, errors };
}

/** Put today's recommended classes in the Peloton stack. Requires the user to have enabled the permission. */
export async function pushStack(date?: string) {
  const perms = await getPermissions("peloton");
  if (!perms.manageStack) return { ok: false as const, error: "Stack management is off. Turn on 'Manage my stack' in Settings → Integrations." };
  const d = date ?? (await todayDate());
  const planned = (await getPlanForDate(d)).filter((p) => p.status === "planned" && p.recommendedClassId);
  if (!planned.length) return { ok: false as const, error: "No verified classes are recommended for that day yet." };
  const ids = planned.map((p) => p.recommendedClassId!);
  const known = await getDb().select().from(schema.pelotonClasses).where(inArray(schema.pelotonClasses.id, ids));
  if (known.some((k) => k.source !== "peloton_api") && client().mode !== "fixture") return { ok: false as const, error: "Only verified Peloton classes can be stacked." };
  try {
    const r = await withTokens((c, t) => c.setStack(t, ids.map((id) => ({ id, joinToken: null }))));
    await audit("peloton.stack_set", { date: d, count: r.numClasses });
    return { ok: true as const, numClasses: r.numClasses };
  } catch (e) {
    return { ok: false as const, error: friendly(e) };
  }
}

/** Fallback import: the CSV from Peloton's website (Profile → Workouts → Download Workouts). */
export async function importCsv(text: string) {
  const { records, errors } = parsePelotonCsv(text);
  const ids = await upsertWorkouts(records, "peloton_csv");
  const matched = await matchWorkouts();
  await audit("peloton.csv_import", { rows: records.length, imported: ids.length });
  return { imported: ids.length, skipped: records.length - ids.length, errors: errors.slice(0, 10), matched };
}

export async function pelotonStatus() {
  const integ = await getIntegration("peloton");
  const counts = await getDb().select({ source: schema.workouts.source, n: sql<number>`count(*)::int` }).from(schema.workouts).groupBy(schema.workouts.source);
  const st = await getProgramState();
  return {
    mode: pelotonMode(),
    connected: Boolean(integ?.credentialsEnc) && integ?.status !== "disconnected",
    status: integ?.status ?? "disconnected",
    lastSyncAt: integ?.lastSyncAt ?? null,
    lastError: integ?.lastError ?? null,
    meta: integ?.meta ?? {},
    workoutCounts: Object.fromEntries(counts.map((c) => [c.source, c.n])),
    ftpWatts: st.ftpWatts,
  };
}

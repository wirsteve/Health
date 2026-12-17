/**
 * Background jobs, shared by the long-running worker (src/worker) and the
 * hosted cron endpoint (src/app/api/cron), which runs them on a schedule where
 * no worker process can stay up, such as Vercel.
 */
import { dueBriefings, noteNewWorkouts } from "@/server/services/briefings";
import { syncWorkouts, refreshCatalog } from "@/server/services/peloton";
import { getIntegration } from "@/server/services/integrations";
import { getProfile } from "@/server/services/profile";
import { localTimeIn } from "@/core/dates";
import { pruneGrants } from "@/server/services/connector";
import { and, like, lt } from "drizzle-orm";
import { getDb, schema } from "@/db/client";

const log = (...a: unknown[]) => console.log(new Date().toISOString(), "[jobs]", ...a);

export async function runTick() {
  const fired = await dueBriefings();
  if (fired.length) log("briefings", fired.join(","));
  return fired;
}

export async function runPelotonSync() {
  const integ = await getIntegration("peloton");
  if (!integ?.enabled || !integ.credentialsEnc) return null;
  const profile = await getProfile();
  const { hour } = localTimeIn(profile.timezone);
  if (hour < 5 || hour >= 23) return null;
  const r = await syncWorkouts();
  if (r.ok) {
    await noteNewWorkouts(r.newWorkoutIds);
    if (r.imported) log("peloton imported", r.imported);
  } else log("peloton sync failed:", r.error);
  return r;
}

export async function runCatalogRefresh() {
  const integ = await getIntegration("peloton");
  if (!integ?.enabled || !integ.credentialsEnc) return null;
  const r = await refreshCatalog();
  log("catalog refresh", r.ok ? `${"count" in r ? r.count : 0} classes` : "error" in r ? r.error : "");
  return r;
}


/** Peloton sync during waking hours only. The hosted daily run uses `force`. */
export async function runPelotonSyncAnyHour() {
  const integ = await getIntegration("peloton");
  if (!integ?.enabled || !integ.credentialsEnc) return null;
  const r = await syncWorkouts();
  if (r.ok) await noteNewWorkouts(r.newWorkoutIds);
  return r;
}

/** Daily housekeeping: forget Claude connector sign-ins that expired or were revoked over 30 days ago. */
export async function runHousekeeping() {
  // Check-in claims (briefings.ts claim) are only needed for the day they cover.
  const db = getDb();
  await db.delete(schema.appSettings).where(and(like(schema.appSettings.key, "ran:%"), lt(schema.appSettings.updatedAt, new Date(Date.now() - 30 * 86_400_000))));
  const n = await pruneGrants();
  if (n) log("pruned connector sign-ins", n);
  return n;
}

/**
 * Whatever woke the coach (an Apple Health send, opening the app), catch up on its scheduled work:
 * due check-ins, and a Peloton sync if the last one is over two hours old. Vercel's free plan runs
 * one scheduled job a day, so this is what makes the evening and weekly check-ins happen (D-062).
 */
export async function heartbeat() {
  const fired = await dueBriefings();
  const integ = await getIntegration("peloton");
  if (integ?.enabled && integ.credentialsEnc && (!integ.lastSyncAt || Date.now() - integ.lastSyncAt.getTime() > 2 * 3600 * 1000)) await runPelotonSync();
  if (fired.length) log("check-ins", fired.join(","));
  return fired;
}

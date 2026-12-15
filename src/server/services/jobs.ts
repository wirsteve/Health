/**
 * Background jobs, shared by the long-running worker (src/worker) and the
 * hosted cron endpoint (src/app/api/cron), which runs them on a schedule where
 * no worker process can stay up, such as Vercel.
 */
import { dueBriefings, postWorkoutBriefing } from "@/server/services/briefings";
import { syncWorkouts, refreshCatalog } from "@/server/services/peloton";
import { getIntegration } from "@/server/services/integrations";
import { getProfile } from "@/server/services/profile";
import { localTimeIn } from "@/core/dates";
import { pruneGrants } from "@/server/services/connector";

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
    for (const id of r.newWorkoutIds) await postWorkoutBriefing(id);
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
  if (r.ok) for (const id of r.newWorkoutIds) await postWorkoutBriefing(id);
  return r;
}

/** Daily housekeeping: forget Claude connector sign-ins that expired or were revoked over 30 days ago. */
export async function runHousekeeping() {
  const n = await pruneGrants();
  if (n) log("pruned connector sign-ins", n);
  return n;
}

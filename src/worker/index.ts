/**
 * Background worker (run with `pnpm worker`). Uses pg-boss, a PostgreSQL-backed job queue,
 * so schedules survive restarts and jobs are never run twice concurrently.
 *
 * Jobs:
 *  - tick (every 5 min): fire morning/evening/weekly briefings at the user's local times
 *  - peloton-sync (every 30 min, 05:00–23:00 local): import new workouts → post-workout prompts
 *  - peloton-catalog (daily): refresh the cache of real Peloton classes
 */
import { PgBoss } from "pg-boss";
import { runMigrations } from "@/db/migrate";
import { closeDb } from "@/db/client";
import { dueBriefings, postWorkoutBriefing } from "@/server/services/briefings";
import { syncWorkouts, refreshCatalog } from "@/server/services/peloton";
import { getIntegration } from "@/server/services/integrations";
import { getProfile } from "@/server/services/profile";
import { localTimeIn } from "@/core/dates";

const log = (...a: unknown[]) => console.log(new Date().toISOString(), "[worker]", ...a);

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

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set");
  await runMigrations();
  const boss = new PgBoss({ connectionString: url, schema: "pgboss" });
  boss.on("error", (e: unknown) => log("pg-boss error", e));
  await boss.start();

  const jobs: Array<[string, string, () => Promise<unknown>]> = [
    ["tick", "*/5 * * * *", runTick],
    ["peloton-sync", "*/30 * * * *", runPelotonSync],
    ["peloton-catalog", "17 4 * * *", runCatalogRefresh],
  ];
  for (const [name, cron, fn] of jobs) {
    await boss.createQueue(name).catch(() => undefined);
    await boss.schedule(name, cron, {}, { tz: "UTC" });
    await boss.work(name, async () => {
      try {
        await fn();
      } catch (e) {
        log(`${name} failed`, e instanceof Error ? e.message : e);
        throw e;
      }
    });
  }
  log("started; schedules:", jobs.map(([n, c]) => `${n}@${c}`).join(" "));
  await runTick().catch((e) => log("initial tick failed", e));

  const stop = async () => {
    log("stopping");
    await boss.stop({ graceful: true, timeout: 10_000 });
    await closeDb();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

if (process.argv[1] && /worker[\\/]index\.(ts|js)$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

import { NextResponse, type NextRequest } from "next/server";
import { safeErrorMessage } from "@/server/errors";
import { cronAuthorized } from "@/server/cron-auth";
import { runCatalogRefresh, runHousekeeping, runPelotonSyncAnyHour, runPelotonSync, runTick } from "@/server/services/jobs";

/** Hosted schedules (Vercel Cron) call this instead of a worker process. Public path: CRON_SECRET is its authentication. */
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const JOBS: Record<string, () => Promise<unknown>> = {
  tick: runTick,
  "peloton-sync": runPelotonSync,
  "peloton-catalog": runCatalogRefresh,
  /** Vercel's free plan runs a schedule once a day, so the daily run does everything. */
  daily: async () => {
    const results: Record<string, string> = {};
    for (const [name, fn] of [["peloton-sync", runPelotonSyncAnyHour], ["peloton-catalog", runCatalogRefresh], ["tick", runTick], ["housekeeping", runHousekeeping]] as const) {
      try {
        await fn();
        results[name] = "ok";
      } catch (e) {
        console.error(`[cron] ${name} failed:`, safeErrorMessage(e));
        results[name] = "failed";
      }
    }
    return results;
  },
};

export async function GET(req: NextRequest, ctx: { params: Promise<{ job: string }> }) {
  if (!cronAuthorized(req.headers.get("authorization"), process.env.CRON_SECRET)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { job } = await ctx.params;
  const fn = JOBS[job];
  if (!fn) return NextResponse.json({ error: "unknown job" }, { status: 404 });
  try {
    const r = await fn();
    // Only a coarse outcome: no health data or integration details in the response.
    return NextResponse.json({ ok: true, job, ...(job === "daily" ? { results: r } : {}) });
  } catch (e) {
    console.error(`[cron] ${job} failed:`, safeErrorMessage(e));
    return NextResponse.json({ ok: false, job }, { status: 500 });
  }
}

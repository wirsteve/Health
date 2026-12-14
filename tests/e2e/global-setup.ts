import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import pg from "pg";

/** Fresh schema for every e2e run. `pnpm build` (postbuild) puts static assets next to the standalone server. */
export default async function globalSetup() {
  const url = process.env.E2E_DATABASE_URL ?? "postgres://coach:coach@localhost:5432/coach_e2e";
  if (!existsSync(".next/standalone/server.js")) throw new Error("Run `pnpm build` before the e2e tests.");
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  await client.query("DROP SCHEMA IF EXISTS public CASCADE; DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA IF EXISTS pgboss CASCADE; CREATE SCHEMA public;");
  await client.end();
  execFileSync("npx", ["tsx", "src/db/migrate.ts"], { env: { ...process.env, DATABASE_URL: url }, stdio: "inherit" });
}

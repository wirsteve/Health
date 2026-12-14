import { randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";

export function setTestEnv() {
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://coach:coach@localhost:5432/coach_test";
  process.env.APP_ENCRYPTION_KEY ??= randomBytes(32).toString("base64");
  process.env.PELOTON_MODE = "fixture";
  process.env.LLM_PROVIDER = "none";
  process.env.APP_TIMEZONE = "America/New_York";
  delete process.env.USDA_FDC_API_KEY;
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.NOTIFY_WEBHOOK_URL;
}

export async function resetDb() {
  const { getDb } = await import("@/db/client");
  const { runMigrations } = await import("@/db/migrate");
  await runMigrations();
  const db = getDb();
  const tables = await db.execute<{ tablename: string }>(sql`select tablename from pg_tables where schemaname = 'public'`);
  const names = tables.rows.map((r) => `"${r.tablename}"`).join(", ");
  if (names) await db.execute(sql.raw(`TRUNCATE ${names} RESTART IDENTITY CASCADE`));
}

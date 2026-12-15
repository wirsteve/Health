import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type DB = NodePgDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __coachPool?: Pool; __coachDb?: DB };

export function getPool(): Pool {
  if (!globalForDb.__coachPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    globalForDb.__coachPool = new Pool({ connectionString: url, max: process.env.VERCEL ? 3 : 10 });
  }
  return globalForDb.__coachPool;
}

export function getDb(): DB {
  if (!globalForDb.__coachDb) {
    globalForDb.__coachDb = drizzle(getPool(), { schema });
  }
  return globalForDb.__coachDb;
}

export async function closeDb(): Promise<void> {
  if (globalForDb.__coachPool) {
    await globalForDb.__coachPool.end();
    globalForDb.__coachPool = undefined;
    globalForDb.__coachDb = undefined;
  }
}

export { schema };

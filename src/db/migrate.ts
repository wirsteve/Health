import { migrate } from "drizzle-orm/node-postgres/migrator";
import path from "node:path";
import { getDb, closeDb } from "./client";

export async function runMigrations(): Promise<void> {
  await migrate(getDb(), { migrationsFolder: path.resolve(process.cwd(), "drizzle") });
}

if (process.argv[1] && process.argv[1].endsWith("migrate.ts")) {
  runMigrations()
    .then(() => {
      console.log("Migrations applied.");
      return closeDb();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

/**
 * Re-encrypt stored health details and connection credentials under a new key.
 *
 *   1. Stop the app and the worker.
 *   2. Create a new key:  openssl rand -base64 32   (or take APP_ENCRYPTION_KEY from `pnpm gen-keys`)
 *   3. Run, with both keys in the environment (not on the command line):
 *        OLD_APP_ENCRYPTION_KEY=... NEW_APP_ENCRYPTION_KEY=... pnpm rotate-key [--dry-run]
 *      OLD_APP_ENCRYPTION_KEY defaults to APP_ENCRYPTION_KEY.
 *   4. Put the new key in .env as APP_ENCRYPTION_KEY and start the app again.
 *
 * Everything happens in one transaction: if any field can't be decrypted, nothing changes.
 * Running it twice is safe. Keys are never printed.
 */
import { rotateEncryptionKey } from "../src/server/services/key-rotation";
import { closeDb } from "../src/db/client";

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const oldKey = process.env.OLD_APP_ENCRYPTION_KEY ?? process.env.APP_ENCRYPTION_KEY;
  const newKey = process.env.NEW_APP_ENCRYPTION_KEY;
  if (!newKey) {
    console.error("Set NEW_APP_ENCRYPTION_KEY (and OLD_APP_ENCRYPTION_KEY, or APP_ENCRYPTION_KEY) in the environment. See the comment at the top of scripts/rotate-key.ts.");
    process.exit(2);
  }
  const r = await rotateEncryptionKey(oldKey, newKey, { dryRun });
  const verb = dryRun ? "Would re-encrypt" : "Re-encrypted";
  console.log(`${verb} ${r.rotated} field(s); ${r.alreadyNew} already used the new key.`);
  if (!dryRun) console.log("Now set APP_ENCRYPTION_KEY to the new key in .env and restart the app and worker.");
}

main()
  .catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());

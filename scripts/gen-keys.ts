/**
 * Generate the secrets Coach needs and print them as .env lines.
 * Nothing is written to disk; paste the output into your .env (never commit it).
 *   pnpm gen-keys
 */
import { randomBytes } from "node:crypto";
import * as webpush from "web-push";

const vapid = webpush.generateVAPIDKeys();
const lines = [
  `APP_ENCRYPTION_KEY=${randomBytes(32).toString("base64")}`,
  `SESSION_SECRET=${randomBytes(48).toString("base64url")}`,
  `POSTGRES_PASSWORD=${randomBytes(24).toString("base64url")}`,
  `HEALTH_INGEST_TOKEN=${randomBytes(32).toString("base64url")}`,
  `VAPID_PUBLIC_KEY=${vapid.publicKey}`,
  `VAPID_PRIVATE_KEY=${vapid.privateKey}`,
];
console.log("# Generated secrets. Keep APP_ENCRYPTION_KEY safe: losing it makes encrypted health data unreadable.");
console.log(lines.join("\n"));

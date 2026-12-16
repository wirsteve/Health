import { createCipheriv, createDecipheriv, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/**
 * AES-256-GCM field encryption for sensitive health data and integration credentials.
 * Format: v1.<iv b64url>.<tag b64url>.<ciphertext b64url>
 */
/** Decodes a base64 key and checks it is 32 bytes. `name` is used only in the error message. */
export function parseKey(raw: string | undefined, name = "APP_ENCRYPTION_KEY"): Buffer {
  if (!raw) throw new Error(`${name} is not set. Run \`pnpm gen-keys\`.`);
  const buf = Buffer.from(raw.trim(), "base64");
  if (buf.length !== 32) throw new Error(`${name} must be 32 bytes, base64-encoded`);
  return buf;
}

function key(): Buffer {
  return parseKey(process.env.APP_ENCRYPTION_KEY);
}

export function encrypt(plaintext: string, k: Buffer = key()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", k, iv);
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ["v1", iv.toString("base64url"), tag.toString("base64url"), ct.toString("base64url")].join(".");
}

export function decrypt(payload: string, k: Buffer = key()): string {
  const [version, ivB, tagB, ctB] = payload.split(".");
  if (version !== "v1" || !ivB || !tagB || !ctB) throw new Error("Unrecognized ciphertext format");
  const decipher = createDecipheriv("aes-256-gcm", k, Buffer.from(ivB, "base64url"));
  decipher.setAuthTag(Buffer.from(tagB, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ctB, "base64url")), decipher.final()]).toString("utf8");
}

/** A keyed hash (HMAC-SHA256, hex) for finding duplicates without storing the value in the clear. */
export function keyedHash(text: string, k: Buffer = key()): string {
  return createHmac("sha256", k).update(`dedupe:${text}`).digest("hex");
}

export function encryptJson(value: unknown): string {
  return encrypt(JSON.stringify(value));
}
export function decryptJson<T>(payload: string): T {
  return JSON.parse(decrypt(payload)) as T;
}

/** scrypt passphrase hashing. Format: scrypt:<salt b64>:<hash b64> (no "$", which Docker Compose would interpolate). */
export function hashPassphrase(passphrase: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(passphrase.normalize("NFKC"), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt:${salt.toString("base64")}:${hash.toString("base64")}`;
}

export function verifyPassphrase(passphrase: string, stored: string): boolean {
  const [alg, saltB, hashB] = stored.trim().split(/[:$]/);
  if (alg !== "scrypt" || !saltB || !hashB) return false;
  const expected = Buffer.from(hashB, "base64");
  const actual = scryptSync(passphrase.normalize("NFKC"), Buffer.from(saltB, "base64"), expected.length, { N: 16384, r: 8, p: 1 });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

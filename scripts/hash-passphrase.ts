/**
 * Hash the passphrase you will use to sign in.
 *   pnpm hash-passphrase            (prompts, input hidden)
 * Prints APP_PASSPHRASE_HASH=... for your .env. The passphrase itself is never stored.
 */
import { hashPassphrase } from "../src/server/crypto";

async function readHidden(prompt: string): Promise<string> {
  process.stdout.write(prompt);
  const stdin = process.stdin;
  if (!stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const c of stdin) chunks.push(c as Buffer);
    return Buffer.concat(chunks).toString("utf8").trim();
  }
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");
  return new Promise((resolve) => {
    let v = "";
    stdin.on("data", (ch: string) => {
      if (ch === "\r" || ch === "\n" || ch === "\u0004") {
        stdin.setRawMode(false);
        stdin.pause();
        process.stdout.write("\n");
        resolve(v);
      } else if (ch === "\u0003") process.exit(1);
      else if (ch === "\u007f") v = v.slice(0, -1);
      else v += ch;
    });
  });
}

async function main() {
  const pass = await readHidden("Passphrase (12+ characters): ");
  if (pass.length < 12) {
    console.error("Use at least 12 characters. A few random words works well.");
    process.exit(1);
  }
  console.log(`APP_PASSPHRASE_HASH=${hashPassphrase(pass)}`);
}
void main();

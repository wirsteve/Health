// Next's standalone output leaves out static assets and /public; copy them in
// so `node .next/standalone/server.js` serves a complete app.
import { cpSync, existsSync, rmSync } from "node:fs";

if (existsSync(".next/standalone")) {
  rmSync(".next/standalone/.next/static", { recursive: true, force: true });
  cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
  cpSync("public", ".next/standalone/public", { recursive: true });
}

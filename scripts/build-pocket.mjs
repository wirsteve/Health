#!/usr/bin/env node
/**
 * Build the pocket trainer: bundle src/pocket/app.ts (and the src/core rules it
 * uses) into one self-contained HTML file at dist/pocket/index.html.
 * Usage: pnpm pocket:build
 */
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "dist/pocket/index.html");

const result = await build({
  entryPoints: [path.join(root, "src/pocket/app.ts")],
  bundle: true,
  format: "iife",
  target: "es2022",
  minify: true,
  write: false,
  legalComments: "none",
  alias: { "@": path.join(root, "src"), "node:crypto": path.join(root, "src/pocket/shims/node-crypto.ts") },
  // sax only uses Node streams in a code path the importer never calls.
  external: ["stream", "string_decoder"],
  platform: "browser",
  tsconfig: path.join(root, "tsconfig.json"),
});
// `<` inside the inline script must never close it.
const js = result.outputFiles[0].text.replace(/<\/(script)/gi, "<\\/$1");
const html = (await readFile(path.join(root, "src/pocket/index.html"), "utf8")).replace("/*APP*/", () => js);
await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, html);
console.log(`Wrote ${path.relative(root, out)} (${(html.length / 1024).toFixed(0)} KB)`);

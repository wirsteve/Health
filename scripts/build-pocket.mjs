#!/usr/bin/env node
/**
 * Build the pocket trainer: bundle src/pocket/app.ts (and the src/core rules it
 * uses) into one self-contained HTML file.
 *
 *   pnpm pocket:build   claude.ai artifact page  -> dist/pocket/index.html
 *   pnpm app:build      installable phone app    -> dist/app/ (index.html,
 *                       manifest, service worker for offline use, icons)
 */
import { build } from "esbuild";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const app = process.argv.includes("--app");
const outDir = path.join(root, app ? "dist/app" : "dist/pocket");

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
let html = (await readFile(path.join(root, "src/pocket/index.html"), "utf8")).replace("/*APP*/", () => js);

const NAME = "Ride coach";
if (app) {
  const head = [
    `<link rel="manifest" href="manifest.webmanifest">`,
    `<link rel="icon" href="icons/icon-192.png" type="image/png">`,
    `<link rel="apple-touch-icon" href="icons/icon-180.png">`,
    `<meta name="apple-mobile-web-app-capable" content="yes">`,
    `<meta name="mobile-web-app-capable" content="yes">`,
    `<meta name="apple-mobile-web-app-title" content="Coach">`,
    `<meta name="apple-mobile-web-app-status-bar-style" content="default">`,
    `<meta name="description" content="A personal trainer for a complete beginner: which Peloton class to take today, how hard to go, and one small eating habit at a time.">`,
    `<script>if("serviceWorker" in navigator)addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}))</script>`,
  ].join("\n");
  html = html
    .replace("<!--APP-HEAD-->", head)
    .replace(/<meta name="claude:search"[^>]*>\n?/, "")
    .replace(/<title>[^<]*<\/title>/, `<title>${NAME}</title>`);
} else {
  html = html.replace("<!--APP-HEAD-->\n", "");
}

await mkdir(outDir, { recursive: true });
await writeFile(path.join(outDir, "index.html"), html);

if (app) {
  await mkdir(path.join(outDir, "icons"), { recursive: true });
  const icons = ["icon-180.png", "icon-192.png", "icon-512.png"];
  for (const f of icons) await copyFile(path.join(root, "src/pocket/icons", f), path.join(outDir, "icons", f));
  const manifest = {
    name: NAME,
    short_name: "Coach",
    description: "Which Peloton class to take today, how hard to go, and one small eating habit at a time.",
    id: "./",
    start_url: "./",
    scope: "./",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0f1013",
    theme_color: "#1b1d22",
    icons: [
      { src: "icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  await writeFile(path.join(outDir, "manifest.webmanifest"), JSON.stringify(manifest, null, 2));
  // The cache name changes with the page, so a new build replaces the old copy on the phone.
  const version = createHash("sha256").update(html).digest("hex").slice(0, 12);
  const sw = (await readFile(path.join(root, "src/pocket/sw.js"), "utf8")).replace("__VERSION__", version);
  await writeFile(path.join(outDir, "sw.js"), sw);
  // GitHub Pages: serve files as they are, with no Jekyll processing.
  await writeFile(path.join(outDir, ".nojekyll"), "");
}
const kb = (html.length / 1024).toFixed(0);
console.log(`Wrote ${path.relative(root, path.join(outDir, "index.html"))} (${kb} KB)${app ? " with manifest, service worker and icons" : ""}`);

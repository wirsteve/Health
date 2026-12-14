#!/usr/bin/env node
/**
 * Render src/pocket/app-icon.svg to the PNG sizes the installed app needs
 * (src/pocket/icons). Run by hand after changing the icon; the PNGs are committed.
 * Usage: node scripts/make-app-icons.mjs
 */
import { chromium } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const svg = await readFile(path.join(root, "src/pocket/app-icon.svg"), "utf8");
const browser = await chromium.launch();
for (const size of [180, 192, 512]) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(`<html><body style="margin:0">${svg.replace("<svg ", `<svg width="${size}" height="${size}" `)}</body></html>`);
  await page.screenshot({ path: path.join(root, `src/pocket/icons/icon-${size}.png`), omitBackground: false });
  await page.close();
}
await browser.close();
console.log("Wrote src/pocket/icons/icon-{180,192,512}.png");

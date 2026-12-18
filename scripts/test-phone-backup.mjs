/** Run after pnpm app:build. All requests are intercepted and storage is synthetic. */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const html = await readFile(new URL("../dist/app/index.html", import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  const page = await browser.newPage({ serviceWorkers: "block" });
  await page.route("**/*", (route) => route.request().url().endsWith("/index.html")
    ? route.fulfill({ contentType: "text/html", body: html })
    : route.abort());
  await page.addInitScript(() => {
    const setup = { days: [1, 2, 3, 4, 6], restDay: 0, typicalMinutes: 20, busyDayMinutes: 10, startLevel: 1 };
    localStorage.setItem("pocket-trainer-v1", JSON.stringify({ v: 1, setup, safety: null, weeks: {}, logs: {}, checkins: {} }));
    navigator.canShare = () => true;
    navigator.share = async () => { throw new DOMException("Cancelled", "AbortError"); };
  });
  await page.goto("http://localhost/index.html#you");
  const backup = page.getByRole("button", { name: "Download a backup" });
  const savedDate = () => page.evaluate(() => JSON.parse(localStorage.getItem("pocket-trainer-v1")).backedUpAt);

  await backup.click();
  await page.getByText(/Backup cancelled/).waitFor();
  assert.ok(!await savedDate());

  await page.evaluate(() => { navigator.canShare = () => false; });
  await backup.click();
  assert.ok(!await savedDate());
  await page.getByRole("button", { name: "I saved the file" }).click();
  assert.ok(await savedDate());

  await page.reload();
  assert.ok(!await savedDate());
  await page.evaluate(() => { navigator.share = async () => {}; });
  await backup.click();
  assert.ok(await savedDate());
  console.log("Phone backup cancellation, download confirmation and sharing passed.");
} finally {
  await browser.close();
}

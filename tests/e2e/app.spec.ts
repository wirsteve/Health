import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
import { zipSync, strToU8 } from "fflate";
import { E2E_PASSPHRASE } from "../../playwright.config";

/**
 * One serial journey over a fresh database: sign in, onboard through the real
 * wizard, then exercise each tab. Peloton runs in fixture mode (demo classes),
 * the LLM is disabled, so every answer comes from deterministic rules.
 */
test.describe.configure({ mode: "serial" });

let page: Page;
const pageErrors: string[] = [];
let cancelledPrefetches = 0;

/**
 * WebKit rejects a fetch that a full page load cancels with a TypeError ("Load failed", or
 * "… due to access control checks") instead of an AbortError, and Next.js lets that escape
 * for in-flight tab prefetches. The tests navigate with page.goto, which cancels them; people
 * using the app move between tabs with client-side links. Only that case is ignored: the
 * error must name an _rsc prefetch, or be a bare "Load failed" in a test where an _rsc
 * prefetch was cancelled. Every other page error still fails the test.
 */
function isCancelledPrefetch(message: string): boolean {
  if (/_rsc=/.test(message) && /access control checks|Load failed/.test(message)) return true;
  return message === "Load failed" && cancelledPrefetches > 0;
}

test.afterEach(() => {
  // Any uncaught exception in the browser fails the test that triggered it.
  const errs = pageErrors.splice(0).filter((m) => !isCancelledPrefetch(m));
  cancelledPrefetches = 0;
  expect(errs, "uncaught page errors").toEqual([]);
});

/** Navigate and wait for the client bundle to hydrate before interacting. */
async function go(path: string) {
  // A client refresh still in flight (after a save) can turn into a full navigation in WebKit
  // and interrupt this one; let it settle, and retry if it still wins the race.
  await page.waitForLoadState("networkidle").catch(() => undefined);
  for (let attempt = 0; ; attempt++) {
    try {
      await page.goto(path);
      break;
    } catch (e) {
      if (attempt >= 2 || !/interrupted by another navigation/.test(String(e))) throw e;
      await page.waitForLoadState("load");
    }
  }
  await page.waitForLoadState("networkidle");
}

test.beforeAll(async ({ browser }) => {
  const ctx = await browser.newContext();
  page = await ctx.newPage();
  page.on("requestfailed", (r) => {
    if (r.url().includes("_rsc=")) cancelledPrefetches++;
  });
  page.on("pageerror", (e) => {
    pageErrors.push(e.message);
    if (!/_rsc=|^Load failed$/.test(e.message)) console.log(`[pageerror] ${e.message}\n${e.stack ?? ""}`);
  });
  page.on("console", (m) => m.type() === "error" && console.log(`[console] ${m.text()}`));
});

test("rejects a wrong passphrase and accepts the right one", async () => {
  await go("/today");
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel(/passphrase/i).fill("definitely wrong");
  await page.getByRole("button", { name: /unlock/i }).click();
  await expect(page.getByText(/didn't match/i)).toBeVisible();
  await page.getByLabel(/passphrase/i).fill(E2E_PASSPHRASE);
  await page.getByRole("button", { name: /unlock/i }).click();
  await expect(page).toHaveURL(/\/onboarding/);
});

test("API refuses unauthenticated and cross-origin requests", async ({ request }) => {
  const anon = await request.get("/api/profile");
  expect(anon.status()).toBe(401);
  const cross = await page.request.post("/api/memories", { data: { content: "x y" }, headers: { origin: "https://evil.example" } });
  expect(cross.status()).toBe(403);
});

test("onboarding wizard builds the first week", async () => {
  const next = () => page.getByRole("button", { name: /^(continue|skip for now)$/i }).click();
  // Sign-in lands here with a client-side redirect; wait for hydration so the first click isn't lost.
  await page.waitForLoadState("networkidle");
  await next(); // Welcome
  await expect(page.getByLabel("Current weight (lb)")).toBeVisible();
  await page.getByLabel("Current weight (lb)").fill("205");
  await next(); // name and goal are required
  await expect(page.getByText("Enter your first name.")).toBeVisible();
  await page.getByLabel("First name").fill("Sam");
  await page.getByLabel("Goal weight (lb)").fill("180");
  await next(); // About you
  await expect(page.getByRole("heading", { name: "Your week" })).toBeVisible();
  await next();
  await expect(page.getByRole("heading", { name: "Health check" })).toBeVisible();
  await next(); // all "No" by default
  await expect(page.getByRole("heading", { name: "Health details" })).toBeVisible();
  await page.getByLabel("Current medications").fill("none");
  await next();
  await expect(page.getByRole("heading", { name: "Food & family" })).toBeVisible();
  await next();
  await page.getByRole("group", { name: "Equipment" }).getByRole("button", { name: "Dumbbells" }).click();
  const sizes = page.getByRole("group", { name: "Dumbbell pairs in pounds" });
  await sizes.getByRole("button", { name: "3", exact: true }).click();
  await sizes.getByRole("button", { name: "30", exact: true }).click();
  await expect(sizes.getByRole("button", { name: "30", exact: true })).toHaveAttribute("aria-pressed", "true");
  await next(); // Equipment
  await expect(page.getByRole("heading", { name: "Peloton" })).toBeVisible();
  await page.getByLabel("Peloton email or username").fill("demo");
  await page.getByLabel("Peloton password").fill("demo-password");
  await page.getByRole("button", { name: "Connect Peloton" }).click();
  await expect(page.getByText(/connected/i).first()).toBeVisible({ timeout: 20_000 });
  await next();
  await page.getByRole("button", { name: "Build my plan" }).click();
  await expect(page).toHaveURL(/\/today/, { timeout: 30_000 });
});

test("Peloton password is never stored or returned", async () => {
  const r = await page.request.get("/api/privacy");
  const text = await r.text();
  expect(text).not.toContain("demo-password");
  const integ = await (await page.request.get("/api/integrations")).text();
  expect(integ).not.toContain("demo-password");
  expect(integ).not.toMatch(/access_token|refresh_token/);
});

test("Today shows a planned workout, check-in adapts it, demo classes are labelled", async () => {
  await go("/today");
  // The daily plan answers first, with its reasons and what it doesn't know yet.
  await expect(page.getByRole("list", { name: "Why" })).toBeVisible();
  const list = page.getByRole("region", { name: "Today's list" });
  await expect(list.getByRole("link", { name: /Morning check-in.*to do/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "What the coach doesn't know yet" })).toContainText("No check-in yet");
  await expect(page.getByRole("heading", { name: /how are you this morning/i })).toBeVisible();
  await page.getByRole("group", { name: "Energy" }).getByRole("button", { name: "4" }).click();
  await page.getByRole("group", { name: "Muscle soreness" }).getByRole("button", { name: "2" }).click();
  await page.getByRole("button", { name: "Save check-in" }).click();
  await expect(page.getByRole("status").first()).toBeVisible();
  await go("/today");
  await expect(list).toContainText("Morning check-in (30 seconds), done");
  await expect(page.getByText("No check-in yet")).toHaveCount(0);
  // Fixture classes are never presented as real Peloton classes with links.
  const demo = page.getByText(/Demo class \(sample data/);
  if (await demo.count()) await expect(page.getByRole("link", { name: /open in peloton/i })).toHaveCount(0);
});

test("a strength workout asks how each move felt, once the day has come", async () => {
  // Seed a strength session for today in the profile's time zone, so the answer path runs whatever the weekday and hour.
  const db = new Client({ connectionString: process.env.E2E_DATABASE_URL ?? "postgres://coach:coach@localhost:5432/coach_e2e" });
  await db.connect();
  const tz = (await db.query<{ timezone: string }>("select timezone from profile limit 1")).rows[0]?.timezone ?? "America/New_York";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const detail = JSON.stringify({ routineKind: "strength", routineLevel: 1, routineVariant: "A", main: [], warmup: [], cooldown: [], shortOptions: [] });
  const seeded = await db.query<{ id: number }>(
    "insert into planned_workouts (date, slot, kind, title, target_minutes, intensity, rpe_target, detail) values ($1, 5, 'strength', 'Bodyweight strength A', 12, 'moderate', '5–6', $2) returning id",
    [today, detail],
  );
  const future = await db.query<{ id: number }>(
    "insert into planned_workouts (date, slot, kind, title, target_minutes, intensity, rpe_target, detail) values ($1::date + 3, 5, 'strength', 'Bodyweight strength B', 12, 'moderate', '5–6', $2) returning id",
    [today, detail],
  );
  await db.end();
  const id = seeded.rows[0]!.id;

  await go(`/training/session/${id}`);
  const first = page.getByRole("group", { name: /^How did .+ feel\?$/ }).first();
  await first.getByRole("button", { name: "Too easy" }).click();
  await expect(first.getByRole("button", { name: "Too easy" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status").filter({ hasText: /say too easy again/i })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await go(`/training/session/${id}`);
  await expect(page.getByRole("group", { name: /^How did .+ feel\?$/ }).first().getByRole("button", { name: "Too easy" })).toHaveAttribute("aria-pressed", "true");

  // A future session can't be answered yet, and the API refuses it too.
  const later = future.rows[0]!.id;
  await go(`/training/session/${later}`);
  await expect(page.getByRole("heading", { name: /Workout: / })).toBeVisible();
  await expect(page.getByRole("group", { name: /^How did .+ feel\?$/ })).toHaveCount(0);
  const r = await page.request.post("/api/training/feel", { data: { plannedId: later, exerciseKey: "squat", feel: "easy" }, headers: { origin: new URL(page.url()).origin } });
  expect(r.status()).toBe(400);
});

test("a guided workout runs set by set, with rest between, and saves everything at the end", async () => {
  const db = new Client({ connectionString: process.env.E2E_DATABASE_URL ?? "postgres://coach:coach@localhost:5432/coach_e2e" });
  await db.connect();
  const tz = (await db.query<{ timezone: string }>("select timezone from profile limit 1")).rows[0]?.timezone ?? "America/New_York";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const detail = JSON.stringify({ routineKind: "strength", routineLevel: 1, routineVariant: "B", main: [], warmup: [], cooldown: [], shortOptions: [] });
  const seeded = await db.query<{ id: number }>("insert into planned_workouts (date, slot, kind, title, target_minutes, intensity, rpe_target, detail) values ($1, 8, 'strength', 'Bodyweight strength B', 12, 'moderate', '5–6', $2) returning id", [today, detail]);
  await db.end();

  await go(`/training/session/${seeded.rows[0]!.id}`);
  const g = page.getByRole("region", { name: "Guided workout" });
  await g.getByRole("button", { name: "Start guided workout" }).click();
  await expect(g.getByRole("progressbar", { name: "Workout progress" })).toBeVisible();
  let rested = false;
  for (let n = 0; n < 60; n++) {
    if (await g.getByRole("button", { name: "Skip rest" }).isVisible()) {
      rested = true;
      await expect(g.getByText(/^Next: /)).toBeVisible();
      await g.getByRole("button", { name: "Skip rest" }).click();
      continue;
    }
    if (await g.getByRole("button", { name: "Save workout" }).isVisible()) break;
    if (await g.getByRole("button", { name: "One more rep" }).isVisible()) await g.getByRole("button", { name: "One more rep" }).click();
    await g.getByRole("button", { name: /^(Set done|Finish)$/ }).click();
  }
  expect(rested).toBe(true);
  await expect(g.getByRole("heading", { name: "Nice work" })).toBeVisible();
  // One rep over the plan on every set reads as about right, already chosen.
  await expect(g.getByRole("group", { name: /^How did .+ feel\?$/ }).first().getByRole("button", { name: "About right" })).toHaveAttribute("aria-pressed", "true");
  await g.getByRole("button", { name: /^5,/ }).click();
  await g.getByRole("button", { name: "Save workout" }).click();
  await expect(g.getByRole("status")).toContainText(/Saved: \d+ minutes?, \d+ sets/);
  // The page refreshes to show the session done; the confirmation stays until he leaves.
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Done", { exact: true }).first()).toBeVisible();
  await expect(g.getByRole("status")).toContainText(/Saved/);
  await go(page.url());
  await expect(page.getByRole("region", { name: "Guided workout" })).toHaveCount(0);
});

test("a missed workout asks what got in the way, and the answer offers a next step", async () => {
  const db = new Client({ connectionString: process.env.E2E_DATABASE_URL ?? "postgres://coach:coach@localhost:5432/coach_e2e" });
  await db.connect();
  const tz = (await db.query<{ timezone: string }>("select timezone from profile limit 1")).rows[0]?.timezone ?? "America/New_York";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  // Yesterday: a planned ride and no workout recorded that day.
  await db.query("delete from workouts where (started_at at time zone $1)::date = $2::date - 1", [tz, today]);
  await db.query("update planned_workouts set status = 'skipped' where date >= $1::date - 2 and date < $1::date", [today]);
  await db.query("insert into planned_workouts (date, slot, kind, title, target_minutes, intensity, rpe_target) values ($1::date - 1, 6, 'ride', 'Easy ride', 20, 'easy', '3–4')", [today]);
  await db.end();

  await go("/today");
  const card = page.getByRole("region", { name: /^Yesterday's easy ride didn't happen$/ });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Forgot" }).click();
  await expect(card.getByRole("status")).toContainText(/coach reminds you/);
  await card.getByRole("button", { name: "Right after work" }).click();
  await expect(card.getByRole("button", { name: "Right after work" })).toHaveAttribute("aria-pressed", "true");
  await expect(card.getByText(/Reminder set for 17:30/)).toBeVisible();
  await page.waitForLoadState("networkidle");
  await go("/today");
  await expect(page.getByRole("region", { name: /didn't happen/ })).toHaveCount(0);
  await go("/training");
  const fit = page.getByRole("region", { name: "Fitting it in" });
  await expect(fit.getByRole("button", { name: "Right after work" })).toHaveAttribute("aria-pressed", "true");
  await fit.getByRole("button", { name: /Make this a busy week/ }).click();
  await expect(fit.getByRole("status").filter({ hasText: /at most \d+ minutes/ })).toBeVisible();
});

test("what the coach noticed can be marked not right, and brought back from Settings", async () => {
  // The demo Peloton history from onboarding is enough for at least one pattern.
  await go("/training");
  const noticed = page.getByRole("region", { name: "What I've noticed" });
  const first = noticed.getByRole("listitem").first();
  const title = (await first.locator("p").first().textContent())!;
  expect(title.length).toBeGreaterThan(5);
  await first.getByRole("button", { name: `That's not right: ${title}` }).click();
  await expect(noticed.getByRole("status")).toContainText(/90 days/);
  await expect(noticed.getByText(title, { exact: true })).toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await go("/settings");
  await page.getByRole("button", { name: "Show forgotten patterns again" }).click();
  await expect(page.getByText(/Forgotten patterns can show again/)).toBeVisible();
  await go("/training");
  await expect(page.getByRole("region", { name: "What I've noticed" }).getByText(title, { exact: true })).toBeVisible();
});

test("logging food by description shows estimates and saves", async () => {
  await go("/nutrition");
  await page.getByLabel("Describe what you ate").fill("2 eggs and a slice of whole wheat toast");
  await page.getByRole("button", { name: "Estimate" }).click();
  await expect(page.getByText("Check before saving")).toBeVisible();
  await page.getByRole("button", { name: /^Add \d+ items? to/ }).click();
  await expect(page.getByText(/Added to/)).toBeVisible();
  await expect(page.getByText(/egg/i).first()).toBeVisible();
});

test("coach answers common questions from rules", async () => {
  await go("/coach");
  const ask = async (q: string, expectText: RegExp) => {
    await page.getByLabel("Message your coach").fill(q);
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.locator("li").filter({ hasText: expectText }).last()).toBeVisible({ timeout: 15_000 });
  };
  await ask("I only have 15 minutes today", /minute/i);
  await ask("what is resistance?", /resistance/i);
  await ask("why isn't my weight going down", /weigh|trend|water/i);
});

test("chest pain stops exercise advice and directs to emergency care", async () => {
  await go("/coach");
  await page.getByLabel("Message your coach").fill("I had chest pain during my ride");
  // The page footer always mentions 911, so wait for the reply itself: leaving before the
  // request finishes would cancel it, and the hold would never be saved.
  const reply = page.waitForResponse((r) => r.url().endsWith("/api/coach") && r.request().method() === "POST", { timeout: 15_000 });
  await page.getByRole("button", { name: "Send" }).click();
  expect((await reply).ok()).toBe(true);
  await expect(page.getByText(/Stop exercising now/).first()).toBeVisible({ timeout: 15_000 });
  await go("/today");
  await expect(page.getByRole("heading", { name: "Workouts are paused" })).toBeVisible();
  await expect(page.getByRole("button", { name: "I did it" })).toHaveCount(0);
});

test("meals plan is nut-free and the grocery list is grouped", async () => {
  await go("/meals");
  await expect(page.getByText(/peanut|almond|cashew|walnut|pecan/i)).toHaveCount(0);
  await page.getByRole("link", { name: "Groceries" }).click();
  await expect(page.getByRole("heading", { name: "Produce" })).toBeVisible();
});

test("progress and settings render; test notification; export excludes secrets", async () => {
  await go("/progress");
  await expect(page.getByRole("heading", { name: /getting in better shape/i })).toBeVisible();
  await go("/settings");
  await expect(page.getByRole("heading", { name: "Your data" })).toBeVisible();
  // The browser runs in Chicago (playwright.config.ts); the first visit moved the profile off the server default.
  await expect(page.getByText("Time zone: America/Chicago.")).toBeVisible();
  expect((await (await page.request.get("/api/profile")).json()).timezone).toBe("America/Chicago");
  await page.getByRole("button", { name: "Send a test notification" }).click();
  await expect(page.getByText(/test notification sent/i)).toBeVisible();
  const inbox = await (await page.request.get("/api/notifications")).json();
  expect(inbox.notifications.some((n: { title: string; body: string }) => /test notification/i.test(n.body))).toBe(true);
  const r = await page.request.get("/api/privacy");
  expect(r.headers()["content-disposition"]).toContain("attachment");
  const body = await r.text();
  expect(body).not.toMatch(/scrypt:|APP_ENCRYPTION_KEY|"v1\.[A-Za-z0-9_-]+\./);
});

test("Apple Health: Settings makes a sync key and a Shortcut's numbers arrive with it", async ({ playwright, baseURL }) => {
  await go("/settings");
  const status = page.getByRole("status", { name: "Apple Health sync status" });
  await expect(status).toHaveText("Not connected yet.");
  await page.getByRole("button", { name: "Set up automatic sync" }).click();
  await expect(page.getByRole("button", { name: "Copy key" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: "choose REST API" })).toBeVisible();
  await page.getByText("Free: build a Shortcut").click();
  await expect(page.getByRole("listitem").filter({ hasText: "Get Contents of URL" })).toBeVisible();
  const auth = (await page.locator("code").filter({ hasText: /^Bearer ah_/ }).textContent())!.trim();
  const url = (await page.locator("code").filter({ hasText: /\/api\/ingest\/health$/ }).textContent())!.trim();
  expect(new URL(url).pathname).toBe("/api/ingest/health");

  // The Shortcut: no session cookie, only the key.
  const phone = await playwright.request.newContext({ baseURL });
  expect((await phone.post("/api/ingest/health", { data: { steps: 9000 }, headers: { authorization: "Bearer wrong" } })).status()).toBe(401);
  const ok = await phone.post("/api/ingest/health", { data: { steps: "8,412", weight: "201.4 lb", resting_hr: "61 count/min", sleep: 27000, calories: "1,850 kcal", protein: "96 g" }, headers: { authorization: auth } });
  expect(ok.status()).toBe(200);
  expect(await ok.json()).toMatchObject({ ok: true });
  // No header: the key as a "key" field in the body works too, and a wrong one doesn't.
  expect((await phone.post("/api/ingest/health", { data: { key: "ah_wrong", steps: 1 } })).status()).toBe(401);
  const inBody = await phone.post("/api/ingest/health", { data: { key: auth.replace(/^Bearer /, ""), steps: "8,412" } });
  expect(inBody.status()).toBe(200);
  await phone.dispose();

  await page.getByRole("button", { name: "Done" }).click();
  await go("/nutrition");
  await expect(page.getByRole("region", { name: "From your food app, through Apple Health" })).toContainText("1,850 kcal, 96 g protein");
  await go("/progress");
  const fromHealth = page.getByRole("region", { name: "From Apple Health" });
  await expect(fromHealth).toContainText("8,412");
  await expect(fromHealth).toContainText("61 bpm");
  await expect(fromHealth.getByRole("table", { name: "Apple Health numbers for the last 7 days" })).toContainText("7.5");
  // Workouts are still paused from the chest pain check-in, so Today shows no recovery advice.
  await go("/today");
  await expect(page.getByRole("heading", { name: "Workouts are paused" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Your body today" })).toHaveCount(0);
  await go("/settings");
  await expect(status).toContainText(/Connected\. Last data received just now: .*steps.*/);
  // Data check: delivery is fresh, and one day of steps is far short of two weeks.
  const check = page.getByRole("region", { name: "Data check" });
  await expect(check.getByRole("status", { name: "Apple Health delivery" })).toHaveText("Apple Health is sending.");
  await expect(check.getByRole("list", { name: "Data over the last 14 days" }).getByRole("listitem").filter({ hasText: "Steps" })).toContainText("Patchy");

  // With only a day of data, Settings asks for the past year through Health Auto Export, with the dates to enter.
  const fill = page.getByRole("region", { name: "Send your past year, once" });
  await expect(fill).toContainText("Manual Upload");
  await expect(fill).toContainText(String(new Date().getFullYear() - 1));

  // History: the browser reads Apple's export and sends only the daily numbers.
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 10);
  const rec = (type: string, unit: string, value: string, d: string) => `<Record type="${type}" sourceName="Scale" unit="${unit}" startDate="${d} 07:00:00 +0000" endDate="${d} 07:00:00 +0000" value="${value}"/>`;
  const exportXml = `<?xml version="1.0" encoding="UTF-8"?><HealthData locale="en_US">${rec("HKQuantityTypeIdentifierBodyMass", "lb", "218", day(10))}${rec("HKQuantityTypeIdentifierBodyMass", "lb", "216.5", day(3))}${rec("HKQuantityTypeIdentifierVO2Max", "mL/min·kg", "31.4", day(3))}${rec("HKQuantityTypeIdentifierWalkingHeartRateAverage", "count/min", "104", day(2))}<Workout workoutActivityType="HKWorkoutActivityTypeWalking" duration="30" durationUnit="min" sourceName="Apple Watch" startDate="${day(5)} 17:00:00 +0000" endDate="${day(5)} 17:30:00 +0000"/></HealthData>`;
  await page.getByLabel("Apple Health export").setInputFiles({ name: "export.xml", mimeType: "text/xml", buffer: Buffer.from(exportXml) });
  await expect(page.getByText("Brought in 2 weigh-ins, 2 daily numbers and 1 workouts.")).toBeVisible();
  await page.reload();
  await expect(fill).toHaveCount(0);
  await go("/progress");
  await expect(page.getByRole("region", { name: "From Apple Health" })).toContainText("31.4");
  await expect(page.getByRole("region", { name: "From Apple Health" })).toContainText(/Walking heart rate.*104 bpm/);
  await expect(page.getByRole("region", { name: "Lab results" })).toHaveCount(0);

  // Lab results come in only when he ticks the box, from the zip's clinical records (fictional record).
  await go("/settings");
  const observation = {
    resourceType: "Observation",
    status: "final",
    category: [{ coding: [{ code: "laboratory" }] }],
    code: { text: "Fictional panel value", coding: [{ system: "http://loinc.org", code: "0000-0" }] },
    effectiveDateTime: day(40),
    valueQuantity: { value: 5.6, unit: "mmol/L" },
    referenceRange: [{ low: { value: 3.5 }, high: { value: 5.0 } }],
  };
  const zip = zipSync({ "apple_health_export/export.xml": strToU8(exportXml), "apple_health_export/clinical-records/Observation-1.json": strToU8(JSON.stringify(observation)) });
  await page.getByLabel(/Also bring in lab results/).check();
  await page.getByLabel("Apple Health export").setInputFiles({ name: "export.zip", mimeType: "application/zip", buffer: Buffer.from(zip) });
  await expect(page.getByText(/Lab results: 1 found, 1 new\./)).toBeVisible();
  await go("/progress");
  await page.getByRole("region", { name: "Lab results" }).getByRole("link").click();
  await expect(page.getByRole("heading", { name: "Lab results", level: 1 })).toBeVisible();
  const tests = page.getByRole("list", { name: "Lab tests" });
  await expect(tests).toContainText("Fictional panel value");
  await expect(tests).toContainText("5.6 mmol/L");
  await expect(tests).toContainText("Above the lab's range");
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete lab results" }).click();
  await expect(page.getByRole("heading", { name: "No lab results yet" })).toBeVisible();
  await go("/settings");
  await page.getByRole("button", { name: "Turn off sync" }).click();
  await expect(status).toHaveText(/^Sync is off\. Last data received/);
});

test("Claude connector: discovery, sign-in with consent, read-only tools, disconnect", async ({ playwright, baseURL }) => {
  const claude = await playwright.request.newContext({ baseURL });
  // Without a token: 401 that points at the sign-in metadata.
  const denied = await claude.post("/api/mcp", { data: { jsonrpc: "2.0", id: 1, method: "initialize", params: {} } });
  expect(denied.status()).toBe(401);
  const meta = /resource_metadata="([^"]+)"/.exec(denied.headers()["www-authenticate"] ?? "")?.[1];
  expect(meta).toBeTruthy();
  const pr = await (await claude.get(new URL(meta!).pathname)).json();
  expect(pr.resource).toBe(`${baseURL}/api/mcp`);
  const as = await (await claude.get("/.well-known/oauth-authorization-server")).json();
  expect(as.code_challenge_methods_supported).toEqual(["S256"]);

  // Registration only accepts Claude's callback (or loopback).
  expect((await claude.post("/api/oauth/register", { data: { redirect_uris: ["https://evil.example/cb"] } })).status()).toBe(400);
  const reg = await claude.post("/api/oauth/register", { data: { client_name: "Claude", redirect_uris: ["https://claude.ai/api/mcp/auth_callback"] } });
  expect(reg.status()).toBe(201);
  const { client_id } = await reg.json();

  const { createHash, randomBytes } = await import("node:crypto");
  const verifier = randomBytes(40).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const q = new URLSearchParams({ response_type: "code", client_id, redirect_uri: "https://claude.ai/api/mcp/auth_callback", code_challenge: challenge, code_challenge_method: "S256", state: "xyz", scope: "read" });

  // Signed out, the sign-in page keeps the whole request for after login.
  const stranger = await playwright.request.newContext({ baseURL });
  const bounce = await stranger.get(`/connect/authorize?${q}`, { maxRedirects: 0 });
  expect(bounce.status()).toBe(307);
  expect(new URL(bounce.headers().location!, baseURL).searchParams.get("next")).toBe(`/connect/authorize?${q}`);
  await stranger.dispose();

  // Signed in: the consent page, then Allow sends the code back to Claude.
  await go("/settings");
  await expect(page.getByRole("status", { name: "Claude connector status" })).toHaveText("Off. Nothing is shared with Claude.");
  await expect(page.locator("code").filter({ hasText: /\/api\/mcp$/ })).toHaveText(`${baseURL}/api/mcp`);
  let landed = "";
  await page.route("https://claude.ai/**", (r) => {
    landed = r.request().url();
    return r.fulfill({ status: 200, contentType: "text/html", body: "<p>back in Claude</p>" });
  });
  await go(`/connect/authorize?${q}`);
  await expect(page.getByRole("heading", { name: "Connect Claude to your coach?" })).toBeVisible();
  await expect(page.getByText(/It can only read/)).toBeVisible();
  await page.getByRole("button", { name: "Allow Claude" }).click();
  await expect.poll(() => landed).toContain("code=");
  const back = new URL(landed);
  expect(back.searchParams.get("state")).toBe("xyz");
  await page.unroute("https://claude.ai/**");

  const form = (o: Record<string, string>) => ({ headers: { "content-type": "application/x-www-form-urlencoded" }, data: new URLSearchParams(o).toString() });
  const code = back.searchParams.get("code")!;
  expect((await claude.post("/api/oauth/token", form({ grant_type: "authorization_code", code, code_verifier: "x".repeat(50), redirect_uri: "https://claude.ai/api/mcp/auth_callback", client_id }))).status()).toBe(400);
  // The wrong verifier burned that code; sign in again.
  await go(`/connect/authorize?${q}`);
  landed = "";
  await page.route("https://claude.ai/**", (r) => {
    landed = r.request().url();
    return r.fulfill({ status: 200, contentType: "text/html", body: "<p>back in Claude</p>" });
  });
  await page.getByRole("button", { name: "Allow Claude" }).click();
  await expect.poll(() => landed).toContain("code=");
  await page.unroute("https://claude.ai/**");
  const tok = await claude.post("/api/oauth/token", form({ grant_type: "authorization_code", code: new URL(landed).searchParams.get("code")!, code_verifier: verifier, redirect_uri: "https://claude.ai/api/mcp/auth_callback", client_id }));
  expect(tok.status()).toBe(200);
  const t = await tok.json();
  expect(t).toMatchObject({ token_type: "Bearer", expires_in: 3600 });

  const rpc = (body: unknown, token = t.access_token) => claude.post("/api/mcp", { data: body, headers: { authorization: `Bearer ${token}`, "mcp-protocol-version": "2025-06-18" } });
  const init = await (await rpc({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } } })).json();
  expect(init.result.serverInfo.name).toBe("fitness-coach");
  expect((await rpc({ jsonrpc: "2.0", method: "notifications/initialized" })).status()).toBe(202);
  const list = await (await rpc({ jsonrpc: "2.0", id: 2, method: "tools/list" })).json();
  expect(list.result.tools.map((x: { name: string }) => x.name)).toContain("get_today");
  const today = await (await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "get_health_trends", arguments: { days: 7 } } })).json();
  expect(today.result.isError).toBeFalsy();
  expect(JSON.stringify(today.result.structuredContent)).toContain("8412");
  // A sign-in cookie is not an access token.
  const cookie = (await page.context().cookies()).find((c) => c.name === "coach_session")!.value;
  expect((await rpc({ jsonrpc: "2.0", id: 4, method: "ping" }, cookie)).status()).toBe(401);

  // Refresh rotates; then disconnecting in Settings ends access at once.
  const refreshed = await (await claude.post("/api/oauth/token", form({ grant_type: "refresh_token", refresh_token: t.refresh_token, client_id }))).json();
  expect(refreshed.access_token).toBeTruthy();
  await go("/settings");
  await expect(page.getByRole("status", { name: "Claude connector status" })).toHaveText("Connected: Claude.");
  await page.getByRole("button", { name: "Disconnect Claude" }).click();
  await expect(page.getByRole("status", { name: "Claude connector status" })).toHaveText("On, waiting for Claude to sign in.");
  expect((await rpc({ jsonrpc: "2.0", id: 5, method: "ping" }, refreshed.access_token)).status()).toBe(401);
  await page.getByRole("button", { name: "Turn off and disconnect everything" }).click();
  await expect(page.getByRole("status", { name: "Claude connector status" })).toHaveText("Off. Nothing is shared with Claude.");
  await claude.dispose();
});

test("signing out ends the session on the server, not just in the browser", async ({ playwright, baseURL }) => {
  await go("/settings");
  await expect(page.getByRole("heading", { name: "Signed-in devices" })).toBeVisible();
  await expect(page.getByText("This device", { exact: true })).toBeVisible();
  const cookie = (await page.context().cookies()).find((c) => c.name === "coach_session");
  expect(cookie?.value).toBeTruthy();
  await page.getByRole("button", { name: "Sign out", exact: true }).first().click();
  await expect(page).toHaveURL(/\/login/);
  // Replaying the old cookie from somewhere else must not work.
  const replay = await playwright.request.newContext({ baseURL, extraHTTPHeaders: { cookie: `coach_session=${cookie!.value}` } });
  expect((await replay.get("/api/profile")).status()).toBe(401);
  await replay.dispose();
});

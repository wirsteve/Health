import { test, expect, type Page } from "@playwright/test";
import { Client } from "pg";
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
  await page.goto(path);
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
  await expect(page.getByRole("heading", { name: /how are you this morning/i })).toBeVisible();
  await page.getByRole("group", { name: "Energy" }).getByRole("button", { name: "4" }).click();
  await page.getByRole("group", { name: "Muscle soreness" }).getByRole("button", { name: "2" }).click();
  await page.getByRole("button", { name: "Save check-in" }).click();
  await expect(page.getByRole("status").first()).toBeVisible();
  // Fixture classes are never presented as real Peloton classes with links.
  const demo = page.getByText(/Demo class \(sample data/);
  if (await demo.count()) await expect(page.getByRole("link", { name: /open in peloton/i })).toHaveCount(0);
});

test("a strength workout asks how each move felt, once the day has come", async () => {
  // Seed a strength session for today (the server's time zone), so the answer path runs whatever the weekday.
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(new Date());
  const db = new Client({ connectionString: process.env.E2E_DATABASE_URL ?? "postgres://coach:coach@localhost:5432/coach_e2e" });
  await db.connect();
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
  await phone.dispose();

  await page.getByRole("button", { name: "Done" }).click();
  await go("/nutrition");
  await expect(page.getByRole("region", { name: "From your food app, through Apple Health" })).toContainText("1,850 kcal, 96 g protein");
  await go("/settings");
  await expect(status).toContainText(/Connected\. Last data received just now: .*steps.*/);
  await page.getByRole("button", { name: "Turn off sync" }).click();
  await expect(status).toHaveText(/^Sync is off\. Last data received/);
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

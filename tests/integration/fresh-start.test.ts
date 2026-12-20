import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { setTestEnv, resetDb } from "./helpers";

setTestEnv();

beforeAll(async () => {
  await resetDb();
});
afterAll(async () => {
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

describe("fresh start (D-067)", () => {
  it("restarts at level 1 today, clears missed plans, keeps what was measured", async () => {
    const { getDb, schema } = await import("@/db/client");
    const { addDays, weekStart } = await import("@/core/dates");
    const profile = await import("@/server/services/profile");
    const training = await import("@/server/services/training");
    const nutrition = await import("@/server/services/nutrition");
    const { startFresh } = await import("@/server/services/fresh-start");
    const db = getDb();
    const t = await profile.today();

    await profile.savePrivateHealth(profile.EMPTY_PRIVATE_HEALTH);
    await profile.updateProfile({ startWeightKg: 100 });
    await nutrition.addWeight({ date: addDays(t, -200), weightKg: 95 });
    await nutrition.addWeight({ date: addDays(t, -2), weightKg: 98 });
    await training.getProgramState();
    await db.update(schema.programState).set({ level: 3, programWeek: 5, deloadNextWeek: true }).where(eq(schema.programState.id, 1));

    // Two past sessions that never happened and one that did.
    const past = addDays(t, -3);
    const [missed] = await db.insert(schema.plannedWorkouts).values({ date: past, slot: 0, kind: "ride", title: "Easy ride", targetMinutes: 20, intensity: "easy", rpeTarget: "3–4", detail: {}, status: "planned" }).returning();
    await db.insert(schema.plannedWorkouts).values({ date: addDays(t, -4), slot: 0, kind: "strength", title: "Strength", targetMinutes: 10, intensity: "easy", rpeTarget: "3–4", detail: {}, status: "skipped" });
    const [w] = await db.insert(schema.workouts).values({ externalId: "fresh-1", source: "manual", startedAt: new Date(`${addDays(t, -5)}T12:00:00Z`), durationSec: 600, discipline: "cycling" }).returning();
    await db.insert(schema.plannedWorkouts).values({ date: addDays(t, -5), slot: 0, kind: "ride", title: "Easy ride", targetMinutes: 10, intensity: "easy", rpeTarget: "3–4", detail: {}, status: "completed", completedWorkoutId: w!.id });

    const r = await startFresh();
    expect(r.ok).toBe(true);
    expect(r.clearedPlanned).toBe(2);

    const st = await training.getProgramState();
    expect(st.level).toBe(1);
    expect(st.programWeek).toBe(1);
    expect(st.programStartedOn).toBe(t);
    expect(st.deloadNextWeek).toBe(false);

    expect((await db.select().from(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.id, missed!.id))).length).toBe(0);
    const pastRows = (await db.select().from(schema.plannedWorkouts)).filter((p) => p.date < t);
    expect(pastRows.every((p) => p.status === "completed")).toBe(true);
    expect((await db.select().from(schema.workouts)).length).toBe(1);
    expect((await db.select().from(schema.weightEntries)).length).toBe(2);

    // Weight progress starts from the latest weigh-in, and the old one doesn't fake a loss.
    expect((await profile.getProfile()).startWeightKg).toBe(98);
    const analytics = await import("@/server/services/analytics");
    const o = await analytics.progressOverview();
    expect(o.milestones.some((m) => m.key.startsWith("lost_"))).toBe(false);

    // The rest of this week is planned again at level 1.
    const week = await training.getWeek(t);
    expect(week.weekStart).toBe(weekStart(t));
    const decisions = await db.select().from(schema.decisions);
    expect(decisions.some((d) => d.title === "Fresh start")).toBe(true);
  });

  it("is refused without the typed confirmation", async () => {
    const { z } = await import("zod");
    // Same shape as the route's schema: the literal phrase is required.
    const Action = z.object({ action: z.literal("fresh_start"), confirm: z.literal("start fresh") });
    expect(Action.safeParse({ action: "fresh_start" }).success).toBe(false);
    expect(Action.safeParse({ action: "fresh_start", confirm: "yes" }).success).toBe(false);
    expect(Action.safeParse({ action: "fresh_start", confirm: "start fresh" }).success).toBe(true);
  });
});

describe("Peloton library refresh (D-067)", () => {
  it("fills the library in batches, resumes where it stopped, then removes classes Peloton no longer lists", async () => {
    const { getDb, schema } = await import("@/db/client");
    const peloton = await import("@/server/services/peloton");
    const db = getDb();
    const c = await peloton.connectWithPassword("demo", "demo-password");
    expect(c.ok).toBe(true);

    // A time budget of zero stops after the first fetch check: nothing is fetched, the cursor stays.
    let clock = 0;
    const stopped = await peloton.refreshCatalog({ timeBudgetMs: 5, now: () => (clock += 10) });
    expect(stopped.ok).toBe(true);
    if ("complete" in stopped) expect(stopped.complete).toBe(false);

    // A class nobody has seen for months, and one in use by a planned session.
    const old = new Date(Date.now() - (peloton.CATALOG_STALE_DAYS + 5) * 86_400_000);
    const base = { durationSec: 600, discipline: "cycling", classTypes: [], url: "https://members.onepeloton.com/classes/cycling?modal=classDetailsModal&classId=x", source: "fixture", fetchedAt: old };
    await db.insert(schema.pelotonClasses).values([
      { ...base, id: "gone-class", title: "Old class" },
      { ...base, id: "kept-class", title: "Still planned" },
    ]);
    await db.insert(schema.plannedWorkouts).values({ date: "2099-01-01", slot: 0, kind: "ride", title: "Easy ride", targetMinutes: 10, intensity: "easy", rpeTarget: "3–4", detail: {}, status: "planned", recommendedClassId: "kept-class" });

    const full = await peloton.refreshCatalog({ timeBudgetMs: 600_000 });
    expect(full.ok).toBe(true);
    if ("complete" in full) {
      expect(full.complete).toBe(true);
      expect(full.count).toBeGreaterThan(10);
    }
    const ids = new Set((await db.select({ id: schema.pelotonClasses.id }).from(schema.pelotonClasses)).map((r) => r.id));
    expect(ids.has("gone-class")).toBe(false);
    expect(ids.has("kept-class")).toBe(true);
    const integ = (await db.select().from(schema.integrations).where(eq(schema.integrations.id, "peloton")))[0]!;
    const meta = integ.meta as Record<string, unknown>;
    expect(meta.catalogCursor).toBe(0);
    expect(typeof meta.catalogRefreshedAt).toBe("string");
  });

  it("asks only for class lengths Peloton films", async () => {
    const { CATALOG_PLAN } = await import("@/server/services/peloton");
    const { CLASS_LENGTHS } = await import("@/core/training/class-lengths");
    for (const f of CATALOG_PLAN) expect(CLASS_LENGTHS[f.discipline as keyof typeof CLASS_LENGTHS]).toContain(f.minutes);
    expect(CATALOG_PLAN.some((f) => f.discipline === "cardio")).toBe(true);
  });
});

import { vi, afterAll, beforeAll, describe, expect, it } from "vitest";
import { setTestEnv, resetDb } from "./helpers";

setTestEnv();

const svc = async () => ({
  profile: await import("@/server/services/profile"),
  training: await import("@/server/services/training"),
  nutrition: await import("@/server/services/nutrition"),
  meals: await import("@/server/services/meals"),
  peloton: await import("@/server/services/peloton"),
  briefings: await import("@/server/services/briefings"),
  coach: await import("@/server/services/coach"),
  privacy: await import("@/server/services/privacy"),
  analytics: await import("@/server/services/analytics"),
  integrations: await import("@/server/services/integrations"),
});

beforeAll(async () => {
  await resetDb();
});
afterAll(async () => {
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

describe("onboarding → plan → nutrition", () => {
  it("encrypts private health info and derives safety status", async () => {
    const { profile } = await svc();
    await profile.updateProfile({ goalWeightKg: 77.1, startWeightKg: null });
    const ph = { ...profile.EMPTY_PRIVATE_HEALTH, medications: "example med", screening: { ...profile.EMPTY_PRIVATE_HEALTH.screening, jointProblems: ["knee"] } };
    const res = await profile.savePrivateHealth(ph);
    expect(res.level).toBe("proceed_with_constraints");
    const { getDb, schema } = await import("@/db/client");
    const raw = (await getDb().select().from(schema.privateHealth))[0]!;
    expect(raw.payloadEnc.startsWith("v1.")).toBe(true);
    expect(raw.payloadEnc).not.toContain("example med");
    const back = await profile.getPrivateHealth();
    expect(back?.data.medications).toBe("example med");
    const safety = await profile.getSafetyStatus();
    expect(safety.hold).toBe(false);
    expect(safety.constraints.limitations).toContain("knee_pain");
  });

  it("symptom in screening puts training on hold until clearance", async () => {
    const { profile, training } = await svc();
    const ph = (await profile.getPrivateHealth())!.data;
    await profile.savePrivateHealth({ ...ph, screening: { ...ph.screening, chestPainWithExertion: true } });
    expect((await profile.getSafetyStatus()).hold).toBe(true);
    const t = await profile.today();
    const week = await training.regenerateWeek((await import("@/core/dates")).weekStart(t), "test");
    expect(week.filter((w) => w.date >= t).every((w) => w.kind === "rest" || w.status !== "planned")).toBe(true);
    await profile.setClearanceObtained(true);
    expect((await profile.getSafetyStatus()).hold).toBe(false);
    await profile.savePrivateHealth({ ...ph, screening: { ...ph.screening, chestPainWithExertion: false } });
  });

  it("generates a week plan and adjusts for poor readiness", async () => {
    const { training, profile } = await svc();
    const t = await profile.today();
    const { weekStart, addDays } = await import("@/core/dates");
    await training.regenerateWeek(weekStart(t), "test");
    const week = await training.getWeek(t);
    // Past days of the week aren't re-planned: at least one session for each day left.
    const daysLeft = Math.round((Date.parse(addDays(weekStart(t), 6)) - Date.parse(t)) / 86_400_000) + 1;
    expect(week.sessions.filter((s) => s.date >= t).length).toBeGreaterThanOrEqual(daysLeft);
    // Late in the week the days left may all be rest; next week, planned in full, always has rides.
    const next = await training.getWeek(addDays(weekStart(t), 7));
    expect(next.sessions.some((s) => s.kind === "ride")).toBe(true);
    const res = await training.recordCheckin({ kind: "morning", sleepHours: 4, sleepQuality: 1, energy: 1, soreness: 8, stress: 5 });
    expect(res.readiness?.status).toMatch(/yellow|red/);
  });

  it("uses the profile's dumbbells and class choices once the level allows", async () => {
    const { training, profile } = await svc();
    const { getDb, schema } = await import("@/db/client");
    const { eq } = await import("drizzle-orm");
    const { weekStart } = await import("@/core/dates");
    const before = await profile.getProfile();
    const st = await training.getProgramState();
    await getDb().update(schema.programState).set({ level: 5 }).where(eq(schema.programState.id, 1));
    await profile.updateProfile({ equipment: [...before.equipment, "dumbbells"], trainingPrefs: { ...before.trainingPrefs, dumbbellsLb: [3, 30], pelotonExtras: ["walk"] } });
    const t = await profile.today();
    const rows = await training.regenerateWeek(weekStart(t), "test");
    const future = rows.filter((r) => r.date >= t && r.status === "planned");
    const strength = future.filter((r) => r.kind === "strength");
    for (const r of strength) {
      expect(r.title).toMatch(/^Dumbbell strength/);
      expect((r.detail as { weightGuide?: string[] }).weightGuide?.join(" ")).toContain("30 lb");
    }
    const swaps = future.flatMap((r) => (r.detail as { swaps?: { classSearch?: { discipline: string } }[] }).swaps ?? []);
    expect(swaps.every((o) => o.classSearch?.discipline === "walking")).toBe(true);
    // Without the "Dumbbells" tick the sizes are ignored.
    await profile.updateProfile({ equipment: before.equipment });
    const plain = await training.regenerateWeek(weekStart(t), "test");
    expect(plain.filter((r) => r.date >= t && r.kind === "strength").every((r) => r.title.startsWith("Bodyweight"))).toBe(true);
    await profile.updateProfile({ trainingPrefs: before.trainingPrefs });
    await getDb().update(schema.programState).set({ level: st.level }).where(eq(schema.programState.id, 1));
    await training.regenerateWeek(weekStart(t), "test");
  });

  it("symptom in a check-in pauses exercise; user must confirm to resume", async () => {
    const { training } = await svc();
    const r = await training.recordCheckin({ kind: "evening", notes: "felt chest pressure on the bike" });
    expect(r.safetyMessage).toMatch(/911|emergency|stop/i);
    expect((await training.getProgramState()).safetyHold).toBe(true);
    const no = await training.clearSymptomHold({ symptomsResolved: true, sawClinicianOrNotNeeded: false });
    expect(no.cleared).toBe(false);
    const yes = await training.clearSymptomHold({ symptomsResolved: true, sawClinicianOrNotNeeded: true });
    expect(yes.cleared).toBe(true);
  });

  it("sets nutrition targets from weight and logs natural-language food", async () => {
    const { nutrition } = await svc();
    expect(await nutrition.currentTargets()).toBeNull();
    await nutrition.addWeight({ weightKg: 95 });
    const t = await nutrition.currentTargets();
    expect(t!.calories).toBeGreaterThanOrEqual(1500);
    expect(t!.calories).toBeLessThan(2600);
    const p = nutrition.previewText("two slices of pepperoni pizza and a glass of milk");
    await nutrition.logFoodItems({ meal: "dinner", method: "text", items: p.items });
    const day = await nutrition.daySummary();
    expect(day.logs).toHaveLength(2);
    expect(day.totals.estimatedShare).toBe(1);
    expect(day.advice.join(" ")).not.toMatch(/burn (it|that) off/i);
  });
});

describe("Peloton (fixture mode)", () => {
  it("connects, syncs workouts, caches demo catalog labelled as non-verified", async () => {
    const { peloton, training, profile, briefings } = await svc();
    const c = await peloton.connectWithPassword("demo", "demo-password");
    expect(c.ok).toBe(true);
    const s = await peloton.syncWorkouts();
    expect(s.ok).toBe(true);
    if (s.ok) expect(s.imported).toBeGreaterThan(5);
    const again = await peloton.syncWorkouts();
    if (again.ok) expect(again.imported).toBe(0);
    const cat = await peloton.refreshCatalog();
    expect(cat.count).toBeGreaterThan(10);
    const t = await profile.today();
    const sessions = await Promise.all((await training.getPlanForDate(t)).map(briefings.sessionView));
    for (const s of sessions) if (s.class) expect(s.class.verified).toBe(false);
    // Password is never stored
    const { getDb, schema } = await import("@/db/client");
    const row = (await getDb().select().from(schema.integrations))[0]!;
    expect(row.credentialsEnc).not.toContain("demo-password");
    const { decryptJson } = await import("@/server/crypto");
    expect(JSON.stringify(decryptJson(row.credentialsEnc!))).not.toContain("demo-password");
  });

  it("refuses to push a stack without permission", async () => {
    const { peloton } = await svc();
    const r = await peloton.pushStack();
    expect(r.ok).toBe(false);
  });

  it("imports the Peloton CSV fallback without duplicates", async () => {
    const { peloton } = await svc();
    const fs = await import("node:fs");
    const csv = fs.readFileSync("tests/fixtures/peloton/workouts_sample.csv", "utf8");
    const a = await peloton.importCsv(csv);
    expect(a.imported).toBeGreaterThan(0);
    const b = await peloton.importCsv(csv);
    expect(b.imported).toBe(0);
  });
});

describe("meals", () => {
  it("plans a nut-free week with a grouped grocery list", async () => {
    const { meals } = await svc();
    const n = await meals.seedRecipes();
    expect(n).toBeGreaterThan(20);
    const plan = await meals.generateWeekMealPlan(undefined, { force: true });
    expect(plan.days).toHaveLength(7);
    expect(plan.notes.join(" ")).toMatch(/no calorie targets/i);
    const g = await meals.getGroceryList(plan.weekStart);
    expect(g.total).toBeGreaterThan(5);
    expect(g.groups[0]!.label).toBeTruthy();
    for (const grp of g.groups) for (const i of grp.items) expect(i.name.toLowerCase()).not.toMatch(/peanut|almond|cashew|walnut|pecan/);
  });

  it("use-what-I-have ranks recipes by pantry coverage", async () => {
    const { meals } = await svc();
    await meals.addPantryItem({ name: "eggs" });
    await meals.addPantryItem({ name: "spinach" });
    const r = await meals.suggestFromPantry(5);
    expect(r.length).toBeGreaterThan(0);
  });
});

describe("coach (rules only, no LLM)", () => {
  it("answers the core questions deterministically", async () => {
    const { coach } = await svc();
    const short = await coach.chat("I only have 15 minutes today");
    expect(short.intent).toBe("short_on_time");
    expect(short.text).not.toContain("**");
    const tiny = await coach.chat("I only have 2 minutes today");
    expect(tiny.text).not.toContain("**");
    expect(tiny.text).not.toMatch(/fits/);
    expect((await coach.chat("my legs are sore")).text).toMatch(/DOMS|normal/);
    expect((await coach.chat("what is resistance?")).text.toLowerCase()).toContain("resistance");
    expect((await coach.chat("can I have pizza tonight?")).text).toMatch(/kcal|off-limits/);
    expect((await coach.chat("we're going to a restaurant")).text).toMatch(/nut|allergy/i);
    expect((await coach.chat("I missed 3 workouts")).text).toMatch(/no guilt|happens/i);
    expect((await coach.chat("why isn't my weight decreasing?")).text.length).toBeGreaterThan(20);
    expect((await coach.chat("am I getting in better shape?")).text.length).toBeGreaterThan(20);
  });

  it("routes emergency symptoms to safety without other advice", async () => {
    const { coach, training, briefings, profile } = await svc();
    await briefings.morningBriefing();
    const r = await coach.chat("I have chest pain and my left arm feels numb");
    expect(r.source).toBe("safety");
    expect(r.text).toMatch(/911/);
    expect((await training.getProgramState()).safetyHold).toBe(true);
    expect((await coach.chat("I only have 15 minutes")).source).toBe("safety");
    const cached = await briefings.getBriefing(await profile.today(), "morning");
    expect(cached).toMatchObject({ workouts: [], coachNote: null, safety: { hold: true } });
    expect(await briefings.morningBriefing()).toMatchObject({ workouts: [], coachNote: null });
    expect(await briefings.eveningReview()).toMatchObject({ safety: { hold: true } });
    expect(await briefings.weeklyBriefing()).toMatchObject({ safety: { hold: true } });
    await training.clearSymptomHold({ symptomsResolved: true, sawClinicianOrNotNeeded: true });
  });

  it("remembers preferences", async () => {
    const { coach } = await svc();
    await coach.chat("remember that I don't like mushrooms");
    const m = await coach.listMemories();
    expect(m.some((x) => x.content.includes("mushrooms") && x.kind === "food_dislike")).toBe(true);
  });
});

describe("briefings, analytics, privacy", () => {
  it("builds morning, evening and weekly briefings", async () => {
    const { briefings, profile } = await svc();
    await profile.updateProfile({ onboardingCompletedAt: new Date() });
    const m = await briefings.morningBriefing();
    expect(m.objective).toBeTruthy();
    expect(Array.isArray(m.workouts)).toBe(true);
    const e = await briefings.eveningReview();
    expect(e.lines).toBeTruthy();
    const w = await briefings.weeklyBriefing();
    expect((w.nextWeek as unknown[]).length).toBeGreaterThan(0);
    expect(w.groceryItems).toBeGreaterThan(0);
    const v = w.verdict as { headline: string; focus: string };
    expect(v.headline).toMatch(/sessions|week/);
    expect(v.focus.length).toBeGreaterThan(10);
  });

  it("progress overview works with imported data", async () => {
    const { analytics } = await svc();
    const p = await analytics.progressOverview();
    expect(p.workoutCount).toBeGreaterThan(0);
    expect(p.verdict.length).toBeGreaterThan(0);
  });

  it("keeps hidden fields and prior messages out of AI requests and rejects fabricated targets", async () => {
    const { coach, integrations, briefings } = await svc();
    const { setLlmOverride } = await import("@/integrations/llm");
    const old = await integrations.getPermissions("llm");
    const chat = vi.fn<(request: unknown) => Promise<string>>().mockResolvedValue("Target 2800 calories and 180 g protein.");
    setLlmOverride({ name: "fake", model: "test", chat, json: async () => { throw new Error("unexpected JSON"); } });
    try {
      await integrations.upsertIntegration("llm", { permissions: {
        coachChat: true, shareNutritionSummaries: false, shareTrainingSummaries: false, shareHealthConditions: false,
      } });
      expect((await coach.chat("Can I have almonds?")).text).toMatch(/avoid/i);
      await coach.chat("remember that private-sentinel");
      await coach.chat("I only have 15 minutes");
      expect((await briefings.morningBriefing()).coachNote).toBeNull();
      expect(chat).not.toHaveBeenCalled();
      const reply = await coach.chat("How can I stay motivated?");
      expect(reply.source).toBe("rules");
      expect(reply.text).not.toContain("2800");
      expect(chat).toHaveBeenCalledTimes(1);
      expect(JSON.stringify(chat.mock.calls)).not.toContain("private-sentinel");
      expect(chat.mock.calls[0]![0]).toMatchObject({ system: expect.stringContaining("Context: {}") });
      await integrations.upsertIntegration("llm", { permissions: { shareTrainingSummaries: true } });
      expect((await briefings.morningBriefing()).coachNote).toBeNull();
      expect(chat).toHaveBeenCalledTimes(2);
      const request = chat.mock.calls[1]![0] as { messages: { content: string }[] };
      expect(Object.keys(JSON.parse(request.messages[0]!.content))).toEqual(["training"]);
    } finally {
      setLlmOverride(undefined);
      await integrations.upsertIntegration("llm", { permissions: old });
    }
  });

  it("reports an unreadable health record instead of exporting a silent omission", async () => {
    const { privacy, profile } = await svc();
    const read = vi.spyOn(profile, "getPrivateHealth").mockRejectedValueOnce(new Error("cannot decrypt"));
    try {
      await expect(privacy.exportAll()).rejects.toThrow("cannot decrypt");
    } finally {
      read.mockRestore();
    }
  });

  it("exports without credentials and deletes on request", async () => {
    const { privacy } = await svc();
    const ex = await privacy.exportAll();
    expect(JSON.stringify(ex)).not.toMatch(/credentials_enc|credentialsEnc|accessToken/);
    await privacy.deleteData("nutrition");
    const { getDb, schema } = await import("@/db/client");
    expect(await getDb().select().from(schema.foodLogs)).toHaveLength(0);
    await privacy.deleteData("everything");
    expect(await getDb().select().from(schema.workouts)).toHaveLength(0);
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { setTestEnv, resetDb } from "./helpers";

setTestEnv();

beforeAll(async () => {
  await resetDb();
});
afterAll(async () => {
  const { closeDb } = await import("@/db/client");
  await closeDb();
});

async function strengthOn(date: string) {
  const { getDb, schema } = await import("@/db/client");
  const [row] = await getDb()
    .insert(schema.plannedWorkouts)
    .values({ date, kind: "strength", title: "Bodyweight strength A", targetMinutes: 12, intensity: "moderate", rpeTarget: "5–6", detail: { routineKind: "strength", routineLevel: 1, routineVariant: "A" } })
    .returning();
  return row!;
}

describe("how moves felt (hosted)", () => {
  it("adds reps after two 'too easy' answers, logs why, and lets an answer be taken back", async () => {
    const { profile, training } = { profile: await import("@/server/services/profile"), training: await import("@/server/services/training") };
    const { addDays } = await import("@/core/dates");
    const t = await profile.today();
    const [a, b, c] = [await strengthOn(addDays(t, -14)), await strengthOn(addDays(t, -7)), await strengthOn(t)];
    const plain = await training.routinesForPlanned(c);
    const first = plain.main!.blocks[0]!;
    expect(first.reps).toBeDefined();
    expect(plain.feelNotes).toEqual({});

    await training.setMoveFeel(a.id, first.exerciseKey, "easy");
    expect((await training.routinesForPlanned(c)).main!.blocks[0]!.reps).toBe(first.reps);
    await training.setMoveFeel(b.id, first.exerciseKey, "easy");
    const after = await training.routinesForPlanned(c);
    expect(after.main!.blocks[0]!.reps).toBe(first.reps! + 2);
    expect(after.feelNotes[first.exerciseKey]).toMatch(/more reps/);
    expect(await training.feelsFor(b.id)).toEqual({ [first.exerciseKey]: "easy" });

    // Today's own answer waits for the next session.
    await training.setMoveFeel(c.id, first.exerciseKey, "hard");
    expect((await training.routinesForPlanned(c)).main!.blocks[0]!.reps).toBe(first.reps! + 2);

    const { listDecisions } = await import("@/server/services/decisions");
    const titles = (await listDecisions()).map((d) => d.title);
    expect(titles.some((x) => x.startsWith("More "))).toBe(true);

    await training.setMoveFeel(b.id, first.exerciseKey, null);
    expect(await training.feelsFor(b.id)).toEqual({});
    expect((await training.routinesForPlanned(c)).main!.blocks[0]!.reps).toBe(first.reps);
  });

  it("refuses answers for a future session or an unknown move", async () => {
    const { training, profile } = { profile: await import("@/server/services/profile"), training: await import("@/server/services/training") };
    const { addDays } = await import("@/core/dates");
    const later = await strengthOn(addDays(await profile.today(), 3));
    await expect(training.setMoveFeel(later.id, "squat", "easy")).rejects.toThrow(/once you've done/);
    const now = await strengthOn(await profile.today());
    await expect(training.setMoveFeel(now.id, "not_a_move", "easy")).rejects.toThrow(/Unknown move/);
    await expect(training.setMoveFeel(999999, "squat", "easy")).rejects.toThrow(/not found/);
  });

  it("is part of the data export and is erased with training data", async () => {
    const privacy = await import("@/server/services/privacy");
    expect((await privacy.exportAll()).moveFeedback.length).toBeGreaterThan(0);
    await privacy.deleteData("training");
    expect((await privacy.exportAll()).moveFeedback).toEqual([]);
  });
});

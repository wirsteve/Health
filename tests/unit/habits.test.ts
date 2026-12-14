import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { HABITS, HABIT_RULE_EVIDENCE, HABIT_STICK_DAYS, getHabit, habitProgress, nextHabit } from "@/core/nutrition/habits";
import { EVIDENCE } from "@/core/evidence";
import { NUT_TERMS } from "@/core/safety/guardrails";
import { addDays } from "@/core/dates";
import { sha256Hex, createHash as shimHash } from "@/pocket/shims/node-crypto";

const START = "2026-12-01";
const days = (from: string, n: number, skip: number[] = []) => Array.from({ length: n }, (_, i) => i).filter((i) => !skip.includes(i)).map((i) => addDays(from, i));

describe("eating habits", () => {
  it("has unique keys, cited evidence and at least two ideas each", () => {
    expect(new Set(HABITS.map((h) => h.key)).size).toBe(HABITS.length);
    for (const h of HABITS) {
      expect(h.ideas.length, h.key).toBeGreaterThanOrEqual(2);
      expect(h.evidence.length, h.key).toBeGreaterThan(0);
      for (const id of h.evidence) expect(EVIDENCE[id], `${h.key} cites ${id}`).toBeDefined();
    }
    for (const id of HABIT_RULE_EVIDENCE) expect(EVIDENCE[id]).toBeDefined();
  });

  it("never suggests peanuts or tree nuts", () => {
    const nut = new RegExp(`\\b(${NUT_TERMS.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "i");
    for (const h of HABITS) {
      for (const text of [h.title, h.action, h.why, ...h.ideas]) expect(nut.test(text), `${h.key}: ${text}`).toBe(false);
    }
  });

  it("never mentions calorie targets, fasting, detoxes or supplements", () => {
    const banned = /\b(\d{3,4}\s*(k?cal|calories)|fast(ing)?\b|detox|cleanse|supplement|skip (a )?meal)/i;
    for (const h of HABITS) for (const text of [h.action, h.why, ...h.ideas]) expect(banned.test(text), `${h.key}: ${text}`).toBe(false);
  });

  it("is not ready before two weeks, however good the streak", () => {
    const p = habitProgress(days(START, 7), START, addDays(START, 6));
    expect(p).toMatchObject({ doneInWindow: 7, windowDays: 7, ready: false });
    expect(p.message).toMatch(/^Day 7 of 14/);
  });

  it("is ready at 10 of the last 14 days, not at 9", () => {
    const today = addDays(START, 13);
    expect(habitProgress(days(START, 14, [0, 3, 6, 9]), START, today)).toMatchObject({ doneInWindow: HABIT_STICK_DAYS, ready: true });
    const nine = habitProgress(days(START, 14, [0, 3, 6, 9, 12]), START, today);
    expect(nine).toMatchObject({ doneInWindow: 9, ready: false });
    expect(nine.message).toMatch(/Almost there/);
  });

  it("only counts the last 14 days, and ignores duplicates and future dates", () => {
    const today = addDays(START, 29);
    const old = days(START, 14); // all outside the window
    const p = habitProgress([...old, addDays(today, -1), addDays(today, -1), addDays(today, 3)], START, today);
    expect(p).toMatchObject({ windowDays: 14, doneInWindow: 1, ready: false });
    expect(p.message).toMatch(/Not sticking yet/);
  });

  it("suggests habits in order, skipping kept ones, and comes back to skipped ones last", () => {
    expect(nextHabit([])?.key).toBe(HABITS[0]!.key);
    expect(nextHabit([HABITS[0]!.key])?.key).toBe(HABITS[1]!.key);
    expect(nextHabit([], [HABITS[0]!.key])?.key).toBe(HABITS[1]!.key);
    const allButFirst = HABITS.slice(1).map((h) => h.key);
    expect(nextHabit(allButFirst, [HABITS[0]!.key])?.key).toBe(HABITS[0]!.key);
    expect(nextHabit(HABITS.map((h) => h.key))).toBeUndefined();
    expect(getHabit("nope")).toBeUndefined();
  });
});

describe("pocket sha256 shim", () => {
  it("matches node:crypto", () => {
    const inputs = ["", "abc", "Peloton|cycling|2024-01-15T23:00:00.000Z|1800", "é ü 💪", "x".repeat(55), "y".repeat(56), "z".repeat(1000)];
    for (const s of inputs) {
      const want = createHash("sha256").update(s).digest("hex");
      expect(sha256Hex(s)).toBe(want);
      expect(shimHash("sha256").update(s).digest("hex")).toBe(want);
    }
  });
});

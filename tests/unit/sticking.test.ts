import { describe, it, expect } from "vitest";
import { addDays } from "@/core/dates";
import { EVIDENCE } from "@/core/evidence";
import { getExercise } from "@/core/training/exercises";
import { DESK_BREAKS, DESK_BREAK_EVIDENCE, DESK_BREAK_GOAL, DESK_BREAK_TIMES, allowedBreaks, breaksForDay } from "@/core/training/desk-breaks";
import { IF_THEN_EVIDENCE, MISSED_DAY_EVIDENCE, WORKOUT_CUES, getCue, missedNote } from "@/core/training/adherence";
import { EMPTY_STATE, deskBreaksFor, ensureWeek, logDeskBreak, logKey, missedInARow, sessionsFor, type PocketState } from "@/pocket/logic";

const MON = "2026-12-07";
const SAT = "2026-12-12";

describe("desk breaks", () => {
  it("uses only library exercises, kept short", () => {
    for (const b of DESK_BREAKS) {
      expect(b.minutes, b.key).toBeLessThanOrEqual(3);
      for (const m of b.moves) if (m.exercise) expect(getExercise(m.exercise), `${b.key}: ${m.exercise}`).toBeDefined();
    }
    for (const id of [...DESK_BREAK_EVIDENCE, ...IF_THEN_EVIDENCE, ...MISSED_DAY_EVIDENCE]) expect(EVIDENCE[id], id).toBeDefined();
    expect(DESK_BREAK_TIMES).toHaveLength(DESK_BREAK_GOAL);
  });

  it("suggests three different breaks on a work day and none at the weekend", () => {
    const day = breaksForDay(MON);
    expect(day).toHaveLength(DESK_BREAK_GOAL);
    expect(new Set(day.map((b) => b.key)).size).toBe(DESK_BREAK_GOAL);
    expect(breaksForDay(SAT)).toEqual([]);
    expect(breaksForDay(addDays(MON, 1)).map((b) => b.key)).not.toEqual(day.map((b) => b.key));
  });

  it("leaves out any break with a move that is wrong for a sore joint", () => {
    const limitations = ["shoulder_pain", "knee_pain"];
    for (const b of allowedBreaks({ limitations })) {
      for (const m of b.moves) if (m.exercise) expect(getExercise(m.exercise)!.contraindications ?? []).not.toEqual(expect.arrayContaining([expect.stringMatching(/shoulder_pain|knee_pain/)]));
    }
    expect(allowedBreaks({ limitations }).some((b) => b.key === "walk_refill")).toBe(true);
    expect(allowedBreaks(null, { walkOnly: true }).map((b) => b.key)).toEqual(["walk_refill"]);
  });
});

describe("if-then plans and missed days", () => {
  it("has a plan sentence and a valid time for each cue", () => {
    for (const c of WORKOUT_CUES) {
      expect(c.plan).toMatch(/^When .+, I /);
      expect(c.defaultTime).toMatch(/^([01]\d|2[0-3]):[0-5]\d$/);
    }
    expect(getCue("kids_bed")?.label).toBe("After the kids are in bed");
    expect(getCue("nope")).toBeUndefined();
  });

  it("says nothing after no miss, 'don't miss twice' after one, and restarts small after more", () => {
    expect(missedNote(0)).toBeNull();
    expect(missedNote(1)?.text).toMatch(/don't miss twice/);
    expect(missedNote(3)?.text).toMatch(/No catching up/);
    // Never asks for extra work to make up for a miss.
    for (const n of [1, 2, 5]) expect(missedNote(n)!.text).not.toMatch(/\b(add|do) (some )?extra|double up|make (it )?up/i);
  });
});

const SETUP = { days: [1, 2, 3, 4, 6], restDay: 0, typicalMinutes: 20, busyDayMinutes: 10, startLevel: 1, startedOn: MON };
const fresh = (): PocketState => ensureWeek({ ...EMPTY_STATE, setup: { ...SETUP } }, MON);
function doneOn(s: PocketState, date: string): PocketState {
  const x = sessionsFor(s, date).find((p) => p.kind !== "rest")!;
  return { ...s, logs: { ...s.logs, [logKey(date, x.slot)]: { date, slot: x.slot, kind: x.kind, title: x.title, status: "done", minutes: x.targetMinutes, rpe: 4, pain: false, source: "manual" } } };
}

describe("pocket: sticking with it", () => {
  it("counts planned days missed in a row, but not before the plan started", () => {
    const s = fresh();
    expect(missedInARow(s, MON)).toBe(0);
    expect(missedInARow(s, addDays(MON, 1))).toBe(1);
    expect(missedInARow(s, addDays(MON, 3))).toBe(3);
    expect(missedInARow(doneOn(s, addDays(MON, 1)), addDays(MON, 3))).toBe(1);
  });

  it("doesn't count the days before a plan made mid-week", () => {
    const thu = addDays(MON, 3);
    const s = ensureWeek({ ...EMPTY_STATE, setup: { ...SETUP, startedOn: thu } }, thu);
    expect(missedInARow(s, thu)).toBe(0);
  });

  it("shows desk breaks on work days, walking only after a pain check-in, none on a red day", () => {
    const s = fresh();
    expect(deskBreaksFor(s, MON)).toMatchObject({ goal: DESK_BREAK_GOAL, done: 0 });
    expect(deskBreaksFor(s, SAT)).toBeNull();
    const pain = { ...s, checkins: { [MON]: { status: "yellow" as const, pain: true } } };
    expect(deskBreaksFor(pain, MON)!.breaks.map((b) => b.key)).toEqual(["walk_refill"]);
    const red = { ...s, checkins: { [MON]: { status: "red" as const } } };
    expect(deskBreaksFor(red, MON)).toBeNull();
    expect(deskBreaksFor({ ...EMPTY_STATE }, MON)).toBeNull();
  });

  it("counts breaks up and down, never below zero, and keeps 30 days", () => {
    let s = fresh();
    s = logDeskBreak(logDeskBreak(s, MON, 1), MON, 1);
    expect(deskBreaksFor(s, MON)?.done).toBe(2);
    s = logDeskBreak(logDeskBreak(logDeskBreak(s, MON, -1), MON, -1), MON, -1);
    expect(s.breaks?.[MON]).toBe(0);
    s = logDeskBreak(s, addDays(MON, 40), 1);
    expect(Object.keys(s.breaks!)).toEqual([addDays(MON, 40)]);
  });
});

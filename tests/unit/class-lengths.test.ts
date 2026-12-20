import { describe, expect, it } from "vitest";
import { CLASS_LENGTHS, classLengthFor } from "@/core/training/class-lengths";
import { LEVELS } from "@/core/training/levels";
import { FOCUS_UNTIL_LEVEL, generateWeekPlan } from "@/core/training/program";
import { ALL_EXTRAS } from "@/core/training/variety";
import { computeTrend, summarizeWeight, TREND_RESTART_GAP_DAYS } from "@/core/nutrition/trend";
import { addDays } from "@/core/dates";

const MONDAY = "2030-01-07";
const everyDay = { availableDays: [0, 1, 2, 3, 4, 5, 6], restDay: 0, typicalMinutes: 30, busyDayMinutes: 10 };

describe("class lengths Peloton actually films (D-067)", () => {
  it("rounds down to a common length, never up", () => {
    expect(classLengthFor("cycling", 15)).toBe(10);
    expect(classLengthFor("cycling", 20)).toBe(20);
    expect(classLengthFor("cycling", 25)).toBe(20);
    expect(classLengthFor("cycling", 40)).toBe(30);
    expect(classLengthFor("walking", 15)).toBe(10);
    expect(classLengthFor("strength", 15)).toBe(15);
    expect(classLengthFor("cycling", 3)).toBe(5);
  });

  it("writes every level's rides at lengths in the library", () => {
    for (const l of LEVELS) for (const r of l.rides) expect(CLASS_LENGTHS.cycling).toContain(r.minutes);
  });

  it("plans rides, deload rides and swaps only at common lengths", () => {
    for (const l of LEVELS) {
      for (const deload of [false, true]) {
        const p = generateWeekPlan({ weekStart: MONDAY, level: l.level, availability: everyDay, extras: ALL_EXTRAS, deload });
        for (const s of p.sessions.filter((x) => x.kind === "ride")) {
          expect(CLASS_LENGTHS.cycling).toContain(s.targetMinutes);
          expect(s.classSearch!.durationMin).toBe(s.targetMinutes);
          for (const o of s.detail.swaps ?? []) expect(CLASS_LENGTHS[o.classSearch!.discipline]).toContain(o.classSearch!.durationMin);
        }
      }
    }
  });

  it("plans no 15-minute rides", () => {
    for (const l of LEVELS) {
      const p = generateWeekPlan({ weekStart: MONDAY, level: l.level, availability: everyDay });
      expect(p.sessions.some((s) => s.kind === "ride" && s.targetMinutes === 15)).toBe(false);
    }
  });
});

describe("one thing a day while the habit forms (D-067)", () => {
  it("never plans two sessions on one day at the first levels", () => {
    for (let level = 1; level <= FOCUS_UNTIL_LEVEL; level++) {
      for (const days of [[1, 3, 5], [1, 2, 3, 4, 5], [0, 1, 2, 3, 4, 5, 6]]) {
        const p = generateWeekPlan({ weekStart: MONDAY, level, availability: { ...everyDay, availableDays: days, restDay: 6 }, extras: ALL_EXTRAS });
        const mobilityDays = p.sessions.filter((s) => s.kind === "mobility").map((s) => s.date);
        for (const d of mobilityDays) expect(p.sessions.filter((s) => s.date === d && s.kind !== "rest")).toHaveLength(1);
      }
    }
  });

  it("keeps level 1 easy", () => {
    const p = generateWeekPlan({ weekStart: MONDAY, level: 1, availability: everyDay });
    for (const s of p.sessions.filter((x) => x.kind === "ride")) {
      expect(s.intensity).toBe("easy");
      expect(s.classSearch!.maxDifficulty).toBeLessThanOrEqual(6.5);
    }
  });
});

describe("weight trend after a long gap (D-067)", () => {
  const kg = (lb: number) => lb / 2.2046;
  it("starts afresh after a long gap instead of creeping from an old average", () => {
    const old = Array.from({ length: 20 }, (_, i) => ({ date: addDays("2030-03-01", i), weightKg: kg(209) }));
    const after = { date: addDays("2030-03-20", TREND_RESTART_GAP_DAYS + 40), weightKg: kg(215) };
    const series = computeTrend([...old, after]);
    const last = series[series.length - 1]!;
    expect(last.restarted).toBe(true);
    expect(last.trendKg * 2.2046).toBeCloseTo(215, 1);
    const s = summarizeWeight([...old, after], after.date);
    expect(s.trendKg! * 2.2046).toBeCloseTo(215, 1);
    expect(s.change30dKg).toBeNull();
    expect(s.direction).toBe("not_enough_data");
  });

  it("smooths as before across ordinary gaps", () => {
    const pts = [
      { date: "2030-03-01", weightKg: 100 },
      { date: "2030-03-10", weightKg: 101 },
    ];
    const series = computeTrend(pts);
    expect(series[series.length - 1]!.trendKg).toBeCloseTo(100.1, 5);
    expect(series.some((p) => p.restarted)).toBe(false);
  });
});

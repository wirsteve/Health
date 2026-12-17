import { describe, expect, it } from "vitest";
import { cueWindow, learnPatterns, patternNotesForToday, type PatternInput } from "@/core/coach/patterns";
import { addDays } from "@/core/dates";

const today = "2026-12-17"; // a Thursday
const empty: PatternInput = { today, workouts: [], planned: [], obstacles: [], moveFeel: [], cue: null, typicalMinutes: 30 };
const w = (date: string, time: string, extra: Partial<PatternInput["workouts"][number]> = {}) => ({ date, time, minutes: 25, discipline: "cycling", source: "apple_health", instructor: null, rpe: null, ...extra });
const key = (i: PatternInput) => learnPatterns(i).map((p) => p.key);

describe("what the coach notices (D-064)", () => {
  it("says nothing without enough observations", () => {
    expect(learnPatterns(empty)).toEqual([]);
    expect(key({ ...empty, workouts: [w("2026-12-01", "17:30"), w("2026-12-03", "17:40"), w("2026-12-05", "17:50"), w("2026-12-07", "18:00")] })).not.toContain("time");
  });

  it("finds the usual workout time and suggests a reminder there", () => {
    const ws = ["17:30", "17:40", "17:50", "18:10", "18:00", "07:00"].map((t, n) => w(addDays(today, -2 * (n + 1)), t));
    const p = learnPatterns({ ...empty, workouts: ws }).find((x) => x.key === "time")!;
    expect(p.title).toMatch(/right after work/);
    expect(p.text).toMatch(/5 of 6 workouts/);
    expect(p.text).toMatch(/around 17:45/);
    expect(p.suggestion?.text).toMatch(/right after work/i);
    // A reminder already in that window: nothing to suggest. In another window: suggest moving it.
    expect(learnPatterns({ ...empty, workouts: ws, cue: { key: "after_work", time: "17:30" } }).find((x) => x.key === "time")!.suggestion).toBeNull();
    expect(learnPatterns({ ...empty, workouts: ws, cue: { key: "before_work", time: "06:30" } }).find((x) => x.key === "time")!.suggestion?.text).toMatch(/Move it/);
  });

  it("no pattern when times are spread out", () => {
    const ws = ["06:30", "12:30", "17:30", "20:30", "07:00", "13:00"].map((t, n) => w(addDays(today, -2 * (n + 1)), t));
    expect(key({ ...empty, workouts: ws })).not.toContain("time");
  });

  it("buckets start times into the reminder windows", () => {
    expect(cueWindow("06:45")).toBe("before_work");
    expect(cueWindow("12:10")).toBe("lunch");
    expect(cueWindow("17:59")).toBe("after_work");
    expect(cueWindow("20:15")).toBe("kids_bed");
  });

  it("finds a weekday that slips and the days that work, given four weeks", () => {
    const planned = [];
    for (let wk = 1; wk <= 4; wk++) {
      planned.push({ date: addDays(today, -7 * wk), targetMinutes: 20, done: wk === 4, doneMinutes: null }); // Thursdays: 1 of 4
      planned.push({ date: addDays(today, -7 * wk - 3), targetMinutes: 20, done: true, doneMinutes: 20 }); // Mondays: 4 of 4
    }
    const ps = learnPatterns({ ...empty, planned });
    const slip = ps.find((p) => p.key === "slip:4")!;
    expect(slip.title).toBe("Thursdays are hard to fit");
    expect(slip.text).toMatch(/1 of 4 planned Thursday sessions/);
    expect(ps.find((p) => p.key === "strong_days")!.title).toMatch(/Mondays/);
    expect(patternNotesForToday(ps, today)[0]).toMatch(/Thursdays have been hard to fit/);
    expect(patternNotesForToday(ps, addDays(today, 1))).toEqual([]);
    // Two weeks of history isn't enough to say.
    expect(key({ ...empty, planned: planned.filter((p) => p.date >= addDays(today, -14)) })).toEqual([]);
  });

  it("notices sessions that run shorter than planned and suggests a length that fits", () => {
    const planned = Array.from({ length: 5 }, (_, n) => ({ date: addDays(today, -2 * (n + 1)), targetMinutes: 30, done: true, doneMinutes: 15 }));
    const p = learnPatterns({ ...empty, planned }).find((x) => x.key === "length")!;
    expect(p.text).toMatch(/about 15 minutes, against 30 planned/);
    expect(p.suggestion?.text).toMatch(/15 minutes/);
    // About right: nothing said.
    expect(key({ ...empty, planned: planned.map((x) => ({ ...x, doneMinutes: 28 })) })).not.toContain("length");
  });

  it("names what usually gets in the way once there are three answers", () => {
    const o = (reason: string, n: number) => ({ date: addDays(today, -n), reason });
    expect(key({ ...empty, obstacles: [o("no_time", 1), o("no_time", 3)] })).toEqual([]);
    const p = learnPatterns({ ...empty, obstacles: [o("no_time", 1), o("no_time", 3), o("tired", 5)] })[0]!;
    expect(p.key).toBe("obstacle:no_time");
    expect(p.text).toMatch(/2 of the 3/);
    expect(p.suggestion?.text).toMatch(/busy week/);
  });

  it("notices high effort ratings and keeps today easy", () => {
    const ws = [8, 8, 7, 8].map((rpe, n) => w(addDays(today, -n - 1), "18:00", { rpe }));
    const ps = learnPatterns({ ...empty, workouts: ws });
    expect(ps.find((p) => p.key === "effort_high")!.text).toMatch(/7\.8 of 10/);
    expect(patternNotesForToday(ps, today).join(" ")).toMatch(/talk in short sentences/);
    expect(key({ ...empty, workouts: ws.map((x) => ({ ...x, rpe: 5 })) })).not.toContain("effort_high");
  });

  it("notices a favourite instructor and moves that keep feeling too hard", () => {
    const ws = ["A", "A", "A", "B"].map((ins, n) => w(addDays(today, -n - 1), "18:00", { source: "peloton", instructor: `Instructor ${ins}` }));
    expect(learnPatterns({ ...empty, workouts: ws }).find((p) => p.key.startsWith("instructor:"))!.text).toMatch(/3 of your 4 Peloton classes/);
    const feel = [{ name: "Push-up", feel: "hard" }, { name: "Push-up", feel: "hard" }, { name: "Squat", feel: "hard" }];
    const p = learnPatterns({ ...empty, moveFeel: feel }).find((x) => x.key === "hard_moves")!;
    expect(p.text).toMatch(/^Push-up has felt too hard/);
    expect(p.text).not.toMatch(/squat/i);
  });
});

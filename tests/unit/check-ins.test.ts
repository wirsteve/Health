import { describe, expect, it } from "vitest";
import { dueCheckIns, eveningWrap, postWorkoutNote } from "@/core/coach/check-ins";
import type { DailyPlan } from "@/core/coach/daily-plan";
import { addDays } from "@/core/dates";

const plan = (over: Partial<DailyPlan> = {}): DailyPlan => ({
  date: "2026-12-16",
  mode: "train",
  headline: "Easy ride, 15 min",
  sessionId: 1,
  minutes: 15,
  effort: null,
  why: [],
  changes: [],
  shorter: "10-minute low-impact ride",
  recovery: "",
  nutrition: { text: "", why: "" },
  lifestyle: { text: "", why: "" },
  checklist: [
    { key: "checkin", label: "Morning check-in (30 seconds)", done: true, href: null },
    { key: "workout", label: "Easy ride", done: false, href: null },
    { key: "steps", label: "6,000 steps (your average + 1,000)", done: true, href: null },
    { key: "food", label: "Log at least two meals", done: false, href: "/nutrition" },
  ],
  missing: [],
  evidence: [],
  ...over,
});
const sched = { morningTime: "06:30", eveningTime: "20:30", weeklyDay: 0, weeklyTime: "17:00" };

describe("evening wrap-up", () => {
  it("a missed workout: no guilt, nothing to make up, the short version if it's early enough", () => {
    const m = eveningWrap({ date: "2026-12-16", plan: plan(), tomorrow: { title: "Beginner yoga", minutes: 10 }, sleep: { avg7: 7.2, nights7: 7 }, doneToday: [], now: "20:35" });
    const text = m.lines.join(" ");
    expect(text).toMatch(/nothing to make up/);
    expect(text).toMatch(/10-minute low-impact ride/);
    expect(text).toMatch(/1 of 3 things/);
    expect(text).toMatch(/describe dinner/);
    expect(text).toMatch(/Tomorrow: Beginner yoga, 10 min\./);
    expect(text).not.toMatch(/earlier than usual/);
    expect(m.title).toBe("1 of 3 done today");
    expect(text).not.toMatch(/should have|failed|missed out/i);
  });
  it("no short-version nudge late at night", () => {
    const m = eveningWrap({ date: "2026-12-16", plan: plan(), tomorrow: null, sleep: { avg7: null, nights7: 0 }, doneToday: [], now: "21:30" });
    expect(m.lines.join(" ")).not.toMatch(/low-impact/);
  });
  it("a different workout than planned still counts", () => {
    const m = eveningWrap({ date: "2026-12-16", plan: plan(), tomorrow: null, sleep: { avg7: null, nights7: 0 }, doneToday: [{ title: "Walking", minutes: 30 }], now: "20:40" });
    expect(m.lines[0]).toBe("You did walking today (30 min) instead of the planned easy ride. It counts, and there's nothing to make up.");
    expect(m.title).toBe("Workout done today");
  });
  it("a finished workout is recognised", () => {
    const p = plan({ mode: "done", checklist: [{ key: "workout", label: "Easy ride", done: true, href: null }] });
    const m = eveningWrap({ date: "2026-12-16", plan: p, tomorrow: { title: null, minutes: null }, sleep: { avg7: null, nights7: 0 }, doneToday: [], now: "20:40" });
    expect(m.title).toBe("Workout done today");
    expect(m.lines[0]).toBe("Today's workout is done. That's the habit being built.");
    expect(m.lines.join(" ")).toMatch(/Tomorrow is a rest day/);
  });
  it("short sleep gets one concrete nudge, with evidence", () => {
    const m = eveningWrap({ date: "2026-12-16", plan: plan(), tomorrow: null, sleep: { avg7: 5.4, nights7: 6 }, doneToday: [], now: "20:40" });
    expect(m.lines.join(" ")).toMatch(/last 6 nights averaged 5\.4 hours.*15 minutes earlier/);
    expect(m.evidence).toContain("sleep2015");
  });
  it("a safety pause says rest, without the reason", () => {
    const m = eveningWrap({ date: "2026-12-16", plan: plan({ mode: "paused", checklist: [] }), tomorrow: null, sleep: { avg7: null, nights7: 0 }, doneToday: [], now: "20:40" });
    expect(m.lines[0]).toMatch(/paused for safety/);
    expect(m.title).toBe("Evening check-in");
  });
});

describe("after a workout", () => {
  it("names the planned session it completed and asks for a rating", () => {
    const m = postWorkoutNote({ workout: { title: "15 min Low Impact Ride", minutes: 15, source: "peloton" }, planned: { title: "Easy ride", minutes: 15 }, comparison: [], tomorrow: { title: "Beginner yoga", minutes: 10 }, rated: false });
    expect(m.lines[0]).toBe("That was today's planned easy ride: done.");
    expect(m.lines.join(" ")).toMatch(/Rate how hard it felt/);
    expect(m.lines.at(-1)).toBe("Next, tomorrow: Beginner yoga, 10 min.");
    expect(m.body).toMatch(/1 to 10/);
  });
  it("a short version counts; a much longer one gets a gentle hold-back", () => {
    expect(postWorkoutNote({ workout: { title: "Ride", minutes: 8, source: "x" }, planned: { title: "Easy ride", minutes: 15 }, comparison: [], tomorrow: null, rated: true }).lines.join(" ")).toMatch(/Shorter still counts/);
    expect(postWorkoutNote({ workout: { title: "Ride", minutes: 45, source: "x" }, planned: { title: "Easy ride", minutes: 15 }, comparison: [], tomorrow: null, rated: true }).lines.join(" ")).toMatch(/planned length is plenty/);
  });
  it("an unplanned workout still counts", () => {
    expect(postWorkoutNote({ workout: { title: "Walking", minutes: 30, source: "apple_health" }, planned: null, comparison: [], tomorrow: null, rated: true }).lines[0]).toMatch(/wasn't on today's plan, and it counts/);
  });
});

describe("when check-ins are due", () => {
  const kinds = (d: string, now: string, wd: number) => dueCheckIns(sched, d, now, wd, addDays);
  it("morning only until noon, evening after its time", () => {
    expect(kinds("2026-12-16", "06:00", 3)).toEqual([]);
    expect(kinds("2026-12-16", "07:10", 3)).toEqual([{ kind: "morning", date: "2026-12-16" }]);
    expect(kinds("2026-12-16", "13:00", 3)).toEqual([]);
    expect(kinds("2026-12-16", "22:00", 3)).toEqual([{ kind: "evening", date: "2026-12-16" }]);
  });
  it("weekly on its day after its time, or caught up the next day for the same week", () => {
    expect(kinds("2026-12-20", "16:00", 0)).toEqual([]);
    expect(kinds("2026-12-20", "17:30", 0)).toEqual([{ kind: "weekly", date: "2026-12-20" }]);
    expect(kinds("2026-12-21", "08:00", 1)).toEqual([{ kind: "morning", date: "2026-12-21" }, { kind: "weekly", date: "2026-12-20" }]);
    expect(kinds("2026-12-22", "08:00", 2)).toEqual([{ kind: "morning", date: "2026-12-22" }]);
  });
});

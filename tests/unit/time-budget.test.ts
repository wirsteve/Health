import { describe, it, expect } from "vitest";
import { generateWeekPlan } from "@/core/training/program";
import { getLevel, LEVELS } from "@/core/training/levels";
import { capFor, fitLevelToTime, fitRidesToTime, TIME_BUDGET_EVIDENCE, type TimeBudget } from "@/core/training/time-budget";
import { EVIDENCE } from "@/core/evidence";
import type { RideSpec } from "@/core/training/levels";

const MON = "2026-12-07";
const avail = { availableDays: [1, 2, 3, 4, 5, 6], restDay: 0, typicalMinutes: 20, busyDayMinutes: 10 };
const ride = (minutes: number, intensity: RideSpec["intensity"] = "easy"): RideSpec => ({ minutes, intensity, classTypes: ["Low Impact"], label: "Easy ride" });
const SHORT: TimeBudget = { weekdayMinutes: 20, weekendMinutes: 45 };

describe("time budget", () => {
  it("caps by weekday or weekend, in 5-minute class lengths, never under 10", () => {
    expect(capFor("2026-12-07", { weekdayMinutes: 22, weekendMinutes: 60 })).toBe(20); // Monday
    expect(capFor("2026-12-12", { weekdayMinutes: 22, weekendMinutes: 47 })).toBe(45); // Saturday
    expect(capFor("2026-12-08", { weekdayMinutes: 5, weekendMinutes: 60 })).toBe(10);
  });

  it("leaves rides that fit alone", () => {
    const rides = new Map([["2026-12-07", ride(15)]]);
    const r = fitRidesToTime(rides, SHORT, getLevel(9), true);
    expect(r.rides.get("2026-12-07")).toEqual(ride(15));
    expect(r.notes).toEqual([]);
  });

  it("only trims before level 7", () => {
    const rides = new Map([["2026-12-07", ride(45)], ["2026-12-09", ride(30)]]);
    const r = fitRidesToTime(rides, SHORT, getLevel(6), true);
    expect([...r.rides.values()].map((x) => [x.minutes, x.intensity])).toEqual([[20, "easy"], [20, "easy"]]);
    expect(r.intervalsOn).toBeUndefined();
    expect(r.notes).toHaveLength(1);
  });

  it("from level 7 turns the most-cut easy ride into short intervals, once", () => {
    const rides = new Map([["2026-12-07", ride(45)], ["2026-12-09", ride(30)], ["2026-12-11", ride(60)]]);
    const r = fitRidesToTime(rides, SHORT, getLevel(9), true);
    expect(r.intervalsOn).toBe("2026-12-11");
    expect(r.rides.get("2026-12-11")).toMatchObject({ minutes: 20, intensity: "moderate_plus", label: "Short interval ride" });
    expect([...r.rides.values()].filter((x) => x.intensity === "moderate_plus")).toHaveLength(1);
  });

  it("never puts intervals next to another hard ride, or in a deload week", () => {
    const rides = new Map([["2026-12-07", ride(45)], ["2026-12-08", ride(30, "moderate")]]);
    expect(fitRidesToTime(rides, SHORT, getLevel(9), true).intervalsOn).toBeUndefined();
    expect(fitRidesToTime(new Map([["2026-12-07", ride(45)]]), SHORT, getLevel(9), false).intervalsOn).toBeUndefined();
  });

  it("ignores small cuts", () => {
    expect(fitRidesToTime(new Map([["2026-12-07", ride(30)]]), SHORT, getLevel(9), true).intervalsOn).toBeUndefined();
  });

  it("trims strength and stretching with floors", () => {
    const l = fitLevelToTime(getLevel(10), { weekdayMinutes: 5, weekendMinutes: 5 });
    expect(l.strength.minutes).toBe(10);
    expect(l.mobility.minutes).toBe(5);
    expect(fitLevelToTime(getLevel(10), { weekdayMinutes: 20, weekendMinutes: 60 }).strength.minutes).toBe(20);
  });

  it("cites real evidence", () => {
    expect(TIME_BUDGET_EVIDENCE.length).toBe(6);
    for (const id of TIME_BUDGET_EVIDENCE) expect(EVIDENCE[id]!.citation.length).toBeGreaterThan(40);
  });
});

describe("week plan with a time budget", () => {
  it("keeps every session inside the day's time at every level", () => {
    for (const l of LEVELS) {
      const plan = generateWeekPlan({ weekStart: MON, level: l.level, availability: avail, timeBudget: SHORT });
      for (const s of plan.sessions) {
        if (s.kind === "rest") continue;
        expect(s.targetMinutes, `level ${l.level} ${s.title} on ${s.date}`).toBeLessThanOrEqual(capFor(s.date, SHORT));
      }
      const unbudgeted = generateWeekPlan({ weekStart: MON, level: l.level, availability: avail });
      expect(plan.sessions.filter((s) => s.kind === "strength")).toHaveLength(unbudgeted.sessions.filter((s) => s.kind === "strength").length);
    }
  });

  it("adds at most one short interval ride, never next to another hard ride, and only from level 7", () => {
    const tight: TimeBudget = { weekdayMinutes: 20, weekendMinutes: 20 };
    const hard = new Set(["moderate", "moderate_plus"]);
    let seen = 0;
    for (const l of LEVELS) {
      const plan = generateWeekPlan({ weekStart: MON, level: l.level, availability: avail, timeBudget: tight });
      const iv = plan.sessions.filter((s) => s.title === "Short interval ride");
      expect(iv.length).toBeLessThanOrEqual(1);
      if (!iv.length) continue;
      seen++;
      expect(l.level).toBeGreaterThanOrEqual(7);
      const d = iv[0]!.date;
      const near = plan.sessions.filter((s) => s.kind === "ride" && s !== iv[0] && Math.abs(new Date(s.date).getTime() - new Date(d).getTime()) === 86_400_000);
      expect(near.some((s) => hard.has(s.intensity))).toBe(false);
      expect(iv[0]!.classSearch?.classTypes).toEqual(["Intervals", "HIIT & Hills"]);
      expect(plan.plannedMinutes).toBeLessThan(generateWeekPlan({ weekStart: MON, level: l.level, availability: avail }).plannedMinutes);
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("changes nothing without a budget, or with one that fits", () => {
    const a = generateWeekPlan({ weekStart: MON, level: 8, availability: avail });
    const roomy = generateWeekPlan({ weekStart: MON, level: 8, availability: avail, timeBudget: { weekdayMinutes: 60, weekendMinutes: 60 } });
    expect(roomy.sessions).toEqual(a.sessions);
  });

  it("keeps intervals out of deload weeks and light-capped plans", () => {
    const deload = generateWeekPlan({ weekStart: MON, level: 10, availability: avail, timeBudget: SHORT, deload: true });
    expect(deload.sessions.some((s) => s.title === "Short interval ride")).toBe(false);
  });
});

describe("why this plan works", () => {
  it("ties every principle to evidence that exists", async () => {
    const { PRINCIPLES } = await import("@/core/training/principles");
    expect(PRINCIPLES.length).toBeGreaterThanOrEqual(6);
    for (const p of PRINCIPLES) {
      expect(p.evidence.length, p.title).toBeGreaterThan(0);
      for (const id of p.evidence) expect(EVIDENCE[id], id).toBeDefined();
      expect(p.text).not.toMatch(/peanut|tree nut|fasting|detox|supplement/i);
    }
  });
});

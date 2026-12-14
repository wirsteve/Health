import { describe, it, expect } from "vitest";
import { LEVELS, weeklyMinutes, getLevel } from "@/core/training/levels";
import { generateWeekPlan, type PlannedSession } from "@/core/training/program";
import { assessReadiness, applyReadiness } from "@/core/training/readiness";
import { evaluateProgression, volumeIncreaseAllowed, returnFromBreak, type WeekStats } from "@/core/training/progression";
import { rescheduleMissed } from "@/core/training/reschedule";
import { recommendClasses, pelotonClassUrl, type CatalogClass } from "@/core/training/classes";
import { weekday } from "@/core/dates";

const availability = { availableDays: [1, 2, 3, 4, 5, 6], restDay: 0, typicalMinutes: 30, busyDayMinutes: 15 };
const MONDAY = "2026-12-14";

describe("levels", () => {
  it("never increases weekly volume too fast between consecutive levels", () => {
    for (let i = 1; i < LEVELS.length; i++) {
      expect(volumeIncreaseAllowed(weeklyMinutes(LEVELS[i - 1]!), weeklyMinutes(LEVELS[i]!))).toBe(true);
    }
  });
  it("keeps hard class types out of the first phases", () => {
    for (const l of LEVELS.filter((x) => x.phase <= 2)) {
      expect(l.excludedClassTypes).toEqual(expect.arrayContaining(["HIIT & Hills", "Tabata", "FTP Test"]));
      expect(l.rides.every((r) => r.intensity !== "moderate_plus")).toBe(true);
    }
  });
  it("reaches the 150-minute aerobic guideline by phase 5", () => {
    const l = LEVELS.find((x) => x.phase === 5)!;
    expect(l.rides.reduce((a, r) => a + r.minutes, 0)).toBeGreaterThanOrEqual(150);
  });
});

describe("weekly plan", () => {
  const plan = generateWeekPlan({ weekStart: MONDAY, level: 1, availability });

  it("covers 7 days and respects the rest day", () => {
    expect(new Set(plan.sessions.map((s) => s.date)).size).toBe(7);
    const sunday = plan.sessions.filter((s) => weekday(s.date) === 0);
    expect(sunday.every((s) => s.kind === "rest")).toBe(true);
  });
  it("never schedules strength on consecutive days", () => {
    const days = plan.sessions.filter((s) => s.kind === "strength").map((s) => Date.parse(s.date)).sort();
    for (let i = 1; i < days.length; i++) expect(days[i]! - days[i - 1]!).toBeGreaterThan(86_400_000);
  });
  it("never puts two rides on one day", () => {
    const rideDays = plan.sessions.filter((s) => s.kind === "ride").map((s) => s.date);
    expect(new Set(rideDays).size).toBe(rideDays.length);
  });
  it("matches the level template", () => {
    const l = getLevel(1);
    expect(plan.sessions.filter((s) => s.kind === "ride")).toHaveLength(l.rides.length);
    expect(plan.sessions.filter((s) => s.kind === "strength")).toHaveLength(l.strength.sessions);
  });
  it("includes warm-up, cool-down and short alternatives for rides", () => {
    const ride = plan.sessions.find((s) => s.kind === "ride")!;
    expect(ride.detail.warmup.length).toBeGreaterThan(0);
    expect(ride.detail.cooldown.length).toBeGreaterThan(0);
    expect(ride.detail.shortOptions[0]!.minutes).toBe(10);
    expect(ride.classSearch!.excludedClassTypes).toContain("HIIT & Hills");
  });
  it("pauses everything under a safety hold", () => {
    const held = generateWeekPlan({ weekStart: MONDAY, level: 3, availability, safetyHold: true });
    expect(held.sessions.every((s) => s.kind === "rest")).toBe(true);
    expect(held.plannedMinutes).toBe(0);
  });
  it("caps intensity at light when clearance is pending", () => {
    const p = generateWeekPlan({ weekStart: MONDAY, level: 6, availability, constraints: { maxIntensity: "light", avoidBreathHolding: false, avoidHeartRateTargets: false, avoidHighImpact: true, limitations: [] } });
    expect(p.sessions.filter((s) => s.kind === "ride").every((s) => s.intensity === "easy" || s.intensity === "recovery")).toBe(true);
  });
  it("deload reduces volume", () => {
    const normal = generateWeekPlan({ weekStart: MONDAY, level: 8, availability });
    const deload = generateWeekPlan({ weekStart: MONDAY, level: 8, availability, deload: true });
    expect(deload.plannedMinutes).toBeLessThan(normal.plannedMinutes * 0.85);
  });
  it("drops rides rather than doubling up when few days are available", () => {
    const p = generateWeekPlan({ weekStart: MONDAY, level: 9, availability: { ...availability, availableDays: [2, 4, 6] } });
    const rideDays = p.sessions.filter((s) => s.kind === "ride").map((s) => s.date);
    expect(new Set(rideDays).size).toBe(rideDays.length);
    expect(rideDays.length).toBeLessThanOrEqual(3);
  });
});

describe("readiness", () => {
  const ride = generateWeekPlan({ weekStart: MONDAY, level: 4, availability }).sessions.find((s) => s.kind === "ride" && s.intensity === "moderate")!;
  it("green keeps the plan", () => {
    const r = assessReadiness({ sleepHours: 7.5, energy: 4, soreness: 2 });
    expect(r.status).toBe("green");
    expect(applyReadiness(ride, r).adjusted).toBe(false);
  });
  it("yellow shortens and eases", () => {
    const r = assessReadiness({ sleepHours: 5.5, energy: 2, soreness: 3 });
    expect(r.status).toBe("yellow");
    const adj = applyReadiness(ride, r);
    expect(adj.targetMinutes).toBeLessThan(ride.targetMinutes);
    expect(adj.intensity).toBe("easy");
  });
  it("red swaps to mobility", () => {
    const r = assessReadiness({ sleepHours: 4, energy: 1, soreness: 8 });
    expect(r.status).toBe("red");
    expect(applyReadiness(ride, r).kind).toBe("mobility");
  });
  it("symptoms put training on hold with a safety message", () => {
    const r = assessReadiness({ symptoms: ["chest_pain"] });
    expect(r.status).toBe("hold");
    expect(r.safetyMessage).toMatch(/911/);
    expect(applyReadiness(ride, r).kind).toBe("rest");
  });
  it("free-text notes are screened too", () => {
    expect(assessReadiness({ notes: "felt dizzy yesterday after the ride" }).status).toBe("hold");
  });
});

const week = (over: Partial<WeekStats> = {}): WeekStats => ({
  weekStart: MONDAY, plannedSessions: 7, completedSessions: 7, plannedMinutes: 100, completedMinutes: 95, avgRpe: 5, maxSoreness: 3, painReports: 0, redReadinessDays: 0, avgSleepHours: 7, safetyHold: false, illness: false, ...over,
});

describe("progression", () => {
  it("advances only after demonstrated readiness", () => {
    expect(evaluateProgression({ level: 1, weeksAtLevel: 1, programWeek: 1, recentWeeks: [week()], weeksSinceDeload: 0 }).action).toBe("hold");
    const d = evaluateProgression({ level: 1, weeksAtLevel: 2, programWeek: 2, recentWeeks: [week(), week()], weeksSinceDeload: 0 });
    expect(d.action).toBe("advance");
    expect(d.toLevel).toBe(2);
  });
  it("holds when workouts feel too hard", () => {
    expect(evaluateProgression({ level: 2, weeksAtLevel: 3, programWeek: 5, recentWeeks: [week(), week({ avgRpe: 7.5 })], weeksSinceDeload: 0 }).action).toBe("hold");
  });
  it("steps back after two low-completion weeks without blame", () => {
    const d = evaluateProgression({ level: 3, weeksAtLevel: 3, programWeek: 7, recentWeeks: [week({ completedMinutes: 30 }), week({ completedMinutes: 20 })], weeksSinceDeload: 0 });
    expect(d.action).toBe("step_back");
    expect(d.toLevel).toBe(2);
    expect(d.rationale.join(" ")).toMatch(/not that you failed/);
  });
  it("responds to overtraining signals", () => {
    const d = evaluateProgression({ level: 5, weeksAtLevel: 4, programWeek: 12, recentWeeks: [week(), week({ avgRpe: 8.5, maxSoreness: 8, avgSleepHours: 5.5 })], weeksSinceDeload: 1 });
    expect(["deload", "step_back"]).toContain(d.action);
    expect(d.overtrainingSignals.length).toBeGreaterThanOrEqual(2);
  });
  it("pauses on safety hold", () => {
    expect(evaluateProgression({ level: 5, weeksAtLevel: 4, programWeek: 12, recentWeeks: [week({ safetyHold: true })], weeksSinceDeload: 1 }).action).toBe("pause");
  });
  it("schedules deloads in later phases", () => {
    expect(evaluateProgression({ level: 7, weeksAtLevel: 2, programWeek: 20, recentWeeks: [week(), week()], weeksSinceDeload: 3 }).action).toBe("deload");
  });
  it("eases back after breaks", () => {
    expect(returnFromBreak(5, 3).toLevel).toBe(5);
    expect(returnFromBreak(5, 10).toLevel).toBe(4);
    expect(returnFromBreak(5, 30).toLevel).toBe(3);
  });
});

describe("rescheduling missed workouts", () => {
  const plan = generateWeekPlan({ weekStart: MONDAY, level: 3, availability });
  it("moves at most one session and never doubles up key sessions", () => {
    const missed = plan.sessions.filter((s) => s.date <= "2026-12-16" && (s.kind === "ride" || s.kind === "strength"));
    const r = rescheduleMissed(plan.sessions, missed, "2026-12-17", 0, 45);
    expect(r.moves.length).toBeLessThanOrEqual(1);
    for (const m of r.moves) {
      const sameDayKey = plan.sessions.filter((s) => s.date === m.to && (s.kind === "ride" || s.kind === "strength"));
      expect(sameDayKey).toHaveLength(0);
      expect(weekday(m.to)).not.toBe(0);
    }
    expect(r.message).not.toMatch(/make up for|punish/i);
  });
  it("lets sessions go when nothing fits", () => {
    const missed: PlannedSession[] = plan.sessions.filter((s) => s.kind === "ride").slice(0, 1);
    const r = rescheduleMissed(plan.sessions, missed, "2026-12-20", 0, 45); // only Sunday (rest) left
    expect(r.moves).toHaveLength(0);
    expect(r.dropped).toHaveLength(1);
  });
});

describe("class recommendations", () => {
  const search = generateWeekPlan({ weekStart: MONDAY, level: 1, availability }).sessions.find((s) => s.kind === "ride")!.classSearch!;
  const prefs = { favoriteInstructors: ["Coach B"], dislikedInstructors: ["Coach Z"], musicGenres: ["80s"], explicitOk: false };
  const c = (o: Partial<CatalogClass>): CatalogClass => ({ id: "x", title: "15 min Low Impact Ride", instructorName: "Coach A", durationSec: 900, discipline: "cycling", difficultyEstimate: 5.2, classTypes: ["Low Impact"], url: pelotonClassUrl("cycling", o.id ?? "x"), ...o });

  it("never fabricates: empty catalog → not verified, search guide instead", () => {
    const r = recommendClasses(search, [], prefs, []);
    expect(r.verified).toBe(false);
    expect(r.primary).toBeNull();
    expect(r.searchGuide).toMatch(/Peloton app/);
  });
  it("filters unsafe/unsuitable classes and prefers favorites", () => {
    const catalog = [
      c({ id: "a" }),
      c({ id: "b", instructorName: "Coach B" }),
      c({ id: "hiit", title: "15 min HIIT Ride", classTypes: ["HIIT & Hills"], difficultyEstimate: 8.9 }),
      c({ id: "z", instructorName: "Coach Z" }),
      c({ id: "long", durationSec: 2700 }),
      c({ id: "explicit", isExplicit: true }),
    ];
    const r = recommendClasses(search, catalog, prefs, []);
    expect(r.verified).toBe(true);
    expect(r.primary!.cls.id).toBe("b");
    const ids = [r.primary!, ...r.alternatives].map((s) => s.cls.id);
    expect(ids).not.toContain("hiit");
    expect(ids).not.toContain("z");
    expect(ids).not.toContain("long");
    expect(ids).not.toContain("explicit");
  });
  it("penalizes classes taken recently", () => {
    const r = recommendClasses(search, [c({ id: "a" }), c({ id: "b2", instructorName: "Coach C" })], prefs, [{ classId: "a", instructor: "Coach A", rpe: 5, daysAgo: 3 }]);
    expect(r.primary!.cls.id).toBe("b2");
  });
  it("builds canonical class URLs", () => {
    expect(pelotonClassUrl("cycling", "abc123")).toBe("https://members.onepeloton.com/classes/cycling?modal=classDetailsModal&classId=abc123");
  });
});

describe("searchGuide difficulty wording", () => {
  it("leaves out the difficulty sentence when any difficulty is fine", async () => {
    const { searchGuide } = await import("@/core/training/classes");
    const g = searchGuide({ discipline: "stretching", durationMin: 5, classTypes: ["Full Body"], excludedClassTypes: [], maxDifficulty: 10 });
    expect(g).not.toMatch(/difficulty/);
    expect(searchGuide({ discipline: "cycling", durationMin: 20, classTypes: ["Low Impact"], excludedClassTypes: [], maxDifficulty: 6.5 })).toMatch(/about 7 or lower/);
  });
});

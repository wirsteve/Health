import { describe, expect, it } from "vitest";
import { dailyPlan, type DailyPlanInput, type PlanSession } from "@/core/coach/daily-plan";
import { assessReadiness, applyReadiness } from "@/core/training/readiness";
import { generateWeekPlan } from "@/core/training/program";
import { computeTargets } from "@/core/nutrition/targets";
import { estimateMaintenance } from "@/core/nutrition/adaptive";
import { weeklyConsistency, fitnessVerdict } from "@/core/analytics/progress";
import { addDays, reviewWeekStart } from "@/core/dates";

const ride: PlanSession = {
  id: 1, kind: "ride", title: "Easy endurance ride", minutes: 30, intensity: "moderate", rpeTarget: "5–6 out of 10",
  talkTest: "You can talk in short sentences.", status: "planned", adjustmentNote: null, shortest: { minutes: 10, title: "10-minute low-impact ride" },
};
const plan = (over: Partial<DailyPlanInput> = {}) =>
  dailyPlan({
    date: "2026-03-31",
    safety: { hold: false, reason: null, lightOnly: false },
    sessions: [ride],
    checkin: { done: true, readiness: "green", sleepHours: 7.5, soreness: 2 },
    body: { status: "usual", headline: "In your usual range.", items: [], daysOfData: 30, daysNeeded: 14, evidence: [] },
    recent: { daysSinceLastWorkout: 2, yesterdayRpe: null, yesterdaySoreness: null, sessionsLast7: 3, doneToday: [] },
    sleep: { lastNight: 7.3, avg7: 7.1, nights7: 7 },
    movement: { avgSteps7: 6200, daysWithSteps: 7, stepsToday: 1200 },
    weight: { daysSinceWeighIn: 1, weighedToday: false },
    food: { hasTargets: true, proteinTargetG: 170, fiberTargetG: 35, yesterday: null, logsToday: 0, daysLogged7: 6 },
    data: { sync: "ok", historyThin: false },
    workday: true,
    changes: [],
    ...over,
  });

describe("a red check-in on a rest day", () => {
  it("says rest and recover, with no step goal", () => {
    const p = plan({ sessions: [], checkin: { done: true, readiness: "red", sleepHours: 4, soreness: 8, note: "Poor sleep and high soreness." } });
    expect(p.mode).toBe("recover");
    expect(p.headline).toMatch(/rest and recover/i);
    expect(p.why[0]).toMatch(/poor sleep/i);
    expect(p.checklist.some((c) => /steps/i.test(c.label))).toBe(false);
  });
});

describe("readiness adjustments", () => {
  const availability = { availableDays: [1, 2, 3, 4, 5, 6], restDay: 0, typicalMinutes: 30, busyDayMinutes: 15 };
  const week = generateWeekPlan({ weekStart: "2026-03-30", level: 4, availability });
  it("an eased strength session gets the easier effort numbers and talk test", () => {
    const strength = week.sessions.find((s) => s.kind === "strength" && s.intensity !== "easy" && s.intensity !== "recovery");
    expect(strength).toBeDefined();
    if (!strength) return;
    const adj = applyReadiness(strength, assessReadiness({ sleepHours: 5.5, energy: 2, soreness: 3 }));
    expect(adj.intensity).not.toBe(strength.intensity);
    expect(adj.rpeTarget).not.toBe(strength.rpeTarget);
    expect(adj.detail.talkTest).not.toBe(strength.detail.talkTest);
  });
  it("a recovery mobility swap carries its own talk test", () => {
    const moderate = week.sessions.find((s) => s.kind === "ride" && s.intensity === "moderate")!;
    const adj = applyReadiness(moderate, assessReadiness({ sleepHours: 4, energy: 1, soreness: 8 }));
    expect(adj.kind).toBe("mobility");
    expect(adj.detail.talkTest).toMatch(/breathe/i);
  });
});

describe("calorie target cap", () => {
  const inputs = { sex: "male" as const, ageYears: 40, heightCm: 178, weightKg: 95, occupationActivity: "sedentary" as const, plannedExerciseMinPerWeek: 150 };
  it("a capped calorie number flows into the macros", () => {
    const free = computeTargets(inputs);
    const capped = computeTargets(inputs, { calories: free.calories + 150 });
    expect(capped.calories).toBe(free.calories + 150);
    expect(capped.carbsG).toBeGreaterThan(free.carbsG);
  });
  it("the floor still applies", () => {
    expect(computeTargets(inputs, { calories: 800 }).calories).toBeGreaterThanOrEqual(1500);
  });
});

describe("adaptive maintenance", () => {
  it("a steady loss gives the true expenditure (no smoothing lag)", () => {
    const today = "2026-03-31";
    const intake = Array.from({ length: 28 }, (_, i) => ({ date: addDays(today, -i), kcal: 2000, complete: true }));
    // 500 kcal/day below a 2,500 maintenance: 500/7700 kg a day.
    const weights = Array.from({ length: 28 }, (_, i) => ({ date: addDays(today, -i), weightKg: 95 - ((27 - i) * 500) / 7700 }));
    expect(estimateMaintenance(intake, weights, today).observedMaintenance).toBe(2500);
  });
});

describe("weekly review week", () => {
  it("covers this week on Sunday and last week otherwise", () => {
    expect(reviewWeekStart("2026-04-05")).toBe("2026-03-30"); // Sunday
    expect(reviewWeekStart("2026-04-06")).toBe("2026-03-30"); // Monday
    expect(reviewWeekStart("2026-04-08")).toBe("2026-03-30"); // Wednesday
  });
});

describe("progress", () => {
  it("a moved session counts once", () => {
    const planned = [
      { date: "2026-03-31", kind: "ride", targetMinutes: 30, status: "moved" },
      { date: "2026-04-01", kind: "ride", targetMinutes: 30, status: "completed" },
    ];
    const w = weeklyConsistency(planned, [], 1, "2026-04-02")[0]!;
    expect(w.plannedSessions).toBe(1);
    expect(w.completionRate).toBe(1);
  });
  it("the average leaves out the unfinished week", () => {
    const wk = (aerobicMinutes: number) => ({ weekStart: "", plannedMinutes: 0, completedMinutes: 0, plannedSessions: 0, completedSessions: 0, completionRate: 0, aerobicMinutes, strengthSessions: 0 });
    const out = fitnessVerdict([], [wk(120), wk(120), wk(10)], { longestRideMin: 0, longestEasyRideMin: 0, ridesOver30: 0 }, null, null);
    expect(out.join(" ")).toMatch(/Recent average: 120 aerobic minutes/);
  });
});

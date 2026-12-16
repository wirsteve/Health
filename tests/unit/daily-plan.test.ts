import { describe, expect, it } from "vitest";
import { dailyPlan, stepGoal, type DailyPlanInput, type PlanSession } from "@/core/coach/daily-plan";
import type { BodySignals } from "@/core/training/body-signals";
import { EVIDENCE } from "@/core/evidence";

const ride: PlanSession = {
  id: 1,
  kind: "ride",
  title: "Easy endurance ride",
  minutes: 30,
  intensity: "moderate",
  rpeTarget: "5–6 out of 10",
  talkTest: "You can talk in short sentences.",
  status: "planned",
  adjustmentNote: null,
  shortest: { minutes: 10, title: "10-minute low-impact ride" },
};

const usual: BodySignals = { status: "usual", headline: "In your usual range.", items: [], daysOfData: 30, daysNeeded: 14, evidence: [] };

function input(over: Partial<DailyPlanInput> = {}): DailyPlanInput {
  return {
    date: "2026-03-31",
    safety: { hold: false, reason: null, lightOnly: false },
    sessions: [ride],
    checkin: { done: true, readiness: "green", sleepHours: 7.5, soreness: 2 },
    body: usual,
    recent: { daysSinceLastWorkout: 2, yesterdayRpe: null, yesterdaySoreness: null, sessionsLast7: 3, doneToday: [] },
    sleep: { lastNight: 7.3, avg7: 7.1, nights7: 7 },
    movement: { avgSteps7: 6200, daysWithSteps: 7, stepsToday: 1200 },
    weight: { daysSinceWeighIn: 1, weighedToday: false },
    food: { hasTargets: true, proteinTargetG: 170, fiberTargetG: 35, yesterday: { kcal: 2100, kcalTarget: 2200, proteinG: 160, fiberG: 30 }, logsToday: 0, daysLogged7: 6 },
    data: { sync: "ok", historyThin: false },
    workday: true,
    changes: [],
    ...over,
  };
}

describe("step goal", () => {
  it("needs four days of steps", () => {
    expect(stepGoal(6000, 3)).toBeNull();
    expect(stepGoal(null, 7)).toBeNull();
  });
  it("is your average plus 1,000, rounded to 500, between 3,000 and 10,000", () => {
    expect(stepGoal(6200, 7)).toBe(7000);
    expect(stepGoal(1200, 7)).toBe(3000);
    expect(stepGoal(12_000, 7)).toBe(10_000);
  });
});

describe("daily plan", () => {
  it("trains as planned on a normal day and says why", () => {
    const p = dailyPlan(input());
    expect(p.mode).toBe("train");
    expect(p.headline).toBe("Easy endurance ride, 30 min");
    expect(p.minutes).toBe(30);
    expect(p.effort).toEqual({ label: "Moderate", rpe: "5–6", talkTest: "You can talk in short sentences." });
    expect(p.why.join(" ")).toContain("3 in the last 7 days");
    expect(p.why.join(" ")).toContain("usual range");
    expect(p.shorter).toBe("Short on time? 10-minute low-impact ride, still counts.");
    const other = dailyPlan(input({ sessions: [{ ...ride, shortest: { minutes: 7, title: "Busy-day strength" } }] }));
    expect(other.shorter).toBe("Short on time? Busy-day strength, 7 min, still counts.");
    expect(p.recovery).toMatch(/stretching|walk/);
  });

  it("is deterministic", () => {
    expect(dailyPlan(input())).toEqual(dailyPlan(input()));
  });

  it("pauses everything under a safety hold and offers no shorter workout", () => {
    const p = dailyPlan(input({ safety: { hold: true, reason: "You reported chest pain.", lightOnly: false } }));
    expect(p.mode).toBe("paused");
    expect(p.why[0]).toBe("You reported chest pain.");
    expect(p.shorter).toBeNull();
    expect(p.effort).toBeNull();
    expect(p.checklist.find((c) => c.key === "workout")).toBeUndefined();
    expect(p.checklist.find((c) => c.key === "checkin")).toBeUndefined();
  });

  it("follows a red check-in to recovery", () => {
    const p = dailyPlan(input({ checkin: { done: true, readiness: "red", sleepHours: 4, soreness: 8 }, sessions: [{ ...ride, title: "Recovery stretch", minutes: 10, intensity: "recovery", adjustmentNote: "Swapped for recovery: poor sleep and high soreness." }] }));
    expect(p.mode).toBe("recover");
    expect(p.why[0]).toContain("Swapped for recovery");
    expect(p.recovery).toContain("10-minute walk");
  });

  it("caps effort to easy on a yellow check-in", () => {
    const p = dailyPlan(input({ checkin: { done: true, readiness: "yellow", sleepHours: 6, soreness: 4 } }));
    expect(p.mode).toBe("easier");
    expect(p.effort?.label).toBe("Easy");
    expect(p.effort?.rpe).toBe("3–4");
  });

  it("wearables alone only soften the day, and the check-in still decides", () => {
    const low: BodySignals = { ...usual, status: "low", headline: "Heart rate variability is below your usual range.", evidence: ["plews2013"] };
    const p = dailyPlan(input({ checkin: { done: false, readiness: null, sleepHours: null, soreness: null }, body: low }));
    expect(p.mode).toBe("easier");
    expect(p.minutes).toBe(10);
    expect(p.effort?.label).toBe("Easy");
    expect(p.why[0]).toContain("Your check-in decides");
    expect(p.evidence).toContain("plews2013");
    expect(p.missing.map((x) => x.text).join(" ")).toContain("No check-in yet");
  });

  it("never makes the day harder from a good wearable reading", () => {
    const p = dailyPlan(input({ sessions: [{ ...ride, intensity: "easy", rpeTarget: "3–4 out of 10" }] }));
    expect(p.effort?.label).toBe("Easy");
    expect(p.minutes).toBe(30);
  });

  it("eases off after a hard day when there's no check-in yet", () => {
    const p = dailyPlan(input({ checkin: { done: false, readiness: null, sleepHours: null, soreness: null }, recent: { daysSinceLastWorkout: 1, yesterdayRpe: 9, yesterdaySoreness: null, sessionsLast7: 4, doneToday: [] } }));
    expect(p.mode).toBe("easier");
    expect(p.why.join(" ")).toContain("effort 9/10");
  });

  it("restarts with the short version after five days off, without a backlog", () => {
    const p = dailyPlan(input({ recent: { daysSinceLastWorkout: 6, yesterdayRpe: null, yesterdaySoreness: null, sessionsLast7: 0, doneToday: [] } }));
    expect(p.headline).toBe("Restart: Easy endurance ride, 10 min");
    expect(p.minutes).toBe(10);
    expect(p.why[0]).toContain("nothing needs making up");
    expect(p.shorter).toBeNull();
  });

  it("shows only the effort range, whatever text follows it", () => {
    const p = dailyPlan(input({ sessions: [{ ...ride, kind: "strength", rpeTarget: "5–6 out of 10 — finish each set with 2–3 reps still in the tank" }] }));
    expect(p.effort?.rpe).toBe("5–6");
    expect(dailyPlan(input({ sessions: [{ ...ride, rpeTarget: "—" }] })).effort?.rpe).toBeNull();
  });

  it("keeps intensity light while clearance is pending", () => {
    const p = dailyPlan(input({ safety: { hold: false, reason: null, lightOnly: true } }));
    expect(p.effort?.label).toBe("Easy");
    expect(p.why.join(" ")).toContain("medical clearance");
  });

  it("recognises a workout already done today", () => {
    const p = dailyPlan(input({ sessions: [{ ...ride, status: "completed" }], recent: { daysSinceLastWorkout: 0, yesterdayRpe: null, yesterdaySoreness: null, sessionsLast7: 4, doneToday: [{ title: "30 min Low Impact Ride", minutes: 30, source: "apple_health" }] } }));
    expect(p.mode).toBe("done");
    expect(p.why[0]).toContain("recognised from Apple Health");
    expect(p.checklist.find((c) => c.key === "workout")?.done).toBe(true);
  });

  it("suggests a walk sized to your steps on a rest day", () => {
    const p = dailyPlan(input({ sessions: [{ ...ride, kind: "rest", title: "Rest" }] }));
    expect(p.mode).toBe("rest");
    expect(p.headline).toBe("Rest day: an easy walk, about 7,000 steps");
    expect(p.sessionId).toBeNull();
  });

  it("says what changed since yesterday", () => {
    const p = dailyPlan(input({ sleep: { lastNight: 5.4, avg7: 7.0, nights7: 7 }, changes: ["Yesterday: Ride, 20 min (from Apple Health)."] }));
    expect(p.changes[0]).toContain("Yesterday: Ride");
    expect(p.changes[1]).toBe("You slept 5.4 h, 1.6 h less than your recent average.");
  });

  it("lists what's missing instead of guessing", () => {
    const p = dailyPlan(
      input({
        data: { sync: "never", historyThin: true },
        weight: { daysSinceWeighIn: null, weighedToday: false },
        food: { hasTargets: true, proteinTargetG: 170, fiberTargetG: 35, yesterday: null, logsToday: 0, daysLogged7: 1 },
      }),
    );
    const m = p.missing.map((x) => x.text).join(" ");
    expect(m).toContain("isn't sending yet");
    expect(m).toContain("past year");
    expect(m).toContain("food logs");
    expect(m).toContain("No weigh-in");
  });

  describe("one nutrition priority", () => {
    it("asks for a meal log before judging food", () => {
      const p = dailyPlan(input({ food: { ...input().food, daysLogged7: 1, yesterday: null } }));
      expect(p.nutrition.text).toContain("Log one meal");
    });
    it("goes after protein when it was short", () => {
      const p = dailyPlan(input({ food: { ...input().food, yesterday: { kcal: 2000, kcalTarget: 2200, proteinG: 90, fiberG: 30 } } }));
      expect(p.nutrition.text).toContain("protein");
      expect(p.nutrition.why).toContain("90 g of your 170 g");
    });
    it("never says to eat less after a big day", () => {
      const p = dailyPlan(input({ food: { ...input().food, yesterday: { kcal: 2900, kcalTarget: 2200, proteinG: 165, fiberG: 33 } } }));
      expect(p.nutrition.text).toContain("nothing to make up for");
    });
    it("never recommends nuts", () => {
      for (const y of [null, { kcal: 2000, kcalTarget: 2200, proteinG: 90, fiberG: 30 }, { kcal: 2000, kcalTarget: 2200, proteinG: 165, fiberG: 10 }]) {
        const p = dailyPlan(input({ food: { ...input().food, yesterday: y } }));
        expect(p.nutrition.text.toLowerCase()).not.toMatch(/nut|almond|peanut|cashew|walnut|pecan/);
      }
    });
  });

  describe("one lifestyle step", () => {
    it("puts short sleep first", () => {
      const p = dailyPlan(input({ sleep: { lastNight: 6, avg7: 6.1, nights7: 6 } }));
      expect(p.lifestyle.text).toContain("winding down");
    });
    it("then low steps, then desk breaks on a workday", () => {
      expect(dailyPlan(input()).lifestyle.text).toContain("10-minute walk");
      expect(dailyPlan(input({ movement: { avgSteps7: 9000, daysWithSteps: 7, stepsToday: 0 } })).lifestyle.text).toContain("every 30–60 minutes");
      expect(dailyPlan(input({ workday: false, movement: { avgSteps7: 9000, daysWithSteps: 7, stepsToday: 0 } })).lifestyle.text).toContain("daylight");
    });
  });

  it("builds a checklist of things that can be done today", () => {
    const p = dailyPlan(input({ movement: { avgSteps7: 6200, daysWithSteps: 7, stepsToday: 7400 }, weight: { daysSinceWeighIn: 3, weighedToday: false } }));
    const keys = p.checklist.map((c) => c.key);
    expect(keys).toEqual(["checkin", "workout", "steps", "weigh", "food"]);
    expect(p.checklist.find((c) => c.key === "steps")?.done).toBe(true);
    expect(p.checklist.find((c) => c.key === "checkin")?.done).toBe(true);
  });

  it("cites only known evidence", () => {
    const all = [dailyPlan(input()), dailyPlan(input({ sessions: [] })), dailyPlan(input({ safety: { hold: true, reason: null, lightOnly: false } })), dailyPlan(input({ recent: { daysSinceLastWorkout: 9, yesterdayRpe: null, yesterdaySoreness: null, sessionsLast7: 0, doneToday: [] } }))];
    for (const p of all) for (const e of p.evidence) expect(EVIDENCE[e as keyof typeof EVIDENCE], e).toBeDefined();
  });
});

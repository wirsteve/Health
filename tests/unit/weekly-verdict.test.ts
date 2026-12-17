import { describe, expect, it } from "vitest";
import { weeklyVerdict, type VerdictInput } from "@/core/coach/weekly-verdict";

const base: VerdictInput = { planned: 3, completed: 3, workouts: 3, streakWeeks: 1, obstacles: [], patterns: [] };

describe("the coach's read of the week (D-066)", () => {
  it("never shames a missed week, and the focus is to start again small", () => {
    const v = weeklyVerdict({ ...base, completed: 0, workouts: 0 });
    expect(v.headline).toMatch(/0 of 3/);
    expect(v.headline).toMatch(/nothing carries over/);
    expect(v.headline).not.toMatch(/fail|should|lazy|disappoint/i);
    expect(v.focus).toMatch(/first session/);
  });

  it("calls a full week a full week, and credits extra workouts", () => {
    expect(weeklyVerdict(base).headline).toBe("3 of 3 sessions: a full week.");
    expect(weeklyVerdict({ ...base, workouts: 4 }).headline).toMatch(/Plus 1 extra workout/);
    expect(weeklyVerdict({ ...base, completed: 2 }).headline).toMatch(/habit held/);
  });

  it("names the streak from two weeks, and the obstacles by count", () => {
    expect(weeklyVerdict(base).streak).toBeNull();
    expect(weeklyVerdict({ ...base, streakWeeks: 3 }).streak).toBe("3 weeks in a row with at least one workout.");
    expect(weeklyVerdict({ ...base, streakWeeks: 8 }).streak).toMatch(/habit forming/);
    expect(weeklyVerdict({ ...base, obstacles: ["tired", "no_time", "no_time"] }).inTheWay).toBe("No time (2), Too tired");
  });

  it("picks one focus: time trouble first, then a slipping weekday", () => {
    expect(weeklyVerdict({ ...base, completed: 1, obstacles: ["no_time", "no_time"] }).focus).toMatch(/busy week/);
    const slip = { key: "slip:4", title: "Thursdays are hard to fit", text: "", basis: "", suggestion: null };
    expect(weeklyVerdict({ ...base, completed: 2, patterns: [slip] }).focus).toMatch(/^Thursdays are hard to fit\. Do the short version/);
    expect(weeklyVerdict({ ...base, completed: 1, workouts: 1 }).focus).toMatch(/first two sessions/);
  });
});

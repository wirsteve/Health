import { describe, expect, it } from "vitest";
import { guidedSteps, setsLine, suggestedFeel, type LoggedSet } from "@/core/training/guided";
import type { RoutineDef } from "@/core/types";

const routine = (kind: RoutineDef["kind"], blocks: RoutineDef["blocks"]): RoutineDef => ({ key: `t-${kind}`, title: "Test", kind, minutes: 10, level: 1, blocks, notes: [] }) as unknown as RoutineDef;
const set = (reps: number | null, extra: Partial<LoggedSet> = {}): LoggedSet => ({ exerciseKey: "knee_pushup", set: 1, reps, seconds: null, easier: false, ...extra });

describe("guided workout steps (D-065)", () => {
  it("runs a same-sets, short-rest workout as rounds and rests between sets but not after the last", () => {
    const main = routine("strength", [
      { exerciseKey: "chair_sit_to_stand", sets: 2, reps: 10, restSec: 45 },
      { exerciseKey: "knee_pushup", sets: 2, reps: 8, restSec: 45 },
    ]);
    const s = guidedSteps({ main });
    expect(s.map((x) => `${x.exerciseKey}:${x.set}`)).toEqual(["chair_sit_to_stand:1", "knee_pushup:1", "chair_sit_to_stand:2", "knee_pushup:2"]);
    expect(s.map((x) => x.restSec)).toEqual([45, 45, 45, 0]);
    expect(s.every((x) => x.rated && x.part === "Workout")).toBe(true);
    expect(s[1]!.easier?.key).toBe("incline_pushup");
    // Cues take turns across sets.
    expect(s[0]!.cue).not.toBe(s[2]!.cue);
  });

  it("does all sets of a move first when the rest is long or sets differ", () => {
    const main = routine("strength", [
      { exerciseKey: "chair_sit_to_stand", sets: 3, reps: 10, restSec: 90 },
      { exerciseKey: "knee_pushup", sets: 3, reps: 8, restSec: 90 },
    ]);
    expect(guidedSteps({ main }).map((x) => `${x.exerciseKey}:${x.set}`)).toEqual(["chair_sit_to_stand:1", "chair_sit_to_stand:2", "chair_sit_to_stand:3", "knee_pushup:1", "knee_pushup:2", "knee_pushup:3"]);
  });

  it("warm-up and cool-down flow straight on and aren't rated; unknown moves are left out", () => {
    const s = guidedSteps({
      warmup: routine("warmup", [{ exerciseKey: "marching_in_place", sets: 1, seconds: 60, restSec: 0 }]),
      main: routine("strength", [{ exerciseKey: "glute_bridge", sets: 1, reps: 10, restSec: 30 }, { exerciseKey: "made_up_move", sets: 1, reps: 5, restSec: 30 }]),
      cooldown: routine("cooldown", [{ exerciseKey: "hamstring_stretch", sets: 1, seconds: 30, restSec: 0, perSide: true }]),
    });
    expect(s.map((x) => x.part)).toEqual(["Warm-up", "Workout", "Cool-down"]);
    expect(s.map((x) => x.rated)).toEqual([false, true, false]);
    expect(s.every((x) => x.restSec === 0)).toBe(true);
    expect(s[2]!.perSide).toBe(true);
  });
});

describe("logged reps suggest how a move felt", () => {
  const target = { reps: 8, seconds: null };
  it("2 or more over on every set reads as too easy", () => {
    expect(suggestedFeel(target, [set(10), set(11)])).toBe("easy");
    expect(suggestedFeel(target, [set(10), set(9)])).toBe("right");
  });
  it("3 or more short, or the easier version, reads as too hard", () => {
    expect(suggestedFeel(target, [set(8), set(5)])).toBe("hard");
    expect(suggestedFeel(target, [set(8), set(6)])).toBe("right");
    expect(suggestedFeel(target, [set(10, { easier: true })])).toBe("hard");
  });
  it("timed holds: well short is too hard, otherwise about right; nothing logged, no suggestion", () => {
    const hold = { reps: null, seconds: 30 };
    expect(suggestedFeel(hold, [set(null, { seconds: 15 })])).toBe("hard");
    expect(suggestedFeel(hold, [set(null, { seconds: 30 })])).toBe("right");
    expect(suggestedFeel(target, [])).toBeNull();
  });
  it("says what was done last time", () => {
    expect(setsLine([set(8), set(8), set(7)])).toBe("8, 8, 7 reps");
    expect(setsLine([set(null, { seconds: 30 }), set(null, { seconds: 25 })])).toBe("30, 25 s");
    expect(setsLine([set(8, { easier: true })])).toBe("8 reps (easier version)");
    expect(setsLine([])).toBeNull();
  });
});

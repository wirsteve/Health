import { describe, expect, it } from "vitest";
import { feltBlock, stepsFrom, withFeel, FEEL_EVIDENCE, type Feel } from "@/core/training/move-feel";
import { getRoutine } from "@/core/training/routines";
import { EVIDENCE } from "@/core/evidence";
import type { RoutineBlock } from "@/core/types";

const hist = (m: Record<string, Feel[]>) => (k: string) => m[k] ?? [];
const block = (exerciseKey: string, o: Partial<RoutineBlock> = {}): RoutineBlock => ({ exerciseKey, sets: 2, reps: 8, restSec: 60, ...o });

describe("answers to steps", () => {
  it("needs two easy answers in a row for one step up", () => {
    expect(stepsFrom(["easy"])).toBe(0);
    expect(stepsFrom(["easy", "easy"])).toBe(1);
    expect(stepsFrom(["easy", "right", "easy"])).toBe(0);
    expect(stepsFrom(["easy", "easy", "easy", "easy"])).toBe(2);
  });
  it("steps down after a single hard answer, and stays clamped", () => {
    expect(stepsFrom(["hard"])).toBe(-1);
    expect(stepsFrom(["easy", "easy", "hard"])).toBe(0);
    expect(stepsFrom(Array(20).fill("hard"))).toBe(-3);
    expect(stepsFrom(Array(40).fill("easy"))).toBe(4);
  });
  it("about right changes nothing", () => {
    expect(stepsFrom(["right", "right", "right"])).toBe(0);
  });
});

describe("a move's dose", () => {
  it("adds two reps after two easy sessions and takes two off after a hard one", () => {
    expect(feltBlock(block("glute_bridge"), hist({ glute_bridge: ["easy", "easy"] })).block.reps).toBe(10);
    const down = feltBlock(block("glute_bridge"), hist({ glute_bridge: ["hard"] }));
    expect(down.block.reps).toBe(6);
    expect(down.note).toMatch(/2 fewer reps/);
  });
  it("adds time to holds and never goes below 10 seconds", () => {
    expect(feltBlock(block("forearm_plank", { reps: undefined, seconds: 20 }), hist({ forearm_plank: ["easy", "easy"] })).block.seconds).toBe(30);
    expect(feltBlock(block("wall_sit", { reps: undefined, seconds: 15 }), hist({ wall_sit: ["hard", "hard"] })).block.seconds).toBe(10);
  });
  it("moves up to the harder version past the top step", () => {
    const f = feltBlock(block("wall_pushup"), hist({ wall_pushup: Array(8).fill("easy") }));
    expect(f.block.exerciseKey).toBe("incline_pushup");
    expect(f.block.sets).toBe(2);
    expect(f.note).toMatch(/Moved up to incline push-up/);
  });
  it("swaps to the easier version past the bottom step", () => {
    const f = feltBlock(block("incline_pushup"), hist({ incline_pushup: ["hard", "hard", "hard"] }));
    expect(f.block.exerciseKey).toBe("wall_pushup");
    expect(f.note).toMatch(/felt too hard/);
  });
  it("goes back to the original at its top dose if the harder version is then too hard", () => {
    const f = feltBlock(block("wall_pushup"), hist({ wall_pushup: Array(8).fill("easy"), incline_pushup: ["hard", "hard", "hard"] }));
    expect(f.block.exerciseKey).toBe("wall_pushup");
    expect(f.block.reps).toBe(14);
  });
  it("never moves up to a version flagged for a sore joint", () => {
    const f = feltBlock(block("wall_pushup"), hist({ wall_pushup: Array(8).fill("easy") }), new Set(["wrist_pain", "shoulder_pain"]));
    expect(f.block.exerciseKey).toBe("wall_pushup");
  });
  it("never earns the kettlebell swing early: it comes on the plan's schedule", () => {
    const f = feltBlock(block("kettlebell_deadlift", { load: "your 15 lb kettlebell" }), hist({ kettlebell_deadlift: Array(10).fill("easy") }));
    expect(f.block.exerciseKey).toBe("kettlebell_deadlift");
    expect(f.block.reps).toBe(14);
  });
});

describe("a routine", () => {
  it("changes only strength routines and notes each change", () => {
    const r = getRoutine("strength_l1_a")!;
    const first = r.blocks[0]!.exerciseKey;
    const out = withFeel(r, hist({ [first]: ["easy", "easy"] }));
    expect(out.routine.blocks[0]!.reps).toBe((r.blocks[0]!.reps ?? 0) + 2);
    expect(Object.keys(out.notes)).toEqual([first]);
    const m = getRoutine("mobility_bedtime_8")!;
    expect(withFeel(m, () => ["hard", "hard", "hard"]).routine).toBe(m);
  });
  it("returns the same routine when nothing changes", () => {
    const r = getRoutine("strength_l2_b")!;
    expect(withFeel(r, () => []).routine).toBe(r);
  });
  it("never swaps a move into one already in the routine", () => {
    const r = getRoutine("strength_l4_a")!; // has bodyweight squats and other lower moves
    const out = withFeel(r, () => Array(10).fill("hard"));
    const keys = out.routine.blocks.map((b) => b.exerciseKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("cites its evidence", () => {
    for (const id of FEEL_EVIDENCE) expect(EVIDENCE[id]).toBeDefined();
  });
});

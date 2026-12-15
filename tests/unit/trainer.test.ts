import { describe, expect, it } from "vitest";
import { doseOf, trainerWorkout, videoSearchUrl, TRAINER_EVIDENCE } from "@/core/training/trainer";
import { getRoutine, ROUTINES } from "@/core/training/routines";
import { EVIDENCE } from "@/core/evidence";

describe("trainer's workout", () => {
  it("writes each dose the way a coach says it", () => {
    expect(doseOf({ exerciseKey: "x", sets: 2, reps: 8, restSec: 45 })).toBe("2 × 8");
    expect(doseOf({ exerciseKey: "x", sets: 1, seconds: 30, restSec: 0, perSide: true })).toBe("1 × 30 sec each side");
  });

  it("turns the busy-day routine into rounds with a rest and easier versions", () => {
    const w = trainerWorkout(getRoutine("strength_busy_7")!);
    expect(w.moves.map((m) => m.name)).toHaveLength(4);
    expect(w.rounds).toBeNull(); // the last move is a single set
    expect(w.restSec).toBe(45);
    expect(w.intro).toBe("4 moves. Rest about 45 seconds between sets.");
    expect(w.moves.find((m) => m.exerciseKey === "wall_pushup")?.dose).toBe("2 × 8");
  });

  it("says go light on a lighter day", () => {
    expect(trainerWorkout(getRoutine("strength_busy_10")!, { light: true }).intro).toMatch(/^Go light today/);
  });

  it("covers every move of every strength and stretching routine", () => {
    for (const r of ROUTINES.filter((x) => x.kind === "strength" || x.kind === "mobility")) {
      const w = trainerWorkout(r);
      expect(w.moves.length).toBe(r.blocks.length);
      for (const m of w.moves) expect(m.dose).toMatch(/^\d+ × /);
    }
  });

  it("links a video search, never a specific video, and cites real evidence", () => {
    const u = new URL(videoSearchUrl("Incline push-up (hands on counter)"));
    expect(u.hostname).toBe("www.youtube.com");
    expect(u.pathname).toBe("/results");
    expect(u.searchParams.get("search_query")).toBe("Incline push-up exercise how to");
    for (const id of TRAINER_EVIDENCE) expect(EVIDENCE[id]).toBeDefined();
  });
});

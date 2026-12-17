/**
 * The guided workout (D-065): the session's warm-up, workout and cool-down
 * turned into one set at a time, the way a trainer standing next to him would
 * run it. Logged reps feed the same progression as "how did it feel?" (D-046):
 * they only suggest an answer, which he can change before saving.
 *
 * Pure: no I/O.
 */
import type { RoutineDef } from "../types";
import { getExercise } from "./exercises";
import { cite } from "../evidence";
import type { Feel } from "./move-feel";

export interface GuidedStep {
  part: "Warm-up" | "Workout" | "Cool-down";
  exerciseKey: string;
  name: string;
  set: number;
  sets: number;
  reps: number | null;
  seconds: number | null;
  perSide: boolean;
  load: string | null;
  /** Rest after this step, in seconds (0: go straight on). */
  restSec: number;
  /** One coaching cue for this set; sets take turns through the move's cues. */
  cue: string | null;
  /** The easier version to drop to, if the move has one. */
  easier: { key: string; name: string; tip: string | null } | null;
  /** Strength moves in the main workout get a "how did it feel?" at the end. */
  rated: boolean;
}

export const GUIDED_EVIDENCE = cite("acsmResistance2009");

/**
 * Steps in order. The main workout runs as rounds (one set of each move, then
 * again) when every move has the same sets and a short rest, as the trainer
 * text says (trainer.ts); otherwise all sets of one move before the next.
 */
export function guidedSteps(parts: { warmup?: RoutineDef | null; main?: RoutineDef | null; cooldown?: RoutineDef | null }): GuidedStep[] {
  const out: GuidedStep[] = [];
  const add = (r: RoutineDef | null | undefined, part: GuidedStep["part"]) => {
    if (!r) return;
    const blocks = r.blocks.filter((b) => getExercise(b.exerciseKey));
    const sets = new Set(blocks.map((b) => b.sets));
    const rounds = part === "Workout" && blocks.length > 1 && sets.size === 1 && Math.max(...blocks.map((b) => b.restSec)) <= 60;
    const order: Array<[number, number]> = rounds
      ? Array.from({ length: blocks[0]!.sets }, (_, s) => blocks.map((_, bi) => [bi, s + 1] as [number, number])).flat()
      : blocks.flatMap((b, bi) => Array.from({ length: Math.max(1, b.sets) }, (_, s) => [bi, s + 1] as [number, number]));
    order.forEach(([bi, set], idx) => {
      const b = blocks[bi]!;
      const e = getExercise(b.exerciseKey)!;
      const easier = e.easier ? getExercise(e.easier) : undefined;
      const last = idx === order.length - 1;
      out.push({
        part,
        exerciseKey: b.exerciseKey,
        name: e.name,
        set,
        sets: Math.max(1, b.sets),
        reps: b.reps ?? null,
        seconds: b.seconds ?? null,
        perSide: Boolean(b.perSide),
        load: b.load ?? null,
        // Warm-up and cool-down flow straight on; in the workout, rest after every set but the very last.
        restSec: part === "Workout" && !last ? b.restSec : 0,
        cue: e.cues.length ? e.cues[(set - 1) % e.cues.length]! : null,
        easier: easier ? { key: easier.key, name: easier.name, tip: easier.howTo[0] ?? null } : null,
        rated: part === "Workout" && r.kind === "strength",
      });
    });
  };
  add(parts.warmup, "Warm-up");
  add(parts.main, "Workout");
  add(parts.cooldown, "Cool-down");
  return out;
}

export interface LoggedSet {
  exerciseKey: string;
  set: number;
  reps: number | null;
  seconds: number | null;
  /** Did the easier version instead. */
  easier: boolean;
}

/**
 * What the logged sets suggest for "how did it feel?". Two or more reps over
 * the target on every set reads as too easy (the 2-for-2 rule's signal); the
 * easier version, or a set three or more reps short, reads as too hard.
 * Otherwise about right. Null when nothing was logged for the move.
 */
export function suggestedFeel(target: { reps: number | null; seconds: number | null }, sets: LoggedSet[]): Feel | null {
  if (!sets.length) return null;
  if (sets.some((s) => s.easier)) return "hard";
  if (target.reps != null) {
    const reps = sets.map((s) => s.reps).filter((r): r is number => r != null);
    if (!reps.length) return null;
    if (reps.some((r) => r <= target.reps! - 3)) return "hard";
    if (reps.every((r) => r >= target.reps! + 2)) return "easy";
    return "right";
  }
  if (target.seconds != null) {
    const secs = sets.map((s) => s.seconds).filter((r): r is number => r != null);
    if (!secs.length) return null;
    if (secs.some((s) => s < target.seconds! * 0.7)) return "hard";
    return "right";
  }
  return null;
}

/** "8, 8, 7 reps" / "30, 25 s" for what was done last time. */
export function setsLine(sets: Array<{ reps: number | null; seconds: number | null; easier: boolean }>): string | null {
  if (!sets.length) return null;
  const reps = sets.every((s) => s.reps != null);
  const vals = sets.map((s) => (reps ? s.reps : s.seconds)).filter((v) => v != null);
  if (!vals.length) return null;
  return `${vals.join(", ")} ${reps ? "reps" : "s"}${sets.some((s) => s.easier) ? " (easier version)" : ""}`;
}

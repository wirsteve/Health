/**
 * The trainer listens: after each move the user says whether it was too
 * easy, about right or too hard, and the next session's dose follows.
 *
 * Rules (acsmResistance2009: progress gradually, by reps before anything
 * else, once the current work is comfortable on more than one session;
 * keep 2-3 reps in reserve):
 * - Two "too easy" in a row: one step up (+2 reps or +10 seconds).
 * - One "too hard": one step down (-2 reps or -10 seconds).
 * - Past the top step, swap to the move's harder version; past the bottom,
 *   to its easier version. Never a harder version flagged for a sore joint,
 *   needing gear the user hasn't got, or held back by the plan for later
 *   (the kettlebell swing waits for weeks of slow hinging, D-044).
 * - Only main strength moves change; warm-ups, cool-downs and stretching
 *   stay as written. Nothing here changes sets, rest or the weekly plan.
 */
import { cite } from "../evidence";
import type { RoutineBlock, RoutineDef } from "../types";
import { getExercise } from "./exercises";

export type Feel = "easy" | "right" | "hard";

export const FEEL_EVIDENCE = cite("acsmResistance2009");

/** One step is 2 reps or 10 seconds; at most 3 steps up or 2 down before a swap. */
export const STEP_REPS = 2;
export const STEP_SECONDS = 10;
export const MAX_UP = 3;
export const MAX_DOWN = 2;
const MIN_REPS = 4;
const MAX_REPS = 15;
const MIN_SECONDS = 10;
const MAX_SECONDS = 60;
/** Moves the plan brings in on its own schedule, never as a reward for an easy day. */
const NOT_BY_FEEL = new Set(["kettlebell_swing", "farmer_carry"]);
const BODYWEIGHT = new Set(["none", "chair", "wall", "floor_mat_optional", "towel"]);

/**
 * Net steps from a move's history of answers, oldest first. Two easy answers
 * in a row move one step up; a hard answer moves one step down. The result
 * is clamped so a swap happens at most one step past the end.
 */
export function stepsFrom(history: Feel[]): number {
  let steps = 0;
  let easy = 0;
  for (const f of history) {
    if (f === "easy") {
      easy += 1;
      if (easy === 2) {
        steps += 1;
        easy = 0;
      }
    } else {
      easy = 0;
      if (f === "hard") steps -= 1;
    }
    steps = Math.max(-(MAX_DOWN + 1), Math.min(MAX_UP + 1, steps));
  }
  return steps;
}

export interface FeltBlock {
  block: RoutineBlock;
  /** Plain words for the change, or null when the dose is as planned. */
  note: string | null;
}

function swapOk(from: string, to: string | undefined, limitations: Set<string>): to is string {
  if (!to || NOT_BY_FEEL.has(to)) return false;
  const a = getExercise(from);
  const b = getExercise(to);
  if (!a || !b) return false;
  if ((b.contraindications ?? []).some((c) => limitations.has(c))) return false;
  return b.equipment === a.equipment || BODYWEIGHT.has(b.equipment);
}

/**
 * One block with the user's answers applied. After a swap, the new move's
 * own answers apply too; if they say to swap straight back, the original
 * move stays, at its top dose.
 */
export function feltBlock(b: RoutineBlock, historyOf: (exerciseKey: string) => Feel[], limitations: Set<string> = new Set(), from?: string): FeltBlock {
  const steps = stepsFrom(historyOf(b.exerciseKey));
  if (!steps) return { block: b, note: null };
  const ex = getExercise(b.exerciseKey);
  if (!ex) return { block: b, note: null };
  const swapTo = steps > MAX_UP ? ex.harder : steps < -MAX_DOWN ? ex.easier : undefined;
  if (swapOk(b.exerciseKey, swapTo, limitations)) {
    const next = getExercise(swapTo)!;
    const dose = next.dose;
    const block: RoutineBlock = {
      exerciseKey: next.key,
      sets: b.sets,
      restSec: b.restSec,
      ...(dose.reps !== undefined ? { reps: dose.reps } : { seconds: dose.seconds ?? 20 }),
      ...(dose.perSide ? { perSide: true } : {}),
      ...(b.load && next.equipment === ex.equipment ? { load: b.load } : {}),
    };
    const note = steps > 0 ? `Moved up to ${next.name.toLowerCase()}: you found ${ex.name.toLowerCase()} easy.` : `Swapped to ${next.name.toLowerCase()}: ${ex.name.toLowerCase()} felt too hard.`;
    if (from === undefined) {
      const again = feltBlock(block, historyOf, limitations, b.exerciseKey);
      if (again.block.exerciseKey === b.exerciseKey) return dosed(b, steps > 0 ? MAX_UP : -MAX_DOWN);
      return { block: again.block, note: again.note && again.block.exerciseKey === block.exerciseKey ? `${note} ${again.note}` : (again.note ?? note) };
    }
    if (next.key === from) return { block, note: null };
    return { block, note };
  }
  return dosed(b, steps);
}

function dosed(b: RoutineBlock, steps: number): FeltBlock {
  const k = Math.max(-MAX_DOWN, Math.min(MAX_UP, steps));
  if (!k) return { block: b, note: null };
  if (b.reps !== undefined) {
    const reps = Math.max(MIN_REPS, Math.min(MAX_REPS, b.reps + k * STEP_REPS));
    if (reps === b.reps) return { block: b, note: null };
    return { block: { ...b, reps }, note: reps > b.reps ? `${reps - b.reps} more reps than planned: you found it easy.` : `${b.reps - reps} fewer reps than planned: it felt too hard last time.` };
  }
  if (b.seconds !== undefined) {
    const seconds = Math.max(MIN_SECONDS, Math.min(MAX_SECONDS, b.seconds + k * STEP_SECONDS));
    if (seconds === b.seconds) return { block: b, note: null };
    return { block: { ...b, seconds }, note: seconds > b.seconds ? `${seconds - b.seconds} seconds longer than planned: you found it easy.` : `${b.seconds - seconds} seconds shorter than planned: it felt too hard last time.` };
  }
  return { block: b, note: null };
}

/**
 * A strength routine with the user's answers applied, and a note per changed
 * move (keyed by the exercise now in the routine). Other kinds are returned as they are.
 */
export function withFeel(r: RoutineDef, historyOf: (exerciseKey: string) => Feel[], limitations: string[] = []): { routine: RoutineDef; notes: Record<string, string> } {
  if (r.kind !== "strength") return { routine: r, notes: {} };
  const lim = new Set(limitations);
  const notes: Record<string, string> = {};
  const used = new Set<string>();
  let changed = false;
  const blocks = r.blocks.map((b) => {
    const f = feltBlock(b, historyOf, lim);
    // Never let a swap duplicate a move already in the routine.
    if (f.block.exerciseKey !== b.exerciseKey && (used.has(f.block.exerciseKey) || r.blocks.some((o) => o.exerciseKey === f.block.exerciseKey))) {
      used.add(b.exerciseKey);
      return b;
    }
    used.add(f.block.exerciseKey);
    if (f.note) {
      notes[f.block.exerciseKey] = f.note;
      changed = true;
    }
    return f.block;
  });
  return changed ? { routine: { ...r, blocks }, notes } : { routine: r, notes: {} };
}

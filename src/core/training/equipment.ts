/**
 * Home dumbbells and a kettlebell. The user says which dumbbell pairs they
 * own (for example 3 lb and 30 lb) and the size of any kettlebell; this file decides which pair a move uses, turns a Peloton
 * instructor's "light, medium, heavy" call into the user's own weights, and
 * swaps dumbbell versions into the bodyweight routines once the movement has
 * been learned without weight.
 *
 * Rules (acsmResistance2009, acsmGuidelines11): learn each movement pattern
 * unloaded first; add load gradually; keep 2-3 reps in reserve; nothing heavy
 * overhead for a beginner. Weights never change targets or progression.
 */
import { cite } from "../evidence";
import type { RoutineBlock, RoutineDef } from "../types";
import type { ExerciseConstraints } from "../safety/screening";
import { getExercise } from "./exercises";

export interface HomeEquipment {
  /** Dumbbell pairs owned, in pounds. */
  dumbbellsLb: number[];
  /** The kettlebell owned, in pounds, if any. */
  kettlebellLb?: number | null;
}

/** Sizes offered in setup. */
export const DUMBBELL_SIZES_LB = [2, 3, 5, 8, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50] as const;
/** A pair at or under this is the "light" pair: raises, arms classes. */
export const LIGHT_MAX_LB = 10;
/** The "heavy" pair for squats, hinges, rows and carries is the lightest pair in this range. */
export const HEAVY_MIN_LB = 12;
export const HEAVY_MAX_LB = 40;
/** Plan level from which dumbbells are swapped in (nominal weeks 5-6): four weeks of bodyweight first. */
export const WEIGHTS_FROM_LEVEL = 3;

/** Kettlebell sizes offered in setup (common bells, including 8, 12 and 16 kg). */
export const KETTLEBELL_SIZES_LB = [5, 8, 10, 15, 18, 20, 25, 26, 30, 35] as const;
/** The kettlebell deadlift replaces the hinge drill from this level; the swing comes after weeks of loaded hinging. */
export const KB_DEADLIFT_FROM_LEVEL = 3;
export const KB_SWING_FROM_LEVEL = 5;

export const EQUIPMENT_EVIDENCE = cite("acsmResistance2009", "acsmGuidelines11");
export const KETTLEBELL_EVIDENCE = cite("jay2011", "lake2012", "acsmResistance2009");

/** The kettlebell's weight, or null when there isn't one. */
export function kettlebell(eq?: HomeEquipment | null): number | null {
  const lb = eq?.kettlebellLb;
  return typeof lb === "number" && Number.isFinite(lb) && lb > 0 && lb <= 100 ? lb : null;
}

export function ownedPairs(eq?: HomeEquipment | null): number[] {
  return [...new Set((eq?.dumbbellsLb ?? []).filter((n) => Number.isFinite(n) && n > 0 && n <= 100))].sort((a, b) => a - b);
}

/** The pair used for light work, or null. */
export function lightPair(eq?: HomeEquipment | null): number | null {
  return ownedPairs(eq).find((n) => n <= LIGHT_MAX_LB) ?? null;
}

/** The pair used for squats, hinges, rows and carries, or null. */
export function heavyPair(eq?: HomeEquipment | null): number | null {
  return ownedPairs(eq).find((n) => n >= HEAVY_MIN_LB && n <= HEAVY_MAX_LB) ?? null;
}

/** A pair strictly between the light and heavy pairs, or null. */
export function mediumPair(eq?: HomeEquipment | null): number | null {
  const lo = lightPair(eq) ?? 0;
  const hi = heavyPair(eq) ?? Infinity;
  const mid = ownedPairs(eq).filter((n) => n > lo && n < hi && n <= 25);
  return mid.length ? mid[Math.floor(mid.length / 2)]! : null;
}

export function holdingText(load: { weight: "light" | "heavy" | "kettlebell"; holding: "one" | "pair" }, lb: number): string {
  if (load.weight === "kettlebell") return `your ${lb} lb kettlebell`;
  return load.holding === "one" ? `one ${lb} lb dumbbell` : `a ${lb} lb dumbbell in each hand`;
}

/**
 * What to grab when a Peloton instructor calls for light, medium or heavy
 * weights, in the user's own dumbbells. Null when they own none.
 */
export function weightCallGuide(eq?: HomeEquipment | null): string[] | null {
  const pairs = ownedPairs(eq);
  if (!pairs.length) return null;
  const L = lightPair(eq);
  const M = mediumPair(eq);
  const H = heavyPair(eq);
  const lightWord = L ? `the ${L}s` : "no weight";
  const lines = [
    `"Light": ${L ? `your ${L} lb pair.` : "no weights; just do the moves."}`,
    `"Medium": ${M ? `your ${M} lb pair.` : L ? `your ${L} lb pair, or no weights.` : "no weights."}`,
    H
      ? `"Heavy": your ${H} lb pair, but only for squats, deadlifts, rows and bridges. For presses, curls and raises, use ${lightWord}.`
      : `"Heavy": ${L ? `your ${L} lb pair` : "no weights"}, and slow each rep down instead.`,
  ];
  if (H) lines.push(`Never lift the ${H}s over your head or move them fast. If a move feels wrong with them, use ${lightWord} or none.`);
  if (L && H && !M && H / L >= 4) {
    lines.push(`Your two pairs are far apart, so some moves will feel too easy with one and too heavy with the other. Pick the lighter option and slow down. If you ever add a pair, something between ${L} and ${H} lb fills the gap. It's optional.`);
  }
  lines.push("Whatever the instructor says, end each set with 2-3 good reps left.");
  return lines;
}

interface Swap {
  to: string;
  minLevel: number;
  reps?: number;
  maxReps?: number;
}

/** Bodyweight move → dumbbell move, and the plan level it unlocks at. */
const SWAPS: Record<string, Swap> = {
  chair_sit_to_stand: { to: "goblet_squat", minLevel: 3, maxReps: 8 },
  bodyweight_squat: { to: "goblet_squat", minLevel: 3, maxReps: 10 },
  slow_tempo_squat: { to: "goblet_squat", minLevel: 5, maxReps: 10 },
  glute_bridge: { to: "weighted_glute_bridge", minLevel: 3 },
  hip_hinge_drill: { to: "dumbbell_rdl", minLevel: 4, maxReps: 8 },
  bodyweight_good_morning: { to: "dumbbell_rdl", minLevel: 4, maxReps: 10 },
  prone_w_raise: { to: "one_arm_row", minLevel: 3, reps: 8 },
  prone_y_raise: { to: "one_arm_row", minLevel: 3, reps: 8 },
  wall_slide: { to: "lateral_raise", minLevel: 3, reps: 12 },
};

/** Used when no dumbbell swap applies to the move (no suitable pair, or too early for it). */
const KB_SWAPS: Record<string, Swap> = {
  hip_hinge_drill: { to: "kettlebell_deadlift", minLevel: KB_DEADLIFT_FROM_LEVEL, maxReps: 10 },
  bodyweight_good_morning: { to: "kettlebell_deadlift", minLevel: KB_DEADLIFT_FROM_LEVEL + 1, maxReps: 10 },
};

const ROW_FROM_LEVEL = 3;
const CARRY_FROM_LEVEL = 5;

function allowed(key: string, limits: Set<string>): boolean {
  return !(getExercise(key)?.contraindications ?? []).some((c) => limits.has(c));
}

function loadFor(key: string, eq?: HomeEquipment | null): string | null {
  const ex = getExercise(key);
  if (!ex?.load) return null;
  const lb = ex.load.weight === "kettlebell" ? kettlebell(eq) : ex.load.weight === "light" ? lightPair(eq) : heavyPair(eq);
  return lb ? holdingText(ex.load, lb) : null;
}

/**
 * The routine with dumbbell or kettlebell versions swapped in where the user
 * owns suitable weights, the plan level allows it and the move isn't flagged
 * for one of their joints. Anything that can't be swapped stays bodyweight.
 * From level 5, upper-body days end with kettlebell swings (jay2011, lake2012).
 */
export function withDumbbells(
  routine: RoutineDef,
  opts: { equipment?: HomeEquipment | null; level: number; constraints?: Pick<ExerciseConstraints, "limitations"> | null },
): RoutineDef {
  if (routine.kind !== "strength" || opts.level < WEIGHTS_FROM_LEVEL || (!ownedPairs(opts.equipment).length && !kettlebell(opts.equipment))) return routine;
  const limits = new Set(opts.constraints?.limitations ?? []);
  const used = new Set<string>();
  let changed = false;
  let kb = false;
  const fits = (sw: Swap | undefined): sw is Swap => !!sw && opts.level >= sw.minLevel && !used.has(sw.to) && allowed(sw.to, limits) && !!loadFor(sw.to, opts.equipment);
  const blocks: RoutineBlock[] = routine.blocks.map((b) => {
    const sw = [SWAPS[b.exerciseKey], KB_SWAPS[b.exerciseKey]].find(fits);
    const load = sw ? loadFor(sw.to, opts.equipment) : null;
    if (!sw || !load) {
      used.add(b.exerciseKey);
      return b;
    }
    used.add(sw.to);
    changed = true;
    if (getExercise(sw.to)?.equipment === "kettlebell") kb = true;
    const ex = getExercise(sw.to)!;
    const reps = sw.reps ?? (b.reps !== undefined ? Math.min(b.reps, sw.maxReps ?? b.reps) : ex.dose.reps);
    return { exerciseKey: sw.to, sets: b.sets, restSec: Math.max(b.restSec, 60), load, ...(reps !== undefined ? { reps } : { seconds: ex.dose.seconds }), ...(ex.dose.perSide ? { perSide: true } : {}) };
  });
  if (routine.minutes > 8) {
    const hasPull = blocks.some((b) => getExercise(b.exerciseKey)?.category === "upper_pull");
    const row = loadFor("one_arm_row", opts.equipment);
    if (!hasPull && row && opts.level >= ROW_FROM_LEVEL && allowed("one_arm_row", limits)) {
      blocks.push({ exerciseKey: "one_arm_row", sets: 2, reps: 8, perSide: true, restSec: 60, load: row });
      changed = true;
    }
    const carry = loadFor("farmer_carry", opts.equipment);
    if (/_a$/.test(routine.key) && carry && opts.level >= CARRY_FROM_LEVEL && allowed("farmer_carry", limits)) {
      blocks.push({ exerciseKey: "farmer_carry", sets: 2, seconds: 30, restSec: 60, load: carry });
      changed = true;
    }
    const swing = loadFor("kettlebell_swing", opts.equipment);
    if (/_b$/.test(routine.key) && swing && opts.level >= KB_SWING_FROM_LEVEL && allowed("kettlebell_swing", limits)) {
      blocks.push({ exerciseKey: "kettlebell_swing", sets: opts.level >= 6 ? 3 : 2, reps: 10, restSec: 60, load: swing });
      changed = kb = true;
    }
  }
  if (!changed) return routine;
  return {
    ...routine,
    title: `${routine.title}, with ${kb && !blocks.some((b) => getExercise(b.exerciseKey)?.equipment === "dumbbells") ? "a kettlebell" : kb ? "weights" : "dumbbells"}`,
    blocks,
    notes: [...routine.notes, "Use the weight named for each move. If you can't finish the reps with good form, do that move with no weight today."],
  };
}

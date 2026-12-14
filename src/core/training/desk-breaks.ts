/**
 * Desk breaks: two or three minutes of light movement during a long sitting day.
 *
 * For a desk worker the 20-minute workout is the smaller part of the day; the
 * other hours are spent sitting. Short, light breaks are the easiest win and
 * need no change of clothes. Every move here comes from the exercise library,
 * so its contraindications apply, and every break stays light (no sweat, no
 * breath holding).
 */
import { cite } from "../evidence";
import type { ExerciseConstraints } from "../safety/screening";
import { getExercise } from "./exercises";

export interface BreakMove {
  /** Key in the exercise library, or none for plain walking. */
  exercise?: string;
  label: string;
  dose: string;
}

export interface DeskBreak {
  key: string;
  title: string;
  minutes: number;
  moves: BreakMove[];
}

const move = (exercise: string, dose: string): BreakMove => {
  const ex = getExercise(exercise);
  if (!ex) throw new Error(`Unknown exercise in desk breaks: ${exercise}`);
  return { exercise, label: ex.name, dose };
};

export const DESK_BREAKS: DeskBreak[] = [
  {
    key: "walk_refill",
    title: "Walk and refill",
    minutes: 3,
    moves: [{ label: "Walk: refill your water, take the long way round, or take a call standing up and pacing", dose: "3 minutes" }],
  },
  { key: "stand_up_set", title: "Stand-up set", minutes: 2, moves: [move("chair_sit_to_stand", "8 slow reps"), move("standing_calf_raise", "12 reps")] },
  { key: "wall_set", title: "Wall push-ups", minutes: 2, moves: [move("wall_pushup", "8 reps"), move("marching_in_place", "1 minute")] },
  { key: "undo_the_hunch", title: "Undo the desk hunch", minutes: 2, moves: [move("doorway_chest_stretch", "30 seconds"), move("wall_slide", "8 slow reps")] },
  { key: "loosen_up", title: "March and loosen up", minutes: 2, moves: [move("marching_in_place", "1 minute"), move("hip_circles", "5 each way")] },
];

/** Weekdays (0 = Sunday) treated as desk days. */
export const DESK_DAYS = [1, 2, 3, 4, 5];
/** An easy aim: three breaks on a desk day, roughly one an hour or two through the working day. */
export const DESK_BREAK_GOAL = 3;
/** Default reminder times for the calendar, local time. */
export const DESK_BREAK_TIMES = ["10:30", "13:30", "15:30"];
export const DESK_BREAK_EVIDENCE = cite("dempsey2016", "who2020", "pag2018");

/** A break is allowed when none of its moves is contraindicated. Plain walking is always allowed. */
export function allowedBreaks(constraints?: Pick<ExerciseConstraints, "limitations"> | null, opts: { walkOnly?: boolean } = {}): DeskBreak[] {
  const limits = new Set(constraints?.limitations ?? []);
  return DESK_BREAKS.filter((b) => {
    if (opts.walkOnly) return b.moves.every((m) => !m.exercise);
    return b.moves.every((m) => !m.exercise || !(getExercise(m.exercise)?.contraindications ?? []).some((c) => limits.has(c)));
  });
}

/**
 * The breaks suggested for a date: up to DESK_BREAK_GOAL different ones,
 * rotating day by day so the week has variety. Empty on non-desk days.
 */
export function breaksForDay(date: string, constraints?: Pick<ExerciseConstraints, "limitations"> | null, opts: { walkOnly?: boolean } = {}): DeskBreak[] {
  const d = new Date(`${date}T12:00:00Z`);
  if (!DESK_DAYS.includes(d.getUTCDay())) return [];
  const pool = allowedBreaks(constraints, opts);
  if (!pool.length) return [];
  const start = Math.floor(d.getTime() / 86_400_000) % pool.length;
  const n = Math.min(DESK_BREAK_GOAL, pool.length);
  return Array.from({ length: n }, (_, i) => pool[(start + i) % pool.length]!);
}

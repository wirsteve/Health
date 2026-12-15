/**
 * The trainer's own workout for a day, written the way a coach would say it:
 * "2 rounds: 8 wall push-ups, 8 chair sit-to-stands… rest 45 seconds". Built
 * from the routine the plan already chose (src/core/training/routines.ts), so
 * the numbers come from the same rules; this only turns them into a coach's
 * instructions. Peloton classes become the alternative, not the default, on
 * strength and stretching days.
 *
 * Pure: no I/O.
 */
import type { RoutineBlock, RoutineDef } from "../types";
import { getExercise } from "./exercises";
import { cite } from "../evidence";

export interface TrainerMove {
  exerciseKey: string;
  name: string;
  /** "2 × 8", "2 × 30 sec", with "each side" where it applies. */
  dose: string;
  sets: number;
  restSec: number;
  /** What to hold, when dumbbells were swapped in. */
  load?: string;
  /** The easier version to drop to. */
  easier?: string;
}

export interface TrainerWorkout {
  title: string;
  minutes: number;
  moves: TrainerMove[];
  /** Same sets for every move and a short rest: do it as rounds. */
  rounds: number | null;
  /** The longest rest between sets, in seconds. */
  restSec: number;
  /** One line: "5 moves, 2 rounds". */
  summary: string;
  intro: string;
}

export const TRAINER_EVIDENCE = cite("acsmResistance2009", "pag2018");

/** "2 × 8 each side", "1 × 30 sec". */
export function doseOf(b: RoutineBlock): string {
  const amount = b.reps ? `${b.reps}` : `${b.seconds} sec`;
  return `${b.sets} × ${amount}${b.perSide ? " each side" : ""}`;
}

/**
 * Turn a routine into the trainer's instructions. `light` marks a day the
 * check-in said to take it easier, so the intro says so.
 */
export function trainerWorkout(r: RoutineDef, opts: { light?: boolean } = {}): TrainerWorkout {
  const moves: TrainerMove[] = r.blocks.flatMap((b) => {
    const ex = getExercise(b.exerciseKey);
    if (!ex) return [];
    const easier = ex.easier ? getExercise(ex.easier)?.name : undefined;
    return [{ exerciseKey: b.exerciseKey, name: ex.name, dose: doseOf(b), sets: b.sets, restSec: b.restSec, ...(b.load ? { load: b.load } : {}), ...(easier ? { easier } : {}) }];
  });
  const sets = new Set(moves.map((m) => m.sets));
  const restSec = Math.max(0, ...moves.map((m) => m.restSec));
  const rounds = moves.length > 1 && sets.size === 1 && restSec <= 60 ? moves[0]!.sets : null;
  const n = moves.length;
  const count = r.kind === "mobility" ? `${n} easy ${n === 1 ? "stretch" : "stretches"}` : `${n} ${n === 1 ? "move" : "moves"}`;
  const shape = rounds ? `${count}, ${rounds} ${rounds === 1 ? "round" : "rounds"}` : count;
  const rest = restSec ? ` Rest about ${restSec} seconds between sets.` : "";
  const intro =
    r.kind === "mobility"
      ? `${cap(shape)}. Move slowly and breathe.`
      : opts.light
        ? `Go light today: ${shape}, and stop every set with plenty left in the tank.${rest}`
        : `${cap(shape)}.${rest}`;
  return { title: r.title, minutes: r.minutes, moves, rounds, restSec, summary: cap(shape), intro };
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * A search for demonstration videos of a move. Deliberately a search, not a
 * specific video: this app can't check that a video exists or is any good.
 */
export function videoSearchUrl(exerciseName: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${exerciseName.replace(/\s*\(.*?\)\s*/g, " ").trim()} exercise how to`)}`;
}

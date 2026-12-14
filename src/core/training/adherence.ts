/**
 * Sticking with it: the wording that helps a beginner keep going.
 *
 * Nothing here changes the plan. It only phrases what the plan already says:
 * an if-then plan for when the workout happens, and what to do after a miss.
 */
import { cite } from "../evidence";

export interface WorkoutCue {
  key: string;
  /** Short label for a picker. */
  label: string;
  /** The if-then plan, in the first person. */
  plan: string;
  /** A sensible default time, "HH:MM". */
  defaultTime: string;
}

export const WORKOUT_CUES: WorkoutCue[] = [
  { key: "before_work", label: "Before work", plan: "When I finish my first coffee, I put on my bike shoes and ride.", defaultTime: "06:30" },
  { key: "lunch", label: "At lunch", plan: "When my lunch break starts, I ride first and eat after.", defaultTime: "12:15" },
  { key: "after_work", label: "Right after work", plan: "When I close my laptop, I go straight to the bike before I sit down.", defaultTime: "17:30" },
  { key: "kids_bed", label: "After the kids are in bed", plan: "When the kids are in bed, I put on my bike shoes and ride.", defaultTime: "20:00" },
];

export const IF_THEN_EVIDENCE = cite("gollwitzer2006");
export const MISSED_DAY_EVIDENCE = cite("lally2010");

export function getCue(key: string | undefined | null): WorkoutCue | undefined {
  return WORKOUT_CUES.find((c) => c.key === key);
}

/**
 * What to say after missed workouts. `missedInARow` counts planned workout
 * days in a row with nothing done, ending yesterday. Missing once doesn't
 * undo a habit; the risk is the second miss, so the message is about today.
 */
export function missedNote(missedInARow: number): { title: string; text: string } | null {
  if (missedInARow <= 0) return null;
  if (missedInARow === 1) {
    return {
      title: "Yesterday slipped. That's normal.",
      text: "Missing one day doesn't undo anything. The one rule: don't miss twice. If today is busy, the short version counts.",
    };
  }
  return {
    title: "Let's restart small",
    text: "No catching up and no extra minutes. Do today's session, or just the short version, and you're back on track.",
  };
}

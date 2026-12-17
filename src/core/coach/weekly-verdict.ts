/**
 * The coach's read of the week for the Sunday review (D-066): a no-guilt
 * headline, the streak of weeks with at least one workout, what got in the
 * way, and one thing to focus on next week. Pure: no I/O.
 */
import { OBSTACLES } from "../training/obstacles";
import { cite } from "../evidence";
import type { Pattern } from "./patterns";

export interface VerdictInput {
  planned: number;
  completed: number;
  /** Workouts recorded this week, planned or not. */
  workouts: number;
  /** Weeks in a row, ending this one, with at least one workout. */
  streakWeeks: number;
  obstacles: string[];
  patterns: Pattern[];
}

export interface WeeklyVerdict {
  headline: string;
  streak: string | null;
  inTheWay: string | null;
  focus: string;
  evidence: string[];
}

export function weeklyVerdict(i: VerdictInput): WeeklyVerdict {
  const extra = Math.max(0, i.workouts - i.completed);
  let headline: string;
  if (i.planned === 0) headline = i.workouts ? `No sessions were planned, and you still did ${i.workouts}.` : "A week off the plan.";
  else if (i.completed >= i.planned) headline = `${i.completed} of ${i.planned} sessions: a full week.`;
  else if (i.completed * 2 >= i.planned) headline = `${i.completed} of ${i.planned} sessions. The habit held.`;
  else if (i.completed > 0 || i.workouts > 0) headline = `${Math.max(i.completed, Math.min(i.workouts, i.planned))} of ${i.planned} sessions. Something is better than nothing, and it counts.`;
  else headline = `0 of ${i.planned} sessions. Weeks like this happen; nothing carries over, and next week starts fresh.`;
  if (extra > 0 && i.planned > 0) headline += ` Plus ${extra} extra ${extra === 1 ? "workout" : "workouts"}.`;

  const streak = i.streakWeeks >= 2 ? `${i.streakWeeks} weeks in a row with at least one workout.${i.streakWeeks >= 8 ? " That's a habit forming." : ""}` : null;

  let inTheWay: string | null = null;
  if (i.obstacles.length) {
    const counts = new Map<string, number>();
    for (const o of i.obstacles) counts.set(o, (counts.get(o) ?? 0) + 1);
    inTheWay = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([k, n]) => `${OBSTACLES.find((o) => o.key === k)?.label ?? k}${n > 1 ? ` (${n})` : ""}`)
      .join(", ");
  }

  const slip = i.patterns.find((p) => p.key.startsWith("slip:"));
  const noTime = i.obstacles.filter((o) => o === "no_time").length;
  let focus: string;
  if (i.planned > 0 && i.completed === 0 && i.workouts === 0) focus = "Just the first session next week, in its short version. Starting again is the whole job.";
  else if (noTime >= 2) focus = "Time was the problem. If next week looks busy too, turn on a busy week on Training before it starts.";
  else if (slip) focus = `${slip.title}. Do the short version that day, or make it a rest day in your schedule.`;
  else if (i.planned > 0 && i.completed * 2 < i.planned) focus = "Aim for the first two sessions of the week. The short versions count.";
  else if (i.planned > 0 && i.completed >= i.planned) focus = "Same again. The plan moves you up when your weeks show you're ready.";
  else focus = "Keep the days that worked this week, and use the short version on the others.";

  return { headline, streak, inTheWay, focus, evidence: cite("lally2010") };
}

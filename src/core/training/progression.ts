/**
 * Weekly progression decisions. Readiness-based, conservative, explainable.
 * Every decision returns a plain-language rationale for the decision log.
 */
import { getLevel, MAX_LEVEL, weeklyMinutes, LEVELS } from "./levels";
import { cite } from "../evidence";

export interface WeekStats {
  weekStart: string;
  plannedSessions: number;
  completedSessions: number;
  plannedMinutes: number;
  completedMinutes: number;
  /** Average session RPE (1–10) from post-workout check-ins, null if none. */
  avgRpe: number | null;
  maxSoreness: number | null; // 0–10
  painReports: number;
  redReadinessDays: number;
  avgSleepHours: number | null;
  safetyHold: boolean;
  illness: boolean;
}

export type ProgressionAction = "advance" | "hold" | "step_back" | "deload" | "pause";

export interface ProgressionDecision {
  action: ProgressionAction;
  fromLevel: number;
  toLevel: number;
  deloadNextWeek: boolean;
  title: string;
  rationale: string[];
  overtrainingSignals: string[];
  evidence: string[];
}

export interface ProgressionInput {
  level: number;
  weeksAtLevel: number;
  programWeek: number;
  recentWeeks: WeekStats[]; // most recent last; typically 2–4 weeks
  /** Weeks since last deload (phase ≥ 4). */
  weeksSinceDeload: number;
  /** Recent trend: average RPE at comparable output rising while output flat → fatigue. */
  rpeTrendRising?: boolean;
  restingHrElevatedDays?: number;
}

const completion = (w: WeekStats) => (w.plannedMinutes > 0 ? w.completedMinutes / w.plannedMinutes : 1);

/** Hard cap on how much weekly planned volume may grow when advancing. */
export function volumeIncreaseAllowed(fromMinutes: number, toMinutes: number): boolean {
  return toMinutes - fromMinutes <= Math.max(fromMinutes * 0.25, 20);
}

export function evaluateProgression(input: ProgressionInput): ProgressionDecision {
  const level = getLevel(input.level);
  const weeks = input.recentWeeks;
  const last = weeks[weeks.length - 1];
  const prev = weeks[weeks.length - 2];
  const rationale: string[] = [];
  const signals: string[] = [];
  const base = { fromLevel: level.level, evidence: cite("acsmGuidelines11", "acsmQuantity2011", "overtraining2013") };

  if (!last) {
    return { ...base, action: "hold", toLevel: level.level, deloadNextWeek: false, title: "Keep going", rationale: ["Not enough data yet — keep following the plan."], overtrainingSignals: [] };
  }

  if (last.safetyHold) {
    return { ...base, action: "pause", toLevel: level.level, deloadNextWeek: false, title: "Training paused for safety", rationale: ["A safety symptom or clearance requirement is active. Training resumes once you confirm you've been cleared."], overtrainingSignals: [] };
  }

  // Overtraining / under-recovery signals
  if (last.avgRpe !== null && last.avgRpe >= 8) signals.push(`Workouts felt very hard on average (RPE ${last.avgRpe.toFixed(1)}).`);
  if (last.maxSoreness !== null && last.maxSoreness >= 8) signals.push(`Very high soreness (${last.maxSoreness}/10).`);
  if (last.painReports > 0) signals.push(`${last.painReports} pain report(s) this week.`);
  if (last.redReadinessDays >= 2) signals.push(`${last.redReadinessDays} low-readiness days.`);
  if (last.avgSleepHours !== null && last.avgSleepHours < 6) signals.push(`Average sleep only ${last.avgSleepHours.toFixed(1)} h.`);
  if (input.rpeTrendRising) signals.push("Effort feels harder at the same output than it used to.");
  if ((input.restingHrElevatedDays ?? 0) >= 3) signals.push("Resting heart rate elevated on several days.");

  const c = completion(last);
  const cPrev = prev ? completion(prev) : null;

  if (last.illness) {
    rationale.push("You were unwell this week. When you're better, you'll restart one level easier so it feels comfortable.");
    const to = Math.max(1, level.level - 1);
    return { ...base, action: "step_back", toLevel: to, deloadNextWeek: false, title: "Easing back in after illness", rationale, overtrainingSignals: signals };
  }

  if (signals.length >= 2 || last.painReports >= 2) {
    rationale.push("Several signs suggest your body needs more recovery than the plan is giving it.");
    rationale.push("Next week will be lighter. This is how good programs work — recovery is when fitness is built.");
    const to = level.level > 1 ? level.level - 1 : 1;
    return { ...base, action: signals.length >= 3 ? "step_back" : "deload", toLevel: signals.length >= 3 ? to : level.level, deloadNextWeek: signals.length < 3, title: signals.length >= 3 ? "Stepping back a level" : "Lighter week ahead", rationale, overtrainingSignals: signals };
  }

  if (c < 0.5 && cPrev !== null && cPrev < 0.5) {
    rationale.push(`You completed about ${Math.round(c * 100)}% of planned minutes for two weeks running. That usually means the plan doesn't fit your life right now — not that you failed.`);
    rationale.push("The plan steps back to an easier level with shorter sessions, so it's easier to win each day.");
    return { ...base, action: "step_back", toLevel: Math.max(1, level.level - 1), deloadNextWeek: false, title: "Making the plan fit your week", rationale, overtrainingSignals: signals };
  }

  if (level.deloadEvery && input.weeksSinceDeload >= level.deloadEvery - 1) {
    rationale.push(`You've trained ${input.weeksSinceDeload} weeks since your last lighter week. Next week is a planned deload.`);
    return { ...base, action: "deload", toLevel: level.level, deloadNextWeek: true, title: "Planned lighter week", rationale, overtrainingSignals: signals };
  }

  const readyWeeks = weeks.slice(-level.minWeeksAtLevel);
  const ready =
    input.weeksAtLevel >= level.minWeeksAtLevel &&
    readyWeeks.length >= level.minWeeksAtLevel &&
    readyWeeks.every((w) => completion(w) >= 0.8 && w.painReports === 0 && (w.avgRpe === null || w.avgRpe <= 6.5) && (w.maxSoreness === null || w.maxSoreness <= 6)) &&
    signals.length === 0;

  if (ready && level.level < MAX_LEVEL) {
    const next = LEVELS.find((l) => l.level === level.level + 1)!;
    if (!volumeIncreaseAllowed(weeklyMinutes(level), weeklyMinutes(next))) {
      rationale.push("Holding: the next level would increase weekly volume too quickly.");
      return { ...base, action: "hold", toLevel: level.level, deloadNextWeek: false, title: "Holding steady", rationale, overtrainingSignals: signals };
    }
    rationale.push(`For ${level.minWeeksAtLevel} weeks you completed at least 80% of your plan, efforts felt manageable, and no pain was reported.`);
    rationale.push(`Moving to level ${next.level}: ${next.focus}`);
    if (next.phase !== level.phase) rationale.push(`This starts a new phase: ${next.phaseName}.`);
    return { ...base, action: "advance", toLevel: next.level, deloadNextWeek: false, title: `Level up: ${next.phaseName}`, rationale, overtrainingSignals: signals };
  }

  if (input.weeksAtLevel < level.minWeeksAtLevel) rationale.push(`Staying at level ${level.level} for at least ${level.minWeeksAtLevel} weeks so your body can adapt.`);
  else if (c < 0.8) rationale.push(`You completed about ${Math.round(c * 100)}% of planned minutes. Stay here until 80%+ feels doable — consistency first.`);
  else if (last.avgRpe !== null && last.avgRpe > 6.5) rationale.push("Workouts are still feeling fairly hard. Staying at this level until they feel comfortable.");
  else rationale.push("Holding steady this week.");
  if (signals.length) rationale.push(`Watching: ${signals.join(" ")}`);
  return { ...base, action: "hold", toLevel: level.level, deloadNextWeek: false, title: "Holding steady", rationale, overtrainingSignals: signals };
}

/** Coming back after a break: how many levels to step back. */
export function returnFromBreak(level: number, daysOff: number): { toLevel: number; message: string } {
  if (daysOff < 7) return { toLevel: level, message: "Welcome back — pick up right where you left off." };
  if (daysOff < 14) return { toLevel: Math.max(1, level - 1), message: "Welcome back! After a week or so off, we'll ease in one level lighter for a week or two." };
  return { toLevel: Math.max(1, level - 2), message: "Welcome back! After a longer break, the plan restarts a couple of levels lighter. You'll progress back quickly — fitness returns faster the second time." };
}

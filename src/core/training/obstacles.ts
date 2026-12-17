/**
 * Getting back on track (D-063). After a planned workout doesn't happen, one
 * tap says why, and the answer is a next step that fits that reason. No guilt
 * and no catch-up: the plan absorbs the miss. Nothing here makes a session
 * longer or harder; the only plan change offered is a shorter week.
 */
import { cite } from "../evidence";
import { WORKOUT_CUES } from "./adherence";

export const OBSTACLES = [
  { key: "no_time", label: "No time" },
  { key: "tired", label: "Too tired" },
  { key: "family", label: "Family or kids" },
  { key: "sick", label: "Sick" },
  { key: "sore", label: "Sore or hurting" },
  { key: "forgot", label: "Forgot" },
  { key: "not_feeling_it", label: "Didn't feel like it" },
] as const;

export type ObstacleKey = (typeof OBSTACLES)[number]["key"];

export const isObstacle = (k: string): k is ObstacleKey => OBSTACLES.some((o) => o.key === k);

export type ObstacleAction = "busy_week" | "pick_cue" | null;

export interface ObstacleReply {
  text: string;
  /** One thing the app can do about it right away. */
  action: ObstacleAction;
  evidence: string[];
}

export interface ObstacleContext {
  /** Minutes of the shortest version of the next planned workout, if known. */
  shortestMinutes: number | null;
  /** A busy week is already on. */
  busyWeek: boolean;
  /** A workout cue (time of day) is already set. */
  hasCue: boolean;
  /** 7-night sleep average, when at least 4 nights are known. */
  sleepAvg7: number | null;
}

export function obstacleReply(key: ObstacleKey, c: ObstacleContext): ObstacleReply {
  const short = c.shortestMinutes ? `${c.shortestMinutes} minutes` : "10 minutes";
  switch (key) {
    case "no_time":
      return {
        text: c.busyWeek
          ? `This week is already set to busy. The short version, ${short}, counts as a full day on the plan.`
          : `Then the plan should fit the time you have. Make this a busy week and every session shrinks to your busy-day length; ${short} still counts.`,
        action: c.busyWeek ? null : "busy_week",
        evidence: cite("ekelund2019"),
      };
    case "tired":
      return {
        text:
          c.sleepAvg7 != null && c.sleepAvg7 < 6.5
            ? `Tired makes sense: your nights have averaged ${c.sleepAvg7.toFixed(1)} hours. Tomorrow's check-in sets the effort, and the short, easy version counts. An earlier night helps more than pushing through.`
            : "Tired is worth listening to. Tomorrow's morning check-in sets the effort, and the short, easy version counts.",
        action: null,
        evidence: cite("sleep2015"),
      };
    case "family":
      return {
        text: c.hasCue
          ? `Family comes first. When the day gets taken over, the ${short} version still counts, even late.`
          : `Family comes first. Pick a time that usually survives the day (many parents use "after the kids are in bed") and the coach will remind you then. The ${short} version still counts.`,
        action: c.hasCue ? null : "pick_cue",
        evidence: cite("gollwitzer2006"),
      };
    case "sick":
      return {
        text: "Rest is the right call when you're sick, and the plan waits for you. When you feel normal again, come back with the short, easy version; there's nothing to make up.",
        action: null,
        evidence: [],
      };
    case "sore":
      return {
        text: "Ordinary muscle soreness eases with gentle movement, like the stretching session. Sharp pain or pain in a joint is different: skip what hurts, tell the morning check-in, and if it hasn't settled in a few days, check with a clinician.",
        action: null,
        evidence: [],
      };
    case "forgot":
      return {
        text: c.hasCue
          ? "Your reminder time may not fit your day. Pick the moment that comes just before you'd ride, and the coach will remind you then."
          : "Tie the workout to something you already do every day, then the coach reminds you at that time. A fixed cue is one of the best-tested ways to make a habit stick.",
        action: "pick_cue",
        evidence: cite("gollwitzer2006", "lally2010"),
      };
    case "not_feeling_it":
      return {
        text: "Everyone has those days. The rule for them: start the short version and give it 5 minutes. If you still want to stop then, stop; it counts.",
        action: null,
        evidence: cite("lally2010"),
      };
  }
}

/** Cue keys a reminder can use, with their default times (adherence.ts). */
export const CUE_KEYS = WORKOUT_CUES.map((c) => c.key);

/**
 * Coaching memory (D-064): what the coach has noticed in his own records.
 * Every pattern needs a minimum number of observations, says how many it
 * rests on, and is a pattern, not a cause. Nothing here changes the plan by
 * itself: a pattern can add a reason to today's plan or suggest a setting
 * the owner can change.
 */
import type { ISODate } from "../types";
import { WORKOUT_CUES } from "../training/adherence";
import { OBSTACLES, type ObstacleKey } from "../training/obstacles";

export interface PatternInput {
  today: ISODate;
  /** Workouts in the last 8 weeks, in local time. */
  workouts: Array<{ date: ISODate; /** Local start time, or null when only the day is known (an old manual log). */ time: string | null; minutes: number; discipline: string; source: string; instructor: string | null; rpe: number | null }>;
  /** Planned non-rest sessions before today in the last 8 weeks (moved ones left out). */
  planned: Array<{ date: ISODate; targetMinutes: number; done: boolean; doneMinutes: number | null }>;
  obstacles: Array<{ date: ISODate; reason: string }>;
  /** Move feedback in the last 8 weeks. */
  moveFeel: Array<{ name: string; feel: string }>;
  cue: { key: string; time: string } | null;
  typicalMinutes: number;
}

export interface Pattern {
  key: string;
  title: string;
  text: string;
  /** What it rests on, for example "8 of 11 workouts in the last 8 weeks". */
  basis: string;
  suggestion: { text: string; href: string } | null;
}

/** Days and windows below these aren't enough to call anything a pattern. */
export const PATTERN_MIN = { workoutsForTime: 5, plannedPerWeekday: 3, plannedSpanDays: 21, doneForLength: 5, obstacles: 3, pelotonClasses: 4, ratings: 4 } as const;

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const weekdayOf = (d: ISODate) => new Date(`${d}T12:00:00Z`).getUTCDay();
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const toMin = (hm: string) => {
  const [h, m] = hm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
const toHm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Which of the reminder cues a start time falls in. */
export function cueWindow(time: string): (typeof WORKOUT_CUES)[number]["key"] {
  const m = toMin(time);
  if (m < 10 * 60) return "before_work";
  if (m < 15 * 60) return "lunch";
  if (m < 19 * 60) return "after_work";
  return "kids_bed";
}

const WINDOW_TEXT: Record<string, string> = {
  before_work: "before work",
  lunch: "around lunch",
  after_work: "right after work",
  kids_bed: "in the evening, after the kids are in bed",
};

function usualTime(i: PatternInput): Pattern | null {
  const w = i.workouts.filter((x): x is typeof x & { time: string } => x.minutes >= 5 && x.time != null);
  if (w.length < PATTERN_MIN.workoutsForTime) return null;
  const by = new Map<string, string[]>();
  for (const x of w) by.set(cueWindow(x.time), [...(by.get(cueWindow(x.time)) ?? []), x.time]);
  const [key, times] = [...by.entries()].sort((a, b) => b[1].length - a[1].length)[0]!;
  if (times.length < 4 || times.length / w.length < 0.6) return null;
  const typical = toHm(Math.round(median(times.map(toMin)) / 15) * 15);
  const cue = WORKOUT_CUES.find((c) => c.key === key)!;
  let suggestion: Pattern["suggestion"] = null;
  if (!i.cue) suggestion = { text: `Set your workout reminder to ${cue.label.toLowerCase()} (${typical})`, href: "/training#fit-title" };
  else if (cueWindow(i.cue.time) !== key) suggestion = { text: `Your reminder is at ${i.cue.time}, but you usually start around ${typical}. Move it?`, href: "/training#fit-title" };
  return {
    key: "time",
    title: `You usually work out ${WINDOW_TEXT[key]}`,
    text: `${times.length} of ${w.length} workouts in the last 8 weeks started ${WINDOW_TEXT[key]}, typically around ${typical}.`,
    basis: `${plural(w.length, "workout")}, last 8 weeks`,
    suggestion,
  };
}

function weekdays(i: PatternInput): Pattern[] {
  if (!i.planned.length) return [];
  const span = (Date.parse(i.today) - Date.parse(i.planned.reduce((a, p) => (p.date < a ? p.date : a), i.today))) / 86_400_000;
  if (span < PATTERN_MIN.plannedSpanDays) return [];
  const by = new Map<number, { n: number; done: number }>();
  for (const p of i.planned) {
    const d = by.get(weekdayOf(p.date)) ?? { n: 0, done: 0 };
    by.set(weekdayOf(p.date), { n: d.n + 1, done: d.done + (p.done ? 1 : 0) });
  }
  const out: Pattern[] = [];
  for (const [wd, s] of by) {
    if (s.n < PATTERN_MIN.plannedPerWeekday) continue;
    const others = i.planned.filter((p) => weekdayOf(p.date) !== wd);
    const otherRate = others.length ? others.filter((p) => p.done).length / others.length : 0;
    if (s.done / s.n <= 1 / 3 && otherRate >= 0.5) {
      out.push({
        key: `slip:${wd}`,
        title: `${WEEKDAYS[wd]}s are hard to fit`,
        text: `${s.done} of ${s.n} planned ${WEEKDAYS[wd]} sessions happened, while ${Math.round(otherRate * 100)}% of your other sessions did. On ${WEEKDAYS[wd]}s the short version is a good default.`,
        basis: `${plural(s.n, `planned ${WEEKDAYS[wd]} session`)}, last 8 weeks`,
        suggestion: { text: `Make ${WEEKDAYS[wd]} a rest day in your schedule`, href: "/onboarding?edit=2" },
      });
    }
  }
  const strong = [...by.entries()].filter(([, s]) => s.n >= PATTERN_MIN.plannedPerWeekday && s.done / s.n >= 0.8).sort((a, b) => a[0] - b[0]);
  if (strong.length) {
    const n = strong.reduce((a, [, s]) => a + s.n, 0);
    const done = strong.reduce((a, [, s]) => a + s.done, 0);
    const names = strong.map(([wd]) => `${WEEKDAYS[wd]}s`);
    const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
    out.push({ key: "strong_days", title: `${list} work for you`, text: `${done} of ${n} sessions planned on ${list} happened. Those are the days to protect.`, basis: `${plural(n, "planned session")}, last 8 weeks`, suggestion: null });
  }
  return out;
}

function length(i: PatternInput): Pattern | null {
  const done = i.planned.filter((p) => p.done && p.doneMinutes != null && p.targetMinutes >= 15);
  if (done.length < PATTERN_MIN.doneForLength) return null;
  const ratio = median(done.map((p) => p.doneMinutes! / p.targetMinutes));
  const usual = Math.round(median(done.map((p) => p.doneMinutes!)));
  const planned = Math.round(median(done.map((p) => p.targetMinutes)));
  if (ratio < 0.75) {
    const fit = Math.max(10, Math.round(usual / 5) * 5);
    return {
      key: "length",
      title: "Your workouts run shorter than planned",
      text: `Done sessions usually last about ${usual} minutes, against ${planned} planned. That still counts; the plan can simply match it.`,
      basis: `${plural(done.length, "done session")}, last 8 weeks`,
      suggestion: fit < i.typicalMinutes ? { text: `Set your usual workout length to ${fit} minutes`, href: "/onboarding?edit=2" } : null,
    };
  }
  return null;
}

const OBSTACLE_SUGGESTION: Partial<Record<ObstacleKey, Pattern["suggestion"]>> = {
  no_time: { text: "Use a busy week when one is coming, or shorten your usual length", href: "/training#fit-title" },
  forgot: { text: "Set a workout reminder at a time that fits", href: "/training#fit-title" },
  family: { text: "Try a reminder after the kids are in bed", href: "/training#fit-title" },
};

function obstacles(i: PatternInput): Pattern | null {
  if (i.obstacles.length < PATTERN_MIN.obstacles) return null;
  const counts = new Map<string, number>();
  for (const o of i.obstacles) counts.set(o.reason, (counts.get(o.reason) ?? 0) + 1);
  const [reason, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!;
  if (n / i.obstacles.length < 0.5) return null;
  const label = OBSTACLES.find((o) => o.key === reason)?.label ?? reason;
  return {
    key: `obstacle:${reason}`,
    title: `What usually gets in the way: ${label.toLowerCase()}`,
    text: `${n} of the ${i.obstacles.length} missed sessions you answered about were "${label}".`,
    basis: `${plural(i.obstacles.length, "answer")}, last 8 weeks`,
    suggestion: OBSTACLE_SUGGESTION[reason as ObstacleKey] ?? null,
  };
}

function instructor(i: PatternInput): Pattern | null {
  const classes = i.workouts.filter((w) => w.source.startsWith("peloton") && w.instructor);
  if (classes.length < PATTERN_MIN.pelotonClasses) return null;
  const counts = new Map<string, number>();
  for (const w of classes) counts.set(w.instructor!, (counts.get(w.instructor!) ?? 0) + 1);
  const [name, n] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]!;
  if (n < 3 || n / classes.length < 0.4) return null;
  return { key: `instructor:${name}`, title: `You keep coming back to ${name}`, text: `${n} of your ${classes.length} Peloton classes in the last 8 weeks were with ${name}. An instructor you like is a good reason to show up.`, basis: `${plural(classes.length, "Peloton class", "Peloton classes")}, last 8 weeks`, suggestion: null };
}

function hardMoves(i: PatternInput): Pattern | null {
  const counts = new Map<string, number>();
  for (const f of i.moveFeel) if (f.feel === "hard") counts.set(f.name, (counts.get(f.name) ?? 0) + 1);
  const hard = [...counts.entries()].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]);
  if (!hard.length) return null;
  const names = hard.slice(0, 3).map(([n]) => n.toLowerCase());
  const list = names.length === 1 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return {
    key: "hard_moves",
    title: "Moves that keep feeling too hard",
    text: `${list.charAt(0).toUpperCase() + list.slice(1)} ${names.length === 1 ? "has" : "have"} felt too hard more than once. Each time, the next session uses an easier dose, so this should ease off.`,
    basis: `${plural(i.moveFeel.length, "move rating")}, last 8 weeks`,
    suggestion: null,
  };
}

function effort(i: PatternInput): Pattern | null {
  const cutoff = Date.parse(i.today) - 28 * 86_400_000;
  const rated = i.workouts.filter((w) => w.rpe != null && Date.parse(w.date) >= cutoff);
  if (rated.length < PATTERN_MIN.ratings) return null;
  const avg = rated.reduce((a, w) => a + w.rpe!, 0) / rated.length;
  if (avg < 7.5) return null;
  return {
    key: "effort_high",
    title: "Your workouts have been feeling hard",
    text: `Rated effort has averaged ${avg.toFixed(1)} of 10 over your last ${plural(rated.length, "rated workout")}. At this stage most sessions should feel 4–6: able to talk in short sentences. Easier is fine and still builds fitness.`,
    basis: `${plural(rated.length, "rating")}, last 4 weeks`,
    suggestion: null,
  };
}

/** Everything the coach has noticed, most useful first. */
export function learnPatterns(i: PatternInput): Pattern[] {
  const days = weekdays(i);
  const all = [usualTime(i), ...days.filter((p) => p.key.startsWith("slip")), length(i), obstacles(i), effort(i), hardMoves(i), instructor(i), ...days.filter((p) => p.key === "strong_days")];
  return all.filter((p): p is Pattern => p != null);
}

/** Lines for today's plan from the patterns that apply to today. */
export function patternNotesForToday(patterns: Pattern[], date: ISODate): string[] {
  const out: string[] = [];
  if (patterns.some((p) => p.key === `slip:${weekdayOf(date)}`)) out.push(`${WEEKDAYS[weekdayOf(date)]}s have been hard to fit lately, so the short version is a fine choice today. It counts.`);
  if (patterns.some((p) => p.key === "effort_high")) out.push("Your recent workouts have rated hard; keep today at a pace where you can talk in short sentences.");
  return out;
}

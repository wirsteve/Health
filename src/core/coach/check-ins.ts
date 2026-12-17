/**
 * What the coach says when it checks in on its own: after a workout and in the
 * evening (D-062). Pure and deterministic, from the daily plan (D-059) and the
 * facts the services gather. No guilt, no catch-up: a missed session is simply
 * absorbed, and nothing here can make a plan harder or longer.
 */
import type { ISODate } from "../types";
import type { DailyPlan } from "./daily-plan";
import { cite } from "../evidence";

export interface Tomorrow {
  /** The main session, or null on a rest day. */
  title: string | null;
  minutes: number | null;
}

export interface CheckInMessage {
  /** Short push-notification title. */
  title: string;
  /** Short push-notification body (no health detail beyond the plan itself). */
  body: string;
  /** The note shown in the app, in order. */
  lines: string[];
  evidence: string[];
}

const tomorrowLine = (t: Tomorrow | null) => (t ? (t.title ? `Tomorrow: ${t.title}${t.minutes && !t.title.includes(`${t.minutes}-min`) ? `, ${t.minutes} min` : ""}.` : "Tomorrow is a rest day.") : null);

export interface EveningInput {
  date: ISODate;
  plan: DailyPlan;
  tomorrow: Tomorrow | null;
  sleep: { avg7: number | null; nights7: number };
  /** Workouts finished today, including ones that weren't the planned session. */
  doneToday: Array<{ title: string; minutes: number }>;
  /** Local time as HH:MM, for the "still time for the short version" line. */
  now: string;
}

/** The evening wrap-up: what got done, what's left without pressure, one sleep nudge, tomorrow. */
export function eveningWrap(i: EveningInput): CheckInMessage {
  const lines: string[] = [];
  const evidence: string[] = [];
  const list = i.plan.checklist.filter((c) => c.key !== "checkin");
  const done = list.filter((c) => c.done);
  const workout = i.plan.checklist.find((c) => c.key === "workout");

  if (i.plan.mode === "paused") lines.push("Workouts are paused for safety, so today was about rest. The app explains why on Today.");
  else if (workout?.done || i.plan.mode === "done") lines.push("Today's workout is done. That's the habit being built.");
  else if (workout && !workout.done && i.doneToday.length) {
    const w = i.doneToday[0]!;
    lines.push(`You did ${w.title.toLowerCase()} today (${w.minutes} min) instead of the planned ${workout.label.toLowerCase()}. It counts, and there's nothing to make up.`);
  } else if (workout && !workout.done) {
    lines.push("Today's workout didn't happen. That's fine: there's nothing to make up, and the plan carries on from tomorrow.");
    if (i.plan.shorter && i.now >= "17:00" && i.now < "21:00") lines.push(i.plan.shorter);
  } else lines.push(i.doneToday.length ? `Rest day, and you still moved: ${i.doneToday[0]!.title.toLowerCase()}, ${i.doneToday[0]!.minutes} min.` : "Rest day. Recovery is part of the plan.");

  const open = list.filter((c) => !c.done && c.key !== "workout");
  if (done.length && list.length > 1) lines.push(`${done.length} of ${list.length} things on today's list are done.`);
  if (open.some((c) => c.key === "food")) lines.push("To finish the food log, describe dinner in a sentence; a rough entry is enough.");

  if (i.sleep.avg7 != null && i.sleep.nights7 >= 4 && i.sleep.avg7 < 6.5) {
    lines.push(`Your last ${i.sleep.nights7} nights averaged ${i.sleep.avg7.toFixed(1)} hours. Tonight, try being in bed 15 minutes earlier than usual.`);
    evidence.push(...cite("sleep2015"));
  }
  const t = tomorrowLine(i.tomorrow);
  if (t) lines.push(t);

  const workoutDone = Boolean(workout?.done || i.plan.mode === "done" || i.doneToday.length);
  const title = i.plan.mode === "paused" ? "Evening check-in" : workoutDone ? "Workout done today" : list.length ? `${done.length} of ${list.length} done today` : "Evening check-in";
  const body = [workoutDone || !workout || i.plan.mode === "paused" ? null : "No workout today, and nothing to make up.", t].filter(Boolean).join(" ") || "A quick look at today and tomorrow.";
  return { title, body: body.slice(0, 160), lines, evidence };
}

export interface PostWorkoutInput {
  workout: { title: string; minutes: number; source: string };
  /** The planned session it completed, if any. */
  planned: { title: string; minutes: number } | null;
  /** Comparison lines with similar past workouts (already worded by the service). */
  comparison: string[];
  tomorrow: Tomorrow | null;
  rated: boolean;
}

/** The note after a workout: what it counted as, an honest comparison, and what's next. */
export function postWorkoutNote(i: PostWorkoutInput): CheckInMessage {
  const lines: string[] = [];
  const w = i.workout;
  if (i.planned) {
    lines.push(`That was today's planned ${i.planned.title.toLowerCase()}: done.`);
    if (w.minutes < i.planned.minutes * 0.75) lines.push(`${w.minutes} of ${i.planned.minutes} minutes. Shorter still counts; showing up is what builds the habit.`);
    else if (w.minutes > i.planned.minutes * 1.4) lines.push(`${w.minutes} minutes, longer than the ${i.planned.minutes} planned. Early on, the planned length is plenty; more can wait until it feels easy.`);
  } else lines.push(`${w.title}, ${w.minutes} min. It wasn't on today's plan, and it counts toward your week.`);
  lines.push(...i.comparison);
  if (!i.rated) lines.push("Rate how hard it felt (1–10). Your ratings decide when the plan steps up.");
  const t = tomorrowLine(i.tomorrow);
  if (t) lines.push(`Next, ${t.charAt(0).toLowerCase()}${t.slice(1)}`);
  return {
    title: i.planned ? "Workout done" : "Workout logged",
    body: i.rated ? (t ?? "Nice work.") : `How hard was it, 1 to 10? ${t ?? ""}`.trim().slice(0, 160),
    lines,
    evidence: [],
  };
}

/** Briefing times are HH:MM in the profile's time zone. */
export interface Schedule {
  morningTime: string;
  eveningTime: string;
  weeklyDay: number; // 0 = Sunday
  weeklyTime: string;
}

export type CheckInKind = "morning" | "evening" | "weekly";

/**
 * Which check-ins are due now. The coach can only act when something wakes it
 * (an Apple Health send, opening the app, the daily scheduled run), so each one
 * has a window rather than a minute: the morning note until noon, the evening
 * note until midnight, and the weekly review on its day after its time or, if
 * nothing woke the coach then, the next day (dated to its own day, so it reviews the same week).
 */
export function dueCheckIns(s: Schedule, date: ISODate, now: string, weekday: number, addDays: (d: ISODate, n: number) => ISODate): Array<{ kind: CheckInKind; date: ISODate }> {
  const out: Array<{ kind: CheckInKind; date: ISODate }> = [];
  if (now >= s.morningTime && now < "12:00") out.push({ kind: "morning", date });
  if (now >= s.eveningTime) out.push({ kind: "evening", date });
  const back = (weekday - s.weeklyDay + 7) % 7;
  if (back === 0 && now >= s.weeklyTime) out.push({ kind: "weekly", date });
  else if (back === 1) out.push({ kind: "weekly", date: addDays(date, -back) });
  return out;
}

/** The workout reminder is due from the cue time for two hours (a wake-up can come up to an hour late). */
export function reminderDue(cueTime: string, now: string): boolean {
  const [h, m] = cueTime.split(":").map(Number) as [number, number];
  const end = `${String(Math.min(23, h + 2)).padStart(2, "0")}:${String(h + 2 > 23 ? 59 : m).padStart(2, "0")}`;
  return now >= cueTime && now < end;
}

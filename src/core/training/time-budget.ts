/**
 * Fit the week to the time someone actually has. Each ride is trimmed to the
 * longest workout they can fit that day (weekday or weekend). Trimming loses
 * aerobic volume, so from level 7, when a ride had to lose at least 15
 * minutes, one such ride a week becomes a short interval class instead:
 * intervals build aerobic fitness at least as well as longer steady riding
 * (Milanović 2015) and cut body fat similarly in less time (Wewege 2017).
 * Strength and stretching are trimmed too, but never below 10 and 5 minutes:
 * two short strength sessions keep most of the benefit (Iversen 2021, Momma 2022).
 * Pure: no I/O.
 */
import type { ISODate } from "../types";
import { addDays, weekday } from "../dates";
import { cite } from "../evidence";
import type { LevelDef, RideSpec } from "./levels";

export interface TimeBudget {
  /** Longest single workout on a weekday, in minutes. */
  weekdayMinutes: number;
  /** Longest single workout on Saturday or Sunday. */
  weekendMinutes: number;
}

export const SHORT_INTERVALS_FROM_LEVEL = 7;
/** A ride must lose at least this much before it is worth swapping for intervals. */
export const INTERVAL_SWAP_MIN_CUT = 15;
export const MIN_RIDE_MINUTES = 10;
export const MIN_STRENGTH_MINUTES = 10;
export const MIN_MOBILITY_MINUTES = 5;
export const SHORT_INTERVAL_CLASS_TYPES = ["Intervals", "HIIT & Hills"];
export const TIME_BUDGET_EVIDENCE = cite("ekelund2019", "milanovic2015", "wewege2017", "iversen2021", "momma2022", "who2020");

const HARD = new Set(["moderate", "moderate_plus"]);

/** The longest workout on this date, rounded down to Peloton's 5-minute class lengths. */
export function capFor(date: ISODate, b: TimeBudget): number {
  const d = weekday(date);
  const raw = d === 0 || d === 6 ? b.weekendMinutes : b.weekdayMinutes;
  return Math.max(MIN_RIDE_MINUTES, Math.floor(raw / 5) * 5);
}

export interface FittedRides {
  rides: Map<ISODate, RideSpec>;
  notes: string[];
  /** The date whose ride became short intervals, if any. */
  intervalsOn?: ISODate;
}

/**
 * Trim rides to the day's time; maybe turn one into short intervals.
 * `allowIntervals` is false in deload weeks and when intensity is capped.
 */
export function fitRidesToTime(rides: Map<ISODate, RideSpec>, b: TimeBudget, level: LevelDef, allowIntervals: boolean): FittedRides {
  const out = new Map<ISODate, RideSpec>();
  const cuts: { date: ISODate; cut: number; spec: RideSpec }[] = [];
  for (const [date, spec] of rides) {
    const cap = capFor(date, b);
    if (spec.minutes <= cap) {
      out.set(date, spec);
      continue;
    }
    out.set(date, { ...spec, minutes: cap });
    cuts.push({ date, cut: spec.minutes - cap, spec });
  }
  const notes: string[] = [];
  if (!cuts.length) return { rides: out, notes };
  notes.push("Rides are trimmed to the time you said you have. A shorter workout still counts: the biggest gains come from doing some rather than none.");

  if (!allowIntervals || level.level < SHORT_INTERVALS_FROM_LEVEL) return { rides: out, notes };
  const types = SHORT_INTERVAL_CLASS_TYPES.filter((t) => !level.excludedClassTypes.includes(t));
  if (!types.length) return { rides: out, notes };
  const hardNear = (date: ISODate) => [addDays(date, -1), addDays(date, 1)].some((d) => HARD.has(out.get(d)?.intensity ?? ""));
  const pick = cuts
    .filter((c) => c.cut >= INTERVAL_SWAP_MIN_CUT && c.spec.intensity === "easy" && !hardNear(c.date))
    .sort((a, b2) => b2.cut - a.cut || (a.date < b2.date ? -1 : 1))[0];
  if (!pick) return { rides: out, notes };
  out.set(pick.date, { minutes: out.get(pick.date)!.minutes, intensity: "moderate_plus", classTypes: types, label: "Short interval ride" });
  notes.push(`With ${out.get(pick.date)!.minutes} minutes, one long easy ride becomes a short interval class. Harder minutes build fitness at least as well in less time; stay at "comfortably hard", never all-out.`);
  return { rides: out, notes, intervalsOn: pick.date };
}

/** Strength and stretching minutes that fit a weekday, with floors. */
export function fitLevelToTime(level: LevelDef, b: TimeBudget): LevelDef {
  const cap = Math.max(MIN_STRENGTH_MINUTES, b.weekdayMinutes);
  return {
    ...level,
    strength: { ...level.strength, minutes: Math.max(MIN_STRENGTH_MINUTES, Math.min(level.strength.minutes, cap)) },
    mobility: { ...level.mobility, minutes: Math.min(level.mobility.minutes, Math.max(MIN_MOBILITY_MINUTES, b.weekdayMinutes)) },
  };
}

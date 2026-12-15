/**
 * What someone's own Peloton history says they like: the instructors they keep
 * coming back to, the class types they take most, and their usual class length
 * for each discipline. Used to make the class-search steps personal ("you've
 * taken most rides with X: add the Instructor filter").
 *
 * Every name here comes from the person's own exported workouts. Nothing is
 * looked up or invented, and no class is named as one to take.
 */
import type { ISODate } from "../types";

export interface PastClass {
  date: ISODate;
  /** Peloton's discipline, lower case with underscores (cycling, strength, yoga…). */
  discipline: string;
  instructor: string | null;
  /** Class title as Peloton wrote it, e.g. "20 min Low Impact Ride". */
  title: string | null;
  minutes: number;
}

export interface Named {
  name: string;
  count: number;
}

export interface PelotonFavourites {
  total: number;
  /** Disciplines by number of classes, most first. */
  disciplines: Named[];
  /** Per discipline: instructors taken at least twice, most first, at most three. */
  instructors: Record<string, Named[]>;
  /** Class types (title without the length) taken at least twice, most first, at most five. */
  classTypes: Named[];
  /** Per discipline: the median class length in minutes. */
  usualMinutes: Record<string, number>;
}

/** Repeats needed before an instructor or class type counts as a favourite. */
export const FAVOURITE_MIN_CLASSES = 2;

/** "20 min Low Impact Ride" → "Low Impact Ride". */
export function classTypeOf(title: string | null): string | null {
  if (!title) return null;
  const t = title.replace(/^\s*\d+\s*min(ute)?s?\s+/i, "").trim();
  return t || null;
}

function ranked(counts: Map<string, number>, max: number): Named[] {
  return [...counts]
    .filter(([, n]) => n >= FAVOURITE_MIN_CLASSES)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([name, count]) => ({ name, count }));
}

function bump(m: Map<string, number>, k: string) {
  m.set(k, (m.get(k) ?? 0) + 1);
}

/**
 * Summarise past classes. Only the most recent `windowDays` before `today`
 * count, so tastes that changed show up.
 */
export function pelotonFavourites(classes: PastClass[], today: ISODate, windowDays = 365): PelotonFavourites {
  const from = new Date(Date.parse(`${today}T00:00:00Z`) - windowDays * 86_400_000).toISOString().slice(0, 10);
  const recent = classes.filter((c) => c.date >= from && c.date <= today && c.minutes > 0);
  const disc = new Map<string, number>();
  const types = new Map<string, number>();
  const byDisc = new Map<string, Map<string, number>>();
  const lengths = new Map<string, number[]>();
  for (const c of recent) {
    bump(disc, c.discipline);
    const t = classTypeOf(c.title);
    if (t) bump(types, t);
    const who = c.instructor?.trim();
    if (who) {
      if (!byDisc.has(c.discipline)) byDisc.set(c.discipline, new Map());
      bump(byDisc.get(c.discipline)!, who);
    }
    if (!lengths.has(c.discipline)) lengths.set(c.discipline, []);
    lengths.get(c.discipline)!.push(c.minutes);
  }
  const instructors: Record<string, Named[]> = {};
  for (const [d, m] of byDisc) {
    const r = ranked(m, 3);
    if (r.length) instructors[d] = r;
  }
  const usualMinutes: Record<string, number> = {};
  for (const [d, xs] of lengths) {
    const s = [...xs].sort((a, b) => a - b);
    usualMinutes[d] = s[Math.floor((s.length - 1) / 2)]!;
  }
  return {
    total: recent.length,
    disciplines: [...disc].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, count]) => ({ name, count })),
    instructors,
    classTypes: ranked(types, 5),
    usualMinutes,
  };
}

import type { ISODate } from "./types";

/** Today's date (YYYY-MM-DD) in the given IANA timezone. */
export function todayIn(timezone: string, now: Date = new Date()): ISODate {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Local wall-clock hour/minute in a timezone. */
export function localTimeIn(timezone: string, now: Date = new Date()): { hour: number; minute: number; weekday: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return { hour: Number(get("hour")) % 24, minute: Number(get("minute")), weekday: days.indexOf(get("weekday")) };
}

export function parseISODate(d: ISODate): Date {
  return new Date(`${d}T00:00:00Z`);
}
export function toISODate(d: Date): ISODate {
  return d.toISOString().slice(0, 10);
}
export function addDays(d: ISODate, n: number): ISODate {
  const dt = parseISODate(d);
  dt.setUTCDate(dt.getUTCDate() + n);
  return toISODate(dt);
}
export function daysBetween(a: ISODate, b: ISODate): number {
  return Math.round((parseISODate(b).getTime() - parseISODate(a).getTime()) / 86_400_000);
}
/** 0 = Sunday */
export function weekday(d: ISODate): number {
  return parseISODate(d).getUTCDay();
}
/** Monday of the week containing d. Training weeks run Monday–Sunday. */
export function weekStart(d: ISODate): ISODate {
  const wd = weekday(d);
  return addDays(d, wd === 0 ? -6 : 1 - wd);
}
/** Monday of the week a weekly review on `d` covers: the current week on Sunday, otherwise the last full week. */
export function reviewWeekStart(d: ISODate): ISODate {
  return weekday(d) === 0 ? weekStart(d) : addDays(weekStart(d), -7);
}
export function dateRange(start: ISODate, days: number): ISODate[] {
  return Array.from({ length: days }, (_, i) => addDays(start, i));
}
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export function weekdayName(d: ISODate): string {
  return WEEKDAY_NAMES[weekday(d)] ?? "";
}

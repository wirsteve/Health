/**
 * Pocket trainer: the state and weekly bookkeeping behind the standalone phone
 * page (src/pocket/app.ts). Everything that decides a number, a level or a
 * safety hold is delegated to src/core; this file only stores answers and
 * feeds them in. No DOM, no network.
 */
import { addDays, daysBetween, weekStart } from "@/core/dates";
import type { ISODate, WorkoutKind } from "@/core/types";
import { generateWeekPlan, planForDate, type PlannedSession, type WeekPlan } from "@/core/training/program";
import { evaluateProgression, returnFromBreak, type WeekStats } from "@/core/training/progression";
import { applyReadiness, assessReadiness, type ReadinessInput, type ReadinessStatus } from "@/core/training/readiness";
import type { ExerciseConstraints, ScreeningResult } from "@/core/safety/screening";
import type { PelotonWorkoutRecord } from "@/integrations/types";

export interface Setup {
  /** 0 = Sunday … 6 = Saturday */
  days: number[];
  restDay: number;
  typicalMinutes: number;
  busyDayMinutes: number;
  startLevel: number;
}

/** Only the outcome of the safety questions is kept, never the answers. */
export interface SafetyOutcome {
  level: ScreeningResult["level"];
  reasons: string[];
  constraints: ExerciseConstraints;
  /** The user confirmed a clinician has cleared them. */
  cleared: boolean;
}

export interface WeekRecord {
  level: number;
  deload: boolean;
  note?: { title: string; lines: string[] };
}

export interface CheckIn extends ReadinessInput {
  status: ReadinessStatus;
}

export interface LogEntry {
  date: ISODate;
  /** Planned slot this entry fills, or null for an extra workout. */
  slot: number | null;
  kind: WorkoutKind;
  title: string;
  status: "done" | "skipped";
  minutes: number;
  rpe: number | null;
  pain: boolean;
  source: "manual" | "peloton_csv";
  /** Peloton CSV row id, so a re-import never doubles up. */
  ext?: string;
}

export interface PocketState {
  v: 1;
  setup: Setup | null;
  safety: SafetyOutcome | null;
  weeks: Record<ISODate, WeekRecord>;
  checkins: Record<ISODate, CheckIn>;
  /** Keyed by `${date}#${slot}` for planned sessions, `x-<id>` for extras. */
  logs: Record<string, LogEntry>;
}

export const EMPTY_STATE: PocketState = { v: 1, setup: null, safety: null, weeks: {}, checkins: {}, logs: {} };

export const logKey = (date: ISODate, slot: number) => `${date}#${slot}`;

export function isOnHold(s: PocketState): boolean {
  return s.safety?.level === "stop_and_see_clinician" && !s.safety.cleared;
}

function constraintsFor(s: PocketState): ExerciseConstraints | undefined {
  if (!s.safety) return undefined;
  const c = { ...s.safety.constraints };
  if (s.safety.cleared && s.safety.level !== "proceed_with_constraints") c.maxIntensity = "moderate";
  return c;
}

export function planFor(s: PocketState, ws: ISODate): WeekPlan | null {
  if (!s.setup) return null;
  const rec = s.weeks[ws];
  return generateWeekPlan({
    weekStart: ws,
    level: rec?.level ?? s.setup.startLevel,
    deload: rec?.deload ?? false,
    safetyHold: isOnHold(s),
    constraints: constraintsFor(s),
    availability: {
      availableDays: s.setup.days,
      restDay: s.setup.restDay,
      typicalMinutes: s.setup.typicalMinutes,
      busyDayMinutes: s.setup.busyDayMinutes,
    },
  });
}

export type TodaySession = PlannedSession & { adjusted: boolean; adjustmentNote?: string };

/** Today's sessions, adjusted by this morning's check-in when there is one. */
export function sessionsFor(s: PocketState, date: ISODate): TodaySession[] {
  const plan = planFor(s, weekStart(date));
  if (!plan) return [];
  const planned = planForDate(plan, date);
  const ci = s.checkins[date];
  if (!ci) return planned.map((p) => ({ ...p, adjusted: false }));
  const r = assessReadiness(ci);
  return planned.map((p) => applyReadiness(p, r));
}

export function weekStats(s: PocketState, ws: ISODate): WeekStats {
  const plan = planFor(s, ws);
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const inWeek = (d: string) => d >= ws && d <= days[6]!;
  const planned = (plan?.sessions ?? []).filter((x) => x.kind !== "rest");
  const logs = Object.values(s.logs).filter((l) => inWeek(l.date));
  const done = logs.filter((l) => l.status === "done");
  const checkins = days.map((d) => s.checkins[d]).filter((c): c is CheckIn => Boolean(c));
  const rpes = done.map((l) => l.rpe).filter((n): n is number => n !== null);
  const sore = checkins.map((c) => c.soreness).filter((n): n is number => n != null);
  const sleep = checkins.map((c) => c.sleepHours).filter((n): n is number => n != null);
  return {
    weekStart: ws,
    plannedSessions: planned.length,
    completedSessions: done.filter((l) => l.slot !== null).length,
    plannedMinutes: planned.reduce((a, x) => a + x.targetMinutes, 0),
    completedMinutes: done.reduce((a, l) => a + l.minutes, 0),
    avgRpe: rpes.length ? rpes.reduce((a, n) => a + n, 0) / rpes.length : null,
    maxSoreness: sore.length ? Math.max(...sore) : null,
    painReports: logs.filter((l) => l.pain).length + checkins.filter((c) => c.pain).length,
    redReadinessDays: checkins.filter((c) => c.status === "red" || c.status === "hold").length,
    avgSleepHours: sleep.length ? sleep.reduce((a, n) => a + n, 0) / sleep.length : null,
    safetyHold: isOnHold(s),
    illness: checkins.some((c) => c.symptoms?.includes("illness")),
  };
}

function lastActive(s: PocketState, before: ISODate): ISODate | null {
  let best: ISODate | null = null;
  for (const l of Object.values(s.logs)) if (l.status === "done" && l.date < before && (!best || l.date > best)) best = l.date;
  return best;
}

/**
 * Make sure the week containing `today` has a level. The first time a new week
 * is seen, last week is reviewed by the core progression rules (or the
 * return-from-break rule after a gap) and the decision is kept as a note.
 */
export function ensureWeek(s: PocketState, today: ISODate): PocketState {
  if (!s.setup) return s;
  const ws = weekStart(today);
  if (s.weeks[ws]) return s;
  const past = Object.keys(s.weeks).filter((k) => k < ws).sort();
  const prevWs = past[past.length - 1];
  if (!prevWs) return { ...s, weeks: { ...s.weeks, [ws]: { level: s.setup.startLevel, deload: false } } };
  const prev = s.weeks[prevWs]!;

  const active = lastActive(s, ws) ?? prevWs;
  const daysOff = daysBetween(active, today);
  if (daysOff >= 7 || daysBetween(prevWs, ws) > 7) {
    const r = returnFromBreak(prev.level, daysOff);
    return { ...s, weeks: { ...s.weeks, [ws]: { level: r.toLevel, deload: false, note: { title: "Welcome back", lines: [r.message] } } } };
  }

  let weeksAtLevel = 0;
  for (let i = past.length - 1; i >= 0 && s.weeks[past[i]!]!.level === prev.level; i--) weeksAtLevel++;
  let weeksSinceDeload = 0;
  for (let i = past.length - 1; i >= 0 && !s.weeks[past[i]!]!.deload; i--) weeksSinceDeload++;
  const d = evaluateProgression({
    level: prev.level,
    weeksAtLevel,
    programWeek: past.length + 1,
    recentWeeks: past.slice(-4).map((w) => weekStats(s, w)),
    weeksSinceDeload,
  });
  const lines = [...d.rationale];
  return { ...s, weeks: { ...s.weeks, [ws]: { level: d.toLevel, deload: d.deloadNextWeek, note: { title: d.title, lines } } } };
}

const KIND_BY_DISCIPLINE: Record<string, WorkoutKind> = {
  cycling: "ride",
  strength: "strength",
  stretching: "mobility",
  yoga: "mobility",
  walking: "walk",
  running: "walk",
  meditation: "meditation",
};

/** Local calendar date of a timestamp (not UTC). */
export function localDate(d: Date): ISODate {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Turn rows from Peloton's "Download Workouts" CSV into log entries. A workout
 * fills an open planned session of the same kind on the same day; anything
 * else is kept as an extra. Rows already imported are skipped.
 */
export function importPelotonRecords(s: PocketState, records: PelotonWorkoutRecord[]): { state: PocketState; added: number; matched: number } {
  const logs = { ...s.logs };
  let added = 0;
  let matched = 0;
  for (const r of records) {
    const xKey = `x-${r.externalId}`;
    if (logs[xKey] || Object.values(logs).some((l) => l.ext === r.externalId)) continue;
    const kind = KIND_BY_DISCIPLINE[r.discipline] ?? "ride";
    const date = localDate(r.startedAt);
    const minutes = Math.max(1, Math.round(r.durationSec / 60));
    const title = r.title ?? (kind === "ride" ? "Ride" : "Workout");
    const open = sessionsFor(s, date).find((p) => p.kind === kind && !logs[logKey(date, p.slot)]);
    const entry: LogEntry = { date, slot: open ? open.slot : null, kind, title, status: "done", minutes, rpe: null, pain: false, source: "peloton_csv", ext: r.externalId };
    if (open) {
      logs[logKey(date, open.slot)] = entry;
      matched++;
    } else logs[xKey] = entry;
    added++;
  }
  return { state: { ...s, logs }, added, matched };
}

/** "3–4 out of 10" → [3, 4]; "—" → null. */
export function rpeRange(text: string): [number, number] | null {
  const m = /(\d+)(?:\s*[–-]\s*(\d+))?\s*out of 10/.exec(text);
  if (!m) return null;
  const lo = Number(m[1]);
  return [lo, m[2] ? Number(m[2]) : lo];
}

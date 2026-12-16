/**
 * Pocket trainer: the state and weekly bookkeeping behind the standalone phone
 * page (src/pocket/app.ts). Everything that decides a number, a level or a
 * safety hold is delegated to src/core; this file only stores answers and
 * feeds them in. No DOM, no network.
 */
import type { PastClass } from "@/core/training/peloton-history";
import { addDays, daysBetween, weekStart } from "@/core/dates";
import type { ISODate, WorkoutKind } from "@/core/types";
import { generateWeekPlan, planForDate, type PlannedSession, type WeekPlan } from "@/core/training/program";
import { evaluateProgression, returnFromBreak, type WeekStats } from "@/core/training/progression";
import { applyReadiness, assessReadiness, type ReadinessInput, type ReadinessStatus } from "@/core/training/readiness";
import type { ExerciseConstraints, ScreeningResult } from "@/core/safety/screening";
import type { HealthImportResult, PelotonWorkoutRecord } from "@/integrations/types";
import { getHabit, habitProgress, nextHabit, HABITS, type HabitProgress } from "@/core/nutrition/habits";
import { DESK_BREAK_GOAL, breaksForDay, type DeskBreak } from "@/core/training/desk-breaks";
import { ALL_EXTRAS, type PelotonExtra } from "@/core/training/variety";
import { searchGuide } from "@/core/training/classes";
import { getCue } from "@/core/training/adherence";
import type { Feel } from "@/core/training/move-feel";

export interface Setup {
  /** 0 = Sunday … 6 = Saturday */
  days: number[];
  restDay: number;
  typicalMinutes: number;
  busyDayMinutes: number;
  startLevel: number;
  /** Usual workout time, "HH:MM", for calendar reminders. */
  workoutTime?: string;
  /** When the workout happens (a key of WORKOUT_CUES), for the if-then plan. */
  cue?: string;
  /** The day the plan was first set up. */
  startedOn?: ISODate;
  /** Dumbbell pairs owned, in pounds. Undefined until asked; [] means none. */
  dumbbellsLb?: number[];
  /** The kettlebell owned, in pounds; null or undefined means none. */
  kettlebellLb?: number | null;
  /** Peloton class types beyond the bike to offer. Undefined means all of them. */
  extras?: PelotonExtra[];
  /**
   * Longest workout on a Saturday or Sunday. Once set (setup saved since it was
   * asked), typicalMinutes and this become a time budget that trims sessions.
   */
  weekendMinutes?: number;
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
  source: "manual" | "peloton_csv" | "apple_health";
  /** Peloton CSV row id, so a re-import never doubles up. */
  ext?: string;
  /** From a Peloton CSV row: its discipline and instructor, for favourites. */
  discipline?: string;
  instructor?: string;
}

/** One day of numbers from Apple Health. Food totals come from whichever app wrote them (e.g. MyFitnessPal). */
export interface HealthDay {
  sleep?: number;
  rhr?: number;
  steps?: number;
  kg?: number;
  kcal?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  fiber?: number;
}

export interface HabitState {
  current: string | null;
  startedOn: ISODate | null;
  kept: string[];
  skipped: string[];
  /** Days the current habit was done. */
  done: ISODate[];
}

export interface PocketState {
  v: 1;
  setup: Setup | null;
  safety: SafetyOutcome | null;
  weeks: Record<ISODate, WeekRecord>;
  checkins: Record<ISODate, CheckIn>;
  /** Keyed by `${date}#${slot}` for planned sessions, `x-<id>` for extras. */
  logs: Record<string, LogEntry>;
  health?: Record<ISODate, HealthDay>;
  habits?: HabitState;
  /** Weeks already put on the calendar. */
  calendar?: Record<ISODate, boolean>;
  /** The first-ride guide was dismissed. */
  introDone?: boolean;
  /** Desk breaks done per day. */
  breaks?: Record<ISODate, number>;
  /** Desk-break reminders were added to the calendar. */
  breakReminders?: boolean;
  /** How each move felt, by session (`${date}#${slot}`) and exercise key. */
  feel?: Record<string, Record<string, Feel>>;
  /** The last day a backup file was saved. */
  backedUpAt?: ISODate;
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
    equipment: s.setup.dumbbellsLb || s.setup.kettlebellLb ? { dumbbellsLb: s.setup.dumbbellsLb ?? [], kettlebellLb: s.setup.kettlebellLb ?? null } : undefined,
    extras: s.setup.extras ?? ALL_EXTRAS,
    timeBudget: s.setup.weekendMinutes ? { weekdayMinutes: s.setup.typicalMinutes, weekendMinutes: s.setup.weekendMinutes } : undefined,
    availability: {
      availableDays: s.setup.days,
      restDay: s.setup.restDay,
      typicalMinutes: s.setup.typicalMinutes,
      busyDayMinutes: s.setup.busyDayMinutes,
    },
  });
}

/** The plan level for the week containing `date`. */
export function levelOn(s: PocketState, date: ISODate): number {
  return s.weeks[weekStart(date)]?.level ?? s.setup?.startLevel ?? 1;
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
    // Only planned sessions count, as on the server: extras and add-ons never push progression.
    completedMinutes: done.filter((l) => l.slot !== null).reduce((a, l) => a + l.minutes, 0),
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
  cardio: "walk",
};

/** Disciplines that can stand in for an easy ride the plan offered them as a swap for. */
const SWAP_DISCIPLINES = new Set(["walking", "cardio"]);

/** Local calendar date of a timestamp (not UTC). */
export function localDate(d: Date): ISODate {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export interface WorkoutIn {
  externalId: string;
  startedAt: Date;
  durationSec: number;
  discipline: string;
  title: string | null;
  instructor?: string | null;
}

const KIND_TITLE: Partial<Record<WorkoutKind, string>> = { ride: "Ride", strength: "Strength workout", mobility: "Stretching", walk: "Walk", meditation: "Meditation" };

/**
 * Turn finished workouts (Peloton CSV rows or Apple Health workouts) into log
 * entries. A workout fills an open planned session of the same kind on the
 * same day, or an easy ride the plan offered it as a swap for (a walk or a
 * cardio class); anything else is kept as an extra. A row already imported, or the
 * same workout arriving from the other source (same day, kind and length
 * within 3 minutes), is skipped.
 */
export function importWorkouts(s: PocketState, records: WorkoutIn[], source: LogEntry["source"]): { state: PocketState; added: number; matched: number } {
  const logs = { ...s.logs };
  let added = 0;
  let matched = 0;
  for (const r of records) {
    const xKey = `x-${r.externalId}`;
    const had = Object.entries(logs).find(([, l]) => l.ext === r.externalId);
    if (had) {
      // Imported by an older version without the instructor: add it now.
      if (r.instructor && !had[1].instructor) logs[had[0]] = { ...had[1], discipline: r.discipline, instructor: r.instructor };
      continue;
    }
    const kind = KIND_BY_DISCIPLINE[r.discipline];
    if (!kind) continue;
    const date = localDate(r.startedAt);
    const minutes = Math.max(1, Math.round(r.durationSec / 60));
    if (Object.values(logs).some((l) => l.status === "done" && l.source !== "manual" && l.source !== source && l.date === date && l.kind === kind && Math.abs(l.minutes - minutes) <= 3)) continue;
    const title = r.title ?? (r.discipline === "cardio" ? "Cardio class" : KIND_TITLE[kind]) ?? "Workout";
    const today = sessionsFor(s, date);
    const free = (p: TodaySession) => !logs[logKey(date, p.slot)];
    const open =
      today.find((p) => p.kind === kind && free(p)) ??
      (SWAP_DISCIPLINES.has(r.discipline) ? today.find((p) => p.kind === "ride" && free(p) && (p.detail.swaps ?? []).some((o) => o.classSearch?.discipline === r.discipline)) : undefined);
    const entry: LogEntry = { date, slot: open ? open.slot : null, kind, title, status: "done", minutes, rpe: null, pain: false, source, ext: r.externalId, ...(r.instructor ? { discipline: r.discipline, instructor: r.instructor } : {}) };
    if (open) {
      logs[logKey(date, open.slot)] = entry;
      matched++;
    } else logs[xKey] = entry;
    added++;
  }
  return { state: { ...s, logs }, added, matched };
}

export function importPelotonRecords(s: PocketState, records: PelotonWorkoutRecord[]) {
  return importWorkouts(s, records, "peloton_csv");
}

/** Classes from the Peloton file, for favourite instructors and class types. */
export function pastClasses(s: PocketState): PastClass[] {
  return Object.values(s.logs)
    .filter((l) => l.source === "peloton_csv" && l.status === "done" && l.discipline)
    .map((l) => ({ date: l.date, discipline: l.discipline!, instructor: l.instructor ?? null, title: l.title, minutes: l.minutes }));
}

/** Days of Apple Health numbers kept on the page. */
export const HEALTH_KEEP_DAYS = 120;

/** The numbers the pocket page keeps; every other kind is left to the full app. */
const METRIC_FIELD: Partial<Record<HealthImportResult["metrics"][number]["kind"], keyof HealthDay>> = {
  sleep_hours: "sleep", resting_hr: "rhr", steps: "steps",
  diet_kcal: "kcal", diet_protein_g: "protein", diet_carbs_g: "carbs", diet_fat_g: "fat", diet_fiber_g: "fiber",
};

/** Merge an Apple Health import: daily numbers for the last 120 days, and workouts into the log. */
export function importHealth(s: PocketState, r: HealthImportResult, today: ISODate): { state: PocketState; days: number; added: number; matched: number } {
  const from = addDays(today, -HEALTH_KEEP_DAYS);
  const health: Record<ISODate, HealthDay> = {};
  for (const [d, v] of Object.entries(s.health ?? {})) if (d >= from) health[d] = { ...v };
  const touched = new Set<string>();
  const day = (d: string) => (health[d] ??= {});
  for (const m of r.metrics) {
    const f = METRIC_FIELD[m.kind];
    if (!f || m.date < from || m.date > today) continue;
    day(m.date)[f] = m.value;
    touched.add(m.date);
  }
  for (const w of r.weights) {
    if (w.date < from || w.date > today) continue;
    day(w.date).kg = Math.round(w.weightKg * 10) / 10;
    touched.add(w.date);
  }
  const recent = r.workouts.filter((w) => localDate(w.startedAt) >= from);
  const wk = importWorkouts({ ...s, health }, recent.map((w) => ({ ...w, title: null })), "apple_health");
  return { state: wk.state, days: touched.size, added: wk.added, matched: wk.matched };
}

/** Last night's sleep and this morning's resting heart rate, with a 30-day baseline, to prefill the check-in. */
export function healthHints(s: PocketState, date: ISODate): { sleepHours: number | null; restingHr: number | null; restingHrBaseline: number | null } {
  const h = s.health ?? {};
  const prior = Array.from({ length: 30 }, (_, i) => h[addDays(date, -(i + 1))]?.rhr).filter((n): n is number => n != null).sort((a, b) => a - b);
  const baseline = prior.length >= 7 ? prior[Math.floor(prior.length / 2)]! : null;
  return { sleepHours: h[date]?.sleep ?? null, restingHr: h[date]?.rhr ?? null, restingHrBaseline: baseline };
}

/** Seven-day averages from Apple Health, over the days that have a value. */
export function healthWeek(s: PocketState, end: ISODate): Partial<Record<keyof HealthDay, { avg: number; days: number }>> {
  const out: Partial<Record<keyof HealthDay, { avg: number; days: number }>> = {};
  const keys: (keyof HealthDay)[] = ["sleep", "rhr", "steps", "kg", "kcal", "protein", "fiber"];
  for (const k of keys) {
    const vals = Array.from({ length: 7 }, (_, i) => s.health?.[addDays(end, -i)]?.[k]).filter((n): n is number => n != null);
    if (vals.length) out[k] = { avg: vals.reduce((a, n) => a + n, 0) / vals.length, days: vals.length };
  }
  return out;
}

// ---------------------------------------------------------------- habits

export const EMPTY_HABITS: HabitState = { current: null, startedOn: null, kept: [], skipped: [], done: [] };

export function habitView(s: PocketState, today: ISODate): { habit: (typeof HABITS)[number]; progress: HabitProgress; doneToday: boolean } | null {
  const h = s.habits ?? EMPTY_HABITS;
  const habit = h.current ? getHabit(h.current) : undefined;
  if (!habit || !h.startedOn) return null;
  return { habit, progress: habitProgress(h.done, h.startedOn, today), doneToday: h.done.includes(today) };
}

export function startHabit(s: PocketState, key: string, today: ISODate): PocketState {
  const h = s.habits ?? EMPTY_HABITS;
  return { ...s, habits: { ...h, current: key, startedOn: today, done: [] } };
}

export function toggleHabitToday(s: PocketState, today: ISODate): PocketState {
  const h = s.habits ?? EMPTY_HABITS;
  if (!h.current) return s;
  const done = h.done.includes(today) ? h.done.filter((d) => d !== today) : [...h.done, today].filter((d) => d >= addDays(today, -60)).sort();
  return { ...s, habits: { ...h, done } };
}

/** Keep the current habit and start the next one. */
export function keepHabit(s: PocketState, today: ISODate): PocketState {
  const h = s.habits ?? EMPTY_HABITS;
  if (!h.current) return s;
  const kept = [...new Set([...h.kept, h.current])];
  const next = nextHabit(kept, h.skipped);
  return { ...s, habits: { ...h, kept, current: next?.key ?? null, startedOn: next ? today : null, done: [] } };
}

/** Put the current habit aside for now and start another. */
export function swapHabit(s: PocketState, toKey: string, today: ISODate): PocketState {
  const h = s.habits ?? EMPTY_HABITS;
  const skipped = h.current && h.current !== toKey ? [...new Set([...h.skipped, h.current])] : h.skipped;
  return startHabit({ ...s, habits: { ...h, skipped: skipped.filter((k) => k !== toKey) } }, toKey, today);
}

/** "3–4 out of 10" → [3, 4]; "—" → null. */
export function rpeRange(text: string): [number, number] | null {
  const m = /(\d+)(?:\s*[–-]\s*(\d+))?\s*out of 10/.exec(text);
  if (!m) return null;
  const lo = Number(m[1]);
  return [lo, m[2] ? Number(m[2]) : lo];
}

// ---------------------------------------------------------------- sticking with it

/**
 * Planned workout days in a row, ending yesterday, with nothing done. Looks
 * back at most 7 days and never before the plan started.
 */
export function missedInARow(s: PocketState, today: ISODate): number {
  if (!s.setup || isOnHold(s)) return 0;
  // Plans set up before startedOn existed: count from the first thing recorded.
  const first = s.setup.startedOn ?? [...Object.keys(s.checkins), ...Object.values(s.logs).map((l) => l.date)].sort()[0];
  let n = 0;
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, -i);
    if (!first || d < first) break;
    const planned = sessionsFor(s, d).filter((x) => x.kind !== "rest" && x.targetMinutes > 0);
    const doneAny = Object.values(s.logs).some((l) => l.date === d && l.status === "done");
    if (doneAny) break;
    if (!planned.length) continue;
    n++;
  }
  return n;
}

// ---------------------------------------------------------------- desk breaks

/**
 * Today's desk breaks, or null when there are none to show: no setup, a
 * safety hold, a non-desk day, or a check-in that turned today into rest.
 * A check-in that reported pain leaves only walking.
 */
export function deskBreaksFor(s: PocketState, date: ISODate): { breaks: DeskBreak[]; goal: number; done: number } | null {
  if (!s.setup || isOnHold(s)) return null;
  const ci = s.checkins[date];
  if (ci && (ci.status === "hold" || ci.status === "red")) return null;
  const breaks = breaksForDay(date, s.safety?.constraints, { walkOnly: ci?.pain === true });
  if (!breaks.length) return null;
  return { breaks, goal: DESK_BREAK_GOAL, done: s.breaks?.[date] ?? 0 };
}

/** Count one more desk break (or one fewer), keeping the last 30 days. */
export function logDeskBreak(s: PocketState, date: ISODate, delta: 1 | -1): PocketState {
  const from = addDays(date, -30);
  const breaks: Record<ISODate, number> = {};
  for (const [d, n] of Object.entries(s.breaks ?? {})) if (d >= from) breaks[d] = n;
  breaks[date] = Math.max(0, Math.min(12, (breaks[date] ?? 0) + delta));
  return { ...s, breaks };
}

// ---------------------------------------------------------------- calendar

export interface PlannedEvent {
  /** The session's log key (date#slot). */
  key: string;
  /** Local start, YYYY-MM-DDTHH:MM. */
  start: string;
  minutes: number;
  title: string;
  description: string;
}

/**
 * The week's workouts from `from` on, back to back from the usual workout time.
 * Rest days, zero-minute sessions and a safety hold give no events.
 */
export function weekEvents(s: PocketState, ws: ISODate, from: ISODate): PlannedEvent[] {
  if (!s.setup || isOnHold(s)) return [];
  const [h, m] = (s.setup.workoutTime || "18:00").split(":").map(Number) as [number, number];
  const cue = getCue(s.setup.cue);
  const out: PlannedEvent[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    if (d < from) continue;
    let at = h * 60 + m;
    for (const x of sessionsFor(s, d)) {
      if (x.kind === "rest" || x.targetMinutes === 0) continue;
      const steps = x.classSearch ? searchGuide(x.classSearch) : "";
      out.push({
        key: logKey(d, x.slot),
        start: `${d}T${String(Math.floor(at / 60) % 24).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`,
        minutes: x.targetMinutes,
        title: `${x.title}, ${x.targetMinutes} min`,
        description: [cue ? `Your plan: ${cue.plan}` : "", `How hard: ${x.detail.howHard}${/[.!?]$/.test(x.detail.howHard) ? "" : "."}`, steps].filter(Boolean).join("\n\n"),
      });
      at += x.targetMinutes;
    }
  }
  return out;
}

// ---------------------------------------------------------------- backup

export const BACKUP_KIND = "pocket-coach-backup";

/** Everything needed to restore on another phone, as one JSON document. */
export function backupOf(s: PocketState, at: Date): string {
  return JSON.stringify({ kind: BACKUP_KIND, savedAt: at.toISOString(), state: s });
}

/**
 * Read a backup made by backupOf. Returns null for anything else, so a wrong
 * file can't wipe the plan. Unknown fields are kept; missing maps start empty.
 */
export function parseBackup(text: string): PocketState | null {
  let body: unknown;
  try { body = JSON.parse(text); } catch { return null; }
  const b = body as { kind?: unknown; state?: Partial<PocketState> } | null;
  if (!b || b.kind !== BACKUP_KIND || !b.state || typeof b.state !== "object") return null;
  const st = b.state;
  const isMap = (v: unknown) => v === undefined || (typeof v === "object" && v !== null && !Array.isArray(v));
  if (st.v !== 1 || !isMap(st.weeks) || !isMap(st.checkins) || !isMap(st.logs) || !isMap(st.health) || !isMap(st.breaks)) return null;
  return repairState(st);
}

// ---------------------------------------------------------------- repair

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const FEELS: readonly Feel[] = ["easy", "right", "hard"];
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown, lo: number, hi: number): v is number => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

/** Keep only the entries of a map whose key and value pass a check. */
function keep<T>(v: unknown, ok: (k: string, x: unknown) => boolean): Record<string, T> {
  if (!isRecord(v)) return {};
  return Object.fromEntries(Object.entries(v).filter(([k, x]) => ok(k, x))) as Record<string, T>;
}

/**
 * Saved data as it comes back from storage, a backup or another device, made
 * safe to use: anything malformed is dropped rather than crashing the app,
 * and a setup that can't be read sends the user back to setup with their
 * history intact. Valid data passes through unchanged.
 */
export function repairState(raw: unknown): PocketState {
  if (!isRecord(raw)) return { ...EMPTY_STATE };
  const su = raw.setup;
  const setupOk =
    isRecord(su) &&
    Array.isArray(su.days) &&
    su.days.every((d) => num(d, 0, 6)) &&
    num(su.restDay, 0, 6) &&
    num(su.typicalMinutes, 5, 240) &&
    num(su.busyDayMinutes, 5, 240) &&
    num(su.startLevel, 1, 10) &&
    (su.dumbbellsLb === undefined || (Array.isArray(su.dumbbellsLb) && su.dumbbellsLb.every((n) => num(n, 1, 100)))) &&
    (su.kettlebellLb === undefined || su.kettlebellLb === null || num(su.kettlebellLb, 1, 100));
  const logs = keep<LogEntry>(raw.logs, (_k, l) => isRecord(l) && typeof l.date === "string" && ISO.test(l.date) && (l.status === "done" || l.status === "skipped") && num(l.minutes, 0, 1440) && (l.slot === null || num(l.slot, 0, 9)) && typeof l.title === "string");
  const feel: Record<string, Record<string, Feel>> = {};
  for (const [k, m] of Object.entries(isRecord(raw.feel) ? raw.feel : {})) {
    if (!ISO.test(k.slice(0, 10))) continue;
    const good = keep<Feel>(m, (_e, f) => FEELS.includes(f as Feel));
    if (Object.keys(good).length) feel[k] = good;
  }
  const out: PocketState = {
    ...(raw as Partial<PocketState>),
    v: 1,
    setup: setupOk ? (su as unknown as Setup) : null,
    safety: isRecord(raw.safety) && isRecord(raw.safety.constraints) && Array.isArray(raw.safety.constraints.limitations) ? (raw.safety as unknown as SafetyOutcome) : null,
    weeks: keep<WeekRecord>(raw.weeks, (k, w) => ISO.test(k) && isRecord(w) && num(w.level, 1, 10)),
    checkins: keep<CheckIn>(raw.checkins, (k, c) => ISO.test(k) && isRecord(c) && typeof c.status === "string"),
    logs,
  };
  // Optional maps stay absent when the saved state never had them.
  if (raw.health !== undefined) out.health = keep<HealthDay>(raw.health, (k, h) => ISO.test(k) && isRecord(h));
  if (raw.breaks !== undefined) out.breaks = keep<number>(raw.breaks, (k, n) => ISO.test(k) && num(n, 0, 50));
  if (raw.calendar !== undefined) out.calendar = keep<boolean>(raw.calendar, (k, b) => ISO.test(k) && typeof b === "boolean");
  if (raw.feel !== undefined) out.feel = feel;
  if (raw.habits !== undefined && !(isRecord(raw.habits) && Array.isArray(raw.habits.kept) && Array.isArray(raw.habits.skipped) && Array.isArray(raw.habits.done))) delete out.habits;
  if (out.backedUpAt !== undefined && !(typeof out.backedUpAt === "string" && ISO.test(out.backedUpAt))) delete out.backedUpAt;
  return out;
}

// ---------------------------------------------------------------- how moves felt

/** Answers for each exercise from sessions before a date, oldest first. */
export function feelHistory(s: PocketState, before: ISODate): (exerciseKey: string) => Feel[] {
  const rows = Object.entries(s.feel ?? {})
    .filter(([k]) => k.slice(0, 10) < before)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return (exerciseKey) => rows.flatMap(([, m]) => (m[exerciseKey] ? [m[exerciseKey]!] : []));
}

/** Record (or clear, with null) how a move felt in one session. */
export function setFeel(s: PocketState, sessionKey: string, exerciseKey: string, f: Feel | null): PocketState {
  const all = { ...(s.feel ?? {}) };
  const m = { ...(all[sessionKey] ?? {}) };
  if (f) m[exerciseKey] = f;
  else delete m[exerciseKey];
  if (Object.keys(m).length) all[sessionKey] = m;
  else delete all[sessionKey];
  return { ...s, feel: all };
}

/** Time for a backup: some history worth keeping, and none saved in the last two weeks. */
export function backupDue(s: PocketState, today: ISODate): boolean {
  if (!s.setup) return false;
  const done = Object.values(s.logs).filter((l) => l.status === "done").length;
  if (done < 4) return false;
  return !s.backedUpAt || daysBetween(s.backedUpAt, today) >= 14;
}

// ---------------------------------------------------------------- no questionnaire

/**
 * The phone app no longer asks health questions (the owner's choice, D-037).
 * A pause or a light-intensity cap left by an older answer is lifted; sore
 * joints still steer exercise choice.
 */
export function liftScreeningHold(s: PocketState): PocketState {
  const sf = s.safety;
  if (!sf || (sf.level !== "stop_and_see_clinician" && sf.level !== "clearance_recommended")) return s;
  const limitations = sf.constraints.limitations.filter((l) => l.endsWith("_pain"));
  return {
    ...s,
    safety: { ...sf, level: limitations.length ? "proceed_with_constraints" : "proceed", reasons: [], constraints: { ...sf.constraints, maxIntensity: "moderate", limitations }, cleared: false },
  };
}

// ---------------------------------------------------------------- together

export interface DayStatus {
  /** The day's main workout, or "Rest day". */
  title: string;
  minutes: number;
  done: boolean;
  rest: boolean;
}

/** A one-line view of someone's day, for the partner's Today screen. */
export function dayStatus(s: PocketState, date: ISODate): DayStatus | null {
  if (!s.setup) return null;
  const list = sessionsFor(s, date).filter((x) => x.kind !== "rest");
  if (!list.length) return { title: "Rest day", minutes: 0, done: false, rest: true };
  const done = list.filter((x) => s.logs[logKey(date, x.slot)]?.status === "done");
  return { title: list[0]!.title, minutes: list.reduce((a, x) => a + x.targetMinutes, 0), done: done.length === list.length, rest: false };
}

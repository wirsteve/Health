/**
 * Data check: for each kind of data the coach relies on, whether it is arriving,
 * how complete the last two weeks are, and where two sources disagree. Plain rules,
 * no scores: the point is to show what's missing or stale so nothing is concluded
 * from data that isn't there.
 */
import type { ISODate } from "../types";
import { addDays } from "../dates";
import { reconcileOne } from "./reconcile";

export const QUALITY_WINDOW_DAYS = 14;

export type StreamKey = "weight" | "steps" | "sleep" | "resting_hr" | "hrv" | "active_kcal" | "food_log" | "workouts";
export type QualityStatus = "ok" | "gaps" | "stale" | "missing";

export interface StreamRule {
  key: StreamKey;
  label: string;
  /** Days with data needed in the 14-day window to count as complete. */
  minDays: number;
  /** Data older than this many days (before today) is stale. */
  staleAfterDays: number;
  /** What to do when it's missing or patchy, in plain words. */
  fix: string;
}

export const STREAMS: StreamRule[] = [
  { key: "weight", label: "Weight", minDays: 4, staleAfterDays: 7, fix: "Step on the scale a few mornings a week; the smart scale's app writes to Apple Health." },
  { key: "steps", label: "Steps", minDays: 12, staleAfterDays: 2, fix: "Make sure Step Count is selected in Health Auto Export and the phone is opened once a day." },
  { key: "sleep", label: "Sleep", minDays: 10, staleAfterDays: 3, fix: "Wear the watch to bed with Sleep Focus on, and select Sleep Analysis in Health Auto Export." },
  { key: "resting_hr", label: "Resting heart rate", minDays: 10, staleAfterDays: 3, fix: "Wear the watch most of the day and select Resting Heart Rate in Health Auto Export." },
  { key: "hrv", label: "Heart rate variability", minDays: 10, staleAfterDays: 3, fix: "Wear the watch overnight and select Heart Rate Variability in Health Auto Export." },
  { key: "active_kcal", label: "Active calories", minDays: 12, staleAfterDays: 2, fix: "Select Active Energy in Health Auto Export." },
  { key: "food_log", label: "Food log", minDays: 10, staleAfterDays: 2, fix: "Log meals in Nutrition, or let your food app write to Apple Health." },
  { key: "workouts", label: "Workouts", minDays: 0, staleAfterDays: 10, fix: "Add the Workouts automation in Health Auto Export, or connect Peloton." },
];

export interface StreamQuality {
  key: StreamKey;
  label: string;
  status: QualityStatus;
  lastDate: ISODate | null;
  /** Days with data in the 14 days before today. */
  daysWith: number;
  window: number;
  note: string;
}

/** One stream's state from the dates it has data on. Today's partial day counts as fresh but not toward completeness. */
export function streamQuality(rule: StreamRule, dates: ISODate[], today: ISODate): StreamQuality {
  const from = addDays(today, -QUALITY_WINDOW_DAYS);
  const unique = [...new Set(dates)].filter((d) => d <= today).sort();
  const lastDate = unique[unique.length - 1] ?? null;
  const daysWith = unique.filter((d) => d >= from && d < today).length;
  const base = { key: rule.key, label: rule.label, lastDate, daysWith, window: QUALITY_WINDOW_DAYS };

  if (!lastDate || lastDate < from) {
    return { ...base, status: "missing", note: `Nothing in the last ${QUALITY_WINDOW_DAYS} days. ${rule.fix}` };
  }
  if (lastDate < addDays(today, -rule.staleAfterDays)) {
    return { ...base, status: "stale", note: `Nothing new since ${lastDate}. ${rule.fix}` };
  }
  if (daysWith < rule.minDays) {
    return { ...base, status: "gaps", note: `${daysWith} of the last ${QUALITY_WINDOW_DAYS} days. Trends need about ${rule.minDays}. ${rule.fix}` };
  }
  return { ...base, status: "ok", note: rule.minDays ? `${daysWith} of the last ${QUALITY_WINDOW_DAYS} days.` : "Arriving." };
}

export interface SourceReading {
  date: ISODate;
  kind: string;
  source: string;
  value: number;
}

export interface Conflict {
  date: ISODate;
  kind: string;
  readings: Array<{ source: string; value: number }>;
  /** Which reading the app uses. */
  used: string;
}

/** How far apart two sources may be before it's worth showing (fraction of the larger, or an absolute floor). */
const TOLERANCE: Record<string, { fraction: number; floor: number }> = {
  weight_kg: { fraction: 0, floor: 1 },
  steps: { fraction: 0.2, floor: 500 },
  sleep_hours: { fraction: 0.2, floor: 0.75 },
  resting_hr: { fraction: 0, floor: 5 },
  active_kcal: { fraction: 0.25, floor: 100 },
  diet_kcal: { fraction: 0.2, floor: 200 },
};

/**
 * Days where two sources wrote clearly different numbers for the same thing, with the one the app uses:
 * the same choice every screen makes (core/analytics/reconcile.ts), and the first weigh-in for weight.
 */
export function findConflicts(readings: SourceReading[]): Conflict[] {
  const groups = new Map<string, SourceReading[]>();
  for (const r of readings) {
    if (!(r.kind in TOLERANCE)) continue;
    const k = `${r.date}|${r.kind}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  const out: Conflict[] = [];
  for (const rs of groups.values()) {
    const sources = new Set(rs.map((r) => r.source));
    if (sources.size < 2) continue;
    const values = rs.map((r) => r.value);
    const hi = Math.max(...values);
    const lo = Math.min(...values);
    const t = TOLERANCE[rs[0]!.kind]!;
    if (hi - lo <= Math.max(t.floor, t.fraction * hi)) continue;
    // Weight: a typed weight wins, then the earlier weigh-in (readings arrive in insertion order).
    const used = rs[0]!.kind === "weight_kg" ? (rs.find((r) => r.source === "manual") ?? rs[0]!).source : (reconcileOne(rs)?.source ?? rs[0]!.source);
    out.push({ date: rs[0]!.date, kind: rs[0]!.kind, readings: rs.map((r) => ({ source: r.source, value: r.value })), used });
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}

export interface SyncFreshness {
  status: "off" | "never" | "ok" | "late";
  hoursAgo: number | null;
  message: string;
}

/** Health Auto Export sends hourly while the phone is unlocked; more than a day and a half of silence is worth a nudge. */
export const SYNC_LATE_HOURS = 36;

export function syncFreshness(configured: boolean, lastReceivedIso: string | null, nowMs: number): SyncFreshness {
  if (!configured) return { status: "off", hoursAgo: null, message: "Apple Health sync isn't set up." };
  if (!lastReceivedIso) return { status: "never", hoursAgo: null, message: "Apple Health sync is set up but nothing has arrived yet. Open Health Auto Export on your phone and tap Run Now." };
  const hoursAgo = Math.max(0, Math.round((nowMs - Date.parse(lastReceivedIso)) / 3_600_000));
  if (hoursAgo >= SYNC_LATE_HOURS) {
    const days = Math.round(hoursAgo / 24);
    return { status: "late", hoursAgo, message: `Apple Health hasn't sent anything for ${days} day${days === 1 ? "" : "s"}. Unlock your phone and open Health Auto Export; it only sends while the phone is unlocked.` };
  }
  return { status: "ok", hoursAgo, message: "Apple Health is sending." };
}

/** Less Apple Health history than this, and the coach asks for the past year once. */
export const HISTORY_WANTED_DAYS = 30;
/** How far back the one-time fill reaches. */
export const HISTORY_FILL_DAYS = 365;

export interface HistoryStatus {
  /** off: sync not set up; thin: ask for the past year; ok: history is in (or was sent and there's no more). */
  status: "off" | "thin" | "ok";
  /** Distinct days with Apple Health readings. */
  daysWith: number;
  earliest: ISODate | null;
  /** The Start and End dates to enter in Health Auto Export's Manual Upload. */
  fillFrom: ISODate;
  fillTo: ISODate;
}

/**
 * Whether the coach still needs the owner's past year of Apple Health. History is "in" once the
 * earliest reading is at least 30 days old, or once a send has covered older dates (someone with a
 * new watch has no more to send, and shouldn't be asked again).
 */
export function historyStatus(configured: boolean, dates: ISODate[], today: ISODate, backfilled: boolean): HistoryStatus {
  const days = [...new Set(dates)].sort();
  const earliest = days[0] ?? null;
  const base = { daysWith: days.length, earliest, fillFrom: addDays(today, -HISTORY_FILL_DAYS), fillTo: today };
  if (!configured) return { status: "off", ...base };
  const deep = earliest != null && earliest <= addDays(today, -HISTORY_WANTED_DAYS);
  return { status: deep || backfilled ? "ok" : "thin", ...base };
}

/** Does a send reach back past the last week? Then it was a history fill, not the daily sync. */
export const isHistorySend = (dates: ISODate[], today: ISODate) => dates.some((d) => d < addDays(today, -7));

/** Health Auto Export's "Since Last Sync" sends each day in pieces; daily totals need whole days ("Default"). */
export function periodWarning(period: string | null): string | null {
  if (!period || !/since/i.test(period)) return null;
  return "Health Auto Export is set to send \"Since Last Sync\", which sends each day in pieces. In the automation, set Date Range to Default so steps and calories arrive as whole days.";
}

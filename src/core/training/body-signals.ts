/**
 * Body signals: last night's heart rate variability, resting heart rate and sleep,
 * compared with the owner's own last 30 days. An estimate that informs the morning
 * check-in; it never changes the plan by itself (readiness.ts does that, from the check-in).
 */
import type { ISODate } from "../types";
import { addDays } from "../dates";
import { cite } from "../evidence";
import { round } from "../units";

export interface SignalDay {
  date: ISODate;
  hrvMs: number | null;
  restingHr: number | null;
  sleepHours: number | null;
}

export type SignalFlag = "low" | "high" | "short" | "usual";

export interface SignalItem {
  key: "hrv" | "rhr" | "sleep";
  label: string;
  /** Today's value (HRV: average of the last 3 days). */
  value: number | null;
  unit: string;
  /** The usual range from the last 30 days, or null while learning. */
  usual: [number, number] | null;
  flag: SignalFlag | null;
  text: string;
}

export interface BodySignals {
  status: "none" | "learning" | "usual" | "watch" | "low";
  headline: string;
  items: SignalItem[];
  /** Days in the window with HRV or resting heart rate, and how many are needed. */
  daysOfData: number;
  daysNeeded: number;
  evidence: string[];
}

export const BASELINE_DAYS = 30;
/** Days of readings needed before a baseline means anything. */
export const MIN_BASELINE_DAYS = 14;
/** HRV is averaged over this many days: one reading is too noisy (Plews 2013). */
export const HRV_RECENT_DAYS = 3;
/** HRV below mean − 1 SD of the log baseline counts as low. */
export const HRV_SD_BAND = 1;
/** Resting heart rate counts as high at mean + max(5 bpm, 2 SD). */
export const RHR_MIN_RISE = 5;
export const RHR_SD_BAND = 2;
/** Sleep counts as short under 6 h, or 1.5 h under your usual. */
export const SHORT_SLEEP_H = 6;
export const SLEEP_DROP_H = 1.5;

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const sd = (xs: number[]) => {
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, xs.length - 1));
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

export function bodySignals(days: SignalDay[], today: ISODate): BodySignals {
  const evidence = cite("plews2013", "javaloyes2019", "buchheit2014", "sleep2015");
  const start = addDays(today, -BASELINE_DAYS);
  const window = days.filter((d) => d.date >= start && d.date < today);
  const todayRow = days.find((d) => d.date === today);
  const recentFrom = addDays(today, -(HRV_RECENT_DAYS - 1));

  const hrvBase = window.map((d) => d.hrvMs).filter((v): v is number => v != null && v > 0);
  const rhrBase = window.map((d) => d.restingHr).filter((v): v is number => v != null);
  const sleepBase = window.map((d) => d.sleepHours).filter((v): v is number => v != null && v > 0);
  const daysOfData = window.filter((d) => d.hrvMs != null || d.restingHr != null).length;

  const recentHrv = days.filter((d) => d.date >= recentFrom && d.date <= today && d.hrvMs != null && d.hrvMs > 0).map((d) => d.hrvMs!);
  const hrvNow = recentHrv.length ? Math.exp(mean(recentHrv.map(Math.log))) : null;
  const rhrNow = todayRow?.restingHr ?? null;
  const sleepNow = todayRow?.sleepHours ?? null;

  if (daysOfData === 0 && hrvNow == null && rhrNow == null && sleepNow == null) {
    return { status: "none", headline: "", items: [], daysOfData: 0, daysNeeded: MIN_BASELINE_DAYS, evidence };
  }

  const items: SignalItem[] = [];

  // Heart rate variability, on a log scale.
  {
    const ready = hrvBase.length >= MIN_BASELINE_DAYS;
    const logs = hrvBase.map(Math.log);
    const m = ready ? mean(logs) : 0;
    const s = ready ? sd(logs) : 0;
    const usual: [number, number] | null = ready ? [Math.round(Math.exp(m - HRV_SD_BAND * s)), Math.round(Math.exp(m + HRV_SD_BAND * s))] : null;
    const flag: SignalFlag | null = !ready || hrvNow == null ? null : Math.log(hrvNow) < m - HRV_SD_BAND * s ? "low" : "usual";
    items.push({
      key: "hrv",
      label: "Heart rate variability",
      value: hrvNow == null ? null : Math.round(hrvNow),
      unit: "ms",
      usual,
      flag,
      text: flag === "low" ? "Below your usual range, which often follows hard training, poor sleep, stress or a coming cold." : flag === "usual" ? "In your usual range." : hrvNow == null ? "No reading in the last 3 days." : "Still learning your usual.",
    });
  }

  // Resting heart rate.
  {
    const ready = rhrBase.length >= MIN_BASELINE_DAYS;
    const m = ready ? mean(rhrBase) : 0;
    const limit = ready ? m + Math.max(RHR_MIN_RISE, RHR_SD_BAND * sd(rhrBase)) : 0;
    const flag: SignalFlag | null = !ready || rhrNow == null ? null : rhrNow >= limit ? "high" : "usual";
    items.push({
      key: "rhr",
      label: "Resting heart rate",
      value: rhrNow == null ? null : Math.round(rhrNow),
      unit: "bpm",
      usual: ready ? [Math.round(m - sd(rhrBase)), Math.ceil(limit) - 1] : null,
      flag,
      text: flag === "high" ? `About ${Math.round(rhrNow! - m)} bpm above your average.` : flag === "usual" ? "In your usual range." : rhrNow == null ? "No reading yet today." : "Still learning your usual.",
    });
  }

  // Sleep.
  {
    const usualSleep = sleepBase.length >= 7 ? median(sleepBase) : null;
    const short = sleepNow != null && (sleepNow < SHORT_SLEEP_H || (usualSleep != null && sleepNow <= usualSleep - SLEEP_DROP_H));
    const flag: SignalFlag | null = sleepNow == null ? null : short ? "short" : "usual";
    items.push({
      key: "sleep",
      label: "Sleep last night",
      value: sleepNow == null ? null : round(sleepNow, 1),
      unit: "h",
      usual: usualSleep != null ? [round(usualSleep - SLEEP_DROP_H + 0.1, 1), round(usualSleep + 1, 1)] : null,
      flag,
      text: flag === "short" ? (usualSleep != null && sleepNow! >= SHORT_SLEEP_H ? `About ${round(usualSleep - sleepNow!, 1)} h less than usual.` : "Under 6 hours.") : flag === "usual" ? "About your usual." : "No sleep recorded for last night.",
    });
  }

  const flagged = items.filter((i) => i.flag === "low" || i.flag === "high" || i.flag === "short");
  const baselinesReady = hrvBase.length >= MIN_BASELINE_DAYS || rhrBase.length >= MIN_BASELINE_DAYS;

  let status: BodySignals["status"];
  let headline: string;
  if (flagged.length >= 2) {
    status = "low";
    headline = "Several signs say you're less recovered than usual. An easier session or extra rest is a sensible choice today.";
  } else if (flagged.length === 1) {
    status = "watch";
    headline = `${flagged[0]!.label} is off your usual. Go by how you feel in the check-in.`;
  } else if (!baselinesReady) {
    status = "learning";
    headline = `Learning your usual numbers: ${daysOfData} of ${MIN_BASELINE_DAYS} days so far.`;
  } else {
    status = "usual";
    headline = "Your numbers look usual for you.";
  }
  return { status, headline, items, daysOfData, daysNeeded: MIN_BASELINE_DAYS, evidence };
}

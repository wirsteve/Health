/**
 * Daily readiness from the morning check-in. Adjusts today's workout; never adds volume.
 */
import type { Intensity } from "../types";
import { assessCodes, assessText } from "../safety/symptoms";
import type { PlannedSession } from "./program";
import { INTENSITY_GUIDE } from "./levels";
import { cite } from "../evidence";
import { roundTo } from "../units";

export interface ReadinessInput {
  sleepHours?: number | null;
  sleepQuality?: number | null; // 1–5
  energy?: number | null; // 1–5
  soreness?: number | null; // 0–10
  sorenessAreas?: string[] | null;
  stress?: number | null; // 1–5
  pain?: boolean;
  symptoms?: string[];
  notes?: string | null;
  restingHr?: number | null;
  restingHrBaseline?: number | null;
}

export type ReadinessStatus = "green" | "yellow" | "red" | "hold";

export interface Readiness {
  status: ReadinessStatus;
  score: number; // 0–100, higher = more ready
  reasons: string[];
  durationFactor: number;
  intensityCap: Intensity | null;
  swapTo: "mobility" | "rest" | "walk" | null;
  message: string;
  safetyMessage?: string;
  evidence: string[];
}

export function assessReadiness(r: ReadinessInput): Readiness {
  const reasons: string[] = [];
  const codes = assessCodes(r.symptoms ?? []);
  const text = r.notes ? assessText(r.notes) : null;
  const safety = [codes, text].find((a) => a && a.holdExercise) ?? (codes.severity !== "none" ? codes : text && text.severity !== "none" ? text : null);

  if (safety && safety.holdExercise) {
    return {
      status: "hold",
      score: 0,
      reasons: ["Safety symptom reported"],
      durationFactor: 0,
      intensityCap: null,
      swapTo: "rest",
      message: "No workout today.",
      safetyMessage: safety.message,
      evidence: safety.evidence,
    };
  }

  let score = 100;
  if (r.sleepHours != null) {
    if (r.sleepHours < 5) { score -= 30; reasons.push(`Short sleep (${r.sleepHours} h)`); }
    else if (r.sleepHours < 6.5) { score -= 15; reasons.push(`Below-average sleep (${r.sleepHours} h)`); }
  }
  if (r.sleepQuality != null && r.sleepQuality <= 2) { score -= 10; reasons.push("Poor sleep quality"); }
  if (r.energy != null) {
    if (r.energy <= 1) { score -= 25; reasons.push("Very low energy"); }
    else if (r.energy === 2) { score -= 12; reasons.push("Low energy"); }
  }
  if (r.soreness != null) {
    if (r.soreness >= 7) { score -= 30; reasons.push(`High soreness (${r.soreness}/10)`); }
    else if (r.soreness >= 5) { score -= 12; reasons.push(`Moderate soreness (${r.soreness}/10)`); }
  }
  if (r.stress != null && r.stress >= 5) { score -= 10; reasons.push("High stress"); }
  if (r.restingHr != null && r.restingHrBaseline != null && r.restingHr - r.restingHrBaseline >= 7) {
    score -= 15;
    reasons.push(`Resting heart rate ${Math.round(r.restingHr - r.restingHrBaseline)} bpm above your usual`);
  }
  const illness = safety?.matched.includes("illness");
  const joint = r.pain || safety?.matched.includes("sharp_joint_pain");

  if (illness) {
    return {
      status: "red", score: Math.min(score, 20), reasons: [...reasons, "Feeling sick"], durationFactor: 0, intensityCap: "recovery", swapTo: "rest",
      message: "Rest today. If you have a fever or feel sick below the neck (chest congestion, body aches), skip exercise until you feel better.",
      safetyMessage: safety?.message, evidence: cite("acsmGuidelines11"),
    };
  }

  let status: ReadinessStatus = score >= 75 ? "green" : score >= 50 ? "yellow" : "red";
  if (joint && status === "green") status = "yellow";

  const result: Readiness = {
    status,
    score: Math.max(0, score),
    reasons,
    durationFactor: 1,
    intensityCap: null,
    swapTo: null,
    message: "",
    evidence: cite("sleep2015", "overtraining2013"),
  };
  if (status === "green") {
    result.message = "You're good to go. Stick with the plan.";
  } else if (status === "yellow") {
    result.durationFactor = 0.75;
    result.intensityCap = "easy";
    result.message = "Take it easier today: same habit, lighter effort. Showing up matters more than intensity.";
  } else {
    result.durationFactor = 0.5;
    result.intensityCap = "recovery";
    result.swapTo = "mobility";
    result.message = "Your body is asking for recovery. Do gentle mobility or a very easy short ride — or rest. This is part of the plan, not a setback.";
  }
  if (joint) {
    result.message += " Because you reported pain, skip anything that aggravates it; stretching and easy pedaling are fine only if they don't hurt.";
    if (safety?.message) result.safetyMessage = safety.message;
  }
  return result;
}

const INTENSITY_ORDER: Intensity[] = ["recovery", "easy", "moderate", "moderate_plus"];

export function applyReadiness(session: PlannedSession, r: Readiness): PlannedSession & { adjusted: boolean; adjustmentNote?: string } {
  if (session.kind === "rest" || r.status === "green") return { ...session, adjusted: false };
  if (r.status === "hold") {
    return { ...session, kind: "rest", title: "Rest — workout paused", targetMinutes: 0, intensity: "recovery", rpeTarget: "—", classSearch: undefined, detail: { ...session.detail, swaps: undefined, addOns: undefined }, adjusted: true, adjustmentNote: r.safetyMessage ?? r.message };
  }
  if (r.swapTo === "rest" || (r.swapTo === "mobility" && session.kind !== "mobility")) {
    if (r.swapTo === "rest") return { ...session, kind: "rest", title: "Rest day (readiness)", targetMinutes: 0, classSearch: undefined, detail: { ...session.detail, swaps: undefined, addOns: undefined }, adjusted: true, adjustmentNote: r.message };
    const minutes = 10;
    return {
      ...session,
      kind: "mobility",
      title: "Recovery mobility",
      targetMinutes: minutes,
      intensity: "recovery",
      rpeTarget: "1–2 out of 10",
      classSearch: { discipline: "stretching", durationMin: 10, classTypes: ["Full Body", "Beginner"], excludedClassTypes: [], maxDifficulty: 10 },
      detail: { ...session.detail, routineKind: "mobility", howHard: "Very easy", talkTest: "Breathe slowly and deeply.", main: ["Gentle stretching only. Nothing should hurt."], swaps: undefined, addOns: undefined, weightGuide: undefined },
      adjusted: true,
      adjustmentNote: r.message,
    };
  }
  const cap = r.intensityCap;
  const intensity = cap && INTENSITY_ORDER.indexOf(session.intensity) > INTENSITY_ORDER.indexOf(cap) ? cap : session.intensity;
  const minutes = Math.max(10, roundTo(session.targetMinutes * r.durationFactor, 5));
  const guide = INTENSITY_GUIDE[intensity];
  const softer = intensity !== session.intensity;
  return {
    ...session,
    intensity,
    targetMinutes: minutes,
    title: session.title,
    // When the effort drops, the effort numbers and the talk test drop with it (any kind of session).
    rpeTarget: session.kind === "ride" || softer ? guide.rpe : session.rpeTarget,
    detail: softer ? { ...session.detail, talkTest: guide.talk } : session.detail,
    classSearch: session.classSearch
      ? { ...session.classSearch, durationMin: minutes, classTypes: session.kind === "ride" ? ["Low Impact", "Recovery"] : session.classSearch.classTypes, maxDifficulty: Math.min(session.classSearch.maxDifficulty, 6.5) }
      : undefined,
    adjusted: true,
    adjustmentNote: r.message,
  };
}

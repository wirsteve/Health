/**
 * The adaptive 52-week roadmap expressed as LEVELS. The calendar framework
 * (weeks 1–4 habit, 5–8 cardio foundation, 9–12 structured intro, months 4–6,
 * months 7–12) gives *nominal* timing only; moving between levels is driven by
 * demonstrated readiness (see progression.ts), never by the calendar alone.
 */
import type { Intensity } from "../types";

export interface RideSpec {
  minutes: number;
  intensity: Intensity;
  /** Peloton class type names to search, in order of preference. */
  classTypes: string[];
  label: string;
}

export interface LevelDef {
  level: number;
  phase: 1 | 2 | 3 | 4 | 5;
  phaseName: string;
  nominalWeeks: string;
  rides: RideSpec[];
  strength: { sessions: number; minutes: number; routineLevel: number };
  mobility: { sessions: number; minutes: number };
  /** Max Peloton difficulty_estimate (0–10 scale) for recommended classes. */
  maxClassDifficulty: number;
  /** Peloton class types never recommended at this level. */
  excludedClassTypes: string[];
  minWeeksAtLevel: number;
  deloadEvery?: number;
  focus: string;
  concepts: string[];
}

const EARLY_EXCLUDED = ["HIIT & Hills", "Tabata", "Power Zone Max", "Climb", "Intervals", "Heart Rate Zone", "Pro Cyclist", "FTP Test", "Groove", "Power Zone"];

const ride = (minutes: number, intensity: Intensity, classTypes: string[], label: string): RideSpec => ({ minutes, intensity, classTypes, label });

export const LEVELS: LevelDef[] = [
  {
    level: 1, phase: 1, phaseName: "Habit formation & movement fundamentals", nominalWeeks: "Weeks 1–2",
    // Peloton's easy rides come at 10 and 20 minutes, not 15 (class-lengths.ts).
    rides: [ride(10, "easy", ["Low Impact", "Beginner", "Recovery"], "Easy ride"), ride(20, "easy", ["Low Impact", "Beginner"], "Easy ride"), ride(10, "easy", ["Low Impact", "Beginner", "Recovery"], "Easy ride")],
    strength: { sessions: 2, minutes: 10, routineLevel: 1 }, mobility: { sessions: 2, minutes: 5 },
    maxClassDifficulty: 6.5, excludedClassTypes: EARLY_EXCLUDED, minWeeksAtLevel: 2,
    focus: "Show up. Short, comfortable sessions to build the habit and learn the bike.", concepts: ["warm_up", "resistance", "cadence", "rpe", "talk_test"],
  },
  {
    level: 2, phase: 1, phaseName: "Habit formation & movement fundamentals", nominalWeeks: "Weeks 3–4",
    rides: [ride(20, "easy", ["Low Impact", "Beginner"], "Easy ride"), ride(10, "easy", ["Low Impact", "Recovery"], "Easy ride"), ride(20, "easy", ["Low Impact", "Beginner"], "Easy ride")],
    strength: { sessions: 2, minutes: 12, routineLevel: 1 }, mobility: { sessions: 2, minutes: 8 },
    maxClassDifficulty: 6.5, excludedClassTypes: EARLY_EXCLUDED, minWeeksAtLevel: 2,
    focus: "Same routine, a little longer. Consistency beats intensity.", concepts: ["cool_down", "doms_vs_pain", "rest_day", "output"],
  },
  {
    level: 3, phase: 2, phaseName: "Cardiovascular foundation", nominalWeeks: "Weeks 5–6",
    rides: [ride(20, "easy", ["Low Impact", "Beginner"], "Easy ride"), ride(20, "moderate", ["Low Impact", "Music", "Theme"], "Steady ride"), ride(20, "easy", ["Low Impact"], "Easy ride"), ride(10, "recovery", ["Recovery", "Low Impact"], "Recovery ride")],
    strength: { sessions: 2, minutes: 12, routineLevel: 2 }, mobility: { sessions: 2, minutes: 8 },
    maxClassDifficulty: 7.0, excludedClassTypes: EARLY_EXCLUDED, minWeeksAtLevel: 2,
    focus: "Build your aerobic base: mostly easy riding, one steady ride.", concepts: ["total_output", "endurance_ride", "progressive_overload"],
  },
  {
    level: 4, phase: 2, phaseName: "Cardiovascular foundation", nominalWeeks: "Weeks 7–8",
    rides: [ride(30, "easy", ["Low Impact", "Beginner"], "Easy ride"), ride(20, "moderate", ["Music", "Theme", "Low Impact"], "Steady ride"), ride(20, "easy", ["Low Impact"], "Easy ride"), ride(10, "recovery", ["Recovery", "Low Impact"], "Recovery ride")],
    strength: { sessions: 2, minutes: 15, routineLevel: 2 }, mobility: { sessions: 2, minutes: 10 },
    maxClassDifficulty: 7.2, excludedClassTypes: EARLY_EXCLUDED, minWeeksAtLevel: 2,
    focus: "Your first 30-minute ride. Keep it conversational.", concepts: ["reps_in_reserve", "trend_weight", "class_difficulty"],
  },
  {
    level: 5, phase: 3, phaseName: "Introduction to structured training", nominalWeeks: "Weeks 9–10",
    rides: [ride(30, "easy", ["Low Impact", "Power Zone Endurance"], "Endurance ride"), ride(20, "moderate", ["Intervals", "Music", "Theme"], "Gentle intervals"), ride(30, "easy", ["Low Impact", "Music"], "Easy ride"), ride(20, "recovery", ["Recovery"], "Recovery ride")],
    strength: { sessions: 2, minutes: 20, routineLevel: 3 }, mobility: { sessions: 2, minutes: 10 },
    maxClassDifficulty: 7.5, excludedClassTypes: ["HIIT & Hills", "Tabata", "Power Zone Max", "Pro Cyclist", "FTP Test"], minWeeksAtLevel: 2,
    focus: "Meet structure: one ride with gentle ups and downs, the rest easy.", concepts: ["intervals", "heart_rate_zones", "power_zones"],
  },
  {
    level: 6, phase: 3, phaseName: "Introduction to structured training", nominalWeeks: "Weeks 11–12",
    rides: [ride(30, "easy", ["Power Zone Endurance", "Low Impact"], "Endurance ride"), ride(30, "moderate", ["Intervals", "Climb"], "Structured ride"), ride(30, "easy", ["Low Impact", "Music"], "Easy ride"), ride(20, "recovery", ["Recovery"], "Recovery ride")],
    strength: { sessions: 2, minutes: 20, routineLevel: 3 }, mobility: { sessions: 2, minutes: 10 },
    maxClassDifficulty: 7.8, excludedClassTypes: ["HIIT & Hills", "Tabata", "Power Zone Max", "Pro Cyclist", "FTP Test"], minWeeksAtLevel: 2,
    focus: "Two quality rides a week with plenty of easy riding around them.", concepts: ["ftp", "deload_week", "consistency"],
  },
  {
    level: 7, phase: 4, phaseName: "Progressive fitness development", nominalWeeks: "Months 4–5",
    rides: [ride(45, "easy", ["Power Zone Endurance", "Low Impact"], "Long endurance ride"), ride(30, "moderate", ["Intervals", "Power Zone", "Climb"], "Structured ride"), ride(30, "easy", ["Low Impact", "Music"], "Easy ride"), ride(20, "recovery", ["Recovery"], "Recovery ride")],
    strength: { sessions: 2, minutes: 25, routineLevel: 4 }, mobility: { sessions: 2, minutes: 10 },
    maxClassDifficulty: 8.2, excludedClassTypes: ["Tabata", "Pro Cyclist"], minWeeksAtLevel: 3, deloadEvery: 4,
    focus: "Longer endurance ride once a week; strength gets a little harder.", concepts: ["active_recovery"],
  },
  {
    level: 8, phase: 4, phaseName: "Progressive fitness development", nominalWeeks: "Months 5–6",
    rides: [ride(45, "easy", ["Power Zone Endurance"], "Long endurance ride"), ride(30, "moderate_plus", ["Power Zone", "Intervals", "Climb"], "Structured ride"), ride(30, "moderate", ["Music", "Theme", "Climb"], "Steady ride"), ride(20, "recovery", ["Recovery"], "Recovery ride")],
    strength: { sessions: 3, minutes: 25, routineLevel: 5 }, mobility: { sessions: 2, minutes: 10 },
    maxClassDifficulty: 8.5, excludedClassTypes: ["Tabata", "Pro Cyclist"], minWeeksAtLevel: 3, deloadEvery: 4,
    focus: "Three short strength sessions; one challenging ride each week.", concepts: [],
  },
  {
    level: 9, phase: 5, phaseName: "Long-term conditioning & weight management", nominalWeeks: "Months 7–9",
    rides: [ride(45, "easy", ["Power Zone Endurance"], "Long endurance ride"), ride(30, "moderate_plus", ["Power Zone", "Intervals"], "Structured ride"), ride(30, "moderate", ["Climb", "Music"], "Steady ride"), ride(30, "easy", ["Low Impact", "Scenic"], "Easy ride"), ride(20, "recovery", ["Recovery"], "Recovery ride")],
    strength: { sessions: 3, minutes: 25, routineLevel: 6 }, mobility: { sessions: 2, minutes: 15 },
    maxClassDifficulty: 8.8, excludedClassTypes: ["Pro Cyclist"], minWeeksAtLevel: 4, deloadEvery: 4,
    focus: "Meeting and exceeding the 150-minute guideline with sustainable variety.", concepts: [],
  },
  {
    level: 10, phase: 5, phaseName: "Long-term conditioning & weight management", nominalWeeks: "Months 10–12",
    rides: [ride(60, "easy", ["Power Zone Endurance", "Low Impact"], "Long endurance ride"), ride(45, "moderate_plus", ["Power Zone", "Intervals"], "Structured ride"), ride(30, "moderate", ["Climb", "Music"], "Steady ride"), ride(30, "easy", ["Low Impact"], "Easy ride"), ride(20, "recovery", ["Recovery"], "Recovery ride")],
    strength: { sessions: 3, minutes: 30, routineLevel: 6 }, mobility: { sessions: 2, minutes: 15 },
    maxClassDifficulty: 9.0, excludedClassTypes: [], minWeeksAtLevel: 4, deloadEvery: 4,
    focus: "Maintain fitness, enjoy variety, keep weight stable long-term.", concepts: [],
  },
];

export function getLevel(level: number): LevelDef {
  const l = LEVELS.find((x) => x.level === level);
  if (!l) return LEVELS[0]!;
  return l;
}

export function weeklyMinutes(l: LevelDef): number {
  return l.rides.reduce((a, r) => a + r.minutes, 0) + l.strength.sessions * l.strength.minutes + l.mobility.sessions * l.mobility.minutes;
}

export function aerobicMinutes(l: LevelDef): number {
  return l.rides.reduce((a, r) => a + r.minutes, 0);
}

export const MAX_LEVEL = LEVELS[LEVELS.length - 1]!.level;

export const INTENSITY_GUIDE: Record<Intensity, { rpe: string; talk: string; peloton: string }> = {
  recovery: { rpe: "2–3 out of 10", talk: "You could sing along.", peloton: "Low resistance (about 25–35), relaxed cadence. If the instructor calls for more, stay easy." },
  easy: { rpe: "3–4 out of 10", talk: "You can hold a full conversation.", peloton: "Light resistance (about 30–40). Follow cadence cues; ignore resistance cues that feel too hard." },
  moderate: { rpe: "5–6 out of 10", talk: "You can talk in short sentences, but not sing.", peloton: "Moderate resistance (about 35–45). Breathing is noticeably faster but steady." },
  moderate_plus: { rpe: "6–7 out of 10 for short efforts", talk: "A few words at a time during efforts, recover fully between them.", peloton: "Follow the class structure; on the harder sections stay at 'comfortably hard', never all-out." },
};

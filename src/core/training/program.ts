/**
 * Weekly schedule generation from the current level, availability and constraints.
 */
import type { ISODate, Intensity, WorkoutKind } from "../types";
import { addDays, weekday, dateRange } from "../dates";
import { getLevel, INTENSITY_GUIDE, type LevelDef, type RideSpec } from "./levels";
import type { ExerciseConstraints } from "../safety/screening";
import { roundTo } from "../units";
import { heavyPair, lightPair, weightCallGuide, WEIGHTS_FROM_LEVEL, type HomeEquipment } from "./equipment";
import { ARMS_FROM_LEVEL, type PelotonExtra } from "./variety";
import { fitLevelToTime, fitRidesToTime, type TimeBudget } from "./time-budget";
import { classLengthFor } from "./class-lengths";

export type PelotonDiscipline = "cycling" | "strength" | "stretching" | "yoga" | "walking" | "meditation" | "cardio";

export interface ClassSearch {
  discipline: PelotonDiscipline;
  durationMin: number;
  classTypes: string[];
  excludedClassTypes: string[];
  maxDifficulty: number;
  /** Strength/bodyweight sessions must need no equipment. */
  noEquipment?: boolean;
  /** One plain sentence added to the search steps, for choices the filters can't express. */
  hint?: string;
}

export interface ShortOption {
  minutes: number;
  title: string;
  description: string;
  classSearch?: ClassSearch;
  routineKind?: "strength" | "mobility";
}

export interface SessionDetail {
  howHard: string;
  talkTest: string;
  pelotonTips: string;
  warmup: string[];
  main: string[];
  cooldown: string[];
  routineKind?: "strength" | "mobility" | "cooldown" | "warmup";
  routineLevel?: number;
  routineVariant?: "A" | "B";
  shortOptions: ShortOption[];
  combinedWith?: string;
  /** Other Peloton classes that can replace this session at the same effort. */
  swaps?: ShortOption[];
  /** Optional extras next to this session (or on a rest day). Never required, never counted toward targets. */
  addOns?: ShortOption[];
  /** Which of the user's dumbbells to grab when the instructor calls light, medium or heavy. */
  weightGuide?: string[];
}

export interface PlannedSession {
  date: ISODate;
  slot: number;
  kind: WorkoutKind;
  title: string;
  targetMinutes: number;
  intensity: Intensity;
  rpeTarget: string;
  detail: SessionDetail;
  classSearch?: ClassSearch;
  rationale: string;
}

export interface Availability {
  /** Days of week the user can train (0=Sun..6=Sat). */
  availableDays: number[];
  restDay: number;
  typicalMinutes: number;
  busyDayMinutes: number;
}

export interface WeekPlanInput {
  weekStart: ISODate; // Monday
  level: number;
  availability: Availability;
  constraints?: ExerciseConstraints;
  deload?: boolean;
  safetyHold?: boolean;
  dislikedWorkouts?: string[];
  /** Dumbbells the user owns. Without them strength stays bodyweight. */
  equipment?: HomeEquipment;
  /** Peloton class types beyond the bike the user wants offered. */
  extras?: PelotonExtra[];
  /** The longest workout the user can fit. Without it sessions follow the level as written. */
  timeBudget?: TimeBudget;
}

interface Extras {
  extras: Set<PelotonExtra>;
  equipment?: HomeEquipment;
  limits: Set<string>;
}

export interface WeekPlan {
  weekStart: ISODate;
  level: number;
  sessions: PlannedSession[];
  notes: string[];
  plannedMinutes: number;
}

const WEEKEND = new Set([0, 6]);

/** Up to this level a day never holds two planned sessions: one clear thing to do (D-067). */
export const FOCUS_UNTIL_LEVEL = 2;

function capIntensity(i: Intensity, constraints?: ExerciseConstraints): Intensity {
  if (constraints?.maxIntensity === "light") return i === "recovery" ? "recovery" : "easy";
  return i;
}

function rideSwaps(minutes: number, level: LevelDef, x: Extras): ShortOption[] {
  const out: ShortOption[] = [];
  if (x.extras.has("walk")) {
    const walk = classLengthFor("walking", minutes);
    out.push({
      minutes: walk,
      title: `${walk}-minute outdoor walk`,
      description: "Same easy effort, outside: breathing a little faster, still able to talk.",
      // Brisk "power" walks, hikes and walk-run intervals are harder than an easy ride, so they're left out.
      classSearch: { discipline: "walking", durationMin: walk, classTypes: ["Outdoor"], excludedClassTypes: ["Power Walk", "Walk + Run", "Hike", "Intervals"], maxDifficulty: 10, hint: "Pick an outdoor walk. They are audio only, so all you need is your phone and earbuds." },
    });
  }
  if (x.extras.has("cardio") && !["knee_pain", "ankle_pain", "balance_issues"].some((l) => x.limits.has(l))) {
    const cardio = classLengthFor("cardio", minutes);
    out.push({
      minutes: cardio,
      title: `${cardio}-minute low-impact cardio`,
      description: "Moves on the floor with no jumping, at the same easy effort.",
      classSearch: { discipline: "cardio", durationMin: cardio, classTypes: ["Low Impact", "Beginner"], excludedClassTypes: ["HIIT", "Tabata"], maxDifficulty: Math.min(level.maxClassDifficulty, 6.5) },
    });
  }
  // A gentle yoga flow keeps the same easy effort without the bike (not with sore wrists: yoga leans on the hands).
  if (x.extras.has("yoga") && !x.limits.has("wrist_pain")) {
    const yoga = classLengthFor("yoga", minutes);
    out.push({
      minutes: yoga,
      title: `${yoga}-minute beginner yoga flow`,
      description: "Slow, guided movement on a mat at the same easy effort. Good on a day your legs feel heavy.",
      classSearch: { discipline: "yoga", durationMin: yoga, classTypes: ["Beginner", "Flow"], excludedClassTypes: ["Power"], maxDifficulty: Math.min(level.maxClassDifficulty, 6) },
    });
  }
  return out;
}

function rideAddOns(level: LevelDef, x: Extras): ShortOption[] {
  const light = lightPair(x.equipment);
  if (!x.extras.has("arms") || !light || level.level < ARMS_FROM_LEVEL || x.limits.has("shoulder_pain")) return [];
  return [{
    minutes: 5,
    title: "Optional: 5 minutes of arms",
    description: `Right after the ride, stand beside the bike with your ${light} lb dumbbells. Skip it if your arms or shoulders are sore.`,
    classSearch: { discipline: "strength", durationMin: 5, classTypes: ["Arms & Light Weights"], excludedClassTypes: [], maxDifficulty: level.maxClassDifficulty },
  }];
}

function rideSession(date: ISODate, spec: RideSpec, level: LevelDef, opts: { deload: boolean; constraints?: ExerciseConstraints; x: Extras }): PlannedSession {
  const intensity = capIntensity(opts.deload && spec.intensity === "moderate_plus" ? "moderate" : spec.intensity, opts.constraints);
  // Rounded down to a length Peloton actually films (class-lengths.ts), so the class list isn't thin.
  const minutes = classLengthFor("cycling", opts.deload ? Math.max(10, spec.minutes * 0.7) : spec.minutes);
  const guide = INTENSITY_GUIDE[intensity];
  const title = intensity !== spec.intensity && intensity === "easy" ? "Easy ride" : spec.label;
  const classTypes = intensity === "easy" || intensity === "recovery" ? spec.classTypes.filter((t) => !["Intervals", "Power Zone", "Climb"].includes(t)) : spec.classTypes;
  return {
    date,
    slot: 0,
    kind: "ride",
    title,
    targetMinutes: minutes,
    intensity,
    rpeTarget: guide.rpe,
    classSearch: {
      discipline: "cycling",
      durationMin: minutes,
      classTypes: classTypes.length ? classTypes : ["Low Impact"],
      excludedClassTypes: level.excludedClassTypes,
      maxDifficulty: intensity === "recovery" ? Math.min(level.maxClassDifficulty, 6) : level.maxClassDifficulty,
    },
    detail: {
      howHard: guide.rpe,
      talkTest: guide.talk,
      pelotonTips: guide.peloton + (opts.constraints?.avoidHeartRateTargets ? " Ignore heart-rate zone cues; go by feel." : ""),
      warmup: minutes < 20 ? ["Pedal easily for 3 minutes before starting the class (low resistance, comfortable cadence)."] : ["The class includes a warm-up. Keep resistance low for the first few minutes."],
      main: [
        `Ride at ${guide.rpe} effort. ${guide.talk}`,
        "It's completely fine to use less resistance than the instructor suggests — your plan, your pace.",
        "Sip water as you go.",
      ],
      cooldown: ["Pedal easily for 2–3 minutes at the end.", "Then do the 5-minute post-ride stretch."],
      routineKind: "cooldown",
      ...(intensity === "easy" || intensity === "recovery" ? { swaps: rideSwaps(minutes, level, opts.x) } : {}),
      addOns: rideAddOns(level, opts.x),
      shortOptions: [
        { minutes: 10, title: "10-minute easy ride", description: "Short on time? A 10-minute low-impact ride still counts.", classSearch: { discipline: "cycling", durationMin: 10, classTypes: ["Low Impact", "Recovery"], excludedClassTypes: level.excludedClassTypes, maxDifficulty: 6.5 } },
        ...(minutes > 20 ? [{ minutes: 20, title: "20-minute version", description: "Same effort, shorter class.", classSearch: { discipline: "cycling" as const, durationMin: 20, classTypes: classTypes.length ? classTypes : ["Low Impact"], excludedClassTypes: level.excludedClassTypes, maxDifficulty: level.maxClassDifficulty } }] : []),
      ],
    },
    rationale: `${level.focus}${opts.deload ? " This is a lighter (deload) week so your body can absorb recent training." : ""}`,
  };
}

function strengthSession(date: ISODate, level: LevelDef, variant: "A" | "B", opts: { deload: boolean; constraints?: ExerciseConstraints; x: Extras }): PlannedSession {
  const minutes = opts.deload ? Math.max(7, roundTo(level.strength.minutes * 0.7, 1)) : level.strength.minutes;
  const durationMin = minutes <= 12 ? 10 : minutes <= 17 ? 15 : 20;
  const heavy = heavyPair(opts.x.equipment);
  const weights = heavy !== null && level.level >= WEIGHTS_FROM_LEVEL;
  const base = bodyweightStrength(date, level, variant, minutes, durationMin, opts);
  if (!weights) return base;
  return {
    ...base,
    title: `Dumbbell strength ${variant}`,
    classSearch: {
      discipline: "strength",
      durationMin,
      classTypes: ["Beginner", variant === "A" ? "Lower Body" : "Upper Body", "Full Body"],
      excludedClassTypes: ["Kettlebells", "Barre", "Strength for Runners"],
      maxDifficulty: level.maxClassDifficulty - 0.5,
    },
    detail: {
      ...base.detail,
      howHard: "Moderate. Stop each set when you could still do 2–3 more good reps, with or without weights.",
      pelotonTips: "Choose a beginner strength class with dumbbells, or follow the routine below. The list above says which of your dumbbells to grab when the instructor calls a weight.",
      weightGuide: weightCallGuide(opts.x.equipment) ?? undefined,
    },
    rationale: `${base.rationale} You've had four weeks to learn the moves without weight, so your dumbbells come in now, one move at a time.`,
  };
}

function bodyweightStrength(date: ISODate, level: LevelDef, variant: "A" | "B", minutes: number, durationMin: number, opts: { deload: boolean }): PlannedSession {
  return {
    date,
    slot: 1,
    kind: "strength",
    title: `Bodyweight strength ${variant}`,
    targetMinutes: minutes,
    intensity: "moderate",
    rpeTarget: "5–6 out of 10 — finish each set with 2–3 reps still in the tank",
    classSearch: {
      discipline: "strength",
      durationMin,
      classTypes: ["Bodyweight", "Beginner", "Core"],
      excludedClassTypes: ["Upper Body", "Lower Body", "Full Body", "Arms & Light Weights", "Strength for Runners", "Kettlebells", "Barre"],
      maxDifficulty: level.maxClassDifficulty - 0.5,
      noEquipment: true,
    },
    detail: {
      howHard: "Moderate. Stop each set when you could still do 2–3 more good reps.",
      talkTest: "You'll breathe harder during sets — breathe out as you push, never hold your breath.",
      pelotonTips: "Choose a Peloton bodyweight class (no weights), or follow the app's routine below.",
      warmup: ["5-minute general warm-up (marching, arm circles, leg swings)."],
      main: ["Follow the routine: move slowly and with control. Quality over quantity."],
      cooldown: ["2–3 minutes of easy stretching for the muscles you worked."],
      routineKind: "strength",
      routineLevel: opts.deload ? Math.max(1, level.strength.routineLevel - 1) : level.strength.routineLevel,
      routineVariant: variant,
      shortOptions: [{ minutes: 7, title: "7-minute busy-day strength", description: "A quick circuit that keeps the habit going.", routineKind: "strength" }],
    },
    rationale: "Strength work 2–3 days a week protects muscle while you lose weight, strengthens joints, and makes daily life easier.",
  };
}

function yogaSession(date: ISODate, level: LevelDef): PlannedSession {
  const base = mobilitySession(date, level);
  const minutes = Math.max(10, level.mobility.minutes);
  return {
    ...base,
    title: "Beginner yoga",
    targetMinutes: minutes,
    classSearch: { discipline: "yoga", durationMin: minutes <= 12 ? 10 : 15, classTypes: ["Beginner", "Restorative"], excludedClassTypes: [], maxDifficulty: 6.5 },
    detail: {
      ...base.detail,
      howHard: "Easy. Slow stretching and breathing; nothing should pinch.",
      pelotonTips: "Beginner yoga is mostly slow stretches and breathing. Skip any pose that hurts; resting in child's pose is always allowed. No class? Do the stretches below.",
      shortOptions: base.detail.shortOptions,
    },
    rationale: "Yoga works the same stiff spots as stretching, adds balance practice, and gives you a different class to look forward to.",
  };
}

function restAddOns(level: LevelDef, x: Extras): ShortOption[] {
  const out: ShortOption[] = [];
  if (x.extras.has("walk")) out.push({ minutes: 20, title: "Optional: an easy walk", description: "10–20 minutes outside at a relaxed pace. Fresh air counts as recovery.", classSearch: { discipline: "walking", durationMin: 20, classTypes: [], excludedClassTypes: [], maxDifficulty: 10, hint: "Pick an outdoor walk, or just walk without a class." } });
  if (x.extras.has("meditation")) out.push({ minutes: 5, title: "Optional: a 5-minute wind-down", description: "A short guided meditation, good before bed.", classSearch: { discipline: "meditation", durationMin: 5, classTypes: ["Relaxation", "Sleep"], excludedClassTypes: [], maxDifficulty: 10 } });
  if (x.extras.has("yoga") && level.level >= 2 && !x.limits.has("wrist_pain")) out.push({ minutes: 10, title: "Optional: gentle yoga", description: "10 minutes of slow, restorative yoga if you feel stiff.", classSearch: { discipline: "yoga", durationMin: 10, classTypes: ["Restorative"], excludedClassTypes: [], maxDifficulty: 5 } });
  return out;
}

function mobilitySession(date: ISODate, level: LevelDef): PlannedSession {
  const m = level.mobility.minutes;
  return {
    date,
    slot: 2,
    kind: "mobility",
    title: "Mobility & stretching",
    targetMinutes: m,
    intensity: "recovery",
    rpeTarget: "1–2 out of 10 — gentle, never painful",
    classSearch: { discipline: "stretching", durationMin: m <= 7 ? 5 : 10, classTypes: ["Full Body", "Lower Body", "Beginner"], excludedClassTypes: [], maxDifficulty: 10 },
    detail: {
      howHard: "Very easy. Stretch to mild tension, never pain.",
      talkTest: "Breathe slowly and deeply.",
      pelotonTips: "A Peloton stretching class works great, or follow the app's routine.",
      warmup: [],
      main: ["Hold each stretch 20–30 seconds, breathing slowly."],
      cooldown: [],
      routineKind: "mobility",
      routineLevel: level.level,
      shortOptions: [{ minutes: 5, title: "5-minute stretch", description: "Hips, hamstrings and back — perfect after sitting all day.", routineKind: "mobility" }],
    },
    rationale: "Desk work tightens hips and upper back. A few minutes of mobility helps you ride comfortably and recover.",
  };
}

function restSession(date: ISODate, reason: string): PlannedSession {
  return {
    date,
    slot: 0,
    kind: "rest",
    title: "Rest day",
    targetMinutes: 0,
    intensity: "recovery",
    rpeTarget: "—",
    detail: {
      howHard: "Rest",
      talkTest: "",
      pelotonTips: "Optional: a relaxed 10–20 minute walk outside or a short Peloton meditation.",
      warmup: [],
      main: ["Recovery is when your body adapts and gets fitter. Enjoy the day."],
      cooldown: [],
      shortOptions: [],
    },
    rationale: reason,
  };
}

/** Pick `n` days from `days`, spread out as evenly as possible. */
function spread(days: ISODate[], n: number): ISODate[] {
  if (n <= 0) return [];
  if (n >= days.length) return [...days];
  const out: ISODate[] = [];
  for (let i = 0; i < n; i++) out.push(days[Math.min(days.length - 1, Math.round((i * days.length) / n + (days.length / n - 1) / 2))]!);
  return [...new Set(out)];
}

const adjacent = (a: ISODate, b: ISODate) => Math.abs(Date.parse(a) - Date.parse(b)) === 86_400_000;

export function generateWeekPlan(input: WeekPlanInput): WeekPlan {
  const level = input.timeBudget ? fitLevelToTime(getLevel(input.level), input.timeBudget) : getLevel(input.level);
  const deload = Boolean(input.deload);
  const week = dateRange(input.weekStart, 7);
  const notes: string[] = [];

  if (input.safetyHold) {
    return {
      weekStart: input.weekStart,
      level: level.level,
      sessions: week.map((d) => restSession(d, "Workouts are paused for safety until a clinician has checked you. Update your health check-in once you're cleared.")),
      notes: ["Exercise recommendations are paused because of a reported symptom or a clearance requirement."],
      plannedMinutes: 0,
    };
  }

  const avail = new Set(input.availability.availableDays.filter((d) => d !== input.availability.restDay));
  let trainDays = week.filter((d) => avail.has(weekday(d)));
  if (trainDays.length < 2) {
    trainDays = week.filter((d) => weekday(d) !== input.availability.restDay);
    notes.push("Fewer than 2 training days were available, so the plan uses your other non-rest days. Adjust your schedule in Settings.");
  }

  const rides = [...level.rides];
  // If there are fewer days than rides, drop the shortest/easiest rides first — never cram two rides into a day.
  while (rides.length > trainDays.length) {
    const idx = rides.reduce((best, r, i) => (r.minutes < rides[best]!.minutes ? i : best), 0);
    rides.splice(idx, 1);
    notes.push("Your available days limit how many rides fit this week — one easy ride was dropped (no need to make it up).");
  }
  const rideDays = spread(trainDays, rides.length);
  // Longest ride goes on a weekend day when possible; others keep their order.
  const sortedRides = [...rides].sort((a, b) => b.minutes - a.minutes);
  const assignment = new Map<ISODate, RideSpec>();
  const weekendRideDays = rideDays.filter((d) => WEEKEND.has(weekday(d)));
  const longest = sortedRides[0];
  if (longest && longest.minutes > input.availability.typicalMinutes && weekendRideDays.length) {
    assignment.set(weekendRideDays[0]!, longest);
    sortedRides.shift();
  }
  // Alternate hard/easy: place moderate+ rides away from each other.
  const remainingDays = rideDays.filter((d) => !assignment.has(d));
  const hard = sortedRides.filter((r) => r.intensity === "moderate" || r.intensity === "moderate_plus");
  const easy = sortedRides.filter((r) => !(r.intensity === "moderate" || r.intensity === "moderate_plus"));
  remainingDays.forEach((d, i) => {
    const pick = i % 2 === 1 && hard.length ? hard.shift()! : easy.shift() ?? hard.shift()!;
    if (pick) assignment.set(d, pick);
  });

  if (input.timeBudget) {
    const fitted = fitRidesToTime(assignment, input.timeBudget, level, !deload && input.constraints?.maxIntensity !== "light");
    assignment.clear();
    for (const [d, r] of fitted.rides) assignment.set(d, r);
    notes.push(...fitted.notes);
  }

  const x: Extras = { extras: new Set(input.extras ?? []), equipment: input.equipment, limits: new Set(input.constraints?.limitations ?? []) };
  const sessions: PlannedSession[] = [];
  for (const [d, spec] of assignment) sessions.push(rideSession(d, spec, level, { deload, constraints: input.constraints, x }));

  // Strength: non-consecutive days, prefer days without a moderate+ ride.
  const strengthDays: ISODate[] = [];
  const candidates = [...trainDays].sort((a, b) => {
    const score = (d: ISODate) => {
      const r = assignment.get(d);
      if (!r) return 0;
      return r.intensity === "moderate_plus" ? 3 : r.intensity === "moderate" ? 2 : 1;
    };
    return score(a) - score(b);
  });
  for (const d of candidates) {
    if (strengthDays.length >= level.strength.sessions) break;
    if (strengthDays.some((s) => adjacent(s, d) || s === d)) continue;
    strengthDays.push(d);
  }
  strengthDays.sort();
  strengthDays.forEach((d, i) => {
    const s = strengthSession(d, level, i % 2 === 0 ? "A" : "B", { deload, constraints: input.constraints, x });
    if (assignment.has(d)) s.detail.combinedWith = "Do this after your ride, or at another time of day.";
    sessions.push(s);
  });
  if (strengthDays.length < level.strength.sessions) notes.push("Not enough non-consecutive days for every strength session — one was dropped this week.");

  // Mobility: days with nothing else first, then after easy rides.
  const busyDays = new Set(sessions.map((s) => s.date));
  // While the habit forms (levels 1–2) each day gets one thing to do: stretching goes only on an otherwise free day,
  // and a ride day keeps its post-ride stretch instead of a second session (FOCUS_UNTIL_LEVEL).
  const doubleUp = level.level > FOCUS_UNTIL_LEVEL ? trainDays.filter((d) => busyDays.has(d) && !strengthDays.includes(d)) : [];
  const mobilityDays = [...trainDays.filter((d) => !busyDays.has(d)), ...doubleUp].slice(0, level.mobility.sessions);
  // With yoga chosen, every other stretching session is a beginner yoga class (not with sore wrists: yoga leans on the hands).
  const yoga = x.extras.has("yoga") && !x.limits.has("wrist_pain");
  mobilityDays.forEach((d, i) => sessions.push(yoga && i % 2 === 1 ? yogaSession(d, level) : mobilitySession(d, level)));

  for (const d of week) {
    if (sessions.some((s) => s.date === d)) continue;
    const rest = restSession(d, d === week.find((w) => weekday(w) === input.availability.restDay) ? "Your planned rest day." : "Extra rest day based on your schedule.");
    const extras = restAddOns(level, x);
    if (extras.length) rest.detail.addOns = extras;
    sessions.push(rest);
  }

  sessions.sort((a, b) => (a.date === b.date ? a.slot - b.slot : a.date < b.date ? -1 : 1));
  if (deload) notes.push("Deload week: about 30% less volume and no hard efforts, so your body can catch up and come back stronger.");
  if (input.constraints?.maxIntensity === "light") notes.push("Intensity is capped at light until medical clearance is confirmed.");

  // Drop disliked workout types if a reasonable replacement exists (rides stay: the bike is the core of the plan).
  if (input.dislikedWorkouts?.includes("mobility")) {
    notes.push("You said you don't enjoy stretching sessions, so they're kept short. They still help with desk-job stiffness.");
  }

  const plannedMinutes = sessions.reduce((a, s) => a + s.targetMinutes, 0);
  return { weekStart: input.weekStart, level: level.level, sessions, notes, plannedMinutes };
}

export function planForDate(plan: WeekPlan, date: ISODate): PlannedSession[] {
  return plan.sessions.filter((s) => s.date === date);
}

export { addDays };

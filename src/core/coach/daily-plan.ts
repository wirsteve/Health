/**
 * The daily coaching engine: one deterministic plan for today from everything
 * the coach knows, with the reason for each part (D-059).
 *
 * It decides how to present and soften the day, never how hard to push beyond
 * the plan: the training plan, the morning check-in (readiness.ts) and safety
 * rules (safety/) stay in charge. Wearable signals only make it more cautious.
 * There is no composite score; each piece states the facts it used.
 */
import type { ISODate } from "../types";
import type { BodySignals } from "../training/body-signals";
import { cite } from "../evidence";

export interface PlanSession {
  id: number;
  kind: string; // ride | strength | mobility | walk | rest | ...
  title: string;
  minutes: number;
  intensity: string;
  rpeTarget: string;
  talkTest: string | null;
  status: string; // planned | completed | skipped | moved
  /** Set when the check-in already changed this session. */
  adjustmentNote: string | null;
  /** The shortest version the plan offers. */
  shortest: { minutes: number; title: string } | null;
}

export interface DailyPlanInput {
  date: ISODate;
  safety: { hold: boolean; reason: string | null; lightOnly: boolean };
  sessions: PlanSession[];
  checkin: {
    done: boolean;
    readiness: "green" | "yellow" | "red" | null;
    sleepHours: number | null;
    soreness: number | null;
    /** What the check-in said when it changed the day (for example "Rest today…" when feeling sick). */
    note?: string | null;
  };
  body: BodySignals;
  recent: {
    daysSinceLastWorkout: number | null;
    /** Effort (1–10) of yesterday's hardest workout, if rated. */
    yesterdayRpe: number | null;
    /** Soreness reported after yesterday's workout (0–10). */
    yesterdaySoreness: number | null;
    sessionsLast7: number;
    /** Workouts finished today, including ones recognised from Apple Health. */
    doneToday: Array<{ title: string; minutes: number; source: string }>;
  };
  sleep: { lastNight: number | null; avg7: number | null; nights7: number };
  movement: { avgSteps7: number | null; daysWithSteps: number; stepsToday: number | null };
  weight: { daysSinceWeighIn: number | null; weighedToday: boolean };
  food: {
    hasTargets: boolean;
    proteinTargetG: number | null;
    fiberTargetG: number | null;
    /** Yesterday's totals when at least two things were logged (otherwise unknown). */
    yesterday: { kcal: number; kcalTarget: number; proteinG: number; fiberG: number } | null;
    logsToday: number;
    daysLogged7: number;
  };
  data: { sync: "off" | "never" | "ok" | "late"; historyThin: boolean };
  workday: boolean;
  /** Facts the services already know changed since yesterday (plan changes, workouts that arrived). */
  changes: string[];
  /** Reasons from what the coach has noticed in his records that apply today (core/coach/patterns.ts, D-064). */
  patternNotes?: string[];
}

export type DayMode = "paused" | "train" | "easier" | "recover" | "rest" | "done";

export interface Effort {
  label: string;
  /** The effort range on the 1–10 scale, like "5–6", when the plan gives one. */
  rpe: string | null;
  talkTest: string | null;
}

export interface CheckItem {
  key: string;
  label: string;
  done: boolean;
  /** Where to do it (a page or section), when it isn't on Today itself. */
  href: string | null;
}

export interface DailyPlan {
  date: ISODate;
  mode: DayMode;
  /** The one-line answer to "what do I do today?". */
  headline: string;
  /** The session this is about, if any (its id lets Today show the full workout). */
  sessionId: number | null;
  minutes: number | null;
  effort: Effort | null;
  why: string[];
  changes: string[];
  shorter: string | null;
  recovery: string;
  nutrition: { text: string; why: string };
  lifestyle: { text: string; why: string };
  checklist: CheckItem[];
  /** What the coach doesn't know, each with where to fix it when that's possible. */
  missing: Array<{ text: string; href: string | null }>;
  evidence: string[];
}

const EFFORT_LABEL: Record<string, string> = {
  recovery: "Very easy",
  easy: "Easy",
  moderate: "Moderate",
  moderate_plus: "Moderately hard",
};

const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const roundTo = (n: number, step: number) => Math.round(n / step) * step;

/** A personal step nudge: your own 7-day average plus 1,000, rounded, at most 10,000. Needs 4 days of steps. */
export function stepGoal(avgSteps7: number | null, daysWithSteps: number): number | null {
  if (avgSteps7 == null || daysWithSteps < 4) return null;
  return Math.min(10_000, Math.max(3_000, roundTo(avgSteps7 + 1_000, 500)));
}

/** "5–6 out of 10 — finish each set..." → "5–6". */
const rpeRange = (t: string) => t.match(/^\s*(\d+(?:\s*[–-]\s*\d+)?)/)?.[1]?.replace(/\s*[–-]\s*/, "–") ?? null;

function effortOf(s: PlanSession, capEasy: boolean): Effort {
  const intensity = capEasy && (s.intensity === "moderate" || s.intensity === "moderate_plus") ? "easy" : s.intensity;
  return {
    label: EFFORT_LABEL[intensity] ?? "Easy",
    rpe: capEasy && intensity !== s.intensity ? "3–4" : rpeRange(s.rpeTarget),
    talkTest: capEasy && intensity !== s.intensity ? "You can talk in full sentences." : s.talkTest,
  };
}

function nutritionPriority(i: DailyPlanInput): { text: string; why: string } {
  const f = i.food;
  if (!f.hasTargets) return { text: "Set up your food targets in Nutrition so the coach can guide meals.", why: "There are no food targets yet." };
  if (f.daysLogged7 < 3) {
    return {
      text: "Log one meal today, the easiest one: breakfast or a repeat meal is a single tap.",
      why: `Food was logged on ${f.daysLogged7} of the last 7 days, so food advice would be guesswork. One meal a day is enough to start.`,
    };
  }
  const y = f.yesterday;
  if (y && f.proteinTargetG && y.proteinG < f.proteinTargetG * 0.8) {
    return {
      text: "Put a protein at every meal today: eggs or Greek yogurt at breakfast, chicken, fish or beans later.",
      why: `Yesterday was about ${fmt(y.proteinG)} g of your ${fmt(f.proteinTargetG)} g protein. Protein helps keep muscle while you lose fat.`,
    };
  }
  if (y && f.fiberTargetG && y.fiberG < f.fiberTargetG * 0.7) {
    return { text: "Add a fruit or vegetable to each meal today.", why: `Yesterday's fiber was about ${fmt(y.fiberG)} g of ${fmt(f.fiberTargetG)} g; fiber keeps you full on fewer calories.` };
  }
  if (y && y.kcal > y.kcalTarget * 1.15) {
    return { text: "Back to your usual target today; there's nothing to make up for.", why: `Yesterday was about ${fmt(y.kcal)} kcal against ${fmt(y.kcalTarget)}. One day doesn't move the trend; cutting hard today would.` };
  }
  return { text: "Build dinner around a protein and a vegetable, then fill in with the family's meal.", why: "Your recent logs are on track; this keeps it simple." };
}

function lifestyleStep(i: DailyPlanInput, goal: number | null): { text: string; why: string; evidence: string[] } {
  const s = i.sleep;
  if (s.avg7 != null && s.nights7 >= 4 && s.avg7 < 6.5) {
    return { text: "Start winding down 30 minutes earlier tonight: screens off, lights low.", why: `You've averaged ${s.avg7.toFixed(1)} h of sleep over ${s.nights7} nights. Adults do best with 7 or more.`, evidence: cite("sleep2015") };
  }
  if (goal != null && i.movement.avgSteps7 != null && i.movement.avgSteps7 < 7_000) {
    return {
      text: "Take a 10-minute walk after lunch or dinner.",
      why: `You've averaged ${fmt(i.movement.avgSteps7)} steps a day. Going from a low count to a moderate one is where steps help most.`,
      evidence: cite("paluch2022"),
    };
  }
  if (i.workday) {
    return { text: "Stand up and move for 2–3 minutes every 30–60 minutes at your desk.", why: "Breaking up long sitting helps blood sugar and energy, separate from your workouts.", evidence: cite("dempsey2016") };
  }
  return { text: "Get outside for 10 minutes of daylight, ideally with the kids.", why: "Easy movement and daylight on a day off support sleep and mood.", evidence: cite("who2020") };
}

/** Build today's plan. Pure: the same input always gives the same plan. */
export function dailyPlan(i: DailyPlanInput): DailyPlan {
  const evidence = new Set<string>();
  const why: string[] = [];
  const missing: DailyPlan["missing"] = [];
  const miss = (text: string, href: string | null = null) => missing.push({ text, href });
  const goal = stepGoal(i.movement.avgSteps7, i.movement.daysWithSteps);

  const main = i.sessions.find((s) => s.kind !== "rest" && s.status === "planned") ?? null;
  const done = i.recent.doneToday;
  const yesterdayHard = (i.recent.yesterdayRpe ?? 0) >= 8 || (i.recent.yesterdaySoreness ?? 0) >= 6;
  const bodyLow = i.body.status === "low";

  let mode: DayMode;
  let headline: string;
  let effort: Effort | null = null;
  let minutes: number | null = null;
  let shorter: string | null = null;

  if (i.safety.hold) {
    mode = "paused";
    headline = "Workouts are paused";
    why.push(i.safety.reason ?? "A safety check paused exercise.");
    why.push("Exercise resumes once you confirm you've been checked. If you have chest pain, trouble breathing or fainting, call 911.");
    evidence.add("acsmGuidelines11");
  } else if (!main && i.checkin.readiness === "red") {
    // The check-in turned today's session into rest (feeling sick, or very poor recovery).
    mode = "recover";
    headline = "Rest and recover today";
    why.push(i.checkin.note ?? "Your check-in says rest today.");
    evidence.add("acsmGuidelines11");
  } else if (!main && done.length) {
    mode = "done";
    const d = done[0]!;
    headline = `Done for today: ${d.title}`;
    why.push(`${d.title}, ${d.minutes} min${d.source === "apple_health" ? ", recognised from Apple Health" : ""}. That's today's training.`);
  } else if (!main) {
    mode = "rest";
    headline = goal ? `Rest day: an easy walk, about ${fmt(goal)} steps` : "Rest day: an easy 10–20 minute walk";
    why.push("Rest days are when fitness actually builds. Easy movement helps you recover without adding fatigue.");
    evidence.add("acsmGuidelines11");
  } else {
    minutes = main.minutes;
    const capEasy = i.safety.lightOnly;
    if (i.checkin.readiness === "red") {
      mode = "recover";
      headline = `${main.title}, ${main.minutes} min`;
      why.push(main.adjustmentNote ?? "Your check-in says recover today, so the plan switched to something gentle.");
    } else if (i.checkin.readiness === "yellow") {
      mode = "easier";
      headline = `${main.title}, ${main.minutes} min, easy`;
      why.push(main.adjustmentNote ?? "Your check-in suggests holding back, so today is shorter and easy.");
      effort = effortOf(main, true);
    } else if (!i.checkin.done && (bodyLow || yesterdayHard)) {
      mode = "easier";
      headline = `${main.title}, ${main.shortest?.minutes ?? main.minutes} min, keep it easy`;
      minutes = main.shortest?.minutes ?? main.minutes;
      effort = effortOf(main, true);
      if (bodyLow) {
        why.push(`${i.body.headline} Your check-in decides; until then, plan on the easier version.`);
        for (const e of i.body.evidence) evidence.add(e);
      }
      if (yesterdayHard) why.push(`Yesterday felt hard (${i.recent.yesterdayRpe != null ? `effort ${i.recent.yesterdayRpe}/10` : `soreness ${i.recent.yesterdaySoreness}/10`}); an easy day lets it pay off.`);
      evidence.add("overtraining2013");
    } else if ((i.recent.daysSinceLastWorkout ?? 0) >= 5 && main.shortest) {
      mode = "train";
      headline = `Restart: ${main.title}, ${main.shortest.minutes} min`;
      minutes = main.shortest.minutes;
      why.push(`It's been ${i.recent.daysSinceLastWorkout} days since your last workout. The short version gets you moving again; nothing needs making up.`);
      evidence.add("lally2010");
    } else {
      mode = "train";
      headline = `${main.title}, ${main.minutes} min`;
      why.push(main.adjustmentNote ?? `This is today's session in your plan. ${i.recent.sessionsLast7 ? `You've done ${i.recent.sessionsLast7} in the last 7 days.` : ""}`.trim());
    }
    effort = effort ?? effortOf(main, capEasy);
    if (capEasy) why.push("Intensity stays light until your medical clearance is confirmed.");
    if (main.shortest && main.shortest.minutes < (minutes ?? main.minutes)) shorter = `Short on time? ${main.shortest.title}${new RegExp(`\\b${main.shortest.minutes}[- ]min`).test(main.shortest.title) ? "" : `, ${main.shortest.minutes} min`}, still counts.`;
    if (!main.shortest && (minutes ?? 0) > 10 && mode !== "recover") shorter = "Short on time? 10 minutes at the same easy effort still counts.";
    if (mode === "train" && i.body.status === "usual") why.push("Your heart rate variability, resting heart rate and sleep are in your usual range.");
    if (mode === "train" || mode === "easier") why.push(...(i.patternNotes ?? []).slice(0, 1));
  }

  const recovery =
    mode === "paused"
      ? "Rest. Gentle everyday movement is fine unless your clinician said otherwise."
      : mode === "recover" && !main
        ? "If you feel up to it later, a few minutes of gentle stretching is fine. If you're sick, rest is better."
        : mode === "recover"
          ? "If even that feels like too much, a 10-minute walk is plenty today."
        : "Not feeling it? Swap for 10 minutes of stretching or an easy walk; a recovery day is still progress.";

  // What changed since yesterday.
  const changes = [...i.changes];
  if (i.sleep.lastNight != null && i.sleep.avg7 != null && i.sleep.nights7 >= 4) {
    const diff = i.sleep.lastNight - i.sleep.avg7;
    if (Math.abs(diff) >= 1) changes.push(`You slept ${i.sleep.lastNight.toFixed(1)} h, ${Math.abs(diff).toFixed(1)} h ${diff > 0 ? "more" : "less"} than your recent average.`);
  }
  for (const f of i.body.items.filter((x) => x.flag != null && x.flag !== "usual")) changes.push(f.text);

  // What's missing or uncertain.
  if (i.data.sync === "never" || i.data.sync === "off") miss("Apple Health isn't sending yet, so sleep, steps and heart rate aren't part of today's plan.", "/settings#s-apple");
  if (i.data.sync === "late") miss("Apple Health hasn't sent anything recently; today's plan uses older numbers.", "/settings#s-data");
  if (i.body.status === "learning") miss(i.body.headline);
  if (i.data.historyThin) miss("Your past year of Apple Health isn't in yet; baselines will be better once it is. Sending it takes about a minute.", "/settings#s-apple");
  if (!i.checkin.done && mode !== "paused") miss("No check-in yet today: how you feel matters more than any watch number.", "#checkin");
  if (i.sleep.lastNight == null && !i.checkin.done) miss("No sleep recorded for last night.");
  if (i.food.hasTargets && i.food.daysLogged7 < 3) miss("Too few food logs to judge your eating.", "/nutrition");
  if (i.weight.daysSinceWeighIn == null || i.weight.daysSinceWeighIn > 7) miss("No weigh-in this week, so the weight trend is on hold.", "/nutrition#weight");

  const nutrition = nutritionPriority(i);
  const lifestyle =
    mode === "recover" && !main
      ? { text: "Take it easy and go to bed a little earlier tonight.", why: "Rest is today's plan; sleep is when your body recovers.", evidence: cite("sleep2015") }
      : lifestyleStep(i, goal);
  for (const e of lifestyle.evidence) evidence.add(e);

  // A short list of things that can actually be ticked off, each by doing it.
  const checklist: CheckItem[] = [];
  if (mode !== "paused") checklist.push({ key: "checkin", label: "Morning check-in (30 seconds)", done: i.checkin.done, href: i.checkin.done ? null : "#checkin" });
  if (main && mode !== "paused") checklist.push({ key: "workout", label: `${main.title}`, done: false, href: null });
  else if (done.length) checklist.push({ key: "workout", label: done[0]!.title, done: true, href: null });
  const restingToday = mode === "recover" && !main;
  if (goal != null && !restingToday) checklist.push({ key: "steps", label: `${fmt(goal)} steps (your average + 1,000)`, done: (i.movement.stepsToday ?? 0) >= goal, href: null });
  if (!i.weight.weighedToday && (i.weight.daysSinceWeighIn == null || i.weight.daysSinceWeighIn >= 2)) checklist.push({ key: "weigh", label: "Weigh in (after the bathroom, before eating)", done: false, href: "/nutrition#weight" });
  else if (i.weight.weighedToday) checklist.push({ key: "weigh", label: "Weigh in", done: true, href: null });
  if (i.food.hasTargets) checklist.push({ key: "food", label: "Log at least two meals", done: i.food.logsToday >= 2, href: "/nutrition" });
  if (goal != null && !restingToday) evidence.add("paluch2022");

  return {
    date: i.date,
    mode,
    headline,
    sessionId: main?.id ?? null,
    minutes,
    effort,
    why: why.filter(Boolean),
    changes: changes.slice(0, 4),
    shorter: mode === "paused" ? null : shorter,
    recovery,
    nutrition,
    lifestyle: { text: lifestyle.text, why: lifestyle.why },
    checklist,
    missing,
    evidence: [...evidence],
  };
}

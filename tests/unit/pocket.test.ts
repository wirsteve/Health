import { describe, it, expect } from "vitest";
import { addDays } from "@/core/dates";
import {
  EMPTY_STATE, ensureWeek, habitView, healthHints, healthWeek, importHealth, importPelotonRecords, isOnHold, pastClasses, keepHabit, logKey, planFor, rpeRange, sessionsFor,
  startHabit, swapHabit, toggleHabitToday, weekStats, type PocketState,
} from "@/pocket/logic";
import { HABITS } from "@/core/nutrition/habits";
import type { HealthImportResult, PelotonWorkoutRecord } from "@/integrations/types";

const SETUP = { days: [1, 2, 3, 4, 6], restDay: 0, typicalMinutes: 20, busyDayMinutes: 10, startLevel: 1 };
const W1 = "2026-12-07"; // a Monday
const fresh = (): PocketState => ({ ...EMPTY_STATE, setup: { ...SETUP } });

/** Log every planned session of the week as done at an easy effort. */
function doWholeWeek(s: PocketState, ws: string, rpe = 4): PocketState {
  const logs = { ...s.logs };
  for (const x of planFor(s, ws)!.sessions) {
    if (x.kind === "rest") continue;
    logs[logKey(x.date, x.slot)] = { date: x.date, slot: x.slot, kind: x.kind, title: x.title, status: "done", minutes: x.targetMinutes, rpe, pain: false, source: "manual" };
  }
  return { ...s, logs };
}

function record(startedAt: string, discipline = "cycling", minutes = 15): PelotonWorkoutRecord {
  return {
    externalId: `csv-${startedAt}`, startedAt: new Date(startedAt), durationSec: minutes * 60, discipline, title: "15 min Low Impact Ride", instructor: null,
    classId: null, classDurationSec: minutes * 60, difficulty: null, classTypes: [], totalOutputKj: null, avgOutputW: null, avgCadence: null,
    avgResistance: null, avgHr: null, maxHr: null, distanceKm: null, caloriesEst: null, metrics: {},
  };
}

describe("pocket trainer state", () => {
  it("starts the first week at the chosen level", () => {
    const s = ensureWeek(fresh(), W1);
    expect(s.weeks[W1]).toEqual({ level: 1, deload: false });
    expect(sessionsFor(s, W1).length).toBeGreaterThan(0);
  });

  it("does nothing before setup", () => {
    expect(ensureWeek({ ...EMPTY_STATE }, W1).weeks).toEqual({});
  });

  it("levels up after two complete, comfortable weeks", () => {
    let s = ensureWeek(fresh(), W1);
    s = doWholeWeek(s, W1);
    s = ensureWeek(s, addDays(W1, 7));
    expect(s.weeks[addDays(W1, 7)]!.level).toBe(1);
    s = doWholeWeek(s, addDays(W1, 7));
    s = ensureWeek(s, addDays(W1, 14));
    expect(s.weeks[addDays(W1, 14)]!.level).toBe(2);
    expect(s.weeks[addDays(W1, 14)]!.note?.title).toMatch(/Level up/);
  });

  it("holds the level when workouts felt hard", () => {
    let s = ensureWeek(fresh(), W1);
    s = doWholeWeek(s, W1, 8);
    s = ensureWeek(s, addDays(W1, 7));
    s = doWholeWeek(s, addDays(W1, 7), 8);
    s = ensureWeek(s, addDays(W1, 14));
    expect(s.weeks[addDays(W1, 14)]!.level).toBe(1);
  });

  it("eases back in after two weeks away", () => {
    let s = ensureWeek({ ...fresh(), setup: { ...SETUP, startLevel: 3 } }, W1);
    s = doWholeWeek(s, W1);
    s = ensureWeek(s, addDays(W1, 21));
    const rec = s.weeks[addDays(W1, 21)]!;
    expect(rec.level).toBe(1);
    expect(rec.note?.title).toBe("Welcome back");
  });

  it("pauses every workout while a clinician check is outstanding", () => {
    const base = fresh();
    const s = ensureWeek({ ...base, safety: { level: "stop_and_see_clinician", reasons: ["See a clinician."], cleared: false, constraints: { maxIntensity: "moderate", avoidHeartRateTargets: false, avoidBreathHolding: false, avoidHighImpact: true, limitations: [] } } }, W1);
    expect(isOnHold(s)).toBe(true);
    expect(planFor(s, W1)!.sessions.every((x) => x.kind === "rest")).toBe(true);
    const cleared = { ...s, safety: { ...s.safety!, cleared: true } };
    expect(isOnHold(cleared)).toBe(false);
  });

  it("caps intensity at light until cleared when clearance is recommended", () => {
    const s = ensureWeek({ ...fresh(), safety: { level: "clearance_recommended", reasons: [], cleared: false, constraints: { maxIntensity: "light", avoidHeartRateTargets: false, avoidBreathHolding: false, avoidHighImpact: true, limitations: [] } } }, W1);
    const rides = planFor(s, W1)!.sessions.filter((x) => x.kind === "ride");
    expect(rides.every((r) => r.intensity === "easy" || r.intensity === "recovery")).toBe(true);
  });

  it("adjusts today's sessions from a low-readiness check-in", () => {
    let s = ensureWeek(fresh(), W1);
    const ride = sessionsFor(s, W1).find((x) => x.kind === "ride")!;
    s = { ...s, checkins: { [W1]: { sleepHours: 4, energy: 1, soreness: 8, status: "red" } } };
    const after = sessionsFor(s, W1).find((x) => x.slot === ride.slot)!;
    expect(after.adjusted).toBe(true);
    expect(after.kind).toBe("mobility");
  });

  it("counts minutes, pain and red days in week stats", () => {
    let s = doWholeWeek(ensureWeek(fresh(), W1), W1);
    s = { ...s, checkins: { [W1]: { pain: true, status: "yellow", soreness: 5 } } };
    const st = weekStats(s, W1);
    expect(st.completedMinutes).toBe(st.plannedMinutes);
    expect(st.completedSessions).toBe(st.plannedSessions);
    expect(st.painReports).toBe(1);
    expect(st.maxSoreness).toBe(5);
  });
});

describe("Peloton CSV import", () => {
  it("fills the matching planned ride and never imports a row twice", () => {
    const s = ensureWeek(fresh(), W1);
    const ride = sessionsFor(s, W1).find((x) => x.kind === "ride")!;
    const recs = [record(`${W1}T18:00:00`), record(`${W1}T19:30:00`, "meditation", 5)];
    const r1 = importPelotonRecords(s, recs);
    expect(r1.added).toBe(2);
    expect(r1.matched).toBe(1);
    expect(r1.state.logs[logKey(W1, ride.slot)]).toMatchObject({ status: "done", minutes: 15, source: "peloton_csv" });
    const r2 = importPelotonRecords(r1.state, recs);
    expect(r2.added).toBe(0);
    expect(Object.keys(r2.state.logs)).toHaveLength(2);
  });

  it("keeps the instructor for favourites, and adds it to rows imported without one", () => {
    const s = ensureWeek(fresh(), W1);
    const plain = importPelotonRecords(s, [record(`${W1}T18:00:00`)]).state;
    expect(pastClasses(plain)).toEqual([]);
    const withCoach = [{ ...record(`${W1}T18:00:00`), instructor: "Coach A" }, { ...record(`${addDays(W1, 2)}T18:00:00`), instructor: "Coach A" }];
    const again = importPelotonRecords(plain, withCoach);
    expect(again.added).toBe(1);
    expect(pastClasses(again.state).map((c) => [c.discipline, c.instructor, c.title])).toEqual([
      ["cycling", "Coach A", "15 min Low Impact Ride"],
      ["cycling", "Coach A", "15 min Low Impact Ride"],
    ]);
  });
});

describe("rpeRange", () => {
  it("reads effort targets", () => {
    expect(rpeRange("3–4 out of 10")).toEqual([3, 4]);
    expect(rpeRange("6–7 out of 10 for short efforts")).toEqual([6, 7]);
    expect(rpeRange("—")).toBeNull();
  });
});

const TODAY = "2026-12-10"; // a Thursday in week W1
const noon = (date: string) => new Date(`${date}T12:00:00`);
function healthResult(over: Partial<HealthImportResult> = {}): HealthImportResult {
  return { weights: [], metrics: [], workouts: [], stats: { recordsSeen: 0, recordsUsed: 0, skipped: 0 }, ...over } as HealthImportResult;
}
const ahRide = (date: string, minutes: number, id = `ah-${date}`) =>
  ({ externalId: id, startedAt: noon(date), durationSec: minutes * 60, discipline: "cycling", sourceName: "Peloton", caloriesEst: null, distanceKm: null, avgHr: null }) as unknown as HealthImportResult["workouts"][number];

describe("pocket Apple Health import", () => {
  it("keeps the last 120 days of daily numbers and ignores the future", () => {
    const s = ensureWeek(fresh(), TODAY);
    const r = healthResult({
      metrics: [
        { kind: "sleep_hours", date: TODAY, value: 6.5 },
        { kind: "diet_kcal", date: TODAY, value: 2100 },
        { kind: "diet_protein_g", date: TODAY, value: 95.5 },
        { kind: "active_kcal", date: TODAY, value: 400 }, // not kept on the page
        { kind: "steps", date: addDays(TODAY, -200), value: 9000 },
        { kind: "steps", date: addDays(TODAY, 1), value: 9000 },
      ],
      weights: [{ date: TODAY, weightKg: 99.79 }],
    } as Partial<HealthImportResult>);
    const out = importHealth(s, r, TODAY);
    expect(out.days).toBe(1);
    expect(out.state.health).toEqual({ [TODAY]: { sleep: 6.5, kcal: 2100, protein: 95.5, kg: 99.8 } });
  });

  it("fills a planned ride from an Apple Health workout, once", () => {
    const s = ensureWeek(fresh(), TODAY);
    const ride = planFor(s, W1)!.sessions.find((x) => x.kind === "ride" && x.date <= TODAY);
    expect(ride).toBeDefined();
    const first = importHealth(s, healthResult({ workouts: [ahRide(ride!.date, ride!.targetMinutes)] }), TODAY);
    expect(first).toMatchObject({ added: 1, matched: 1 });
    expect(first.state.logs[logKey(ride!.date, ride!.slot)]).toMatchObject({ status: "done", source: "apple_health", kind: "ride" });
    const again = importHealth(first.state, healthResult({ workouts: [ahRide(ride!.date, ride!.targetMinutes)] }), TODAY);
    expect(again.added).toBe(0);
  });

  it("doesn't count the same ride twice when it comes from both Peloton and Apple Health", () => {
    const s = ensureWeek(fresh(), TODAY);
    const viaCsv = importPelotonRecords(s, [record(`${TODAY}T12:00:00`, "cycling", 20)]).state;
    const both = importHealth(viaCsv, healthResult({ workouts: [ahRide(TODAY, 21)] }), TODAY);
    expect(both.added).toBe(0);
    const different = importHealth(viaCsv, healthResult({ workouts: [ahRide(TODAY, 45, "ah-long")] }), TODAY);
    expect(different.added).toBe(1);
  });

  it("prefills the check-in with sleep, resting heart rate and a 30-day baseline", () => {
    let s = fresh();
    s = { ...s, health: { [TODAY]: { sleep: 5.5, rhr: 66 } } };
    expect(healthHints(s, TODAY)).toEqual({ sleepHours: 5.5, restingHr: 66, restingHrBaseline: null });
    const health = { ...s.health };
    [58, 60, 59, 61, 57, 60, 62].forEach((rhr, i) => (health[addDays(TODAY, -(i + 1))] = { rhr }));
    s = { ...s, health };
    expect(healthHints(s, TODAY).restingHrBaseline).toBe(60);
    expect(healthHints(s, addDays(TODAY, 1))).toMatchObject({ sleepHours: null, restingHr: null });
  });

  it("averages the last seven days over the days that have a value", () => {
    const s = { ...fresh(), health: { [TODAY]: { steps: 8000 }, [addDays(TODAY, -2)]: { steps: 4000 }, [addDays(TODAY, -9)]: { steps: 1 } } };
    expect(healthWeek(s, TODAY).steps).toEqual({ avg: 6000, days: 2 });
    expect(healthWeek(s, TODAY).sleep).toBeUndefined();
  });
});

describe("pocket eating habits", () => {
  it("starts, ticks off and unticks today", () => {
    let s = startHabit(fresh(), HABITS[0]!.key, TODAY);
    expect(habitView(s, TODAY)).toMatchObject({ doneToday: false, progress: { windowDays: 1 } });
    s = toggleHabitToday(s, TODAY);
    expect(habitView(s, TODAY)).toMatchObject({ doneToday: true, progress: { doneInWindow: 1 } });
    s = toggleHabitToday(s, TODAY);
    expect(habitView(s, TODAY)?.doneToday).toBe(false);
  });

  it("does nothing to tick off before a habit is chosen", () => {
    const s = fresh();
    expect(toggleHabitToday(s, TODAY)).toBe(s);
    expect(habitView(s, TODAY)).toBeNull();
  });

  it("keeps a habit and moves on to the next one", () => {
    const s = keepHabit(startHabit(fresh(), HABITS[0]!.key, TODAY), TODAY);
    expect(s.habits).toMatchObject({ kept: [HABITS[0]!.key], current: HABITS[1]!.key, startedOn: TODAY, done: [] });
  });

  it("swaps to another habit and remembers the one set aside", () => {
    const s = swapHabit(startHabit(fresh(), HABITS[0]!.key, TODAY), HABITS[3]!.key, TODAY);
    expect(s.habits).toMatchObject({ current: HABITS[3]!.key, skipped: [HABITS[0]!.key] });
    const back = swapHabit(s, HABITS[0]!.key, TODAY);
    expect(back.habits).toMatchObject({ current: HABITS[0]!.key, skipped: [HABITS[3]!.key] });
  });
});

describe("pocket: gear and class choices", () => {
  const MON = "2026-12-14";
  it("offers every class type by default and keeps strength bodyweight until dumbbells are entered", () => {
    const s: PocketState = { ...fresh(), setup: { ...SETUP, startLevel: 5 } };
    const plan = planFor(s, MON)!;
    expect(plan.sessions.some((x) => x.detail.swaps?.length)).toBe(true);
    expect(plan.sessions.filter((x) => x.kind === "strength").every((x) => x.title.startsWith("Bodyweight"))).toBe(true);
  });
  it("uses the entered dumbbells and honours unticked class types", () => {
    const s: PocketState = { ...fresh(), setup: { ...SETUP, startLevel: 5, dumbbellsLb: [3, 30], extras: [] } };
    const plan = planFor(s, MON)!;
    expect(plan.sessions.filter((x) => x.kind === "strength").every((x) => x.title.startsWith("Dumbbell"))).toBe(true);
    expect(plan.sessions.every((x) => !x.detail.swaps?.length && !x.detail.addOns?.length)).toBe(true);
  });
});

describe("pocket: importing classes beyond the bike", () => {
  const MON = "2026-12-14";
  const base = (): PocketState => ({ ...fresh(), setup: { ...SETUP, startLevel: 1 } });
  const rideDay = (s: PocketState) => {
    for (let i = 0; i < 7; i++) {
      const d = addDays(MON, i);
      const ride = sessionsFor(s, d).find((x) => x.kind === "ride" && x.detail.swaps?.length);
      if (ride) return { d, ride };
    }
    throw new Error("no easy ride with swaps");
  };
  it("an outdoor walk or cardio class fills the easy ride it was offered as a swap for", () => {
    for (const discipline of ["walking", "cardio"]) {
      const s = base();
      const { d, ride } = rideDay(s);
      const r = importPelotonRecords(s, [{ ...record(`${d}T18:00:00`, discipline, ride.targetMinutes), title: null as never }]);
      expect(r.matched).toBe(1);
      const l = r.state.logs[logKey(d, ride.slot)]!;
      expect(l.kind).toBe("walk");
      if (discipline === "cardio") expect(l.title).toBe("Cardio class");
    }
  });
  it("does not use a swap the user turned off", () => {
    const s: PocketState = { ...base(), setup: { ...SETUP, startLevel: 1, extras: [] } };
    const { d } = rideDay(base());
    const r = importPelotonRecords(s, [record(`${d}T18:00:00`, "walking", 15)]);
    expect(r.matched).toBe(0);
  });
  it("extras like meditation never count toward the week's completed minutes", () => {
    const s = base();
    const r = importPelotonRecords(s, [record(`${MON}T21:00:00`, "meditation", 10)]);
    expect(weekStats(r.state, MON).completedMinutes).toBe(0);
  });
});

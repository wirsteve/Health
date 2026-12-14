import { describe, it, expect } from "vitest";
import { addDays } from "@/core/dates";
import { EMPTY_STATE, ensureWeek, importPelotonRecords, isOnHold, logKey, planFor, rpeRange, sessionsFor, weekStats, type PocketState } from "@/pocket/logic";
import type { PelotonWorkoutRecord } from "@/integrations/types";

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
});

describe("rpeRange", () => {
  it("reads effort targets", () => {
    expect(rpeRange("3–4 out of 10")).toEqual([3, 4]);
    expect(rpeRange("6–7 out of 10 for short efforts")).toEqual([6, 7]);
    expect(rpeRange("—")).toBeNull();
  });
});

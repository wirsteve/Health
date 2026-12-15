import { describe, it, expect } from "vitest";
import { EMPTY_STATE, backupDue, backupOf, ensureWeek, feelHistory, parseBackup, repairState, setFeel, type LogEntry, type PocketState } from "@/pocket/logic";

const SETUP = { days: [1, 2, 3, 4, 6], restDay: 0, typicalMinutes: 20, busyDayMinutes: 10, startLevel: 1, workoutTime: "18:30" };
const W1 = "2026-12-07"; // a Monday
const fresh = (): PocketState => ensureWeek({ ...EMPTY_STATE, setup: { ...SETUP } }, W1);
const done = (date: string, slot = 0): LogEntry => ({ date, slot, kind: "ride", status: "done", minutes: 20, title: "Easy ride", rpe: 3, pain: false, source: "manual" });

describe("repairing saved state", () => {
  it("leaves a healthy state exactly as it was", () => {
    const s = setFeel(fresh(), `${W1}#0`, "wall_pushup", "easy");
    expect(repairState(JSON.parse(JSON.stringify(s)))).toEqual(s);
  });

  it("starts fresh from something that isn't a saved state", () => {
    for (const raw of [null, 7, "text", [], undefined]) expect(repairState(raw)).toEqual(EMPTY_STATE);
  });

  it("drops a broken setup so the app asks again instead of crashing", () => {
    const bad = (setup: unknown) => repairState({ ...fresh(), setup }).setup;
    expect(bad({ ...SETUP, days: "mon" })).toBeNull();
    expect(bad({ ...SETUP, days: [1, 9] })).toBeNull();
    expect(bad({ ...SETUP, typicalMinutes: 0 })).toBeNull();
    expect(bad({ ...SETUP, startLevel: 11 })).toBeNull();
    expect(bad({ ...SETUP, dumbbellsLb: [3, "heavy"] })).toBeNull();
    expect(bad({ ...SETUP, kettlebellLb: -5 })).toBeNull();
    expect(bad({ ...SETUP, dumbbellsLb: [3, 30], kettlebellLb: 15 })).toEqual({ ...SETUP, dumbbellsLb: [3, 30], kettlebellLb: 15 });
  });

  it("keeps the good entries and drops only the damaged ones", () => {
    const s = repairState({
      ...fresh(),
      logs: { [`${W1}#0`]: done(W1), broken: { date: "soon", status: "done" }, worse: null },
      weeks: { ...fresh().weeks, "not-a-date": { level: 2 }, "2026-12-14": { level: 40 } },
      breaks: { [W1]: 3, "2026-12-08": -1 },
      feel: { [`${W1}#0`]: { wall_pushup: "easy", squat: "meh" }, junk: { squat: "hard" }, "2026-12-08#0": { squat: 1 } },
      backedUpAt: "yesterday",
      habits: "none",
    });
    expect(Object.keys(s.logs)).toEqual([`${W1}#0`]);
    expect(Object.keys(s.weeks)).toEqual([W1]);
    expect(s.breaks).toEqual({ [W1]: 3 });
    expect(s.feel).toEqual({ [`${W1}#0`]: { wall_pushup: "easy" } });
    expect(s.backedUpAt).toBeUndefined();
    expect(s.habits).toBeUndefined();
    expect(s.setup).toEqual(SETUP);
  });

  it("backups still refuse files that aren't from this app, and repair the rest", () => {
    expect(parseBackup("{}")).toBeNull();
    expect(parseBackup("not json")).toBeNull();
    const file = JSON.parse(backupOf(fresh(), new Date())) as { state: Record<string, unknown> };
    file.state.logs = { a: done(W1), b: "oops" };
    const back = parseBackup(JSON.stringify(file));
    expect(back && Object.keys(back.logs)).toEqual(["a"]);
  });
});

describe("how moves felt", () => {
  it("records, changes and clears an answer", () => {
    let s = setFeel(fresh(), `${W1}#0`, "squat", "hard");
    expect(s.feel).toEqual({ [`${W1}#0`]: { squat: "hard" } });
    s = setFeel(s, `${W1}#0`, "squat", "easy");
    expect(s.feel![`${W1}#0`]!.squat).toBe("easy");
    s = setFeel(s, `${W1}#0`, "squat", null);
    expect(s.feel).toEqual({});
  });

  it("gives earlier sessions oldest first and ignores the day itself and later", () => {
    let s = fresh();
    s = setFeel(s, "2026-12-09#0", "squat", "hard");
    s = setFeel(s, "2026-12-07#0", "squat", "easy");
    s = setFeel(s, "2026-12-08#1", "squat", "right");
    s = setFeel(s, "2026-12-10#0", "squat", "easy");
    s = setFeel(s, "2026-12-11#0", "squat", "hard");
    s = setFeel(s, "2026-12-08#0", "wall_pushup", "easy");
    const h = feelHistory(s, "2026-12-10");
    expect(h("squat")).toEqual(["easy", "right", "hard"]);
    expect(h("wall_pushup")).toEqual(["easy"]);
    expect(h("plank")).toEqual([]);
  });
});

describe("backup reminder", () => {
  const withDone = (n: number): PocketState => {
    const s = fresh();
    const logs: PocketState["logs"] = {};
    for (let i = 0; i < n; i += 1) logs[`2026-12-0${i + 1}#0`] = done(`2026-12-0${i + 1}`);
    return { ...s, logs };
  };

  it("waits until there are a few workouts worth keeping", () => {
    expect(backupDue(withDone(3), "2026-12-10")).toBe(false);
    expect(backupDue(withDone(4), "2026-12-10")).toBe(true);
    expect(backupDue({ ...withDone(4), setup: null }, "2026-12-10")).toBe(false);
  });

  it("comes back two weeks after the last backup", () => {
    const s = { ...withDone(5), backedUpAt: "2026-12-01" };
    expect(backupDue(s, "2026-12-14")).toBe(false);
    expect(backupDue(s, "2026-12-15")).toBe(true);
  });
});

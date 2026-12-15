import { describe, it, expect } from "vitest";
import { DEFAULT_PEOPLE, MAIN_ID, MAX_PEOPLE, addPerson, cleanName, labelOf, parsePeople, removePerson, renamePerson, storageKey } from "@/pocket/people";
import { EMPTY_STATE, dayStatus, ensureWeek, logKey, sessionsFor, type PocketState } from "@/pocket/logic";

describe("people on one phone", () => {
  it("keeps the first person's plan under the original key", () => {
    expect(storageKey("k", MAIN_ID)).toBe("k");
    expect(storageKey("k", "p2")).toBe("k:p2");
  });

  it("reads a saved list and repairs anything malformed", () => {
    expect(parsePeople(null)).toEqual(DEFAULT_PEOPLE);
    expect(parsePeople("{bad")).toEqual(DEFAULT_PEOPLE);
    expect(parsePeople(JSON.stringify({ list: [{ id: "p2", name: "  Sam  " }], active: "p2" }))).toEqual({ list: [{ id: MAIN_ID, name: "" }, { id: "p2", name: "Sam" }], active: "p2" });
    expect(parsePeople(JSON.stringify({ list: [{ id: "../x", name: "x" }], active: "../x" })).active).toBe(MAIN_ID);
  });

  it("adds, renames and removes people, never the first", () => {
    let p = addPerson(DEFAULT_PEOPLE, "Sam", "p2");
    expect(p.active).toBe("p2");
    p = renamePerson(p, MAIN_ID, "Alex");
    expect(labelOf(p, MAIN_ID)).toBe("Alex");
    expect(labelOf(renamePerson(p, "p2", ""), "p2")).toBe("Person 2");
    expect(removePerson(p, MAIN_ID)).toBe(p);
    expect(removePerson(p, "p2")).toEqual({ list: [{ id: MAIN_ID, name: "Alex" }], active: MAIN_ID });
    let full = DEFAULT_PEOPLE;
    for (let i = 2; i <= MAX_PEOPLE + 2; i++) full = addPerson(full, `P${i}`, `p${i}`);
    expect(full.list).toHaveLength(MAX_PEOPLE);
  });

  it("cleans names", () => {
    expect(cleanName("  a   b ")).toBe("a b");
    expect(cleanName("x".repeat(40))).toHaveLength(24);
  });
});

describe("a partner's day", () => {
  const SETUP = { days: [1, 2, 3, 4, 6], restDay: 0, typicalMinutes: 20, busyDayMinutes: 10, startLevel: 1 };
  const s0: PocketState = ensureWeek({ ...EMPTY_STATE, setup: SETUP }, "2026-12-07");

  it("shows the workout and whether it's done", () => {
    const d = "2026-12-07";
    const st = dayStatus(s0, d)!;
    expect(st.rest).toBe(false);
    expect(st.done).toBe(false);
    const logs = { ...s0.logs };
    for (const x of sessionsFor(s0, d)) if (x.kind !== "rest") logs[logKey(d, x.slot)] = { date: d, slot: x.slot, kind: x.kind, title: x.title, status: "done", minutes: x.targetMinutes, rpe: 4, pain: false, source: "manual" };
    expect(dayStatus({ ...s0, logs }, d)!.done).toBe(true);
  });

  it("says rest on a rest day and nothing before setup", () => {
    expect(dayStatus(s0, "2026-12-13")).toMatchObject({ title: "Rest day", rest: true });
    expect(dayStatus({ ...EMPTY_STATE }, "2026-12-13")).toBeNull();
  });
});

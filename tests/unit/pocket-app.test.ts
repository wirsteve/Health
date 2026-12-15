import { describe, it, expect } from "vitest";
import { EMPTY_STATE, backupOf, ensureWeek, isOnHold, liftScreeningHold, parseBackup, weekEvents, type PocketState } from "@/pocket/logic";
import { foldLine, icsText, icsTime, toIcs } from "@/pocket/ics";

const SETUP = { days: [1, 2, 3, 4, 6], restDay: 0, typicalMinutes: 20, busyDayMinutes: 10, startLevel: 1, workoutTime: "18:30" };
const W1 = "2026-12-07"; // a Monday
const fresh = (): PocketState => ensureWeek({ ...EMPTY_STATE, setup: { ...SETUP } }, W1);

describe("calendar file", () => {
  it("writes floating local times and rolls past midnight", () => {
    expect(icsTime("2026-12-07T18:30")).toBe("20261207T183000");
    expect(icsTime("2026-12-31T23:50", 20)).toBe("20270101T001000");
    expect(() => icsTime("tomorrow")).toThrow();
  });

  it("escapes text and folds long lines without splitting characters", () => {
    expect(icsText("a,b;c\\d\nnext")).toBe("a\\,b\\;c\\\\d\\nnext");
    const long = "DESCRIPTION:" + "é".repeat(60);
    const folded = foldLine(long);
    const enc = new TextEncoder();
    for (const part of folded.split("\r\n")) expect(enc.encode(part).length).toBeLessThanOrEqual(75);
    expect(folded.split("\r\n").map((p, i) => (i ? p.slice(1) : p)).join("")).toBe(long);
  });

  it("builds a calendar with a reminder per event and CRLF line ends", () => {
    const ics = toIcs([
      { uid: "a@x", start: "2026-12-07T18:30", minutes: 20, summary: "Easy ride, 20 min", alarmMinutes: 15 },
      { uid: "b@x", start: "2026-12-08T10:30", minutes: 3, summary: "Desk break", alarmMinutes: 0, rrule: "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR", free: true },
    ], new Date(Date.UTC(2026, 11, 7, 12, 0, 0)));
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics).not.toMatch(/[^\r]\n/);
    expect(ics).toContain("DTSTART:20261207T183000\r\nDTEND:20261207T185000");
    expect(ics).toContain("SUMMARY:Easy ride\\, 20 min");
    expect(ics).toContain("TRIGGER:-PT15M");
    expect(ics).toContain("TRIGGER:PT0M");
    expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR\r\nTRANSP:TRANSPARENT");
    expect(ics).toContain("DTSTAMP:20261207T120000Z");
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
  });
});

describe("week events", () => {
  it("lists each remaining workout at the usual time, back to back on the same day", () => {
    const s = fresh();
    const ev = weekEvents(s, W1, W1);
    expect(ev.length).toBeGreaterThan(0);
    expect(ev.every((e) => e.start.endsWith("T18:30") || e.start > `${e.start.slice(0, 10)}T18:30`)).toBe(true);
    expect(ev.some((e) => e.start.startsWith("2026-12-13"))).toBe(false); // Sunday is the rest day
    const later = weekEvents(s, W1, "2026-12-10");
    expect(later.every((e) => e.start >= "2026-12-10")).toBe(true);
    expect(later.length).toBeLessThan(ev.length);
    for (const e of ev) expect(e.title).toMatch(/, \d+ min$/);
  });

  it("gives nothing during a safety hold or before setup", () => {
    const s = fresh();
    const held: PocketState = { ...s, safety: { level: "stop_and_see_clinician", constraints: {}, reasons: ["x"], cleared: false } as unknown as PocketState["safety"] };
    expect(weekEvents(held, W1, W1)).toEqual([]);
    expect(weekEvents({ ...EMPTY_STATE }, W1, W1)).toEqual([]);
  });
});

describe("backups", () => {
  it("round-trips the whole state", () => {
    const s = fresh();
    expect(parseBackup(backupOf(s, new Date()))).toEqual(s);
  });

  it("refuses anything that isn't a backup from this app", () => {
    expect(parseBackup("not json")).toBeNull();
    expect(parseBackup(JSON.stringify({ v: 1, weeks: {} }))).toBeNull();
    expect(parseBackup(JSON.stringify({ kind: "pocket-coach-backup", state: { v: 2 } }))).toBeNull();
    expect(parseBackup(JSON.stringify({ kind: "pocket-coach-backup", state: { v: 1, logs: [] } }))).toBeNull();
  });

  it("fills in missing maps", () => {
    const r = parseBackup(JSON.stringify({ kind: "pocket-coach-backup", state: { v: 1, setup: null, safety: null } }));
    expect(r).toMatchObject({ weeks: {}, checkins: {}, logs: {} });
  });
});

describe("no health questionnaire (D-037)", () => {
  const safety = (level: string, limitations: string[]) => ({ level, reasons: ["old"], constraints: { maxIntensity: "light", avoidHeartRateTargets: false, avoidBreathHolding: false, avoidHighImpact: true, limitations }, cleared: false }) as unknown as PocketState["safety"];

  it("lifts a pause or light cap left by an older answer, keeping sore joints", () => {
    const held: PocketState = { ...fresh(), safety: safety("stop_and_see_clinician", ["knee_pain", "high_blood_pressure"]) };
    expect(isOnHold(held)).toBe(true);
    const s = liftScreeningHold(held);
    expect(isOnHold(s)).toBe(false);
    expect(s.safety).toMatchObject({ level: "proceed_with_constraints", reasons: [], constraints: { maxIntensity: "moderate", limitations: ["knee_pain"] } });
    expect(liftScreeningHold({ ...fresh(), safety: safety("clearance_recommended", []) }).safety?.level).toBe("proceed");
  });

  it("leaves a plan without a hold alone", () => {
    const s: PocketState = { ...fresh(), safety: safety("proceed_with_constraints", ["knee_pain"]) };
    expect(liftScreeningHold(s)).toBe(s);
    const none = fresh();
    expect(liftScreeningHold(none)).toBe(none);
  });
});

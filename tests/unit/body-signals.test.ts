import { describe, expect, it } from "vitest";
import { bodySignals, MIN_BASELINE_DAYS, type SignalDay } from "@/core/training/body-signals";
import { addDays } from "@/core/dates";

const TODAY = "2026-03-31";
/** `n` days before today with steady numbers, alternating slightly so there is some spread. */
function history(n: number, { hrv = 40, rhr = 60, sleep = 7.2 } = {}): SignalDay[] {
  return Array.from({ length: n }, (_, i) => ({
    date: addDays(TODAY, -(i + 1)),
    hrvMs: hrv + (i % 2 ? 4 : -4),
    restingHr: rhr + (i % 2 ? 1 : -1),
    sleepHours: sleep + (i % 2 ? 0.3 : -0.3),
  }));
}
const withToday = (h: SignalDay[], t: Partial<SignalDay>) => [{ date: TODAY, hrvMs: null, restingHr: null, sleepHours: null, ...t }, ...h];
const item = (r: ReturnType<typeof bodySignals>, key: string) => r.items.find((i) => i.key === key)!;

describe("body signals against your own baseline", () => {
  it("says nothing when Apple Health has sent nothing", () => {
    expect(bodySignals([], TODAY).status).toBe("none");
  });

  it("keeps learning until there are enough days, and counts them", () => {
    const r = bodySignals(withToday(history(9), { hrvMs: 41, restingHr: 60, sleepHours: 7 }), TODAY);
    expect(r.status).toBe("learning");
    expect(r.headline).toContain(`9 of ${MIN_BASELINE_DAYS} days`);
    expect(item(r, "hrv").flag).toBeNull();
    expect(item(r, "hrv").usual).toBeNull();
  });

  it("calls usual numbers usual and shows the usual ranges", () => {
    const r = bodySignals(withToday(history(30), { hrvMs: 40, restingHr: 61, sleepHours: 7.1 }), TODAY);
    expect(r.status).toBe("usual");
    expect(item(r, "hrv").flag).toBe("usual");
    expect(item(r, "rhr").flag).toBe("usual");
    expect(item(r, "sleep").flag).toBe("usual");
    const [lo, hi] = item(r, "hrv").usual!;
    expect(lo).toBeLessThan(40);
    expect(hi).toBeGreaterThan(40);
  });

  it("averages HRV over three days, so one low reading alone doesn't flag", () => {
    const h = history(30);
    h[0] = { ...h[0]!, hrvMs: 44 };
    h[1] = { ...h[1]!, hrvMs: 44 };
    const r = bodySignals(withToday(h, { hrvMs: 30, restingHr: 60, sleepHours: 7.2 }), TODAY);
    expect(item(r, "hrv").flag).toBe("usual");
  });

  it("flags HRV that stays below the usual range", () => {
    const h = history(30);
    h[0] = { ...h[0]!, hrvMs: 28 };
    h[1] = { ...h[1]!, hrvMs: 27 };
    const r = bodySignals(withToday(h, { hrvMs: 26, restingHr: 60, sleepHours: 7.2 }), TODAY);
    expect(item(r, "hrv").flag).toBe("low");
    expect(r.status).toBe("watch");
    expect(r.headline).toContain("Heart rate variability");
  });

  it("flags a resting heart rate at least 5 bpm over the average", () => {
    const r1 = bodySignals(withToday(history(30), { restingHr: 64 }), TODAY);
    expect(item(r1, "rhr").flag).toBe("usual");
    const r2 = bodySignals(withToday(history(30), { restingHr: 65 }), TODAY);
    expect(item(r2, "rhr").flag).toBe("high");
    expect(item(r2, "rhr").text).toContain("5 bpm above");
  });

  it("flags short sleep under 6 hours or well under your usual", () => {
    expect(item(bodySignals(withToday(history(30), { sleepHours: 5.5 }), TODAY), "sleep").flag).toBe("short");
    expect(item(bodySignals(withToday(history(30, { sleep: 8.2 }), { sleepHours: 6.6 }), TODAY), "sleep").flag).toBe("short");
    expect(item(bodySignals(withToday(history(30, { sleep: 8.2 }), { sleepHours: 7.2 }), TODAY), "sleep").flag).toBe("usual");
  });

  it("suggests an easier day when two or more signs point the same way", () => {
    const r = bodySignals(withToday(history(30), { hrvMs: 40, restingHr: 68, sleepHours: 5 }), TODAY);
    expect(r.status).toBe("low");
    expect(r.headline).toMatch(/easier session or extra rest/);
    expect(r.evidence).toEqual(expect.arrayContaining(["plews2013", "buchheit2014"]));
  });

  it("ignores readings older than 30 days and today's own value in the baseline", () => {
    const old = history(60).slice(30).map((d) => ({ ...d, restingHr: 90 }));
    const r = bodySignals(withToday([...history(30), ...old], { restingHr: 61 }), TODAY);
    expect(item(r, "rhr").flag).toBe("usual");
  });
});

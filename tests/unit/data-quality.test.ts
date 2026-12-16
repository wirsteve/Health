import { describe, expect, it } from "vitest";
import { findConflicts, STREAMS, streamQuality, syncFreshness } from "@/core/analytics/data-quality";
import { addDays } from "@/core/dates";

const TODAY = "2026-03-31";
const rule = (k: string) => STREAMS.find((s) => s.key === k)!;
const lastDays = (n: number, skip = 0) => Array.from({ length: n }, (_, i) => addDays(TODAY, -(i + 1 + skip)));

describe("data check per stream", () => {
  it("calls a full fortnight ok and doesn't count today's partial day", () => {
    const q = streamQuality(rule("steps"), [TODAY, ...lastDays(14)], TODAY);
    expect(q).toMatchObject({ status: "ok", daysWith: 14, lastDate: TODAY });
  });

  it("flags gaps when too few days have data", () => {
    const q = streamQuality(rule("sleep"), lastDays(14).filter((_, i) => i % 2 === 0), TODAY);
    expect(q.status).toBe("gaps");
    expect(q.note).toMatch(/^7 of the last 14 days\. Trends need about 10\./);
  });

  it("flags stale data that stopped arriving", () => {
    const q = streamQuality(rule("steps"), lastDays(10, 3), TODAY);
    expect(q.status).toBe("stale");
    expect(q.note).toContain(`since ${addDays(TODAY, -4)}`);
  });

  it("allows weight a week between weigh-ins", () => {
    expect(streamQuality(rule("weight"), [addDays(TODAY, -2), addDays(TODAY, -5), addDays(TODAY, -8), addDays(TODAY, -12)], TODAY).status).toBe("ok");
    expect(streamQuality(rule("weight"), [addDays(TODAY, -9), addDays(TODAY, -12)], TODAY).status).toBe("stale");
  });

  it("calls a stream missing when nothing came in two weeks, and says how to fix it", () => {
    const q = streamQuality(rule("hrv"), [addDays(TODAY, -20)], TODAY);
    expect(q.status).toBe("missing");
    expect(q.note).toContain("Heart Rate Variability");
    expect(streamQuality(rule("workouts"), [], TODAY).status).toBe("missing");
  });

  it("needs only recent workouts, not a daily count", () => {
    expect(streamQuality(rule("workouts"), [addDays(TODAY, -3)], TODAY).status).toBe("ok");
  });
});

describe("sources that disagree", () => {
  it("shows days where two sources clearly differ and which one the app uses", () => {
    const c = findConflicts([
      { date: TODAY, kind: "steps", source: "ingest", value: 4000 },
      { date: TODAY, kind: "steps", source: "apple_health", value: 8000 },
      { date: TODAY, kind: "resting_hr", source: "ingest", value: 60 },
      { date: TODAY, kind: "resting_hr", source: "apple_health", value: 62 },
      { date: TODAY, kind: "weight_kg", source: "manual", value: 98 },
      { date: TODAY, kind: "weight_kg", source: "apple_health", value: 96.5 },
    ]);
    expect(c.map((x) => x.kind).sort()).toEqual(["steps", "weight_kg"]);
    expect(c.find((x) => x.kind === "steps")!.used).toBe("apple_health");
    expect(c.find((x) => x.kind === "weight_kg")!.used).toBe("manual");
  });

  it("ignores one source, small differences and kinds it doesn't check", () => {
    expect(
      findConflicts([
        { date: TODAY, kind: "steps", source: "ingest", value: 4000 },
        { date: TODAY, kind: "steps", source: "apple_health", value: 4300 },
        { date: TODAY, kind: "sleep_hours", source: "ingest", value: 7 },
        { date: TODAY, kind: "waist_cm", source: "a", value: 90 },
        { date: TODAY, kind: "waist_cm", source: "b", value: 120 },
      ]),
    ).toEqual([]);
  });
});

describe("sync freshness", () => {
  const now = Date.parse("2026-03-31T12:00:00Z");
  it("explains each state", () => {
    expect(syncFreshness(false, null, now).status).toBe("off");
    expect(syncFreshness(true, null, now).message).toContain("Run Now");
    expect(syncFreshness(true, "2026-03-31T02:00:00Z", now)).toMatchObject({ status: "ok", hoursAgo: 10 });
    const late = syncFreshness(true, "2026-03-29T00:00:00Z", now);
    expect(late).toMatchObject({ status: "late", hoursAgo: 60 });
    expect(late.message).toContain("for 3 days");
  });
});

describe("history status", () => {
  it("asks for the past year until the history is in, or a fill was sent", async () => {
    const { historyStatus, isHistorySend } = await import("@/core/analytics/data-quality");
    const t = "2026-12-16";
    expect(historyStatus(false, [], t, false).status).toBe("off");
    const thin = historyStatus(true, ["2026-12-15", "2026-12-14", "2026-12-15"], t, false);
    expect(thin).toMatchObject({ status: "thin", daysWith: 2, earliest: "2026-12-14", fillFrom: "2025-12-16", fillTo: t });
    expect(historyStatus(true, ["2026-11-16", "2026-12-15"], t, false).status).toBe("ok");
    expect(historyStatus(true, ["2026-12-15"], t, true).status).toBe("ok");
    expect(isHistorySend(["2026-12-15", "2026-12-08"], t)).toBe(true);
    expect(isHistorySend(["2026-12-15", "2026-12-09"], t)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { OBSTACLES, isObstacle, obstacleReply, type ObstacleContext } from "@/core/training/obstacles";
import { reminderDue } from "@/core/coach/check-ins";

const base: ObstacleContext = { shortestMinutes: 10, busyWeek: false, hasCue: false, sleepAvg7: null };

describe("what got in the way (D-063)", () => {
  it("every reason has a reply with no guilt and no catch-up", () => {
    for (const o of OBSTACLES) {
      const r = obstacleReply(o.key, base);
      expect(r.text.length).toBeGreaterThan(20);
      expect(r.text).not.toMatch(/make up for|double|catch up on|should have|failed/i);
    }
  });

  it("no time offers a busy week, unless one is already on", () => {
    expect(obstacleReply("no_time", base).action).toBe("busy_week");
    expect(obstacleReply("no_time", base).text).toMatch(/10 minutes/);
    const on = obstacleReply("no_time", { ...base, busyWeek: true });
    expect(on.action).toBeNull();
    expect(on.text).toMatch(/already set to busy/);
  });

  it("tired mentions short sleep only when the average is short", () => {
    expect(obstacleReply("tired", { ...base, sleepAvg7: 5.4 }).text).toMatch(/5\.4 hours/);
    expect(obstacleReply("tired", { ...base, sleepAvg7: 7.2 }).text).not.toMatch(/hours/);
    expect(obstacleReply("tired", base).evidence.length).toBeGreaterThan(0);
  });

  it("family and forgot offer a reminder time; family stops asking once one is set", () => {
    expect(obstacleReply("family", base).action).toBe("pick_cue");
    expect(obstacleReply("family", { ...base, hasCue: true }).action).toBeNull();
    expect(obstacleReply("forgot", base).action).toBe("pick_cue");
    expect(obstacleReply("forgot", { ...base, hasCue: true }).action).toBe("pick_cue");
  });

  it("sick and sore say rest, and sore points real pain to a clinician", () => {
    expect(obstacleReply("sick", base).text).toMatch(/rest/i);
    expect(obstacleReply("sore", base).text).toMatch(/clinician/);
    expect(obstacleReply("sick", base).action).toBeNull();
  });

  it("not feeling it gets the five-minute rule", () => {
    expect(obstacleReply("not_feeling_it", base).text).toMatch(/5 minutes/);
  });

  it("only known reasons are accepted", () => {
    expect(isObstacle("no_time")).toBe(true);
    expect(isObstacle("bored")).toBe(false);
  });
});

describe("the workout reminder window", () => {
  it("is open from the cue time for two hours", () => {
    expect(reminderDue("17:30", "17:29")).toBe(false);
    expect(reminderDue("17:30", "17:30")).toBe(true);
    expect(reminderDue("17:30", "19:29")).toBe(true);
    expect(reminderDue("17:30", "19:30")).toBe(false);
  });
  it("doesn't run past midnight", () => {
    expect(reminderDue("22:30", "23:58")).toBe(true);
    expect(reminderDue("22:30", "00:10")).toBe(false);
  });
});

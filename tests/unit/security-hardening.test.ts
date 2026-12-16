import { describe, expect, it } from "vitest";
import { isDatabaseError, safeErrorMessage } from "@/server/errors";
import { safeNextPath } from "@/lib/safe-next";
import { connectorWhy } from "@/server/services/connector-tools";

describe("error messages never carry query parameters", () => {
  it("reduces a drizzle query error to its Postgres code", () => {
    const cause = Object.assign(new Error('invalid input syntax for type integer: "chest pain"'), { code: "22P02", severity: "ERROR" });
    const e = Object.assign(new Error('Failed query: insert into "checkins" ... \nparams: 2026-12-16,chest pain'), { name: "DrizzleQueryError", query: "insert ...", params: ["chest pain"], cause });
    expect(isDatabaseError(e)).toBe(true);
    expect(safeErrorMessage(e)).toBe("Database error (22P02). Try again in a moment.");
    expect(safeErrorMessage(cause)).not.toContain("chest pain");
  });
  it("keeps the app's own messages", () => {
    expect(safeErrorMessage(new Error("Log a weight first."))).toBe("Log a weight first.");
    expect(isDatabaseError(new Error("Log a weight first."))).toBe(false);
  });
});

describe("where to go after signing in", () => {
  const origin = "https://coach.example";
  it("allows paths on this site", () => {
    expect(safeNextPath("/progress?tab=1", origin)).toBe("/progress?tab=1");
    expect(safeNextPath(null, origin)).toBe("/today");
  });
  it("refuses anything that leaves the site", () => {
    for (const bad of ["//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "https://evil.example", "javascript:alert(1)"]) {
      expect(safeNextPath(bad, origin), JSON.stringify(bad)).toBe("/today");
    }
  });
});

describe("the Claude connector", () => {
  it("doesn't pass on the symptom behind a safety pause", () => {
    expect(connectorWhy({ title: "Rest — workouts paused", rationale: "You mentioned chest pain…" })).toBe("Workouts are paused for safety. The app explains why.");
    expect(connectorWhy({ title: "Easy ride", rationale: "Build the habit." })).toBe("Build the habit.");
  });
});

import { describe, expect, it } from "vitest";
import { FAMILY_ACTIVITIES, FAMILY_EVIDENCE, getFamilyActivity } from "@/core/training/family";
import { EVIDENCE } from "@/core/evidence";
import { NUT_TERMS } from "@/core/safety/guardrails";
import { PRINCIPLES } from "@/core/training/principles";

describe("family activities", () => {
  it("have unique keys, sensible lengths and real evidence", () => {
    expect(new Set(FAMILY_ACTIVITIES.map((a) => a.key)).size).toBe(FAMILY_ACTIVITIES.length);
    for (const a of FAMILY_ACTIVITIES) expect(a.minutes).toBeGreaterThanOrEqual(5);
    for (const id of FAMILY_EVIDENCE) expect(EVIDENCE[id]).toBeDefined();
    expect(getFamilyActivity("walk")?.title).toBe("Family walk");
    expect(getFamilyActivity("nope")).toBeUndefined();
  });

  it("never mention nuts or set targets for the children", () => {
    const text = FAMILY_ACTIVITIES.map((a) => `${a.title} ${a.how}`).join(" ").toLowerCase();
    for (const t of NUT_TERMS) expect(text).not.toContain(String(t).toLowerCase());
    expect(text).not.toMatch(/calorie|kcal|target|goal/);
  });

  it("the parents principle cites the parenthood review", () => {
    expect(PRINCIPLES.find((p) => p.title === "Built for parents")?.evidence).toContain("bellows2008");
  });
});

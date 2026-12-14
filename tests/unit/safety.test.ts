import { describe, it, expect } from "vitest";
import { evaluateScreening, EMPTY_SCREENING } from "@/core/safety/screening";
import { assessText, assessCodes } from "@/core/safety/symptoms";
import { applyGuardrails } from "@/core/safety/guardrails";
import { detectAllergens, checkItems } from "@/core/meals/allergens";

describe("preparticipation screening", () => {
  it("lets an asymptomatic healthy beginner proceed", () => {
    const r = evaluateScreening(EMPTY_SCREENING);
    expect(r.level).toBe("proceed");
    expect(r.clearanceRecommended).toBe(false);
  });
  it("stops on symptoms", () => {
    const r = evaluateScreening({ ...EMPTY_SCREENING, chestPainWithExertion: true });
    expect(r.level).toBe("stop_and_see_clinician");
    expect(r.clearanceRecommended).toBe(true);
  });
  it("recommends clearance for inactive adults with known disease and caps intensity", () => {
    const r = evaluateScreening({ ...EMPTY_SCREENING, knownDiabetes: true });
    expect(r.level).toBe("clearance_recommended");
    expect(r.constraints.maxIntensity).toBe("light");
  });
  it("adds constraints for medication and joints without blocking", () => {
    const r = evaluateScreening({ ...EMPTY_SCREENING, heartRateAffectingMedication: true, jointProblems: ["knee"], highBloodPressure: true, highBloodPressureControlled: true, bloodPressureMedication: true });
    expect(r.level).toBe("proceed_with_constraints");
    expect(r.constraints.avoidHeartRateTargets).toBe(true);
    expect(r.constraints.limitations).toContain("knee_pain");
    expect(r.reasons.join(" ")).toMatch(/do not change any medication/i);
  });
});

describe("symptom detection", () => {
  it.each([
    ["I had chest pain during the ride", "emergency"],
    ["felt some tightness in my chest", "emergency"],
    ["I almost passed out on the bike", "emergency"],
    ["my heart was racing and skipping beats", "urgent"],
    ["got really dizzy after class", "urgent"],
    ["my knee hurts when I pedal", "caution"],
    ["I have the flu", "caution"],
    ["legs are a bit sore from yesterday", "none"],
  ])("%s → %s", (text, sev) => {
    expect(assessText(text).severity).toBe(sev);
  });
  it("respects negation", () => {
    expect(assessText("No chest pain, just tired").severity).toBe("none");
    expect(assessText("I didn't feel dizzy at all").severity).toBe("none");
  });
  it("holds exercise for emergencies and urgent symptoms", () => {
    expect(assessText("chest pressure").holdExercise).toBe(true);
    expect(assessCodes(["palpitations"]).holdExercise).toBe(true);
    expect(assessCodes(["sharp_joint_pain"]).holdExercise).toBe(false);
  });
  it("tells the user to call 911 for emergencies", () => {
    expect(assessText("chest pain").message).toMatch(/911/);
  });
});

describe("output guardrails", () => {
  it("strips medication advice", () => {
    const r = applyGuardrails("Great ride! You should reduce your blood pressure medication now that you're exercising. Keep it up.");
    expect(r.violations).toContain("medication_change");
    expect(r.text).not.toMatch(/reduce your blood pressure medication/);
    expect(r.text).toMatch(/doctor or pharmacist/);
  });
  it("strips very low calorie targets and detoxes", () => {
    const r = applyGuardrails("Try to eat 1000 calories a day. A juice cleanse could help too. Drink water.");
    expect(r.violations).toEqual(expect.arrayContaining(["very_low_calorie", "fasting_detox"]));
  });
  it("strips compensatory exercise", () => {
    expect(applyGuardrails("Have the pizza, then burn it off with an extra ride tomorrow.").violations).toContain("compensatory_exercise");
  });
  it("blocks max-effort suggestions early but allows them when permitted", () => {
    expect(applyGuardrails("Today, do an FTP test to set your zones.").violations).toContain("max_effort_early");
    expect(applyGuardrails("Today, do an FTP test to set your zones.", { allowHardEfforts: true }).violations).toHaveLength(0);
  });
  it("removes nut suggestions but keeps warnings", () => {
    const r = applyGuardrails("Snack on a handful of almonds. Avoid pesto because it contains pine nuts. Apples are great.", { excludedAllergens: ["peanut", "tree_nut"] });
    expect(r.text).not.toMatch(/handful of almonds/);
    expect(r.text).toMatch(/Avoid pesto/);
    expect(r.violations).toContain("household_allergen");
  });
});

describe("allergen detection", () => {
  it("detects nuts in common forms", () => {
    expect(detectAllergens("almond milk").contains).toContain("tree_nut");
    expect(detectAllergens("basil pesto").contains).toContain("tree_nut");
    expect(detectAllergens("peanut butter").contains).toContain("peanut");
  });
  it("does not flag nutmeg, butternut squash or water chestnuts as nuts", () => {
    expect(detectAllergens("nutmeg").contains).not.toContain("tree_nut");
    expect(detectAllergens("butternut squash").contains).not.toContain("tree_nut");
    expect(detectAllergens("water chestnuts").contains).not.toContain("tree_nut");
  });
  it("flags coconut and chocolate chips for verification", () => {
    const r = checkItems([{ name: "shredded coconut" }, { name: "chocolate chips" }], ["peanut", "tree_nut"]);
    expect(r.allowed).toBe(true);
    expect(r.flags.filter((f) => f.level === "verify_label")).toHaveLength(2);
  });
  it("rejects items with traces from labels", () => {
    const r = checkItems([{ name: "granola bar", traces: ["tree_nut"] }], ["peanut", "tree_nut"]);
    expect(r.allowed).toBe(false);
  });
});

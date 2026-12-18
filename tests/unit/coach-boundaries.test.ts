import { expect, it } from "vitest";
import { applyGuardrails, qualitativeOnly } from "@/core/safety/guardrails";
import { sharedContext } from "@/server/services/coach-context";

it.each(["Swap oats for almonds at breakfast.", "Avoid peanuts but add cashews.", "Check labels and eat walnuts.", "No sugar needed with almond milk."])("rejects mixed allergy instructions: %s", (text) => {
  const result = applyGuardrails(text, { excludedAllergens: [] });
  expect(result.violations).toContain("household_allergen");
  expect(result.text).not.toContain(text);
});

it.each(["Aim for 2800 calories", "Eat three hundred grams", "Double your target", "Use ½ the amount", "Ride for ２０ minutes"])("rejects generated quantities: %s", (text) => {
  expect(qualitativeOnly(text)).toBe(false);
});

it("only shares explicitly permitted fields, including inside session objects", () => {
  const session = { kind: "ride", minutes: 20, limitations: "private" };
  const input = { training: { workouts: [session] }, nutrition: { loggedKcal: 123 }, health: { limitations: "private", conditions: "private" } };
  const p = { coachChat: true };
  expect(JSON.stringify(sharedContext(p, input))).toBe("{}");
  expect(JSON.stringify(sharedContext({ ...p, shareNutritionSummaries: true }, input))).toBe(JSON.stringify({ nutrition: { loggedKcal: 123 } }));
  expect(JSON.stringify(sharedContext({ ...p, shareTrainingSummaries: true }, input))).toBe(JSON.stringify({ training: { workouts: [{ kind: "ride", minutes: 20 }] } }));
  expect(sharedContext({ coachChat: false, shareHealthConditions: true }, input)).toEqual({});
});

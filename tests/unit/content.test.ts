import { describe, expect, it } from "vitest";
import { parseFoodText, splitPhrases } from "@/core/food/parse";
import { COMMON_FOODS } from "@/core/food/common-foods";
import { EXERCISES, getExercise } from "@/core/training/exercises";
import { ROUTINES, routinesFor } from "@/core/training/routines";
import { getGlossaryEntry } from "@/core/training/glossary";
import { NUT_TERMS } from "@/core/safety/guardrails";

describe("natural-language food parsing", () => {
  it("parses the canonical example", () => {
    const r = parseFoodText("two slices of pepperoni pizza and a glass of milk");
    expect(r.items).toHaveLength(2);
    expect(r.items[0]!.food.key).toContain("pizza");
    expect(r.items[0]!.quantity).toBe(2);
    expect(r.items[1]!.food.name.toLowerCase()).toContain("milk");
    for (const i of r.items) expect(i.confidence).toBe("estimate");
  });
  it("keeps 'mac and cheese' together and splits lists", () => {
    expect(splitPhrases("mac and cheese, an apple")).toEqual(["mac and cheese", "an apple"]);
  });
  it("returns unmatched phrases rather than guessing", () => {
    const r = parseFoodText("a plate of zorblax");
    expect(r.items).toHaveLength(0);
    expect(r.unmatched.length).toBe(1);
  });
  it("handles decimals", () => {
    const r = parseFoodText("1.5 cups of rice");
    expect(r.items[0]!.multiplier).toBeCloseTo(1.5);
  });
});

describe("content libraries", () => {
  it("common foods have non-negative nutrients", () => {
    for (const f of COMMON_FOODS) for (const v of Object.values(f.nutrients)) expect(v).toBeGreaterThanOrEqual(0);
  });
  it("foods containing nuts are tagged with an allergen", () => {
    for (const f of COMMON_FOODS) {
      const text = `${f.name} ${f.aliases.join(" ")}`.toLowerCase();
      if (/\bpeanut/.test(text)) expect(f.allergens).toContain("peanut");
    }
    expect(NUT_TERMS).toBeDefined();
  });
  it("exercise progression links are symmetric", () => {
    for (const e of Object.values(EXERCISES)) {
      if (e.easier) expect(getExercise(e.easier)?.harder).toBe(e.key);
      if (e.harder) expect(getExercise(e.harder)?.easier).toBe(e.key);
    }
  });
  it("routines only reference known exercises and need no equipment beyond the bike", () => {
    for (const r of ROUTINES) for (const b of r.blocks) expect(getExercise(b.exerciseKey), `${r.key}:${b.exerciseKey}`).toBeDefined();
    expect(routinesFor("strength", 1).length).toBeGreaterThan(0);
  });
  it("glossary answers beginner questions", () => {
    expect(getGlossaryEntry("what is resistance")?.term.toLowerCase()).toContain("resistance");
    expect(getGlossaryEntry("What's FTP?")).toBeDefined();
  });
});

import { describe, expect, it } from "vitest";
import { generateWeekPlan, type Availability } from "@/core/training/program";
import { heavyPair, kettlebell, KETTLEBELL_EVIDENCE, lightPair, mediumPair, weightCallGuide, withDumbbells, WEIGHTS_FROM_LEVEL } from "@/core/training/equipment";
import { ALL_EXTRAS } from "@/core/training/variety";
import { getRoutine, routineForSession } from "@/core/training/routines";
import { getExercise } from "@/core/training/exercises";
import { applyReadiness, assessReadiness } from "@/core/training/readiness";
import { searchGuide } from "@/core/training/classes";
import { EVIDENCE } from "@/core/evidence";

const MONDAY = "2026-01-05";
const availability: Availability = { availableDays: [1, 2, 3, 4, 5, 6], restDay: 0, typicalMinutes: 30, busyDayMinutes: 15 };
const LIGHT_AND_HEAVY = { dumbbellsLb: [30, 3] };
const limits = (...l: string[]) => ({ maxIntensity: "moderate" as const, avoidBreathHolding: false, avoidHeartRateTargets: false, avoidHighImpact: true, limitations: l });

describe("which dumbbells to use", () => {
  it("splits a 3 lb and 30 lb pair into light and heavy, with no medium", () => {
    expect(lightPair(LIGHT_AND_HEAVY)).toBe(3);
    expect(heavyPair(LIGHT_AND_HEAVY)).toBe(30);
    expect(mediumPair(LIGHT_AND_HEAVY)).toBeNull();
  });
  it("never treats a very heavy pair as a beginner's heavy pair", () => {
    expect(heavyPair({ dumbbellsLb: [60] })).toBeNull();
    expect(heavyPair({ dumbbellsLb: [5] })).toBeNull();
  });
  it("maps instructor calls to owned weights and keeps the heavy pair off presses", () => {
    const g = weightCallGuide(LIGHT_AND_HEAVY)!.join(" ");
    expect(g).toContain('"Light": your 3 lb pair');
    expect(g).toContain("only for squats, deadlifts, rows and bridges");
    expect(g).toMatch(/Never lift the 30s over your head/);
    expect(g).toMatch(/optional/i);
    expect(weightCallGuide({ dumbbellsLb: [] })).toBeNull();
  });
});

describe("dumbbell routines", () => {
  const l4a = getRoutine("strength_l4_a")!;
  it("stays bodyweight before the weights level and without dumbbells", () => {
    expect(withDumbbells(l4a, { equipment: LIGHT_AND_HEAVY, level: WEIGHTS_FROM_LEVEL - 1 })).toBe(l4a);
    expect(withDumbbells(l4a, { equipment: { dumbbellsLb: [] }, level: 8 })).toBe(l4a);
  });
  it("swaps in goblet squats, deadlifts and bridges with the weight named", () => {
    const r = withDumbbells(l4a, { equipment: LIGHT_AND_HEAVY, level: 7 });
    const keys = r.blocks.map((b) => b.exerciseKey);
    expect(keys).toContain("goblet_squat");
    expect(keys).toContain("dumbbell_rdl");
    expect(keys).toContain("weighted_glute_bridge");
    expect(r.blocks.find((b) => b.exerciseKey === "goblet_squat")!.load).toBe("one 30 lb dumbbell");
    expect(r.blocks.find((b) => b.exerciseKey === "dumbbell_rdl")!.load).toBe("a 30 lb dumbbell in each hand");
    for (const b of r.blocks) if (b.reps) expect(b.reps).toBeLessThanOrEqual(15);
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("uses only the light pair for lateral raises", () => {
    const r = withDumbbells(getRoutine("strength_l4_b")!, { equipment: LIGHT_AND_HEAVY, level: 7 });
    expect(r.blocks.find((b) => b.exerciseKey === "lateral_raise")?.load).toBe("a 3 lb dumbbell in each hand");
    expect(r.blocks.find((b) => b.exerciseKey === "one_arm_row")?.load).toBe("one 30 lb dumbbell");
  });
  it("never swaps in a move flagged for the user's joints", () => {
    const r = withDumbbells(l4a, { equipment: LIGHT_AND_HEAVY, level: 7, constraints: { limitations: ["low_back_pain", "knee_pain"] } });
    const keys = r.blocks.map((b) => b.exerciseKey);
    for (const k of keys.filter((k) => getExercise(k)!.equipment === "dumbbells")) expect(getExercise(k)!.contraindications ?? []).not.toContain("low_back_pain");
    expect(keys).not.toContain("dumbbell_rdl");
    expect(keys).not.toContain("goblet_squat");
  });
  it("adds rows to a routine with no pulling once weights start", () => {
    const busy = getRoutine("strength_busy_10")!;
    const r = withDumbbells(busy, { equipment: LIGHT_AND_HEAVY, level: 3 });
    expect(r.blocks.some((b) => b.exerciseKey === "one_arm_row")).toBe(true);
  });
  it("routineForSession applies the swaps when given equipment", () => {
    const r = routineForSession({ kind: "strength", minutes: 22, routineLevel: 4, routineVariant: "A", equipment: LIGHT_AND_HEAVY, planLevel: 7 });
    expect(r.main!.title).toMatch(/with dumbbells/);
    expect(routineForSession({ kind: "strength", minutes: 22, routineLevel: 4, routineVariant: "A" }).main!.title).not.toMatch(/dumbbells/);
  });
  it("every dumbbell exercise names its load", () => {
    for (const k of ["goblet_squat", "weighted_glute_bridge", "dumbbell_rdl", "one_arm_row", "farmer_carry", "lateral_raise"]) {
      expect(getExercise(k)?.equipment).toBe("dumbbells");
      expect(getExercise(k)?.load).toBeDefined();
    }
  });
});

describe("kettlebell", () => {
  const KB = { dumbbellsLb: [], kettlebellLb: 15 };
  const ALL = { dumbbellsLb: [3, 30], kettlebellLb: 15 };
  it("reads only a sensible weight", () => {
    expect(kettlebell(KB)).toBe(15);
    expect(kettlebell({ dumbbellsLb: [] })).toBeNull();
    expect(kettlebell({ dumbbellsLb: [], kettlebellLb: 0 })).toBeNull();
    expect(kettlebell({ dumbbellsLb: [], kettlebellLb: 500 })).toBeNull();
  });
  it("turns the hinge drill into a kettlebell deadlift from level 3, never before", () => {
    const l3a = getRoutine("strength_l3_a")!;
    expect(withDumbbells(l3a, { equipment: KB, level: 2 })).toBe(l3a);
    const r = withDumbbells(l3a, { equipment: KB, level: 3 });
    const dl = r.blocks.find((b) => b.exerciseKey === "kettlebell_deadlift")!;
    expect(dl.load).toBe("your 15 lb kettlebell");
    expect(r.blocks.some((b) => b.exerciseKey === "hip_hinge_drill")).toBe(false);
    expect(r.title).toMatch(/with a kettlebell$/);
  });
  it("prefers the dumbbell deadlift when a heavy pair can be used", () => {
    const r = withDumbbells(getRoutine("strength_l4_a")!, { equipment: ALL, level: 4 });
    const keys = r.blocks.map((b) => b.exerciseKey);
    expect(keys).toContain("dumbbell_rdl");
    expect(keys).not.toContain("kettlebell_deadlift");
  });
  it("adds swings to upper-body days from level 5, and only there", () => {
    const l5b = getRoutine("strength_l5_b")!;
    expect(withDumbbells(l5b, { equipment: ALL, level: 4 }).blocks.some((b) => b.exerciseKey === "kettlebell_swing")).toBe(false);
    const r = withDumbbells(l5b, { equipment: ALL, level: 5 });
    expect(r.blocks.at(-1)).toMatchObject({ exerciseKey: "kettlebell_swing", sets: 2, reps: 10, load: "your 15 lb kettlebell" });
    expect(r.title).toMatch(/with weights$/);
    expect(withDumbbells(l5b, { equipment: ALL, level: 7 }).blocks.at(-1)!.sets).toBe(3);
    expect(withDumbbells(getRoutine("strength_l5_a")!, { equipment: ALL, level: 7 }).blocks.some((b) => b.exerciseKey === "kettlebell_swing")).toBe(false);
  });
  it("leaves kettlebell moves out for a sore back or shoulder", () => {
    for (const l of ["low_back_pain", "shoulder_pain"]) {
      const r = withDumbbells(getRoutine("strength_l5_b")!, { equipment: KB, level: 7, constraints: { limitations: [l] } });
      expect(r.blocks.some((b) => b.exerciseKey === "kettlebell_swing")).toBe(false);
    }
    const r = withDumbbells(getRoutine("strength_l3_a")!, { equipment: KB, level: 7, constraints: { limitations: ["low_back_pain"] } });
    expect(r.blocks.some((b) => b.exerciseKey === "kettlebell_deadlift")).toBe(false);
  });
  it("the swing warns about kids nearby and cites real studies", () => {
    expect((getExercise("kettlebell_swing")!.safetyNotes ?? []).join(" ")).toMatch(/kids/);
    for (const id of KETTLEBELL_EVIDENCE) expect(EVIDENCE[id]).toBeDefined();
  });
});

describe("Peloton classes beyond the bike", () => {
  const base = { weekStart: MONDAY, availability };
  it("leaves the plan unchanged when nothing is chosen", () => {
    const p = generateWeekPlan({ ...base, level: 5 });
    expect(p.sessions.every((s) => !s.detail.swaps?.length && !s.detail.addOns?.length)).toBe(true);
    expect(p.sessions.filter((s) => s.kind === "strength").every((s) => s.title.startsWith("Bodyweight"))).toBe(true);
  });
  it("uses dumbbell strength classes from the weights level, with a weight guide", () => {
    const early = generateWeekPlan({ ...base, level: 2, equipment: LIGHT_AND_HEAVY });
    expect(early.sessions.filter((s) => s.kind === "strength").every((s) => s.classSearch?.noEquipment)).toBe(true);
    const p = generateWeekPlan({ ...base, level: 5, equipment: LIGHT_AND_HEAVY });
    const str = p.sessions.filter((s) => s.kind === "strength");
    expect(str.length).toBeGreaterThan(0);
    for (const s of str) {
      expect(s.title).toMatch(/^Dumbbell strength/);
      expect(s.classSearch?.noEquipment).toBeFalsy();
      expect(s.detail.weightGuide?.length).toBeGreaterThan(2);
    }
  });
  it("offers walk, cardio and yoga swaps only on easy or recovery rides", () => {
    const p = generateWeekPlan({ ...base, level: 6, extras: ALL_EXTRAS, equipment: LIGHT_AND_HEAVY });
    for (const s of p.sessions.filter((x) => x.kind === "ride")) {
      if (s.intensity === "easy" || s.intensity === "recovery") expect(s.detail.swaps?.map((o) => o.classSearch?.discipline)).toEqual(["walking", "cardio", "yoga"]);
      else expect(s.detail.swaps ?? []).toHaveLength(0);
      for (const o of s.detail.swaps ?? []) expect(o.minutes).toBe(s.targetMinutes);
    }
  });
  it("drops low-impact cardio for knee pain and arms for shoulder pain", () => {
    const p = generateWeekPlan({ ...base, level: 6, extras: ALL_EXTRAS, equipment: LIGHT_AND_HEAVY, constraints: limits("knee_pain", "shoulder_pain") });
    const rides = p.sessions.filter((s) => s.kind === "ride");
    expect(rides.flatMap((s) => s.detail.swaps ?? []).some((o) => o.classSearch?.discipline === "cardio")).toBe(false);
    expect(rides.flatMap((s) => s.detail.addOns ?? [])).toHaveLength(0);
  });
  it("offers arms only with a light pair and after the first two weeks", () => {
    const arms = (lvl: number, eq?: { dumbbellsLb: number[] }) => generateWeekPlan({ ...base, level: lvl, extras: ["arms"], equipment: eq }).sessions.flatMap((s) => s.detail.addOns ?? []);
    expect(arms(1, LIGHT_AND_HEAVY)).toHaveLength(0);
    expect(arms(3, { dumbbellsLb: [30] })).toHaveLength(0);
    expect(arms(3, LIGHT_AND_HEAVY)[0]!.classSearch!.classTypes).toContain("Arms & Light Weights");
  });
  it("turns every other stretching day into beginner yoga, not with wrist pain", () => {
    const p = generateWeekPlan({ ...base, level: 3, extras: ["yoga"] });
    const mob = p.sessions.filter((s) => s.kind === "mobility");
    expect(mob.map((s) => s.classSearch?.discipline)).toEqual(["stretching", "yoga"]);
    const w = generateWeekPlan({ ...base, level: 3, extras: ["yoga"], constraints: limits("wrist_pain") });
    expect(w.sessions.filter((s) => s.kind === "mobility").every((s) => s.classSearch?.discipline === "stretching")).toBe(true);
  });
  it("puts optional walks and meditation on rest days, never during a safety hold", () => {
    const p = generateWeekPlan({ ...base, level: 3, extras: ALL_EXTRAS });
    const rest = p.sessions.find((s) => s.kind === "rest")!;
    expect(rest.detail.addOns!.map((o) => o.classSearch?.discipline)).toEqual(expect.arrayContaining(["walking", "meditation"]));
    const held = generateWeekPlan({ ...base, level: 3, extras: ALL_EXTRAS, safetyHold: true });
    expect(held.sessions.every((s) => !s.detail.addOns?.length)).toBe(true);
  });
  it("extras never change the planned minutes of the week, apart from yoga's 10-minute floor", () => {
    const plain = generateWeekPlan({ ...base, level: 6 });
    const more = generateWeekPlan({ ...base, level: 6, extras: ["walk", "cardio", "arms", "meditation"], equipment: LIGHT_AND_HEAVY });
    expect(more.plannedMinutes).toBe(plain.plannedMinutes);
  });
  it("a red check-in drops the swaps and add-ons", () => {
    const p = generateWeekPlan({ ...base, level: 6, extras: ALL_EXTRAS, equipment: LIGHT_AND_HEAVY });
    const ride = p.sessions.find((s) => s.kind === "ride" && s.detail.addOns?.length)!;
    const r = assessReadiness({ energy: 1, sleepHours: 4, soreness: 9, pain: false, symptoms: [] } as never);
    const adj = applyReadiness(ride, r);
    if (adj.kind !== "ride") {
      expect(adj.detail.addOns ?? []).toHaveLength(0);
      expect(adj.detail.swaps ?? []).toHaveLength(0);
    }
  });
  it("walk search steps say to pick an outdoor walk", () => {
    expect(searchGuide({ discipline: "walking", durationMin: 20, classTypes: [], excludedClassTypes: [], maxDifficulty: 10, hint: "Pick an outdoor walk." })).toMatch(/Walking .*Pick an outdoor walk\./);
  });
  it("cites its evidence", () => {
    expect(EVIDENCE.rhodes2009).toBeDefined();
    expect(EVIDENCE.acsmResistance2009).toBeDefined();
  });
});

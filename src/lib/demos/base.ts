/** Shared starting points for the move drawings (see src/lib/move-demo.ts for the angle convention). */
import type { Pose } from "../move-demo";

/** Standing tall, side view, facing right, arms by the sides. Feet at x = 80. */
export const STAND: Pose = { trunk: 0, arm: [180, 180], leg: [180, 180, 95], at: { j: "ankle", x: 80, y: 108 } };

/** Standing, front view, arms by the sides. */
export const STAND_FRONT: Pose = { trunk: 0, arm: [175, 180], leg: [178, 180, 120], at: { j: "ankle", x: 86, y: 108 } };

/** Lying on the back, knees bent, feet flat, head to the left, arms along the floor. */
export const LYING_KNEES_BENT: Pose = { trunk: 270, head: 270, arm: [90, 90], leg: [45, 150, 95], at: { j: "ankle", x: 110, y: 108 } };

/** On hands and knees, head to the right. */
export const ALL_FOURS: Pose = { trunk: 90, head: 95, arm: [180, 180], leg: [180, 270, 270], at: { j: "knee", x: 58, y: 107 } };

export const with_ = (p: Pose, o: Partial<Pose>): Pose => ({ ...p, ...o });

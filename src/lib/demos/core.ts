import type { MoveDemo, Pose } from "../move-demo";

/** Lying on the back, head to the left, arms along the floor, legs in 'tabletop': knees over hips, shins level. */
const TABLETOP: Pose = { trunk: 270, head: 270, arm: [90, 90], leg: [0, 90, 50], leg2: [0, 90, 50], at: { j: "hip", x: 70, y: 105 } };
/** One leg lowered with the knee still bent at a right angle, heel touching the floor. */
const HEEL_DOWN: Pose["leg"] = [50.5, 140.5, 50];

/** Dead bug start: on the back, arms reaching straight up, knees bent over the hips. */
const BUG: Pose = { ...TABLETOP, arm: [360, 360], arm2: [360, 360] };
const ARM_BACK: Pose["arm"] = [282, 280];
const LEG_OUT: Pose["leg"] = [80, 82, 75];

/** On hands and knees, head to the right: hands under shoulders, knees under hips, back flat. */
const FOURS: Pose = { trunk: 78, head: 100, arm: [180, 180], arm2: [180, 180], leg: [180, 270, 270], leg2: [180, 270, 270], at: { j: "hip", x: 58, y: 80 } };
const ARM_FORWARD: Pose["arm"] = [82, 82];
const LEG_BACK: Pose["leg"] = [266, 268, 175];

/** Forearm planks: elbow under the shoulder, forearm flat on the floor. */
const ELBOW = { j: "elbow" as const, x: 100, y: 108.5 };
const KNEE_PLANK: Pose = { trunk: 73.3, head: 76, arm: [180, 90], leg: [253.3, 270, 270], at: ELBOW };

export const CORE: Record<string, MoveDemo> = {
  /** One heel lowers to tap the floor, back up, then the other. */
  heel_taps: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 1.4,
    pause: 0.4,
    frames: [{ ...TABLETOP, leg: HEEL_DOWN }, TABLETOP, { ...TABLETOP, leg2: HEEL_DOWN }, TABLETOP],
  },
  /** Opposite arm and leg reach away from each other while the back stays down. */
  dead_bug: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 1.6,
    pause: 0.5,
    frames: [{ ...BUG, arm: ARM_BACK, leg2: LEG_OUT }, BUG, { ...BUG, arm2: ARM_BACK, leg: LEG_OUT }, BUG],
  },
  /** One arm reaches forward and the opposite leg reaches back, level with the back; then switch. */
  bird_dog: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 1.4,
    pause: 0.8,
    frames: [{ ...FOURS, arm: ARM_FORWARD, leg2: LEG_BACK }, FOURS, { ...FOURS, arm2: ARM_FORWARD, leg: LEG_BACK }, FOURS],
  },
  /** From resting on the forearms, the hips lift into a straight line from head to knees, and hold. */
  knee_forearm_plank: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 1.2,
    pause: 1.6,
    frames: [{ trunk: 64.8, head: 80, arm: [180, 90], leg: [263.6, 270, 270], at: ELBOW }, KNEE_PLANK],
  },
  /** From the knees, the knees lift so the body is straight from head to heels, and hold. */
  forearm_plank: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 1.2,
    pause: 1.6,
    frames: [
      { ...KNEE_PLANK, leg: [253.3, 287, 193] },
      { trunk: 83.5, head: 86, arm: [180, 90], leg: [263.5, 263.5, 173.5], at: ELBOW },
    ],
  },
  /**
   * Seen from the front: lying on one side, propped on the forearm with the
   * elbow under the shoulder, knees down and feet behind, top hand on the hip.
   * The hips start on the floor and lift until the body is straight from head
   * to knees, then hold.
   */
  knee_side_plank: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 1.4,
    pause: 1.8,
    frames: [
      { trunk: 57, head: 62, arm: [180, 90], arm2: [235, 268], leg: [270, 270, 270], at: ELBOW },
      { trunk: 72.4, head: 76, arm: [180, 90], arm2: [240, 272], leg: [252.4, 270, 270], at: ELBOW },
    ],
  },
};

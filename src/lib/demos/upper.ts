import type { MoveDemo, Pose } from "../move-demo";
import { STAND_FRONT } from "./base";

/** Lying face down, side view, head to the right, forehead resting down. */
const PRONE: Pose = { trunk: 90, head: 86, arm: [88, 88], leg: [267, 270, 262], at: { j: "hip", x: 50, y: 106 } };

/** Lying face down seen from above (front view turned flat), head to the right. */
const PRONE_TOP: Pose = { trunk: 90, arm: [262, 266], arm2: [278, 274], leg: [265, 268, 270], leg2: [275, 272, 270], at: { j: "hip", x: 60, y: 60 } };

/** Facing left (angles mirrored): bent over a chair, back flat, left hand on the seat, right foot stepped back. */
const ROW: Pose = { trunk: 285, head: 288, arm: [180, 180], arm2: [217, 214], leg: [155, 152, 262], leg2: [214, 191, 268], at: { j: "hip", x: 100, y: 60 } };

export const UPPER: Record<string, MoveDemo> = {
  /** Leaning on a wall, body straight from head to heels; the whole body tips toward the wall as the elbows bend. */
  wall_pushup: {
    view: "side",
    props: [{ k: "wall", x: 124 }],
    tempo: 1.6,
    frames: [
      { trunk: 16, arm: [97, 94], leg: [196, 196, 95], at: { j: "ankle", x: 60, y: 108 } },
      { trunk: 27, arm: [134, 23], leg: [207, 207, 95], at: { j: "ankle", x: 60, y: 108 } },
    ],
  },
  /** Hands on the edge of a counter or table, body a straight slant; chest lowers toward the edge. */
  incline_pushup: {
    view: "side",
    props: [{ k: "counter", x: 118, y: 66 }],
    tempo: 1.8,
    frames: [
      { trunk: 38, head: 46, arm: [134, 129], leg: [218, 218, 100], at: { j: "ankle", x: 40, y: 108 } },
      { trunk: 51, head: 59, arm: [186, 59], leg: [231, 231, 100], at: { j: "ankle", x: 40, y: 108 } },
    ],
  },
  /** On the knees, straight line from head to knees, hands under the chest. */
  knee_pushup: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 1.6,
    frames: [
      { trunk: 57, arm: [194, 158], leg: [237, 270, 270], at: { j: "knee", x: 50, y: 107 } },
      { trunk: 76, arm: [258, 133], leg: [256, 270, 270], at: { j: "knee", x: 50, y: 107 } },
    ],
  },
  /** On hands and toes, body straight like a board; the whole body lowers as one piece. */
  full_pushup: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 1.6,
    frames: [
      { trunk: 73, arm: [195, 158], leg: [253, 253, 163], at: { j: "toe", x: 25, y: 108 } },
      { trunk: 85, arm: [249, 125], leg: [265, 265, 175], at: { j: "toe", x: 25, y: 108 } },
    ],
  },

  /**
   * Seen from above, face down, arms bent in a 'W'. As the arms lift a little,
   * the shoulder blades squeeze back and down, so the elbows draw toward the hips.
   */
  prone_w_raise: {
    view: "front",
    noFloor: true,
    tempo: 1.2,
    pause: 1.2,
    frames: [
      { ...PRONE_TOP, arm: [214, 132], arm2: [326, 48] },
      { ...PRONE_TOP, arm: [226, 142], arm2: [314, 38] },
    ],
  },
  /** Face down, straight arms overhead in a 'Y' lift a little off the floor. Head stays down. */
  prone_y_raise: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 1.2,
    pause: 1.2,
    frames: [
      { ...PRONE, arm: [88, 88] },
      { ...PRONE, arm: [77, 77] },
    ],
  },
  /** Seen from above, face down: hovering arms sweep from the hips, out to the sides and up overhead, and back. */
  reverse_snow_angel: {
    view: "front",
    noFloor: true,
    tempo: 3,
    pause: 0.4,
    frames: [
      { ...PRONE_TOP, arm: [255, 260], arm2: [285, 280] },
      { ...PRONE_TOP, arm: [102, 98], arm2: [438, 442] },
    ],
  },
  /** Back against a wall: arms slide from a goalpost shape up overhead and back down. */
  wall_slide: {
    view: "front",
    tempo: 2,
    frames: [
      { ...STAND_FRONT, arm: [92, 2] },
      { ...STAND_FRONT, arm: [38, 18] },
    ],
  },
  /** One hand on a chair seat, back flat and tilted forward; the other hand pulls a dumbbell up toward the hip. */
  one_arm_row: {
    view: "side",
    props: [{ k: "chair", x: 56 }],
    hold: "dumbbell",
    tempo: 1.4,
    frames: [
      { ...ROW, arm: [180, 180] },
      { ...ROW, arm: [78, 184] },
    ],
  },
  /** Seen from the front: light dumbbells lift out to the sides, to shoulder height only. */
  lateral_raise: {
    view: "front",
    hold: "dumbbells",
    tempo: 1.6,
    frames: [
      { ...STAND_FRONT, arm: [166, 174] },
      { ...STAND_FRONT, arm: [92, 100] },
    ],
  },
};

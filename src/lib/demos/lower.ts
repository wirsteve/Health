import type { MoveDemo, Pose } from "../move-demo";
import { LYING_KNEES_BENT, STAND, with_ } from "./base";

// Squats: feet at x = 86, a chair behind as a depth guide and safety net.
const SQUAT_FEET = { j: "ankle", x: 86, y: 108 } as const;
const SQUAT_TOP: Pose = with_(STAND, { arm: [90, 90], at: SQUAT_FEET });
/** Hips back, just above the seat, heels down, chest up, arms reaching forward. */
const SQUAT_BOTTOM: Pose = { trunk: 35, head: 20, arm: [75, 80], leg: [100, 208, 95], at: SQUAT_FEET };

// Split squat and reverse lunge: front foot at x = 98, back foot on its ball
// at x ≈ 50. The chair back you hold is drawn as a post just past the front
// toes, so the supporting hand shows clearly instead of hiding behind the body.
const FRONT_FOOT = { j: "ankle", x: 98, y: 108 } as const;
const HOLD_CHAIR = { k: "post", x: 113, y: 46 } as const;
const SPLIT_TOP: Pose = { trunk: 10, arm: [126.6, 111.2], arm2: [180, 175], leg: [138.9, 170.6, 95], leg2: [202.5, 232.7, 150], at: FRONT_FOOT };
const SPLIT_BOTTOM: Pose = { trunk: 10, arm: [124.3, 76], arm2: [185, 170], leg: [110, 185, 95], leg2: [196.4, 255.4, 125], at: FRONT_FOOT };

// Glute bridges: feet planted at x = 110, as in glute_bridge below.
const BRIDGE_TOP: Pose = { trunk: 242, head: 270, arm: [90, 90], leg: [75, 160, 95], at: { j: "ankle", x: 110, y: 108 } };

// Calf raises: the ball of the foot stays put while the heel lifts; fingertips on a wall in front.
const BALL_OF_FOOT = { j: "toe", x: 89, y: 108.8 } as const;
const CALF_DOWN: Pose = { trunk: 0, arm: [158.4, 87.7], leg: [180, 180, 95], at: BALL_OF_FOOT };
const CALF_UP: Pose = { trunk: 0, arm: [166.5, 105.8], leg: [180, 180, 140], at: BALL_OF_FOOT };
const CALF_WALL = { k: "wall", x: 107 } as const;
/** The other foot lifted behind by bending that knee. */
const LIFTED_FOOT: [number, number, number] = [182, 245, 165];

// Hip hinge: soft knees, hips back, flat back. Feet at x = 80.
const HINGE_FEET = { j: "ankle", x: 80, y: 108 } as const;

// Walking in place for the farmer carry: the hip is pinned and bobs slightly;
// the support foot is on the floor in every position.
const STEP = { contact: [158, 172, 80], back: [202, 218, 140], support: [180, 183, 95], swing: [155, 238, 165] } as const;
const walk = (near: readonly number[], far: readonly number[], y: number): Pose => ({
  trunk: 0,
  arm: [172, 174],
  leg: [...near] as [number, number, number],
  leg2: [...far] as [number, number, number],
  at: { j: "hip", x: 80, y },
});

export const LOWER: Record<string, MoveDemo> = {
  chair_sit_to_stand: {
    view: "side",
    props: [{ k: "chair", x: 66 }],
    frames: [
      { trunk: 22, arm: [95, 95], leg: [92, 180, 95], at: { j: "ankle", x: 86, y: 108 } },
      with_(STAND, { arm: [95, 95], at: { j: "ankle", x: 86, y: 108 } }),
    ],
  },
  bodyweight_squat: {
    view: "side",
    props: [{ k: "chair", x: 76 }],
    frames: [SQUAT_TOP, SQUAT_BOTTOM],
  },
  slow_tempo_squat: {
    view: "side",
    props: [{ k: "chair", x: 76 }],
    frames: [SQUAT_TOP, SQUAT_BOTTOM],
    // About 4 seconds down with the 1-second pause at the bottom; the engine
    // uses one speed both ways, so the drawing rises slowly too.
    tempo: 2.6,
    pause: 1,
  },
  split_squat: {
    view: "side",
    props: [HOLD_CHAIR],
    frames: [SPLIT_TOP, SPLIT_BOTTOM],
  },
  supported_reverse_lunge: {
    view: "side",
    props: [HOLD_CHAIR],
    frames: [
      { trunk: 0, arm: [182.7, 110.7], arm2: [180, 175], leg: [180, 180, 95], at: FRONT_FOOT },
      SPLIT_TOP,
      SPLIT_BOTTOM,
    ],
  },
  wall_sit: {
    view: "side",
    props: [{ k: "wall", x: 60 }],
    frames: [
      { trunk: 0, arm: [175, 180], leg: [158.9, 158.9, 95], at: { j: "ankle", x: 86, y: 108 } },
      { trunk: 0, arm: [175, 180], leg: [133, 180, 95], at: { j: "ankle", x: 86, y: 108 } },
    ],
    tempo: 2,
    pause: 2,
  },
  goblet_squat: {
    view: "side",
    props: [{ k: "chair", x: 76 }],
    hold: "dumbbell",
    // Elbows down, the dumbbell held against the chest the whole way.
    frames: [with_(SQUAT_TOP, { arm: [175, 35] }), { trunk: 25, head: 15, arm: [200, 60], leg: [100, 212, 95], at: SQUAT_FEET }],
  },
  dumbbell_rdl: {
    view: "side",
    hold: "dumbbells",
    // Knees stay softly bent; the dumbbells slide down the front of the thighs to about knee height.
    frames: [
      { trunk: 0, arm: [168.7, 168.7], leg: [178, 182, 95], at: HINGE_FEET },
      { trunk: 65, head: 75, arm: [200.4, 200.4], leg: [150, 188, 95], at: HINGE_FEET },
    ],
    tempo: 1.6,
  },
  kettlebell_deadlift: {
    view: "side",
    hold: "kettlebell",
    // The bell sits on the floor between the feet; hips back, flat back, arms long.
    frames: [
      { trunk: 72, head: 82, arm: [186, 186], leg: [111.4, 185.3, 95], at: HINGE_FEET },
      { trunk: 0, arm: [172, 172], leg: [180, 180, 95], at: HINGE_FEET },
    ],
    tempo: 1.4,
  },
  kettlebell_swing: {
    view: "side",
    hold: "kettlebell",
    // Back between the legs with a flat back, then the hips snap and the bell
    // floats to chest height on straight arms. Never higher than the chest.
    frames: [
      { trunk: 62, head: 72, arm: [219, 219], leg: [148, 192, 95], at: HINGE_FEET },
      { trunk: 0, arm: [100, 100], leg: [180, 180, 95], at: HINGE_FEET },
    ],
    tempo: 0.5,
    pause: 0.1,
  },
  farmer_carry: {
    view: "side",
    hold: "dumbbells",
    frames: [
      walk(STEP.contact, STEP.back, 56.4),
      walk(STEP.support, STEP.swing, 55),
      walk(STEP.back, STEP.contact, 56.4),
      walk(STEP.swing, STEP.support, 55),
    ],
    tempo: 0.45,
    pause: 0,
  },
  hip_hinge_drill: {
    view: "side",
    props: [{ k: "wall", x: 64 }],
    frames: [
      { trunk: 0, arm: [200.6, 141], leg: [176, 184, 95], at: HINGE_FEET },
      { trunk: 62, head: 70, arm: [262.6, 203], leg: [152, 186, 95], at: HINGE_FEET },
    ],
    tempo: 1.6,
  },
  bodyweight_good_morning: {
    view: "side",
    frames: [
      { trunk: 0, arm: [160, 25], leg: [176, 184, 95], at: HINGE_FEET },
      { trunk: 68, head: 76, arm: [228, 93], leg: [150, 186, 95], at: HINGE_FEET },
    ],
    tempo: 1.6,
  },
  standing_calf_raise: {
    view: "side",
    props: [CALF_WALL],
    frames: [CALF_DOWN, CALF_UP],
    tempo: 1.6,
  },
  single_leg_calf_raise: {
    view: "side",
    props: [CALF_WALL],
    frames: [with_(CALF_DOWN, { leg2: LIFTED_FOOT }), with_(CALF_UP, { leg2: LIFTED_FOOT })],
    tempo: 1.6,
  },
  glute_bridge: {
    view: "side",
    props: [{ k: "mat" }],
    frames: [LYING_KNEES_BENT, BRIDGE_TOP],
  },
  single_leg_glute_bridge: {
    view: "side",
    props: [{ k: "mat" }],
    // The far leg is lifted straight, in line with the working thigh.
    frames: [with_(LYING_KNEES_BENT, { leg2: [45, 45, 320] }), with_(BRIDGE_TOP, { leg2: [75, 75, 350] })],
  },
  weighted_glute_bridge: {
    view: "side",
    props: [{ k: "mat" }],
    hold: "dumbbell",
    // Both hands hold the dumbbell on the crease of the hips.
    frames: [with_(LYING_KNEES_BENT, { arm: [76.6, 76.6] }), with_(BRIDGE_TOP, { arm: [51.7, 51.7] })],
  },
};

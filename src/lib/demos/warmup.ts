import type { MoveDemo, Pose } from "../move-demo";
import { ALL_FOURS, STAND, STAND_FRONT, with_ } from "./base";

/** Seated on the bike, hands resting on the handlebars; only the legs move, a quarter pedal turn per frame. */
const BIKE: Pose = { trunk: 22, head: 30, arm: [150, 127], leg: [106, 230, 98], at: { j: "hip", x: 61, y: 57 } };

/** Marching: hip held still, legs and arms take turns. */
const MARCH_STAND: Pose = with_(STAND, { arm: [180, 175], at: { j: "hip", x: 80, y: 55 } });

/** Hip circles: feet a bit wider than hips, knees soft, hands on hips; the hips trace a slow circle. */
const HIPS_FRONT = { ...STAND_FRONT, at: { j: "ankle" as const, x: 93, y: 108 } };

/** Hands and knees with straight arms: hands under shoulders, knees under hips, hands on the floor. */
const FOURS: Pose = with_(ALL_FOURS, { trunk: 78, head: 90, at: { j: "knee", x: 58, y: 107 } });

/** Half kneeling: near knee down under the hip, far foot flat in front, both knees about 90 degrees, hands on hips. */
const HALF_KNEEL: Pose = { trunk: 0, arm: [203, 138], leg: [180, 270, 270], leg2: [94, 180, 95], at: { j: "knee", x: 60, y: 107 } };

/** Sitting near the front of a chair, near leg straight out with the heel down and toes up, far foot flat. */
const SEATED_HAM: Pose = { trunk: 0, arm: [167, 164], leg: [115, 124, 35], leg2: [92, 180, 95], at: { j: "hip", x: 59, y: 81 } };

/** Standing tall on the far leg, far hand holding a post for balance. */
const QUAD_STAND: Pose = { trunk: 0, arm: [180, 175], arm2: [169, 105], leg: [180, 180, 95], leg2: [180, 180, 95], at: { j: "hip", x: 70, y: 55 } };

/** Wall calf stretch: near (back) leg straight, heel down, pinned; far (front) foot planted ahead. */
const CALF_BACK = { j: "ankle" as const, x: 46, y: 108 };

export const WARMUP: Record<string, MoveDemo> = {
  bike_easy_spin: {
    view: "side",
    props: [{ k: "bike", x: 60 }],
    tempo: 0.35,
    pause: 0.02,
    frames: [
      { ...BIKE, leg: [106, 230, 98], leg2: [138, 207, 112] },
      { ...BIKE, leg: [111, 200, 100], leg2: [138, 238, 104] },
      { ...BIKE, leg: [138, 207, 112], leg2: [106, 230, 98] },
      { ...BIKE, leg: [138, 238, 104], leg2: [111, 200, 100] },
    ],
  },
  marching_in_place: {
    view: "side",
    tempo: 0.6,
    pause: 0.15,
    frames: [
      with_(MARCH_STAND, { arm: [205, 190], arm2: [150, 100], leg: [110, 180, 115], leg2: STAND.leg }),
      MARCH_STAND,
      with_(MARCH_STAND, { arm: [150, 100], arm2: [205, 190], leg: STAND.leg, leg2: [110, 180, 115] }),
      MARCH_STAND,
    ],
  },
  arm_circles: {
    view: "front",
    tempo: 0.45,
    pause: 0.02,
    frames: [
      with_(STAND_FRONT, { arm: [80, 80] }),
      with_(STAND_FRONT, { arm: [90, 90] }),
      with_(STAND_FRONT, { arm: [100, 100] }),
      with_(STAND_FRONT, { arm: [90, 90] }),
    ],
  },
  hip_circles: {
    view: "front",
    tempo: 0.7,
    pause: 0.02,
    frames: [
      { ...HIPS_FRONT, trunk: -10, arm: [142, 199], arm2: [204, 128], leg: [178, 180, 120], leg2: [201, 187, 240] },
      { ...HIPS_FRONT, trunk: 0, arm: [148, 216], arm2: [212, 144], leg: [160, 185, 120], leg2: [200, 175, 240] },
      { ...HIPS_FRONT, trunk: 10, arm: [156, 232], arm2: [218, 161], leg: [159, 173, 120], leg2: [182, 180, 240] },
      { ...HIPS_FRONT, trunk: 0, arm: [148, 216], arm2: [212, 144], leg: [171, 174, 120], leg2: [189, 186, 240] },
    ],
  },
  leg_swings: {
    view: "side",
    props: [{ k: "post", x: 86, y: 30 }],
    tempo: 0.9,
    pause: 0.1,
    frames: [
      { trunk: 0, arm: [180, 175], arm2: [177, 118], leg: [140, 155, 70], leg2: [180, 180, 95], at: { j: "hip", x: 70, y: 55 } },
      { trunk: 0, arm: [180, 175], arm2: [177, 118], leg: [210, 228, 150], leg2: [180, 180, 95], at: { j: "hip", x: 70, y: 55 } },
    ],
  },
  cat_cow: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 2,
    pause: 0.6,
    frames: [
      // Cat: breathe out, round up, chin tucked toward the chest.
      with_(FOURS, { trunk: 77, spine: 7, head: 165 }),
      // Cow: breathe in, belly drops, chest and gaze lift gently.
      with_(FOURS, { trunk: 80, spine: -6, head: 55 }),
    ],
  },
  childs_pose: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 2.2,
    pause: 1.2,
    frames: [
      with_(FOURS, { at: { j: "knee", x: 70, y: 107 } }),
      { trunk: 100, head: 115, arm: [106, 100], leg: [120, 270, 270], at: { j: "knee", x: 70, y: 107 } },
    ],
  },
  half_kneeling_hip_flexor_stretch: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 2,
    pause: 1.2,
    frames: [HALF_KNEEL, with_(HALF_KNEEL, { leg: [200, 270, 270], leg2: [94, 201, 95] })],
  },
  hamstring_stretch: {
    view: "side",
    props: [{ k: "chair", x: 66 }],
    tempo: 2,
    pause: 1.2,
    frames: [SEATED_HAM, with_(SEATED_HAM, { trunk: 45, arm: [173, 171] })],
  },
  standing_quad_stretch: {
    view: "side",
    props: [{ k: "post", x: 90, y: 30 }],
    tempo: 1.8,
    pause: 1.2,
    frames: [QUAD_STAND, with_(QUAD_STAND, { arm: [202, 203], leg: [180, 335, 325] })],
  },
  wall_calf_stretch: {
    view: "side",
    props: [{ k: "wall", x: 102 }],
    tempo: 2,
    pause: 1.2,
    frames: [
      { trunk: 6, arm: [103, 100], leg: [198, 198, 95], leg2: [160, 162, 95], at: CALF_BACK },
      { trunk: 18, arm: [143, 48], leg: [204, 204, 95], leg2: [147, 185, 95], at: CALF_BACK },
    ],
  },
};

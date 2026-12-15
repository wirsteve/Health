import type { MoveDemo, Pose } from "../move-demo";
import { with_ } from "./base";

/** Sitting tall near the front of a chair (seat front at x = 66), both feet flat. */
const SIT_TALL: Pose = { trunk: 0, arm: [162, 135], leg: [95, 180, 95], at: { j: "hip", x: 56, y: 80 } };

/** Lying on the back, head to the left, hips at x = 80, one ankle crossed over the other knee. */
const LYING_CROSSED: Pose = { trunk: 270, head: 270, arm: [90, 90], leg: [45, 150, 95], leg2: [94, 338, 50], at: { j: "hip", x: 80, y: 105 } };

/** On hands and knees, head to the right, hips over the knees and hands under the shoulders. */
const ALL_FOURS: Pose = { trunk: 78, head: 95, arm: [180, 180], leg: [180, 270, 270], at: { j: "knee", x: 58, y: 107 } };

/** Thread the needle, halfway down: the far arm slides under the chest as the shoulder lowers. */
const LOWERING: Pose = { ...ALL_FOURS, trunk: 97, head: 125, arm: [119, 217], arm2: [228, 265] };

/** The bike for the post-ride stretches; its handlebars end at (64, 52). */
const BIKE = { k: "bike", x: 20 } as const;

/** Standing tall facing the bike (screen left), hands resting on the handlebars. */
const FACING_BIKE: Pose = { trunk: 360, arm: [190, 224], leg: [180, 180, 265], at: { j: "hand", x: 63, y: 52 } };

export const STRETCH: Record<string, MoveDemo> = {
  seated_figure_four_stretch: {
    view: "side",
    props: [{ k: "chair", x: 66 }],
    tempo: 1.6,
    frames: [
      SIT_TALL,
      with_(SIT_TALL, { arm: [156, 106], leg: [35, 141, 55], leg2: [95, 180, 95] }),
      with_(SIT_TALL, { trunk: 10, arm: [172, 113], leg: [35, 141, 55], leg2: [95, 180, 95] }),
    ],
  },
  lying_figure_four_stretch: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 1.6,
    frames: [LYING_CROSSED, with_(LYING_CROSSED, { arm: [81, 18], leg: [-30, 60, -30], leg2: [22, 270, 0] })],
  },
  doorway_chest_stretch: {
    view: "side",
    props: [{ k: "post", x: 80, y: -6 }],
    tempo: 1.6,
    frames: [
      { trunk: 0, arm: [230, 0], leg: [180, 180, 95], at: { j: "hand", x: 80, y: 16 } },
      { trunk: 12, arm: [255, 0], leg: [140, 181, 95], leg2: [169, 219, 100], at: { j: "hand", x: 80, y: 16 } },
    ],
  },
  thread_the_needle: {
    view: "side",
    props: [{ k: "mat" }],
    tempo: 0.9,
    pause: 0.35,
    frames: [ALL_FOURS, LOWERING, with_(ALL_FOURS, { trunk: 114, head: 155, arm: [86, 187], arm2: [215, 270] }), LOWERING],
  },
  neck_upper_trap_stretch: {
    view: "front",
    props: [{ k: "counter", x: 63, y: 65 }],
    tempo: 2,
    pause: 1.2,
    frames: [
      { trunk: 0, arm: [178, 178], arm2: [188, 185], leg: [140, 180, 120], at: { j: "hip", x: 80, y: 61.5 } },
      { trunk: 0, head: 40, arm: [178, 178], arm2: [188, 185], leg: [140, 180, 120], at: { j: "hip", x: 80, y: 61.5 } },
    ],
  },
  // Seen from above (no floor): lying on the side, knees bent forward, the top arm opens from front to back.
  open_book: {
    view: "side",
    noFloor: true,
    tempo: 2.4,
    pause: 1,
    frames: [
      { trunk: 270, arm: [360, 360], arm2: [360, 360], leg: [0, 90, 30], at: { j: "hip", x: 90, y: 70 } },
      { trunk: 270, arm: [180, 180], arm2: [360, 360], leg: [0, 90, 30], at: { j: "hip", x: 90, y: 70 } },
    ],
  },
  // Calves on the chair seat; the hand on the belly rises and falls slowly.
  diaphragmatic_breathing: {
    view: "side",
    props: [{ k: "chair", x: 60 }],
    tempo: 4,
    pause: 0.6,
    frames: [
      { trunk: 90, arm: [262, 310], arm2: [262, 55], leg: [0, 268, 0], at: { j: "hip", x: 66, y: 106 } },
      { trunk: 89, arm: [262, 322], arm2: [262, 55], leg: [0, 268, 0], at: { j: "hip", x: 66, y: 106 } },
    ],
  },
  // Standing beside the bike: the far hand holds the handlebar, the near hand holds the near ankle.
  bike_supported_quad_stretch: {
    view: "side",
    props: [{ k: "bike", x: 40 }],
    tempo: 1.6,
    frames: [
      { trunk: 0, arm: [180, 180], arm2: [191, 137], leg: [180, 180, 95], at: { j: "ankle2", x: 72, y: 108 } },
      { trunk: 0, arm: [197, 197], arm2: [191, 137], leg: [185, 340, 290], leg2: [180, 180, 95], at: { j: "ankle2", x: 72, y: 108 } },
    ],
  },
  bike_handlebar_hinge_stretch: {
    view: "side",
    props: [BIKE],
    tempo: 2,
    frames: [FACING_BIKE, { trunk: 270, head: 262, arm: [276, 276], leg: [190, 172, 265], at: { j: "hand", x: 63, y: 52 } }],
  },
  bike_supported_calf_stretch: {
    view: "side",
    props: [BIKE],
    tempo: 1.6,
    frames: [FACING_BIKE, { trunk: 335, arm: [209, 249], leg: [155, 155, 265], leg2: [215, 187, 265], at: { j: "hand", x: 63, y: 52 } }],
  },
};

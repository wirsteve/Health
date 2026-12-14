/**
 * Built-in routines: warm-ups, cool-downs, strength (levels 1-6, "A" lower-body
 * emphasis and "B" upper-body/core emphasis), mobility, and short "busy day" sessions.
 *
 * Every exerciseKey must exist in EXERCISES (checked by tests). Strength progresses
 * slowly: level 1 is 1-2 sets of 6-10 reps with long rests; level 6 reaches 3 sets.
 */
import type { RoutineBlock, RoutineDef } from "../types";
import { withDumbbells, type HomeEquipment } from "./equipment";

/** Tips shared by every strength routine. Plain language, no jargon. */
const STRENGTH_TIPS: string[] = [
  "Stop each set when you could still do 2-3 more good reps. Coaches call this 'reps in reserve'. You should finish feeling like you worked, not wiped out.",
  "Breathe out during the hard part of each move and never hold your breath.",
  "Rest the full time between sets. At this stage, resting is part of the workout, not slacking.",
  "Good form beats more reps. If your form slips, end the set there.",
  "Muscle 'burn' and mild soreness a day or two later are normal. Sharp or joint pain is not: stop and use the easier version.",
];

const b = (
  exerciseKey: string,
  sets: number,
  dose: { reps?: number; seconds?: number; perSide?: boolean },
  restSec: number,
): RoutineBlock => ({ exerciseKey, sets, restSec, ...dose });

export const ROUTINES: RoutineDef[] = [
  // -------------------------------------------------------------------------
  // Warm-ups
  // -------------------------------------------------------------------------
  {
    key: "warmup_general_5",
    title: "General 5-minute warm-up",
    kind: "warmup",
    minutes: 5,
    level: 1,
    blocks: [
      b("marching_in_place", 1, { seconds: 60 }, 10),
      b("arm_circles", 1, { seconds: 30 }, 10),
      b("hip_circles", 1, { seconds: 30 }, 10),
      b("leg_swings", 1, { reps: 10, perSide: true }, 10),
      b("cat_cow", 1, { reps: 6 }, 0),
    ],
    notes: [
      "A warm-up gently raises your body temperature and heart rate so your muscles and joints are ready to work.",
      "Everything here should feel easy, about 2-3 out of 10 effort.",
      "Use this before any strength routine.",
    ],
  },
  {
    key: "warmup_pre_ride_3",
    title: "Pre-ride 3-minute loosen-up",
    kind: "warmup",
    minutes: 3,
    level: 1,
    blocks: [
      b("leg_swings", 1, { reps: 6, perSide: true }, 10),
      b("hip_circles", 1, { seconds: 20 }, 10),
      b("bike_easy_spin", 1, { seconds: 90 }, 0),
    ],
    notes: [
      "Use this when your Peloton class has its own warm-up built in. It just takes the stiffness out of sitting.",
      "If the class starts hard with no warm-up, spin easily for at least 5 minutes before joining in.",
      "Keep the first minutes of the ride easy even if the instructor is pushing; you can always build later.",
    ],
  },

  // -------------------------------------------------------------------------
  // Cool-downs
  // -------------------------------------------------------------------------
  {
    key: "cooldown_post_ride_5",
    title: "Post-ride 5-minute stretch",
    kind: "cooldown",
    minutes: 5,
    level: 1,
    blocks: [
      b("bike_supported_quad_stretch", 1, { seconds: 30, perSide: true }, 10),
      b("bike_handlebar_hinge_stretch", 1, { seconds: 30 }, 10),
      b("bike_supported_calf_stretch", 1, { seconds: 30, perSide: true }, 10),
      b("seated_figure_four_stretch", 1, { seconds: 30, perSide: true }, 0),
    ],
    notes: [
      "Do this straight after the class cool-down while your muscles are warm.",
      "Unclip or change out of cycling shoes first; cleats can slip on hard floors.",
      "Hold each stretch at a gentle pull, about 3-4 out of 10. No bouncing.",
    ],
  },
  {
    key: "cooldown_general",
    title: "General cool-down",
    kind: "cooldown",
    minutes: 6,
    level: 1,
    blocks: [
      b("hamstring_stretch", 1, { seconds: 30, perSide: true }, 10),
      b("seated_figure_four_stretch", 1, { seconds: 30, perSide: true }, 10),
      b("doorway_chest_stretch", 1, { seconds: 30 }, 10),
      b("childs_pose", 1, { seconds: 30 }, 10),
      b("diaphragmatic_breathing", 1, { seconds: 60 }, 0),
    ],
    notes: [
      "A cool-down helps your breathing and heart rate settle and is a nice signal to your body that the work is done.",
      "Finish with slow belly breathing: breathe out longer than you breathe in.",
    ],
  },

  // -------------------------------------------------------------------------
  // Strength: levels 1-6. "A" = lower-body emphasis, "B" = upper body and core.
  // -------------------------------------------------------------------------
  {
    key: "strength_l1_a",
    title: "Strength level 1A: legs & hips",
    kind: "strength",
    minutes: 10,
    level: 1,
    blocks: [
      b("chair_sit_to_stand", 2, { reps: 8 }, 90),
      b("glute_bridge", 2, { reps: 8 }, 90),
      b("standing_calf_raise", 1, { reps: 10 }, 60),
      b("heel_taps", 1, { reps: 6, perSide: true }, 60),
    ],
    notes: [
      "Your very first strength session. It should feel almost too easy. That's on purpose: we're teaching your body the movements and avoiding heavy soreness.",
      "Do the general 5-minute warm-up first.",
      ...STRENGTH_TIPS,
    ],
  },
  {
    key: "strength_l1_b",
    title: "Strength level 1B: upper body & core",
    kind: "strength",
    minutes: 10,
    level: 1,
    blocks: [
      b("wall_pushup", 2, { reps: 8 }, 90),
      b("prone_w_raise", 2, { reps: 6 }, 90),
      b("heel_taps", 2, { reps: 5, perSide: true }, 60),
      b("bird_dog", 1, { reps: 4, perSide: true }, 60),
    ],
    notes: [
      "Push-ups against the wall are real training. Everyone starts somewhere.",
      "Do the general 5-minute warm-up first.",
      ...STRENGTH_TIPS,
    ],
  },
  {
    key: "strength_l2_a",
    title: "Strength level 2A: legs & hips",
    kind: "strength",
    minutes: 12,
    level: 2,
    blocks: [
      b("chair_sit_to_stand", 2, { reps: 10 }, 90),
      b("glute_bridge", 2, { reps: 10 }, 75),
      b("hip_hinge_drill", 2, { reps: 8 }, 75),
      b("standing_calf_raise", 2, { reps: 10 }, 60),
      b("heel_taps", 1, { reps: 8, perSide: true }, 60),
    ],
    notes: [
      "New this level: the hip hinge drill, which teaches you to bend from the hips with a flat back.",
      ...STRENGTH_TIPS,
    ],
  },
  {
    key: "strength_l2_b",
    title: "Strength level 2B: upper body & core",
    kind: "strength",
    minutes: 12,
    level: 2,
    blocks: [
      b("wall_pushup", 2, { reps: 10 }, 75),
      b("prone_w_raise", 2, { reps: 8 }, 75),
      b("wall_slide", 1, { reps: 8 }, 60),
      b("bird_dog", 2, { reps: 5, perSide: true }, 60),
      b("knee_forearm_plank", 2, { seconds: 15 }, 60),
    ],
    notes: [
      "New this level: a short plank on your knees. Keep breathing and keep it short.",
      ...STRENGTH_TIPS,
    ],
  },
  {
    key: "strength_l3_a",
    title: "Strength level 3A: legs & hips",
    kind: "strength",
    minutes: 15,
    level: 3,
    blocks: [
      b("bodyweight_squat", 2, { reps: 8 }, 90),
      b("glute_bridge", 2, { reps: 12 }, 75),
      b("hip_hinge_drill", 2, { reps: 10 }, 75),
      b("standing_calf_raise", 2, { reps: 12 }, 60),
      b("dead_bug", 2, { reps: 5, perSide: true }, 60),
      b("wall_sit", 1, { seconds: 15 }, 60),
    ],
    notes: [
      "New this level: squats without sitting all the way down (keep the chair behind you as a safety net), dead bugs, and a short wall sit.",
      "If squats feel shaky, go back to chair sit-to-stands for a week. That's normal.",
      ...STRENGTH_TIPS,
    ],
  },
  {
    key: "strength_l3_b",
    title: "Strength level 3B: upper body & core",
    kind: "strength",
    minutes: 15,
    level: 3,
    blocks: [
      b("incline_pushup", 2, { reps: 8 }, 90),
      b("prone_y_raise", 2, { reps: 8 }, 75),
      b("wall_slide", 2, { reps: 8 }, 60),
      b("bird_dog", 2, { reps: 6, perSide: true }, 60),
      b("knee_forearm_plank", 2, { seconds: 20 }, 60),
      b("knee_side_plank", 1, { seconds: 10, perSide: true }, 60),
    ],
    notes: [
      "New this level: push-ups on a counter or sturdy table, 'Y' raises, and side planks on your knees.",
      ...STRENGTH_TIPS,
    ],
  },
  {
    key: "strength_l4_a",
    title: "Strength level 4A: legs & hips",
    kind: "strength",
    minutes: 22,
    level: 4,
    blocks: [
      b("bodyweight_squat", 3, { reps: 10 }, 90),
      b("split_squat", 2, { reps: 6, perSide: true }, 90),
      b("glute_bridge", 3, { reps: 12 }, 75),
      b("bodyweight_good_morning", 2, { reps: 10 }, 75),
      b("standing_calf_raise", 2, { reps: 15 }, 60),
      b("dead_bug", 2, { reps: 6, perSide: true }, 60),
    ],
    notes: [
      "First time doing 3 sets. If the third set feels like too much, do 2 and add the third next week.",
      "New this level: split squats holding a chair, and good mornings (a hip bend without the wall).",
      ...STRENGTH_TIPS,
    ],
  },
  {
    key: "strength_l4_b",
    title: "Strength level 4B: upper body & core",
    kind: "strength",
    minutes: 20,
    level: 4,
    blocks: [
      b("incline_pushup", 3, { reps: 8 }, 90),
      b("prone_y_raise", 3, { reps: 8 }, 75),
      b("wall_slide", 2, { reps: 10 }, 60),
      b("bird_dog", 2, { reps: 8, perSide: true }, 60),
      b("forearm_plank", 2, { seconds: 15 }, 60),
      b("knee_side_plank", 2, { seconds: 15, perSide: true }, 60),
    ],
    notes: [
      "New this level: a short plank on your toes. If 15 seconds is too much, drop to your knees and finish there.",
      ...STRENGTH_TIPS,
    ],
  },
  {
    key: "strength_l5_a",
    title: "Strength level 5A: legs & hips",
    kind: "strength",
    minutes: 26,
    level: 5,
    blocks: [
      b("slow_tempo_squat", 3, { reps: 8 }, 90),
      b("split_squat", 3, { reps: 8, perSide: true }, 90),
      b("single_leg_glute_bridge", 2, { reps: 6, perSide: true }, 75),
      b("bodyweight_good_morning", 3, { reps: 10 }, 75),
      b("single_leg_calf_raise", 2, { reps: 8, perSide: true }, 60),
      b("dead_bug", 2, { reps: 6, perSide: true }, 60),
      b("wall_sit", 1, { seconds: 25 }, 60),
    ],
    notes: [
      "New this level: slow 4-second squats, one-leg bridges and one-leg calf raises.",
      "Slow lowering makes the same exercise harder without any equipment. Keep breathing through the slow part.",
      ...STRENGTH_TIPS,
    ],
  },
  {
    key: "strength_l5_b",
    title: "Strength level 5B: upper body & core",
    kind: "strength",
    minutes: 26,
    level: 5,
    blocks: [
      b("knee_pushup", 3, { reps: 6 }, 90),
      b("reverse_snow_angel", 3, { reps: 6 }, 75),
      b("prone_y_raise", 2, { reps: 10 }, 60),
      b("bird_dog", 3, { reps: 8, perSide: true }, 60),
      b("forearm_plank", 3, { seconds: 20 }, 60),
      b("knee_side_plank", 2, { seconds: 20, perSide: true }, 60),
      b("dead_bug", 2, { reps: 6, perSide: true }, 60),
    ],
    notes: [
      "New this level: push-ups from your knees on the floor and reverse snow angels.",
      "If knee push-ups are a struggle, do as many as you can with good form, then finish the set on the counter.",
      ...STRENGTH_TIPS,
    ],
  },
  {
    key: "strength_l6_a",
    title: "Strength level 6A: legs & hips",
    kind: "strength",
    minutes: 30,
    level: 6,
    blocks: [
      b("slow_tempo_squat", 3, { reps: 10 }, 90),
      b("supported_reverse_lunge", 3, { reps: 8, perSide: true }, 90),
      b("single_leg_glute_bridge", 3, { reps: 8, perSide: true }, 75),
      b("bodyweight_good_morning", 3, { reps: 12 }, 75),
      b("single_leg_calf_raise", 2, { reps: 10, perSide: true }, 60),
      b("dead_bug", 2, { reps: 8, perSide: true }, 60),
    ],
    notes: [
      "New this level: step-back lunges holding a chair.",
      "From here, progress by slowing reps down, pausing at the bottom, or adding a rep or two per set, rather than going to failure.",
      ...STRENGTH_TIPS,
    ],
  },
  {
    key: "strength_l6_b",
    title: "Strength level 6B: upper body & core",
    kind: "strength",
    minutes: 30,
    level: 6,
    blocks: [
      b("knee_pushup", 3, { reps: 8 }, 90),
      b("reverse_snow_angel", 3, { reps: 8 }, 75),
      b("prone_y_raise", 3, { reps: 10 }, 60),
      b("bird_dog", 3, { reps: 8, perSide: true }, 60),
      b("forearm_plank", 3, { seconds: 30 }, 60),
      b("knee_side_plank", 3, { seconds: 20, perSide: true }, 60),
      b("glute_bridge", 2, { reps: 15 }, 60),
    ],
    notes: [
      "When 3 sets of 8 knee push-ups feel comfortable with 2-3 reps to spare, try your first set as full push-ups.",
      ...STRENGTH_TIPS,
    ],
  },

  // -------------------------------------------------------------------------
  // Busy-day strength
  // -------------------------------------------------------------------------
  {
    key: "strength_busy_7",
    title: "Busy day: 7-minute strength",
    kind: "strength",
    minutes: 7,
    level: 1,
    blocks: [
      b("chair_sit_to_stand", 2, { reps: 8 }, 45),
      b("wall_pushup", 2, { reps: 8 }, 45),
      b("glute_bridge", 2, { reps: 8 }, 45),
      b("heel_taps", 1, { reps: 6, perSide: true }, 0),
    ],
    notes: [
      "For days when time is tight. Seven minutes still counts; keeping the habit matters more than any single workout.",
      "Do 30 seconds of marching in place first if you're coming straight from your desk.",
      ...STRENGTH_TIPS,
    ],
  },
  {
    key: "strength_busy_10",
    title: "Busy day: 10-minute strength",
    kind: "strength",
    minutes: 10,
    level: 2,
    blocks: [
      b("chair_sit_to_stand", 2, { reps: 10 }, 45),
      b("wall_pushup", 2, { reps: 10 }, 45),
      b("glute_bridge", 2, { reps: 10 }, 45),
      b("bird_dog", 2, { reps: 5, perSide: true }, 45),
      b("standing_calf_raise", 1, { reps: 12 }, 0),
    ],
    notes: [
      "A whole-body session in 10 minutes. Swap in the harder version of each move once you're past level 3.",
      ...STRENGTH_TIPS,
    ],
  },

  // -------------------------------------------------------------------------
  // Mobility
  // -------------------------------------------------------------------------
  {
    key: "mobility_desk_hips_back_10",
    title: "Desk-worker hips & back (10 minutes)",
    kind: "mobility",
    minutes: 10,
    level: 1,
    blocks: [
      b("cat_cow", 1, { reps: 8 }, 10),
      b("half_kneeling_hip_flexor_stretch", 1, { seconds: 45, perSide: true }, 10),
      b("seated_figure_four_stretch", 1, { seconds: 45, perSide: true }, 10),
      b("hamstring_stretch", 1, { seconds: 30, perSide: true }, 10),
      b("open_book", 1, { reps: 6, perSide: true }, 10),
      b("glute_bridge", 1, { reps: 10 }, 10),
      b("childs_pose", 1, { seconds: 45 }, 10),
      b("diaphragmatic_breathing", 1, { seconds: 60 }, 0),
    ],
    notes: [
      "Made for the stiffness that comes from sitting all day: tight hips, achy lower back, rounded upper back.",
      "Great after work or between meetings. Gentle pulls only, around 3-4 out of 10.",
    ],
  },
  {
    key: "mobility_bedtime_8",
    title: "Bedtime wind-down stretch (8 minutes)",
    kind: "mobility",
    minutes: 8,
    level: 1,
    blocks: [
      b("childs_pose", 1, { seconds: 60 }, 10),
      b("thread_the_needle", 1, { seconds: 30, perSide: true }, 10),
      b("lying_figure_four_stretch", 1, { seconds: 45, perSide: true }, 10),
      b("open_book", 1, { reps: 5, perSide: true }, 10),
      b("diaphragmatic_breathing", 1, { seconds: 120 }, 0),
    ],
    notes: [
      "Slow and quiet. The goal is to relax, not to get more flexible tonight.",
      "Dim the lights and put your phone away for the breathing part if you can.",
    ],
  },
  {
    key: "mobility_morning_5",
    title: "Morning wake-up (5 minutes)",
    kind: "mobility",
    minutes: 5,
    level: 1,
    blocks: [
      b("marching_in_place", 1, { seconds: 45 }, 5),
      b("arm_circles", 1, { seconds: 30 }, 5),
      b("cat_cow", 1, { reps: 6 }, 5),
      b("hip_circles", 1, { seconds: 30 }, 5),
      b("wall_calf_stretch", 1, { seconds: 20, perSide: true }, 5),
      b("standing_quad_stretch", 1, { seconds: 20, perSide: true }, 0),
    ],
    notes: [
      "Wakes up your joints before a day of sitting. Move gently: your body is stiffer first thing in the morning.",
    ],
  },
  {
    key: "mobility_full_body_15",
    title: "Full-body mobility (15 minutes)",
    kind: "mobility",
    minutes: 15,
    level: 1,
    blocks: [
      b("diaphragmatic_breathing", 1, { seconds: 60 }, 10),
      b("cat_cow", 1, { reps: 8 }, 10),
      b("open_book", 1, { reps: 6, perSide: true }, 10),
      b("half_kneeling_hip_flexor_stretch", 1, { seconds: 45, perSide: true }, 10),
      b("lying_figure_four_stretch", 1, { seconds: 45, perSide: true }, 10),
      b("hamstring_stretch", 1, { seconds: 45, perSide: true }, 10),
      b("wall_calf_stretch", 1, { seconds: 30, perSide: true }, 10),
      b("doorway_chest_stretch", 1, { seconds: 45 }, 10),
      b("neck_upper_trap_stretch", 1, { seconds: 20, perSide: true }, 10),
      b("childs_pose", 1, { seconds: 60 }, 0),
    ],
    notes: [
      "A head-to-toe session for rest days or recovery days.",
      "Mobility is about moving comfortably through your range. Expect slow, steady change over weeks, not days.",
    ],
  },
];

const BY_KEY: Record<string, RoutineDef> = Object.fromEntries(ROUTINES.map((r) => [r.key, r]));

export function getRoutine(key: string): RoutineDef | undefined {
  return BY_KEY[key];
}

/**
 * Routines of `kind` whose level is at or below `level`, best match first:
 * highest level first (closest to the user's level), keeping the file's order
 * (A before B, standard before busy-day) for ties.
 */
export function routinesFor(kind: RoutineDef["kind"], level: number): RoutineDef[] {
  return ROUTINES.map((r, i) => ({ r, i }))
    .filter(({ r }) => r.kind === kind && r.level <= level)
    .sort((x, y) => y.r.level - x.r.level || x.i - y.i)
    .map(({ r }) => r);
}

/**
 * Resolve the bodyweight routine that backs a planned session, so the app can
 * show a step-by-step guide. Rides get the post-ride cool-down; strength gets
 * the A/B routine for its level; mobility gets the closest-length routine.
 */
export function routineForSession(s: {
  kind: string;
  minutes: number;
  routineKey?: string;
  routineKind?: RoutineDef["kind"];
  routineLevel?: number;
  routineVariant?: "A" | "B";
  /** With these, strength routines swap in dumbbell moves (see equipment.ts). */
  equipment?: HomeEquipment | null;
  planLevel?: number;
  limitations?: string[];
}): { warmup?: RoutineDef; main?: RoutineDef; cooldown?: RoutineDef } {
  const r = baseRoutineForSession(s);
  if (r.main && s.equipment && s.planLevel) r.main = withDumbbells(r.main, { equipment: s.equipment, level: s.planLevel, constraints: { limitations: s.limitations ?? [] } });
  return r;
}

function baseRoutineForSession(s: { kind: string; minutes: number; routineKey?: string; routineKind?: RoutineDef["kind"]; routineLevel?: number; routineVariant?: "A" | "B" }): { warmup?: RoutineDef; main?: RoutineDef; cooldown?: RoutineDef } {
  if (s.routineKey && BY_KEY[s.routineKey]) {
    const main = BY_KEY[s.routineKey]!;
    return main.kind === "strength" ? { warmup: BY_KEY["warmup_general_5"], main, cooldown: BY_KEY["cooldown_general"] } : { main };
  }
  const level = Math.min(Math.max(s.routineLevel ?? 1, 1), 6);
  if (s.kind === "strength" || s.routineKind === "strength") {
    if (s.minutes <= 8) return { main: BY_KEY["strength_busy_7"] };
    if (s.minutes <= 12) return { main: BY_KEY["strength_busy_10"] };
    const main = BY_KEY[`strength_l${level}_${(s.routineVariant ?? "A").toLowerCase()}`] ?? routinesFor("strength", level)[0];
    return { warmup: BY_KEY["warmup_general_5"], main, cooldown: BY_KEY["cooldown_general"] };
  }
  if (s.kind === "mobility" || s.kind === "yoga" || s.routineKind === "mobility") {
    const opts = routinesFor("mobility", 6);
    const main = [...opts].sort((a, b) => Math.abs(a.minutes - s.minutes) - Math.abs(b.minutes - s.minutes))[0];
    return { main };
  }
  if (s.kind === "ride") return { warmup: BY_KEY["warmup_pre_ride_3"], cooldown: BY_KEY["cooldown_post_ride_5"] };
  return {};
}

/**
 * Built-in exercise library for a complete beginner training at home with a
 * Peloton Bike+, a sturdy chair, a wall and some floor space (towel or mat optional).
 *
 * Writing rules for this file:
 * - Plain language. Every term a beginner might not know is explained in the text.
 * - Conservative: no jumping, no maximal efforts, no breath holding.
 * - `easier` / `harder` must point at keys that exist in this file (checked by tests).
 */
import type { ExerciseDef } from "../types";

const BREATHE = "Breathe normally the whole time. Don't hold your breath.";
const STOP_ON_PAIN =
  "Mild effort and muscle 'burn' are fine. Sharp, pinching or joint pain is not: stop and try the easier version.";
const STRETCH_GENTLE =
  "A stretch should feel like a gentle pull, around 3-4 out of 10. Never bounce or force it.";

const LIST: ExerciseDef[] = [
  // -------------------------------------------------------------------------
  // Upper body: pushing (chest, shoulders, back of the arms)
  // -------------------------------------------------------------------------
  {
    key: "wall_pushup",
    name: "Wall push-up",
    category: "upper_push",
    equipment: "wall",
    whatItIs:
      "A push-up done standing up, with your hands on a wall instead of the floor. Because most of your weight stays on your feet, it is the gentlest way to start building strength in your chest, shoulders and the backs of your arms. It also teaches you to keep your body in one straight line, which every harder push-up needs.",
    howTo: [
      "Stand facing a wall, about an arm's length away.",
      "Put your palms flat on the wall at shoulder height, a little wider than your shoulders.",
      "Keeping your body straight from head to heels, bend your elbows and bring your chest toward the wall.",
      "Stop when your nose is a few inches from the wall.",
      "Push the wall away until your arms are straight again (without locking your elbows hard).",
    ],
    cues: [
      "Think 'plank on a slant': head, hips and heels move together.",
      "Elbows point back at a slight angle, like an arrow, not straight out to the sides.",
      "Breathe in on the way toward the wall, out as you push away.",
    ],
    commonMistakes: [
      "Letting the hips sag or stick out behind you.",
      "Only bending the neck toward the wall instead of moving the whole body.",
      "Standing so close that there is almost no movement.",
    ],
    harder: "incline_pushup",
    dose: { sets: 2, reps: 8 },
    muscles: ["chest", "front of shoulders", "triceps (back of upper arm)", "core"],
    safetyNotes: [
      "Make sure your shoes won't slip on the floor.",
      "Step your feet closer to the wall to make it easier, farther away to make it harder.",
      STOP_ON_PAIN,
    ],
    contraindications: ["shoulder_pain", "wrist_pain"],
  },
  {
    key: "incline_pushup",
    name: "Incline push-up (kitchen counter or sturdy table)",
    category: "upper_push",
    equipment: "none",
    whatItIs:
      "A push-up with your hands on something about waist height, like a kitchen counter or a heavy table. Your body is at more of a slant than a wall push-up, so your arms and chest carry more of your weight. It is the bridge between wall push-ups and push-ups on the floor.",
    howTo: [
      "Place your hands on the edge of a counter or a table that will not slide, slightly wider than your shoulders.",
      "Walk your feet back until your body forms a straight slanted line from head to heels.",
      "Bend your elbows and lower your chest toward the edge.",
      "Pause just before your chest touches, then press back up to straight arms.",
    ],
    cues: [
      "Squeeze your bottom and brace your belly lightly, as if someone were about to poke it.",
      "Lower in about 2 seconds, push up in about 1-2 seconds.",
      "Keep your neck long: look at the surface a little in front of your hands.",
    ],
    commonMistakes: [
      "Using a chair or table that can tip or slide.",
      "Hips sagging toward the floor.",
      "Shrugging the shoulders up toward the ears.",
    ],
    easier: "wall_pushup",
    harder: "knee_pushup",
    dose: { sets: 2, reps: 8 },
    muscles: ["chest", "front of shoulders", "triceps", "core"],
    safetyNotes: [
      "Test the surface first: lean on it with both hands. If it moves at all, use a wall instead.",
      "The lower the surface, the harder the exercise.",
    ],
    contraindications: ["shoulder_pain", "wrist_pain"],
  },
  {
    key: "knee_pushup",
    name: "Knee push-up",
    category: "upper_push",
    equipment: "floor_mat_optional",
    whatItIs:
      "A push-up on the floor with your knees down instead of your toes. Resting on your knees shortens the 'lever' so you lift less of your body weight than a full push-up, while still training the same muscles through a full range.",
    howTo: [
      "Kneel on a mat or folded towel. Put your hands on the floor slightly wider than your shoulders.",
      "Walk your hands forward until your body makes a straight line from your head to your knees.",
      "Bend your elbows and lower your chest toward the floor.",
      "Go as low as you can while keeping that straight line, then press back up.",
    ],
    cues: [
      "Hips stay in line with your shoulders and knees, not up in the air.",
      "Hands under or just outside your chest, not up by your face.",
      "Breathe out as you push up.",
    ],
    commonMistakes: [
      "Pushing the hips back and up so it becomes a bow instead of a push-up.",
      "Dropping the head toward the floor first.",
      "Elbows flaring straight out sideways.",
    ],
    easier: "incline_pushup",
    harder: "full_pushup",
    dose: { sets: 2, reps: 6 },
    muscles: ["chest", "front of shoulders", "triceps", "core"],
    safetyNotes: ["Pad your knees with a folded towel if the floor is hard.", STOP_ON_PAIN],
    contraindications: ["shoulder_pain", "wrist_pain", "knee_pain"],
  },
  {
    key: "full_pushup",
    name: "Full push-up",
    category: "upper_push",
    equipment: "floor_mat_optional",
    whatItIs:
      "The classic push-up on your hands and toes. This is a later goal, not a starting point. Being able to do several with good form is a solid sign of upper-body and core strength.",
    howTo: [
      "Start in a high plank: hands under your shoulders, legs straight, balanced on your toes.",
      "Keep your body straight like a board from head to heels.",
      "Bend your elbows and lower your chest toward the floor.",
      "Stop when your chest is a few inches from the floor, then press back up.",
    ],
    cues: [
      "Squeeze your bottom and thighs to keep the hips from sagging.",
      "Elbows angle back about 45 degrees from your body.",
      "Quality over quantity: stop the set when the line of your body starts to break.",
    ],
    commonMistakes: [
      "Hips sagging and the lower back arching.",
      "Only going down a couple of inches.",
      "Holding the breath. Breathe in on the way down, out on the way up.",
    ],
    easier: "knee_pushup",
    dose: { sets: 2, reps: 5 },
    muscles: ["chest", "front of shoulders", "triceps", "core"],
    safetyNotes: [
      "If you can't do at least 5 with good form, use knee or incline push-ups for now. That is still real training.",
    ],
    contraindications: ["shoulder_pain", "wrist_pain", "low_back_pain"],
  },

  // -------------------------------------------------------------------------
  // Upper body: pulling / upper back (no equipment, so these are lying face-down raises)
  // -------------------------------------------------------------------------
  {
    key: "prone_w_raise",
    name: "Face-down 'W' raise",
    category: "upper_pull",
    equipment: "floor_mat_optional",
    whatItIs:
      "Lying on your stomach, you lift your arms bent into a 'W' shape and squeeze your shoulder blades together. Without weights or bands we can't do rows, so this is how we train the muscles between and around your shoulder blades. These muscles help undo the rounded-shoulder posture that comes from sitting at a desk.",
    howTo: [
      "Lie face down on a mat or towel. Rest your forehead on a small folded towel so your neck stays neutral.",
      "Bend your elbows and place your arms out to the sides so they make a 'W' shape, palms facing down.",
      "Gently squeeze your shoulder blades back and down, and lift your elbows and hands an inch or two off the floor.",
      "Hold for a slow count of two, then lower with control.",
    ],
    cues: [
      "Imagine tucking your shoulder blades into your back pockets.",
      "Keep your forehead on the towel; the lift comes from the arms, not the neck.",
      "Small movement, big squeeze.",
    ],
    commonMistakes: [
      "Lifting the head and chest high, which strains the lower back and neck.",
      "Shrugging the shoulders up toward the ears.",
      "Rushing so the muscles never really work.",
    ],
    harder: "prone_y_raise",
    dose: { sets: 2, reps: 8 },
    muscles: ["middle and lower trapezius (upper back)", "rhomboids (between the shoulder blades)", "rear shoulders"],
    safetyNotes: [BREATHE],
    contraindications: ["shoulder_pain"],
  },
  {
    key: "prone_y_raise",
    name: "Face-down 'Y' raise",
    category: "upper_pull",
    equipment: "floor_mat_optional",
    whatItIs:
      "Like the 'W' raise, but your arms are straight overhead in a 'Y' shape. Longer arms make the same muscles work harder. It builds the lower part of the upper-back muscles that help keep your shoulders healthy and your posture tall.",
    howTo: [
      "Lie face down with your forehead resting on a folded towel.",
      "Reach your arms overhead and slightly out to make a 'Y', thumbs pointing up toward the ceiling.",
      "Draw your shoulder blades down toward your hips and lift your arms a little off the floor.",
      "Hold for a slow count of two, then lower gently.",
    ],
    cues: [
      "Thumbs up toward the ceiling.",
      "Think 'shoulders away from ears'.",
      "Lift only as high as you can without your lower back taking over.",
    ],
    commonMistakes: [
      "Arching the lower back to get the arms higher.",
      "Lifting the head off the towel.",
      "Bending the elbows so it turns back into a 'W'.",
    ],
    easier: "prone_w_raise",
    harder: "reverse_snow_angel",
    dose: { sets: 2, reps: 8 },
    muscles: ["lower trapezius", "middle trapezius", "rear shoulders"],
    safetyNotes: [BREATHE, "If your shoulders pinch overhead, return to the 'W' raise."],
    contraindications: ["shoulder_pain", "neck_pain"],
  },
  {
    key: "reverse_snow_angel",
    name: "Reverse snow angel",
    category: "upper_pull",
    equipment: "floor_mat_optional",
    whatItIs:
      "Lying face down, you hover your arms just off the floor and sweep them in a slow arc from your hips to over your head and back, like making a snow angel on your stomach. It keeps your upper back working the whole time and also moves your shoulders through a big, healthy range.",
    howTo: [
      "Lie face down with your forehead on a folded towel, arms by your sides, palms facing down.",
      "Lift your hands and arms slightly off the floor and squeeze your shoulder blades together.",
      "Keeping your arms hovering, sweep them out to the side and up toward your head in a big arc.",
      "Sweep back down to your hips. That is one rep.",
    ],
    cues: [
      "Slow: about 3 seconds up and 3 seconds down.",
      "Keep the hands hovering, not dragging.",
      "Let the palms turn to face the floor as your arms pass shoulder height if that feels more comfortable.",
    ],
    commonMistakes: [
      "Moving too fast and letting the arms drop.",
      "Lifting the chest and arching the lower back.",
      "Forcing the arms overhead through a pinch.",
    ],
    easier: "prone_y_raise",
    dose: { sets: 2, reps: 6 },
    muscles: ["upper back", "rear shoulders", "rotator cuff (small shoulder-stabilizing muscles)"],
    safetyNotes: [BREATHE, "Shorten the arc if any part of it pinches."],
    contraindications: ["shoulder_pain", "neck_pain"],
  },
  {
    key: "wall_slide",
    name: "Wall slide (wall angel)",
    category: "upper_pull",
    equipment: "wall",
    whatItIs:
      "Standing with your back against a wall, you slide your arms up and down the wall like a slow jumping jack. It wakes up the muscles that pull your shoulders back and helps the stiff, rounded upper back that comes from long days at a screen.",
    howTo: [
      "Stand with your back against a wall, feet about a foot away from it, knees slightly bent.",
      "Press your lower back gently toward the wall.",
      "Raise your arms into a goalpost shape with the backs of your forearms and hands as close to the wall as is comfortable.",
      "Slowly slide your arms up the wall as far as you can without your back arching off, then slide them back down.",
    ],
    cues: [
      "Ribs down, back against the wall.",
      "It's fine if your hands don't touch the wall; work in the range you have.",
      "Move slowly and breathe.",
    ],
    commonMistakes: [
      "Arching the lower back away from the wall to get the arms higher.",
      "Shrugging the shoulders toward the ears.",
      "Forcing the hands to the wall when the shoulders are tight.",
    ],
    dose: { sets: 2, reps: 8 },
    muscles: ["lower trapezius", "serratus anterior (side of ribs)", "rotator cuff"],
    safetyNotes: [STOP_ON_PAIN],
    contraindications: ["shoulder_pain"],
  },

  // -------------------------------------------------------------------------
  // Lower body
  // -------------------------------------------------------------------------
  {
    key: "chair_sit_to_stand",
    name: "Chair sit-to-stand",
    category: "lower",
    equipment: "chair",
    whatItIs:
      "Standing up from a chair and sitting back down, slowly and with control. It's the starting version of a squat. The chair gives you a safe target and a place to rest, and it builds the leg and hip strength you use every single day getting in and out of chairs, cars and bed.",
    howTo: [
      "Use a sturdy chair without wheels, pushed against a wall so it can't slide.",
      "Sit near the front edge with your feet flat, about hip-width apart, a little behind your knees.",
      "Cross your arms over your chest (or reach them forward for balance).",
      "Lean your chest forward a little and stand all the way up by pushing through your whole foot.",
      "Slowly sit back down, taking about 3 seconds, and touch the seat lightly before standing again.",
    ],
    cues: [
      "'Nose over toes' to stand up.",
      "Knees stay in line with your toes, not caving inward.",
      "Sit down like the chair is fragile: control the lowering.",
    ],
    commonMistakes: [
      "Plopping down at the bottom instead of controlling it.",
      "Using a rocking swing of the arms to get up every rep.",
      "Knees falling in toward each other.",
    ],
    harder: "bodyweight_squat",
    dose: { sets: 2, reps: 8 },
    muscles: ["quadriceps (front of thighs)", "glutes (buttocks)", "hamstrings", "core"],
    safetyNotes: [
      "If standing up is hard, add a cushion to raise the seat, or push lightly off your thighs with your hands.",
      STOP_ON_PAIN,
    ],
  },
  {
    key: "bodyweight_squat",
    name: "Bodyweight squat",
    category: "lower",
    equipment: "chair",
    whatItIs:
      "A squat is the movement of sitting down onto an invisible chair and standing back up. Here we keep a chair behind you as a safety net. It strengthens the biggest muscles in your body, which helps your cycling, your knees and your metabolism.",
    howTo: [
      "Stand in front of a chair, feet about shoulder-width apart, toes turned out slightly.",
      "Reach your arms forward for balance.",
      "Push your hips back and bend your knees as if sitting down. Go as low as is comfortable, ideally until you lightly brush the chair.",
      "Without resting on the chair, push through your whole foot to stand back up.",
    ],
    cues: [
      "Weight spread over the whole foot, heels stay down.",
      "Chest proud, eyes forward.",
      "Breathe in on the way down, out on the way up.",
    ],
    commonMistakes: [
      "Heels lifting off the floor.",
      "Knees caving inward.",
      "Rounding the lower back at the bottom.",
    ],
    easier: "chair_sit_to_stand",
    harder: "slow_tempo_squat",
    dose: { sets: 2, reps: 8 },
    muscles: ["quadriceps", "glutes", "hamstrings", "adductors (inner thighs)", "core"],
    safetyNotes: ["Keep the chair behind you until you are confident. There's no prize for going deeper.", STOP_ON_PAIN],
  },
  {
    key: "slow_tempo_squat",
    name: "Slow-tempo squat",
    category: "lower",
    equipment: "chair",
    whatItIs:
      "A regular bodyweight squat, but you lower yourself very slowly, over about 4 seconds. Going slowly makes your muscles work longer on each rep, so you get more strength from the same exercise without adding weight or jumping.",
    howTo: [
      "Set up as for a bodyweight squat with a chair behind you.",
      "Count slowly '1-2-3-4' as you lower down.",
      "Pause for one second at the bottom without sitting on the chair.",
      "Stand up at a normal speed, about 1-2 seconds.",
    ],
    cues: [
      "Smooth and even, like an elevator, not a drop.",
      "Keep breathing during the slow lowering; don't hold your breath.",
      "Same form as the regular squat: heels down, knees over toes.",
    ],
    commonMistakes: [
      "Going slowly for the first half and then dropping.",
      "Holding the breath during the slow part.",
      "Resting on the chair at the bottom.",
    ],
    easier: "bodyweight_squat",
    harder: "split_squat",
    dose: { sets: 2, reps: 6 },
    muscles: ["quadriceps", "glutes", "hamstrings", "core"],
    safetyNotes: [BREATHE],
    contraindications: ["knee_pain"],
  },
  {
    key: "split_squat",
    name: "Supported split squat",
    category: "lower",
    equipment: "chair",
    whatItIs:
      "A split squat is a squat with one foot in front of the other, like a frozen lunge. Your feet stay planted and you move straight up and down while holding a chair for balance. It works each leg more on its own, which helps even out left-right differences and builds balance.",
    howTo: [
      "Stand beside a sturdy chair and hold its back with one hand.",
      "Take a big step back with one foot, coming onto the ball of that back foot. Both feet point forward, about hip-width apart side to side.",
      "Bend both knees and lower your back knee toward the floor, as far as is comfortable.",
      "Push through your front foot to rise back up. Do all reps on one side, then switch.",
    ],
    cues: [
      "Straight down and up, like an elevator, not forward and back.",
      "Most of your weight is on the front foot.",
      "Use the chair as much as you need; it's there for balance, not to cheat.",
    ],
    commonMistakes: [
      "Feet on one line like a tightrope, which makes balance hard. Keep them hip-width apart.",
      "Front heel lifting off the floor.",
      "Leaning far forward over the front knee.",
    ],
    easier: "slow_tempo_squat",
    harder: "supported_reverse_lunge",
    dose: { sets: 2, reps: 6, perSide: true },
    muscles: ["quadriceps", "glutes", "hamstrings", "hip stabilizers"],
    safetyNotes: ["Only go as low as is pain-free. A shallow split squat is perfectly fine.", STOP_ON_PAIN],
    contraindications: ["knee_pain", "balance_issues", "hip_pain"],
  },
  {
    key: "supported_reverse_lunge",
    name: "Step-back reverse lunge (chair-supported)",
    category: "lower",
    equipment: "chair",
    whatItIs:
      "From standing, you step one foot back, lower into a split squat, then step forward again to standing. Stepping backward is easier on the knees than stepping forward, and holding a chair keeps you steady. It adds balance and coordination to leg strength.",
    howTo: [
      "Stand tall next to a sturdy chair, one hand on its back.",
      "Step one foot back about two feet, landing on the ball of the foot.",
      "Bend both knees and lower down as far as is comfortable.",
      "Push through the front foot to bring the back foot forward to standing again.",
      "Do all reps on one leg, then switch, or alternate legs.",
    ],
    cues: [
      "Step back, drop down, drive up.",
      "Keep your chest tall and your front knee lined up with your middle toes.",
      "Pause at standing between reps to reset your balance.",
    ],
    commonMistakes: [
      "Stepping back too short, which pushes the front knee far forward.",
      "Rushing the step and wobbling.",
      "Pushing off the back foot instead of the front one.",
    ],
    easier: "split_squat",
    dose: { sets: 2, reps: 6, perSide: true },
    muscles: ["quadriceps", "glutes", "hamstrings", "hip stabilizers"],
    safetyNotes: ["Keep a hand on the chair until your balance is steady.", STOP_ON_PAIN],
    contraindications: ["knee_pain", "balance_issues", "hip_pain"],
  },
  {
    key: "wall_sit",
    name: "Wall sit",
    category: "lower",
    equipment: "wall",
    whatItIs:
      "You lean your back on a wall and slide down into a partial seated position, then hold still. Holding a position like this is called an 'isometric' exercise: the muscle works without the joint moving. It builds thigh endurance that carries straight over to cycling.",
    howTo: [
      "Stand with your back flat against a wall and your feet about a foot and a half in front of you, hip-width apart.",
      "Slide your back down the wall until your knees are bent only a little, around a quarter of the way to sitting.",
      "Hold that position, breathing steadily.",
      "To finish, slide back up the wall to standing.",
    ],
    cues: [
      "Start high. You can go lower over the weeks.",
      "Knees above your ankles, not past your toes.",
      "Count your breaths out loud to make sure you keep breathing.",
    ],
    commonMistakes: [
      "Sliding down to a 90-degree angle on day one.",
      "Holding the breath while straining.",
      "Pushing hands on thighs to help.",
    ],
    dose: { sets: 2, seconds: 20 },
    muscles: ["quadriceps", "glutes"],
    safetyNotes: [
      BREATHE,
      "Holding positions while straining can raise blood pressure more than moving exercises. Keep it short and easy, and keep breathing.",
    ],
    contraindications: ["knee_pain", "high_blood_pressure"],
  },
  {
    key: "glute_bridge",
    name: "Glute bridge",
    category: "lower",
    equipment: "floor_mat_optional",
    whatItIs:
      "Lying on your back with knees bent, you lift your hips toward the ceiling by squeezing your buttock muscles (the 'glutes'). Long hours of sitting tend to switch these muscles off, and strong glutes help protect your lower back and power your pedal stroke.",
    howTo: [
      "Lie on your back with knees bent and feet flat on the floor, hip-width apart, heels about a hand's length from your bottom.",
      "Arms rest by your sides, palms down.",
      "Squeeze your buttocks and push through your heels to lift your hips until your body makes a straight line from shoulders to knees.",
      "Pause for one second at the top, then lower slowly.",
    ],
    cues: [
      "Squeeze your bottom first, then lift.",
      "Ribs stay down; don't arch your lower back to get higher.",
      "Breathe out as you lift.",
    ],
    commonMistakes: [
      "Arching the lower back instead of using the glutes.",
      "Feet too far away, which makes the hamstrings cramp.",
      "Knees falling outward or inward.",
    ],
    harder: "single_leg_glute_bridge",
    dose: { sets: 2, reps: 10 },
    muscles: ["glutes", "hamstrings", "core"],
    safetyNotes: ["If the back of your thighs cramp, move your feet a little closer to your bottom.", BREATHE],
  },
  {
    key: "single_leg_glute_bridge",
    name: "Single-leg glute bridge",
    category: "lower",
    equipment: "floor_mat_optional",
    whatItIs:
      "A glute bridge with one foot lifted, so one leg does all the work. It doubles the challenge without any equipment and shows up any difference between your left and right sides. This is a later-stage exercise.",
    howTo: [
      "Set up as for a glute bridge.",
      "Straighten one leg, or keep it bent and lift that foot an inch off the floor.",
      "Push through the heel of the planted foot to lift your hips.",
      "Keep your hips level, pause briefly, then lower slowly. Do all reps on one side, then switch.",
    ],
    cues: [
      "Hips stay level, like a tray you don't want to tip.",
      "Push through the heel.",
      "Smaller and level beats higher and twisted.",
    ],
    commonMistakes: [
      "One hip dropping lower than the other.",
      "Arching the lower back.",
      "Pushing off the lifted leg's foot.",
    ],
    easier: "glute_bridge",
    dose: { sets: 2, reps: 6, perSide: true },
    muscles: ["glutes", "hamstrings", "hip stabilizers", "core"],
    safetyNotes: [BREATHE],
    contraindications: ["low_back_pain", "hip_pain"],
  },
  {
    key: "standing_calf_raise",
    name: "Standing calf raise",
    category: "lower",
    equipment: "wall",
    whatItIs:
      "Rising up onto the balls of your feet and slowly lowering back down. It strengthens your calves and ankles, which help you push the pedals and keep you steady when walking and on stairs.",
    howTo: [
      "Stand facing a wall or the back of a chair, fingertips resting on it for balance.",
      "Feet hip-width apart.",
      "Rise up onto the balls of your feet as high as you comfortably can.",
      "Pause for a second, then lower your heels slowly over about 2-3 seconds.",
    ],
    cues: [
      "Up tall, like being pulled by a string on the top of your head.",
      "Weight over the big toe and second toe, not rolling onto the outside of the foot.",
      "Slow on the way down.",
    ],
    commonMistakes: [
      "Bouncing quickly up and down.",
      "Rolling the ankles outward.",
      "Leaning heavily on the wall.",
    ],
    harder: "single_leg_calf_raise",
    dose: { sets: 2, reps: 12 },
    muscles: ["calves", "ankle stabilizers"],
    safetyNotes: ["Keep a hand on the wall for balance."],
  },
  {
    key: "single_leg_calf_raise",
    name: "Single-leg calf raise",
    category: "lower",
    equipment: "wall",
    whatItIs:
      "A calf raise on one foot at a time, holding a wall for balance. It puts your whole body weight on one calf, which builds strength and ankle stability for later stages.",
    howTo: [
      "Stand facing a wall with fingertips on it.",
      "Lift one foot off the floor by bending that knee.",
      "Rise onto the ball of the standing foot, pause, then lower slowly.",
      "Do all reps on one side, then switch.",
    ],
    cues: ["Slow lowering.", "Stay tall; don't lean into the wall.", "Weight through the big toe."],
    commonMistakes: ["Bouncing.", "Bending the standing knee to help.", "Rolling to the outside of the foot."],
    easier: "standing_calf_raise",
    dose: { sets: 2, reps: 8, perSide: true },
    muscles: ["calves", "ankle stabilizers"],
    safetyNotes: ["Hold the wall the entire time."],
    contraindications: ["balance_issues"],
  },
  {
    key: "hip_hinge_drill",
    name: "Hip hinge drill (hands on hips)",
    category: "lower",
    equipment: "wall",
    whatItIs:
      "A 'hip hinge' is bending forward by pushing your hips back while keeping your back flat, the way you should pick things up. This drill teaches that pattern using a wall behind you as a target. It protects your back in daily life and builds the back of your legs.",
    howTo: [
      "Stand about a foot in front of a wall, facing away from it, feet hip-width apart.",
      "Put your hands on your hip bones and soften your knees slightly.",
      "Push your hips straight back toward the wall, letting your chest tip forward, until your bottom lightly touches the wall.",
      "Squeeze your buttocks to stand back up tall.",
      "As it gets easy, take a small step farther from the wall.",
    ],
    cues: [
      "Hips go back, not down. It's a bow, not a squat.",
      "Back stays flat like a tabletop.",
      "You should feel a stretch at the back of your thighs.",
    ],
    commonMistakes: [
      "Rounding the back to reach forward.",
      "Bending the knees a lot so it turns into a squat.",
      "Looking up and craning the neck.",
    ],
    harder: "bodyweight_good_morning",
    dose: { sets: 2, reps: 8 },
    muscles: ["hamstrings", "glutes", "lower back muscles (as stabilizers)"],
    safetyNotes: ["Move slowly. This is a skill exercise, not a test."],
  },
  {
    key: "bodyweight_good_morning",
    name: "Bodyweight good morning",
    category: "lower",
    equipment: "none",
    whatItIs:
      "A hip hinge done freestanding with your hands lightly behind your head or crossed on your chest. The name comes from the motion looking like a bow. It strengthens your hamstrings, glutes and the muscles along your spine.",
    howTo: [
      "Stand with feet hip-width apart and knees slightly soft.",
      "Cross your arms over your chest, or rest your fingertips lightly behind your ears (don't pull on your head).",
      "Push your hips back and tip your chest forward with a flat back, until you feel a stretch at the back of your thighs.",
      "Squeeze your buttocks to return to standing.",
    ],
    cues: [
      "Hips back, flat back, long neck.",
      "Stop when you feel the hamstring stretch, not when your hands reach the floor.",
      "Breathe out as you stand up.",
    ],
    commonMistakes: [
      "Rounding the back.",
      "Going too low.",
      "Pulling on the head with the hands.",
    ],
    easier: "hip_hinge_drill",
    dose: { sets: 2, reps: 10 },
    muscles: ["hamstrings", "glutes", "spinal erectors (muscles along the spine)"],
    safetyNotes: ["Keep the range small at first.", STOP_ON_PAIN],
    contraindications: ["low_back_pain"],
  },

  // -------------------------------------------------------------------------
  // Core
  // -------------------------------------------------------------------------
  {
    key: "heel_taps",
    name: "Lying heel taps",
    category: "core",
    equipment: "floor_mat_optional",
    whatItIs:
      "Lying on your back with your knees bent in the air, you slowly lower one heel to tap the floor while keeping your lower back still. It trains your deep belly muscles (your 'core') to keep your spine steady while your legs move, which is exactly what they do while you pedal.",
    howTo: [
      "Lie on your back. Lift your legs so your knees are bent at a right angle, stacked over your hips, shins parallel to the floor ('tabletop' position).",
      "Gently press your lower back toward the floor. Rest your arms by your sides.",
      "Keeping the knee bent, slowly lower one heel to tap the floor.",
      "Bring it back up and repeat with the other leg.",
    ],
    cues: [
      "Lower back stays heavy on the floor.",
      "Breathe out as the heel goes down.",
      "Slow and quiet: no thumping.",
    ],
    commonMistakes: [
      "Lower back arching off the floor as the leg lowers.",
      "Holding the breath.",
      "Moving too fast.",
    ],
    harder: "dead_bug",
    dose: { sets: 2, reps: 6, perSide: true },
    muscles: ["deep core (transverse abdominis)", "rectus abdominis (six-pack muscle)", "hip flexors"],
    safetyNotes: ["If one leg at a time is hard, start with feet on the floor and just slide one heel out and back."],
  },
  {
    key: "dead_bug",
    name: "Dead bug",
    category: "core",
    equipment: "floor_mat_optional",
    whatItIs:
      "Lying on your back with arms and legs up (like a bug on its back), you slowly reach one arm and the opposite leg away from each other while keeping your back still. It's one of the safest and most effective core exercises because it trains control without straining your back or neck.",
    howTo: [
      "Lie on your back with knees bent at a right angle over your hips and arms reaching straight up toward the ceiling.",
      "Gently press your lower back toward the floor.",
      "Slowly reach your right arm back overhead and straighten your left leg out toward the floor, as far as you can without your back arching.",
      "Return to the start and switch sides.",
    ],
    cues: [
      "Opposite arm, opposite leg.",
      "Breathe out as you reach; long, slow exhale.",
      "Only go as far as your back stays down.",
    ],
    commonMistakes: [
      "Arching the lower back as the limbs extend.",
      "Moving the same-side arm and leg.",
      "Rushing.",
    ],
    easier: "heel_taps",
    dose: { sets: 2, reps: 5, perSide: true },
    muscles: ["deep core", "rectus abdominis", "obliques (side abs)"],
    safetyNotes: [BREATHE],
  },
  {
    key: "bird_dog",
    name: "Bird dog",
    category: "core",
    equipment: "floor_mat_optional",
    whatItIs:
      "On your hands and knees, you reach one arm forward and the opposite leg back, then switch. It trains the muscles along your spine and your buttocks to keep your back steady, and it is a staple for people with desk-job backs.",
    howTo: [
      "Get on your hands and knees: hands under shoulders, knees under hips.",
      "Keep your back flat like a tabletop and your gaze at the floor.",
      "Slowly slide one leg back and lift it to hip height, while reaching the opposite arm forward to shoulder height.",
      "Pause for a breath, return to the start, and switch sides.",
    ],
    cues: [
      "Imagine a cup of water balanced on your lower back.",
      "Reach long, not high.",
      "Hips stay level and square to the floor.",
    ],
    commonMistakes: [
      "Lifting the leg too high and arching the back.",
      "Hips rotating open.",
      "Rushing from side to side.",
    ],
    dose: { sets: 2, reps: 5, perSide: true },
    muscles: ["spinal erectors", "glutes", "deep core", "shoulder stabilizers"],
    safetyNotes: [
      "If balancing is hard, move only the leg (or only the arm) at first.",
      "Put a towel under your knees if the floor is hard. Make a fist instead of a flat hand if your wrists complain.",
    ],
    contraindications: ["wrist_pain"],
  },
  {
    key: "knee_forearm_plank",
    name: "Forearm plank on knees",
    category: "core",
    equipment: "floor_mat_optional",
    whatItIs:
      "A plank is holding your body still in a straight line, like a board. Doing it on your forearms and knees makes it shorter and easier. It teaches your core to resist sagging, which supports your back on and off the bike.",
    howTo: [
      "Kneel on a mat and place your forearms on the floor with elbows under your shoulders.",
      "Walk your knees back until your body is in a straight line from head to knees.",
      "Gently tighten your belly and buttocks and hold.",
      "Breathe slowly the whole time. Lower your hips to rest when time is up.",
    ],
    cues: [
      "Long line from ears to knees.",
      "Push the floor away with your forearms so your upper back doesn't sag.",
      "Count your breaths.",
    ],
    commonMistakes: [
      "Hips high in the air.",
      "Lower back sagging.",
      "Holding the breath.",
    ],
    harder: "forearm_plank",
    dose: { sets: 2, seconds: 15 },
    muscles: ["deep core", "rectus abdominis", "shoulders", "glutes"],
    safetyNotes: [
      BREATHE,
      "Holding a strained position can push blood pressure up. Keep holds short and keep breathing.",
    ],
    contraindications: ["high_blood_pressure", "shoulder_pain"],
  },
  {
    key: "forearm_plank",
    name: "Forearm plank",
    category: "core",
    equipment: "floor_mat_optional",
    whatItIs:
      "The full plank on your forearms and toes. It's harder because your body is a longer lever. Short, quality holds beat long, shaky ones.",
    howTo: [
      "Start on your forearms with elbows under shoulders.",
      "Step your feet back one at a time so you're balanced on your toes and forearms.",
      "Tighten your belly and buttocks so your body forms a straight line from head to heels.",
      "Hold while breathing slowly. Drop your knees to rest.",
    ],
    cues: [
      "Squeeze your thighs and buttocks.",
      "Belly button gently drawn in.",
      "Stop as soon as your form breaks; quality over time.",
    ],
    commonMistakes: [
      "Sagging hips.",
      "Holding the breath.",
      "Trying for a minute or more too soon.",
    ],
    easier: "knee_forearm_plank",
    dose: { sets: 2, seconds: 15 },
    muscles: ["deep core", "rectus abdominis", "obliques", "shoulders", "glutes"],
    safetyNotes: [BREATHE, "Keep holds to 30 seconds or less; do more sets instead of longer holds."],
    contraindications: ["high_blood_pressure", "shoulder_pain", "low_back_pain"],
  },
  {
    key: "knee_side_plank",
    name: "Side plank on knees",
    category: "core",
    equipment: "floor_mat_optional",
    whatItIs:
      "Lying on your side, propped on one forearm with knees bent, you lift your hips so your body makes a straight line. It trains the muscles along the side of your waist that keep you from leaning or tipping, including on the bike when you stand or shift.",
    howTo: [
      "Lie on your side with your elbow under your shoulder and forearm on the floor.",
      "Bend your knees so your feet are behind you, and stack your hips.",
      "Push your forearm into the floor and lift your hips until your body is straight from head to knees.",
      "Hold while breathing, then lower and switch sides.",
    ],
    cues: [
      "Hips forward, not piked back.",
      "Shoulder away from your ear.",
      "Slow breaths.",
    ],
    commonMistakes: [
      "Hips sagging toward the floor.",
      "Rolling forward or back.",
      "Elbow too far from the shoulder.",
    ],
    dose: { sets: 2, seconds: 15, perSide: true },
    muscles: ["obliques (side abs)", "quadratus lumborum (deep side-of-back)", "glutes", "shoulder stabilizers"],
    safetyNotes: [BREATHE],
    contraindications: ["shoulder_pain", "high_blood_pressure"],
  },

  // -------------------------------------------------------------------------
  // Warm-up movements
  // -------------------------------------------------------------------------
  {
    key: "bike_easy_spin",
    name: "Easy bike spin",
    category: "warmup",
    equipment: "none",
    whatItIs:
      "Pedaling your Peloton at a very easy, comfortable effort. It gently raises your heart rate and body temperature and gets your legs moving before harder work, or helps you wind down afterwards.",
    howTo: [
      "Set the resistance knob low, roughly 20-30% on the Bike+ screen.",
      "Pedal at a comfortable, smooth speed, about 70-85 RPM (pedal turns per minute).",
      "Breathe easily. You should be able to hold a full conversation.",
      "If this is a warm-up, raise the resistance a little in the last minute.",
    ],
    cues: [
      "Effort around 2-3 out of 10.",
      "Relax your shoulders and grip; hands rest lightly on the handlebars.",
      "Smooth circles, no bouncing in the saddle.",
    ],
    commonMistakes: [
      "Spinning very fast with almost no resistance, which makes you bounce.",
      "Starting at a hard effort.",
      "Skipping it because you feel short on time.",
    ],
    dose: { sets: 1, seconds: 180 },
    muscles: ["quadriceps", "glutes", "hamstrings", "calves", "heart and lungs"],
    safetyNotes: [
      "If you bounce in the saddle, add a little resistance.",
      "Check your seat height and that your shoes are clipped in or strapped properly before starting.",
    ],
  },
  {
    key: "marching_in_place",
    name: "Marching in place",
    category: "warmup",
    equipment: "none",
    whatItIs:
      "Lifting your knees one at a time as if marching, while swinging your arms. It is a no-impact way to warm up your whole body and get your blood flowing, with no jumping.",
    howTo: [
      "Stand tall, near a wall or chair if you'd like something to hold.",
      "Lift one knee to a comfortable height, then set the foot down softly.",
      "Alternate legs at a steady pace, swinging the opposite arm.",
      "Gradually lift the knees a bit higher as you warm up.",
    ],
    cues: ["Tall posture.", "Soft, quiet feet.", "Breathe easily."],
    commonMistakes: ["Stomping.", "Leaning back as the knees come up.", "Holding the breath."],
    dose: { sets: 1, seconds: 60 },
    muscles: ["hip flexors", "calves", "heart and lungs"],
    safetyNotes: ["Hold a chair or wall if your balance feels unsure."],
  },
  {
    key: "arm_circles",
    name: "Arm circles",
    category: "warmup",
    equipment: "none",
    whatItIs:
      "Making slow circles with your arms out to the sides. It loosens and warms up your shoulders before exercise, especially after hours of keyboard and mouse work.",
    howTo: [
      "Stand tall with your arms out to the sides at shoulder height (or lower if that's more comfortable).",
      "Make small forward circles, slowly getting bigger.",
      "After about 15 seconds, reverse and circle backward.",
    ],
    cues: ["Shoulders relaxed, away from ears.", "Smooth, controlled circles.", "Start small, grow bigger."],
    commonMistakes: ["Fast, flinging circles.", "Shrugging.", "Arching the lower back."],
    dose: { sets: 1, seconds: 30 },
    muscles: ["shoulders", "upper back"],
    safetyNotes: ["Keep circles small if anything pinches."],
    contraindications: ["shoulder_pain"],
  },
  {
    key: "hip_circles",
    name: "Standing hip circles",
    category: "warmup",
    equipment: "none",
    whatItIs:
      "With hands on your hips, you draw slow circles with your hips like using a hula hoop. It gently loosens the hips and lower back after sitting.",
    howTo: [
      "Stand with feet a bit wider than hip-width, hands on hips, knees soft.",
      "Slowly circle your hips in one direction, making the circle as big as is comfortable.",
      "After about 15 seconds, switch direction.",
    ],
    cues: ["Slow and smooth.", "Upper body stays fairly still.", "Breathe."],
    commonMistakes: ["Moving too fast.", "Locking the knees.", "Forcing a big range on stiff days."],
    dose: { sets: 1, seconds: 30 },
    muscles: ["hips", "lower back", "core"],
  },
  {
    key: "leg_swings",
    name: "Leg swings (holding a wall)",
    category: "warmup",
    equipment: "wall",
    whatItIs:
      "Holding a wall for balance, you gently swing one leg forward and back like a pendulum. It warms up and loosens the hips and the backs of the thighs before riding or strength work. This is a moving stretch, not a held one.",
    howTo: [
      "Stand side-on to a wall and rest one hand on it.",
      "Shift your weight to the leg nearest the wall.",
      "Swing your outside leg gently forward and back, letting it grow a little bigger each swing.",
      "Do the reps, then turn around and switch legs.",
    ],
    cues: ["Relaxed, easy swings, not kicks.", "Stand tall; don't lean back.", "Controlled height."],
    commonMistakes: ["Kicking hard and high.", "Rounding the back.", "Letting go of the wall."],
    dose: { sets: 1, reps: 10, perSide: true },
    muscles: ["hip flexors", "hamstrings", "glutes"],
    safetyNotes: ["Always keep a hand on the wall."],
    contraindications: ["balance_issues", "hip_pain"],
  },

  // -------------------------------------------------------------------------
  // Mobility and stretching
  // -------------------------------------------------------------------------
  {
    key: "cat_cow",
    name: "Cat-cow",
    category: "mobility",
    equipment: "floor_mat_optional",
    whatItIs:
      "On your hands and knees, you slowly round your back up like a scared cat and then let it sag gently like a cow. It moves every part of your spine and is a lovely way to undo stiffness from sitting.",
    howTo: [
      "Start on your hands and knees with hands under shoulders and knees under hips.",
      "Breathe out and round your back toward the ceiling, tucking your chin and tailbone.",
      "Breathe in and let your belly drop toward the floor, lifting your chest and tailbone gently.",
      "Move slowly between the two positions with your breath.",
    ],
    cues: ["Let your breath set the pace.", "Move one piece of your spine at a time.", "Gentle range; no forcing."],
    commonMistakes: ["Rushing.", "Cranking the neck back in the 'cow' position.", "Bending only at the lower back."],
    dose: { sets: 1, reps: 8 },
    muscles: ["spine", "abdominals", "back muscles"],
    safetyNotes: ["Make fists or use a towel under your palms if your wrists are uncomfortable. Pad your knees."],
    contraindications: ["wrist_pain"],
  },
  {
    key: "childs_pose",
    name: "Child's pose",
    category: "cooldown",
    equipment: "floor_mat_optional",
    whatItIs:
      "Kneeling, you sit your hips back toward your heels and rest your chest down with arms stretched forward. It's a relaxing stretch for the back, hips and shoulders, and a good place to slow your breathing.",
    howTo: [
      "Kneel on a mat with your big toes touching and knees apart.",
      "Sit your hips back toward your heels.",
      "Walk your hands forward and let your chest sink toward the floor. Rest your forehead on the floor or a pillow.",
      "Breathe slowly into your back.",
    ],
    cues: ["Let gravity do the work.", "Long, slow breaths.", "Put a pillow between hips and heels if you can't sit back."],
    commonMistakes: ["Forcing the hips down.", "Holding tension in the shoulders.", "Shallow breathing."],
    dose: { sets: 1, seconds: 30 },
    muscles: ["lower back", "lats (side of back)", "hips"],
    safetyNotes: ["A pillow under the knees or between hips and heels makes it much more comfortable."],
    contraindications: ["knee_pain"],
  },
  {
    key: "half_kneeling_hip_flexor_stretch",
    name: "Half-kneeling hip flexor stretch",
    category: "mobility",
    equipment: "floor_mat_optional",
    whatItIs:
      "Kneeling on one knee with the other foot in front, you gently shift forward to stretch the front of the hip. The 'hip flexors' are the muscles that lift your thigh; they get short and tight from sitting all day and from cycling. Stretching them often helps a stiff lower back.",
    howTo: [
      "Kneel on one knee on a folded towel, other foot flat in front so both knees are bent about 90 degrees. Hold a chair for balance if needed.",
      "Tuck your tailbone slightly under and squeeze the buttock of the kneeling leg.",
      "Shift your hips forward a little until you feel a stretch at the front of the hip on the kneeling side.",
      "Hold while breathing, then switch sides.",
    ],
    cues: ["Squeeze the back-leg buttock.", "Tall chest, ribs down.", "Small shift forward is enough."],
    commonMistakes: ["Arching the lower back instead of tucking.", "Lunging too far forward.", "Kneeling on a hard floor without padding."],
    dose: { sets: 1, seconds: 30, perSide: true },
    muscles: ["hip flexors", "quadriceps"],
    safetyNotes: [STRETCH_GENTLE, "If kneeling hurts, do it standing in a short split stance instead."],
    contraindications: ["knee_pain", "hip_pain"],
  },
  {
    key: "hamstring_stretch",
    name: "Seated hamstring stretch (chair)",
    category: "mobility",
    equipment: "chair",
    whatItIs:
      "Sitting at the edge of a chair with one leg straight out, you lean forward from the hips to stretch the back of the thigh (the 'hamstrings'). Tight hamstrings are common in desk workers and cyclists and can tug on the lower back.",
    howTo: [
      "Sit near the front edge of a sturdy chair.",
      "Straighten one leg out in front with the heel on the floor and toes pointing up. Keep the other foot flat.",
      "Keeping your back flat, hinge forward from the hips until you feel a gentle stretch behind the straight leg.",
      "Hold while breathing, then switch. (Standing option: put your heel on a low step and hinge the same way.)",
    ],
    cues: ["Chest leads, not the head.", "Flat back.", "A little knee bend is fine."],
    commonMistakes: ["Rounding the back to reach the toes.", "Bouncing.", "Locking the knee hard."],
    dose: { sets: 1, seconds: 30, perSide: true },
    muscles: ["hamstrings", "calves"],
    safetyNotes: [STRETCH_GENTLE],
  },
  {
    key: "standing_quad_stretch",
    name: "Standing quad stretch (hand on wall)",
    category: "mobility",
    equipment: "wall",
    whatItIs:
      "Standing on one leg with a hand on the wall, you hold the other foot behind you to stretch the front of the thigh (the 'quads'). These muscles do most of the work on the bike.",
    howTo: [
      "Stand next to a wall and rest one hand on it.",
      "Bend the outside knee and hold that ankle, shoe or pant leg behind you.",
      "Keep your knees close together and gently tuck your tailbone until you feel a stretch at the front of the thigh.",
      "Hold while breathing, then switch. A towel looped around the ankle helps if you can't reach.",
    ],
    cues: ["Knees side by side.", "Stand tall; don't lean forward.", "Tuck the tailbone gently."],
    commonMistakes: ["Yanking the heel to the bottom.", "Arching the lower back.", "Letting the knee drift out to the side."],
    dose: { sets: 1, seconds: 30, perSide: true },
    muscles: ["quadriceps", "hip flexors"],
    safetyNotes: [STRETCH_GENTLE, "Keep a hand on the wall the whole time."],
    contraindications: ["knee_pain", "balance_issues"],
  },
  {
    key: "wall_calf_stretch",
    name: "Wall calf stretch",
    category: "mobility",
    equipment: "wall",
    whatItIs:
      "Leaning on a wall with one leg stepped back and the heel down, you stretch the calf muscle at the back of the lower leg. Calves get tight from cycling and from sitting with your feet pointed.",
    howTo: [
      "Face a wall and place both hands on it at shoulder height.",
      "Step one foot back about two feet, keeping that leg straight and the heel on the floor.",
      "Bend the front knee and lean gently toward the wall until you feel a stretch in the back calf.",
      "Hold while breathing. For a deeper calf stretch, bend the back knee slightly. Switch sides.",
    ],
    cues: ["Back heel stays down.", "Toes point straight ahead.", "Lean with the whole body."],
    commonMistakes: ["Lifting the back heel.", "Turning the back foot out.", "Bouncing."],
    dose: { sets: 1, seconds: 30, perSide: true },
    muscles: ["calves", "Achilles tendon"],
    safetyNotes: [STRETCH_GENTLE],
  },
  {
    key: "seated_figure_four_stretch",
    name: "Seated figure-4 stretch (chair)",
    category: "mobility",
    equipment: "chair",
    whatItIs:
      "Sitting in a chair, you rest one ankle on the opposite knee (making a '4' shape) and lean forward slightly. It stretches the buttock and outer hip, which tighten from long periods of sitting. You can even do it at your desk.",
    howTo: [
      "Sit tall near the front of a sturdy chair with both feet flat.",
      "Cross one ankle over the opposite knee, letting the raised knee fall open to the side.",
      "Keeping your back flat, lean your chest forward a little until you feel a stretch in the buttock of the crossed leg.",
      "Hold while breathing, then switch.",
    ],
    cues: ["Flex the crossed foot (toes toward shin) to protect the knee.", "Flat back.", "Lean only slightly."],
    commonMistakes: ["Pushing down hard on the knee.", "Rounding the back.", "Holding the breath."],
    harder: "lying_figure_four_stretch",
    dose: { sets: 1, seconds: 30, perSide: true },
    muscles: ["glutes", "piriformis (deep hip muscle)", "outer hip"],
    safetyNotes: [STRETCH_GENTLE],
    contraindications: ["knee_pain", "hip_pain"],
  },
  {
    key: "lying_figure_four_stretch",
    name: "Lying figure-4 stretch",
    category: "mobility",
    equipment: "floor_mat_optional",
    whatItIs:
      "The figure-4 stretch done on your back, pulling the legs gently toward your chest. It reaches a bit deeper into the buttock and outer hip than the chair version.",
    howTo: [
      "Lie on your back with knees bent and feet flat.",
      "Cross one ankle over the opposite knee.",
      "Reach through the gap and hold the back of the uncrossed thigh (or loop a towel around it).",
      "Gently pull that thigh toward your chest until you feel a stretch in the buttock of the crossed leg. Hold, then switch.",
    ],
    cues: ["Head and shoulders stay relaxed on the floor.", "Flex the crossed foot.", "Use a towel if you can't reach."],
    commonMistakes: ["Lifting the head and straining the neck.", "Pulling too hard.", "Letting the crossed foot go floppy."],
    easier: "seated_figure_four_stretch",
    dose: { sets: 1, seconds: 30, perSide: true },
    muscles: ["glutes", "piriformis", "outer hip"],
    safetyNotes: [STRETCH_GENTLE],
    contraindications: ["knee_pain", "hip_pain"],
  },
  {
    key: "doorway_chest_stretch",
    name: "Doorway chest stretch",
    category: "mobility",
    equipment: "wall",
    whatItIs:
      "Placing your forearms on a door frame and stepping gently through, you stretch the chest and the front of the shoulders. Those muscles get short from typing and from leaning on handlebars, pulling your shoulders forward.",
    howTo: [
      "Stand in a doorway. Place your forearms on each side of the frame with elbows at or slightly below shoulder height.",
      "Step one foot forward through the doorway.",
      "Lean your body forward slowly until you feel a stretch across your chest.",
      "Hold while breathing, then step back. (One arm at a time works too.)",
    ],
    cues: ["Chest tall; don't let the head poke forward.", "Ribs down.", "Gentle lean."],
    commonMistakes: ["Elbows too high, which can pinch the shoulder.", "Arching the lower back.", "Lunging too far."],
    dose: { sets: 1, seconds: 30 },
    muscles: ["chest (pectorals)", "front of shoulders"],
    safetyNotes: [STRETCH_GENTLE, "Any tingling down the arm means ease off and lower the elbows."],
    contraindications: ["shoulder_pain"],
  },
  {
    key: "thread_the_needle",
    name: "Thread the needle (upper back stretch)",
    category: "mobility",
    equipment: "floor_mat_optional",
    whatItIs:
      "On your hands and knees, you slide one arm under your body and rest that shoulder down, twisting through your upper back. It loosens the upper back and the area between the shoulder blades that stiffens from desk work and riding.",
    howTo: [
      "Start on your hands and knees.",
      "Slide your right arm, palm up, under your chest toward the left side of the room.",
      "Let your right shoulder and the side of your head rest on the mat. Keep your hips roughly over your knees.",
      "Hold and breathe, then return and switch sides.",
    ],
    cues: ["Twist from the upper back, not the hips.", "Relax the neck onto the mat.", "Breathe into the stretched side."],
    commonMistakes: ["Hips swinging to the side.", "Forcing the twist.", "Neck tension."],
    dose: { sets: 1, seconds: 30, perSide: true },
    muscles: ["upper back", "rear shoulders", "rhomboids"],
    safetyNotes: [STRETCH_GENTLE],
    contraindications: ["shoulder_pain", "wrist_pain", "neck_pain"],
  },
  {
    key: "neck_upper_trap_stretch",
    name: "Neck and upper-shoulder stretch",
    category: "mobility",
    equipment: "chair",
    whatItIs:
      "Sitting tall, you tilt your ear toward one shoulder to stretch the side of your neck and the top of the opposite shoulder (the 'upper trap'). This area holds a lot of tension from screens and stress.",
    howTo: [
      "Sit tall in a chair. Hold the edge of the seat with your right hand to keep that shoulder down.",
      "Slowly tilt your left ear toward your left shoulder.",
      "If you want a little more, rest your left hand lightly on your head. Do not pull.",
      "Hold while breathing, then slowly bring your head back up and switch sides.",
    ],
    cues: ["Shoulders stay down.", "Gentle: the hand only adds weight, never pulls.", "Come out of it slowly."],
    commonMistakes: ["Pulling the head with the hand.", "Shrugging the stretched shoulder up.", "Jerky movements."],
    dose: { sets: 1, seconds: 20, perSide: true },
    muscles: ["upper trapezius", "side neck muscles"],
    safetyNotes: [
      STRETCH_GENTLE,
      "Stop if you feel dizziness, tingling, numbness or pain running down the arm.",
    ],
    contraindications: ["neck_pain"],
  },
  {
    key: "open_book",
    name: "Side-lying open book",
    category: "mobility",
    equipment: "floor_mat_optional",
    whatItIs:
      "Lying on your side with knees bent, you open your top arm across your body like opening a book, rotating through your upper back. It restores the twisting ability of the middle of the spine (the 'thoracic spine'), which stiffens from sitting and leaning on handlebars.",
    howTo: [
      "Lie on your side with knees bent up toward your hips and a pillow under your head.",
      "Stretch both arms straight out in front of you, palms together.",
      "Keeping your knees together on the floor, lift the top arm and slowly open it across to the other side, following your hand with your eyes.",
      "Let the arm rest wherever is comfortable for a breath or two, then close the book. Do all reps, then switch sides.",
    ],
    cues: ["Knees stay stacked and down.", "Breathe out as you open.", "The arm doesn't need to touch the floor."],
    commonMistakes: ["Knees lifting and the hips rolling back.", "Forcing the arm to the floor.", "Rushing."],
    dose: { sets: 1, reps: 6, perSide: true },
    muscles: ["thoracic spine (mid-back)", "chest", "obliques"],
    safetyNotes: [STRETCH_GENTLE],
    contraindications: ["shoulder_pain"],
  },
  {
    key: "diaphragmatic_breathing",
    name: "90/90 belly breathing",
    category: "cooldown",
    equipment: "chair",
    whatItIs:
      "Lying on your back with your calves resting on a chair seat (hips and knees both bent about 90 degrees), you take slow breaths that expand your belly and lower ribs. This 'diaphragmatic' breathing calms your nervous system, helps recovery, and relaxes the lower back.",
    howTo: [
      "Lie on your back and rest your calves on the seat of a chair so your hips and knees are bent about 90 degrees.",
      "Put one hand on your chest and one on your belly.",
      "Breathe in slowly through your nose for about 4 seconds, letting your belly and the sides of your ribs expand. The chest hand barely moves.",
      "Breathe out slowly through your mouth for about 6 seconds, letting everything soften.",
    ],
    cues: ["Breathe out longer than you breathe in.", "Relax your jaw and shoulders.", "No forcing; just slow and full."],
    commonMistakes: ["Breathing mostly into the chest.", "Breathing too fast and feeling light-headed.", "Holding the breath at the top."],
    dose: { sets: 1, seconds: 60 },
    muscles: ["diaphragm", "deep core"],
    safetyNotes: ["If you feel light-headed, return to normal breathing."],
  },

  // -------------------------------------------------------------------------
  // Post-ride stretches using the bike for support
  // -------------------------------------------------------------------------
  {
    key: "bike_supported_quad_stretch",
    name: "Post-ride quad stretch (holding the bike)",
    category: "cooldown",
    equipment: "none",
    whatItIs:
      "Right after you get off the bike, stand beside it holding the handlebar, and stretch the front of one thigh by holding your foot behind you. Your quads do most of the pedaling, so they appreciate this.",
    howTo: [
      "Step off the bike carefully and stand beside it. Hold the handlebar (not the screen) with the near hand.",
      "Bend the outside knee and hold your ankle or shoe behind you.",
      "Keep knees close together and gently tuck your tailbone until you feel the stretch at the front of the thigh.",
      "Hold while breathing, then turn around and switch sides.",
    ],
    cues: ["Hold the handlebar, never the screen.", "Knees side by side.", "Stand tall."],
    commonMistakes: ["Leaning heavily on the bike.", "Yanking the foot.", "Arching the back."],
    dose: { sets: 1, seconds: 30, perSide: true },
    muscles: ["quadriceps", "hip flexors"],
    safetyNotes: [
      "Make sure the pedals have stopped and are not in your way. Unclip both shoes or change into sneakers first; cleats can slip on hard floors.",
      STRETCH_GENTLE,
    ],
    contraindications: ["knee_pain", "balance_issues"],
  },
  {
    key: "bike_handlebar_hinge_stretch",
    name: "Post-ride handlebar hinge stretch",
    category: "cooldown",
    equipment: "none",
    whatItIs:
      "Standing facing the bike, you hold the handlebars, walk your feet back and fold forward with a flat back. It stretches the backs of the legs, the sides of the back and the shoulders, all at once, after being bent over the bike.",
    howTo: [
      "Stand facing the front of the bike and hold the handlebars with both hands.",
      "Walk your feet back and push your hips back until your arms are straight and your back is flat, roughly parallel to the floor.",
      "Let your chest sink gently between your arms. Soften your knees as much as you need.",
      "Hold while breathing, then walk your feet in and stand up slowly.",
    ],
    cues: ["Hips back, chest down.", "Flat back.", "Soft knees are fine."],
    commonMistakes: ["Pulling on the bike.", "Rounding the back.", "Locking the knees."],
    dose: { sets: 1, seconds: 30 },
    muscles: ["hamstrings", "lats (side of back)", "shoulders", "calves"],
    safetyNotes: ["The Bike+ is heavy, but don't yank on it. Rest your hands; don't pull.", STRETCH_GENTLE],
    contraindications: ["low_back_pain"],
  },
  {
    key: "bike_supported_calf_stretch",
    name: "Post-ride calf stretch (holding the bike)",
    category: "cooldown",
    equipment: "none",
    whatItIs:
      "With your hands on the handlebars, you step one foot back and press the heel down to stretch the calf. It eases the tightness that builds from pushing the pedals.",
    howTo: [
      "Stand facing the bike with both hands resting on the handlebars.",
      "Step one foot back, keeping that leg straight and the heel down.",
      "Bend the front knee slightly and lean in until you feel a stretch in the back calf.",
      "Hold while breathing, then switch.",
    ],
    cues: ["Back heel down.", "Toes forward.", "Lean, don't push on the bike."],
    commonMistakes: ["Lifting the back heel.", "Pushing hard against the bike.", "Doing it in clip-in shoes on a slick floor."],
    dose: { sets: 1, seconds: 30, perSide: true },
    muscles: ["calves", "Achilles tendon"],
    safetyNotes: ["Change out of cycling shoes first if your floor is slippery.", STRETCH_GENTLE],
  },
  // -------------------------------------------------------------------------
  // Dumbbell moves. Only swapped in when the user has said which dumbbells
  // they own (see equipment.ts), and only after the bodyweight version has
  // been learned. "heavy" means the user's heavier pair, not a heavy effort.
  // -------------------------------------------------------------------------
  {
    key: "goblet_squat",
    name: "Goblet squat (one dumbbell at your chest)",
    category: "lower",
    equipment: "dumbbells",
    load: { weight: "heavy", holding: "one" },
    whatItIs:
      "A squat while you hug one dumbbell against your chest, like holding a goblet. The weight in front actually makes good form easier: it lets you sit back and stay upright. It's the most useful leg exercise you can do with one dumbbell.",
    howTo: [
      "Stand in front of a sturdy chair, feet a bit wider than your hips, toes turned out slightly.",
      "Hold one dumbbell upright by one end, with both hands cupped under the top, close to your chest.",
      "Push your hips back and bend your knees to sit down toward the chair. Touch it lightly; don't flop onto it.",
      "Push through your whole foot to stand back up tall.",
    ],
    cues: ["Elbows point down, dumbbell stays glued to your chest.", "Knees follow the direction of your toes.", "Breathe out as you stand up."],
    commonMistakes: ["Letting the dumbbell drift away from the chest.", "Heels lifting off the floor.", "Dropping fast to the chair instead of lowering with control."],
    dose: { sets: 2, reps: 8 },
    muscles: ["thighs (quadriceps)", "glutes", "core", "upper back"],
    safetyNotes: [
      "If the dumbbell is too heavy to hold close for 8 slow reps, do the squat with no weight instead.",
      "Keep the chair behind you while you learn it, as a depth guide and a safety net.",
      BREATHE,
      STOP_ON_PAIN,
    ],
    contraindications: ["knee_pain"],
  },
  {
    key: "weighted_glute_bridge",
    name: "Glute bridge with a dumbbell on your hips",
    category: "lower",
    equipment: "dumbbells",
    load: { weight: "heavy", holding: "one" },
    whatItIs:
      "The glute bridge you already know, with one dumbbell resting across your hip bones. The extra weight makes your buttock muscles work harder without adding any stress on the knees or lower back.",
    howTo: [
      "Sit on the floor and place one dumbbell across the crease of your hips. Hold it in place with both hands.",
      "Lie back with knees bent and feet flat, hip-width apart, heels about a hand's length from your bottom.",
      "Squeeze your buttocks and push through your heels to lift your hips until your body makes a straight line from shoulders to knees.",
      "Pause for one second, then lower slowly. Keep holding the dumbbell the whole time.",
    ],
    cues: ["Squeeze first, then lift.", "Ribs down; don't arch your back to go higher.", "Breathe out as you lift."],
    commonMistakes: ["Letting the dumbbell roll toward your belly.", "Arching the lower back.", "Rushing the lowering."],
    dose: { sets: 2, reps: 10 },
    muscles: ["glutes", "hamstrings"],
    safetyNotes: ["A folded towel under the dumbbell makes it more comfortable on the hip bones.", BREATHE],
  },
  {
    key: "dumbbell_rdl",
    name: "Romanian deadlift (two dumbbells)",
    category: "lower",
    equipment: "dumbbells",
    load: { weight: "heavy", holding: "pair" },
    whatItIs:
      "A hip hinge holding a dumbbell in each hand: you push your hips back and let the weights slide down your thighs, then stand up by squeezing your glutes. It's the hip hinge drill you practised, now with weight. It strengthens the whole back of your body, which long sitting weakens.",
    howTo: [
      "Stand tall with feet hip-width apart, a dumbbell in each hand in front of your thighs, palms facing you.",
      "Soften your knees a little and keep them there.",
      "Push your hips straight back like closing a car door with your bottom. Let the dumbbells slide down the front of your legs.",
      "Stop when you feel a strong stretch in the back of your thighs, usually around knee height. Your back stays flat.",
      "Squeeze your buttocks and push your hips forward to stand tall again.",
    ],
    cues: ["Hips go back, not down. It is not a squat.", "Dumbbells stay close, brushing your legs.", "Flat back, eyes on the floor a few feet ahead.", "Breathe out as you stand."],
    commonMistakes: ["Rounding the back to reach lower.", "Bending the knees into a squat.", "Leaning back at the top."],
    dose: { sets: 2, reps: 8 },
    muscles: ["hamstrings", "glutes", "lower and upper back", "grip"],
    safetyNotes: [
      "Only go as low as you can with a flat back. Knee height is plenty.",
      "If your back tires before your legs, go back to the hinge drill with no weight.",
      BREATHE,
      STOP_ON_PAIN,
    ],
    contraindications: ["low_back_pain"],
  },
  {
    key: "one_arm_row",
    name: "One-arm dumbbell row (hand on a chair)",
    category: "upper_pull",
    equipment: "dumbbells",
    load: { weight: "heavy", holding: "one" },
    whatItIs:
      "Leaning on a chair with one hand, you pull a dumbbell up toward your hip with the other. It builds the upper back and the muscles that pull your shoulders back, the opposite of hunching over a desk and handlebars.",
    howTo: [
      "Put your left hand on the seat of a sturdy chair and step your right foot back, so your back is flat and tilted forward.",
      "Hold the dumbbell in your right hand, arm hanging straight down under your shoulder.",
      "Pull the dumbbell up toward your right hip, keeping your elbow close to your side.",
      "Lower it slowly until your arm is straight. Do all your reps, then switch sides.",
    ],
    cues: ["Pull toward your hip, not your armpit.", "Squeeze your shoulder blade back at the top.", "Keep your back still; only the arm moves.", "Breathe out as you pull."],
    commonMistakes: ["Twisting the body to swing the weight up.", "Shrugging the shoulder toward the ear.", "Dropping the weight fast."],
    dose: { sets: 2, reps: 8, perSide: true },
    muscles: ["upper back (lats and rhomboids)", "back of the shoulders", "biceps", "grip"],
    safetyNotes: ["Make sure the chair can't slide.", BREATHE, STOP_ON_PAIN],
    contraindications: ["shoulder_pain"],
  },
  // Kettlebell moves. Only used when the user owns a kettlebell, after the
  // hip hinge has been learned without weight (equipment.ts).
  {
    key: "kettlebell_deadlift",
    name: "Kettlebell deadlift",
    category: "lower",
    equipment: "kettlebell",
    load: { weight: "kettlebell", holding: "one" },
    whatItIs:
      "You pick a kettlebell up off the floor from between your feet using the hip hinge you practised: hips back, flat back, then stand tall. It's the safe way to lift anything off the floor, and the first step towards the kettlebell swing.",
    howTo: [
      "Stand with feet a bit wider than your hips, the kettlebell on the floor between your ankles.",
      "Push your hips back and soften your knees until you can grip the handle with both hands. Keep your back flat and your chest proud.",
      "Squeeze your buttocks and push the floor away to stand up tall, arms long, the bell hanging in front of you.",
      "Push your hips back again to lower the bell to the floor with control.",
    ],
    cues: ["Hips back, not down. It's a bow, not a squat.", "Shoulders away from your ears, arms straight like ropes.", "Breathe out as you stand up."],
    commonMistakes: ["Rounding the back to reach the bell.", "Leaning back at the top.", "Letting the bell drift forward, away from your legs."],
    harder: "kettlebell_swing",
    dose: { sets: 2, reps: 10 },
    muscles: ["glutes", "hamstrings", "grip", "upper back"],
    safetyNotes: ["If your back rounds, put the bell on a step or a thick book so you don't have to reach as low.", BREATHE, STOP_ON_PAIN],
    contraindications: ["low_back_pain"],
  },
  {
    key: "kettlebell_swing",
    name: "Kettlebell swing (two hands)",
    category: "full_body",
    equipment: "kettlebell",
    load: { weight: "kettlebell", holding: "one" },
    whatItIs:
      "A fast hip hinge: you snap your hips forward so the kettlebell floats up to chest height, then let it swing back between your legs. Your hips do the work, not your arms. It builds strength and gets your heart rate up in a few minutes, and even a light bell works.",
    howTo: [
      "Stand with feet a bit wider than your hips, the kettlebell on the floor about a foot in front of you.",
      "Hinge at the hips, grip the handle with both hands and tip the bell towards you.",
      "Hike it back between your legs like a football snap, then stand up fast by squeezing your buttocks. Let the bell float up to chest height; your arms just guide it.",
      "Let it fall back between your legs, hinging your hips back as it comes, and go straight into the next swing.",
      "To stop, let the bell swing back one last time and park it on the floor in front of you.",
    ],
    cues: ["Hips snap, arms relax.", "Stand tall at the top: knees straight, buttocks squeezed.", "The bell goes no higher than your chest.", "Breathe out sharply at the top of each swing."],
    commonMistakes: [
      "Squatting the bell up instead of hinging.",
      "Lifting with the arms or shoulders.",
      "Leaning back at the top.",
      "Letting the bell pull your back round at the bottom.",
    ],
    easier: "kettlebell_deadlift",
    dose: { sets: 2, reps: 10 },
    muscles: ["glutes", "hamstrings", "core", "grip", "heart and lungs"],
    safetyNotes: [
      "Clear the space: kids, pets and furniture well out of the way in front and behind.",
      "Dry hands and a firm grip. If your grip fades, park the bell and rest.",
      "Learn it with a light bell, and stop the set as soon as your form slips.",
      STOP_ON_PAIN,
    ],
    contraindications: ["low_back_pain", "shoulder_pain"],
  },
  {
    key: "farmer_carry",
    name: "Farmer carry (walk with two dumbbells)",
    category: "full_body",
    equipment: "dumbbells",
    load: { weight: "heavy", holding: "pair" },
    whatItIs:
      "You simply pick up a dumbbell in each hand and walk tall for a set time, like carrying heavy shopping bags. It trains grip, posture and the deep stomach muscles all at once, and it's very hard to do wrong.",
    howTo: [
      "Stand between the dumbbells. Squat down with a flat back and pick them up, one in each hand.",
      "Stand tall: shoulders down and back, chest proud, arms straight at your sides.",
      "Walk slowly around the room or up and down a hallway, taking normal steps.",
      "When time is up, squat down with a flat back and set them on the floor. Don't drop them.",
    ],
    cues: ["Walk tall, like there's a string pulling the top of your head.", "Shoulders away from your ears.", "Breathe normally; don't hold your breath."],
    commonMistakes: ["Leaning to one side.", "Shrugging the shoulders.", "Bending over to put the weights down with a rounded back."],
    dose: { sets: 2, seconds: 30 },
    muscles: ["grip", "shoulders and upper back", "core", "legs"],
    safetyNotes: ["Clear the floor first so you can't trip.", "Pick up and put down the weights with your legs, not your back.", BREATHE],
    contraindications: ["low_back_pain"],
  },
  {
    key: "lateral_raise",
    name: "Lateral raise (light dumbbells)",
    category: "upper_push",
    equipment: "dumbbells",
    load: { weight: "light", holding: "pair" },
    whatItIs:
      "Standing with a light dumbbell in each hand, you lift your arms out to the sides up to shoulder height. It works the shoulder muscles that are hard to reach with push-ups. Light weights are the right tool here; even very fit people use small ones for this move.",
    howTo: [
      "Stand tall with a light dumbbell in each hand at your sides, palms facing in.",
      "With a slight bend in your elbows, lift your arms out to the sides.",
      "Stop at shoulder height, with your hands no higher than your elbows.",
      "Lower slowly, taking about two seconds.",
    ],
    cues: ["Lead with your elbows.", "Shoulders stay down, away from your ears.", "Slow on the way down.", "Breathe out as you lift."],
    commonMistakes: ["Swinging the body to get the weights up.", "Lifting above shoulder height.", "Shrugging."],
    dose: { sets: 2, reps: 12 },
    muscles: ["side of the shoulders"],
    safetyNotes: ["Use only your light pair for this one.", BREATHE, STOP_ON_PAIN],
    contraindications: ["shoulder_pain"],
  },
];

export const EXERCISES: Record<string, ExerciseDef> = Object.fromEntries(LIST.map((e) => [e.key, e]));

export function getExercise(key: string): ExerciseDef | undefined {
  return EXERCISES[key];
}

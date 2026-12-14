/**
 * Plain-language glossary for a complete beginner. The coach introduces terms
 * gradually by program phase (1 = first weeks; 5 = later), so nobody is buried
 * in jargon on day one.
 */
import type { GlossaryEntry } from "../types";

export const GLOSSARY: GlossaryEntry[] = [
  // -------------------------------------------------------------------------
  // Phase 1: the basics you need on day one
  // -------------------------------------------------------------------------
  {
    key: "resistance",
    term: "Resistance",
    short: "How hard the pedals are to push, set by the red knob on your Peloton Bike+.",
    explanation:
      "Resistance is like choosing how steep a hill is. On the Bike+ it shows on the screen from 0% to 100%: turning the knob to the right makes the pedals heavier, to the left makes them lighter. Pushing the knob down is the emergency brake. Instructors call out resistance ranges; treat those as suggestions and pick the low end while you're starting out.",
    whyItMatters:
      "Resistance is your main way to control effort. Too little and you bounce in the saddle; too much and your knees and legs strain. Starting low keeps rides comfortable and safe.",
    introducePhase: 1,
    related: ["cadence", "output", "rpe"],
  },
  {
    key: "cadence",
    term: "Cadence (RPM)",
    short: "How fast your legs are turning the pedals, measured in revolutions (full circles) per minute.",
    explanation:
      "Cadence is how many full pedal turns you make in one minute, shown as RPM on the screen. Around 70-95 RPM is a comfortable range for most riders. A slower cadence with more resistance feels like climbing; a faster cadence with less resistance feels like spinning on flat ground.",
    whyItMatters:
      "Matching cadence and resistance keeps your pedaling smooth. Very low cadence with heavy resistance strains the knees; very fast cadence with almost no resistance makes you bounce.",
    introducePhase: 1,
    related: ["resistance", "output"],
  },
  {
    key: "rpe",
    term: "RPE (rate of perceived exertion)",
    short: "A 1-10 score for how hard an effort feels to you right now.",
    explanation:
      "RPE is simply asking yourself 'how hard is this?' on a 1-10 scale. 1-2: very easy, like a stroll. 3-4: easy, you could chat in full sentences. 5-6: moderate, you can talk but would rather not say much. 7-8: hard, only a few words at a time. 9-10: all-out, which we don't do in this program. Early on, most of your riding should be 3-5.",
    whyItMatters:
      "It's free, it works for any exercise, and it adjusts to how you feel that day. A bad night's sleep means the same resistance will feel harder, and RPE tells you to back off.",
    introducePhase: 1,
    related: ["talk_test", "heart_rate_zones"],
  },
  {
    key: "talk_test",
    term: "Talk test",
    short: "Checking how hard you're working by whether you can still talk comfortably.",
    explanation:
      "If you can speak in full sentences, you're at an easy effort. If you can talk in short phrases, it's moderate. If you can only get out a word or two, it's hard. Try saying a sentence out loud during your ride to check.",
    whyItMatters:
      "It's the simplest way to make sure easy rides stay easy. Most of a beginner's fitness gains come from comfortable, conversational effort.",
    introducePhase: 1,
    related: ["rpe", "endurance_ride"],
  },
  {
    key: "warm_up",
    term: "Warm-up",
    short: "A few minutes of easy movement before exercise to get your body ready.",
    explanation:
      "A warm-up raises your body temperature, gets more blood to your muscles, and loosens up your joints. On the bike it means easy pedaling with light resistance. Before strength work it means gentle movements like marching and arm circles.",
    whyItMatters:
      "Warmed-up muscles feel better, perform better and are less likely to get strained. Skipping it is a common reason beginners feel awful in the first ten minutes.",
    introducePhase: 1,
    related: ["cool_down", "rpe", "resistance"],
  },
  {
    key: "cool_down",
    term: "Cool-down",
    short: "A few minutes of easy movement and stretching after exercise to wind down.",
    explanation:
      "After the hard part, a cool-down lets your heart rate and breathing come back down gradually. It usually means easy pedaling followed by a few gentle stretches.",
    whyItMatters:
      "Stopping suddenly can leave you light-headed. A cool-down helps you feel better afterwards and is a good moment to stretch the muscles you just used.",
    introducePhase: 1,
    related: ["warm_up", "mobility_vs_flexibility"],
  },
  {
    key: "low_impact_ride",
    term: "Low-impact ride",
    short: "A Peloton class with no standing, jumps or sudden bursts: you stay seated and steady.",
    explanation:
      "Low-impact classes keep you in the saddle and avoid fast surges and out-of-the-saddle moves. The intensity stays gentle to moderate throughout. They are ideal for beginners and recovery days.",
    whyItMatters:
      "They let you build fitness without overloading your knees, back or heart while your body adapts. Start your program with these.",
    introducePhase: 1,
    related: ["endurance_ride", "class_difficulty", "recovery_ride"],
  },
  {
    key: "rest_day",
    term: "Rest day",
    short: "A planned day with no workout so your body can recover and adapt.",
    explanation:
      "Your body gets fitter during rest, not during the workout itself. Exercise is the signal; rest is when your muscles, heart and tendons rebuild a bit stronger. Rest days are part of the plan, not a failure.",
    whyItMatters:
      "Skipping rest leads to tiredness, nagging aches and burnout. For a beginner, two or more rest days a week is normal and smart.",
    introducePhase: 1,
    related: ["active_recovery", "doms"],
  },
  {
    key: "doms",
    term: "DOMS (delayed onset muscle soreness)",
    short: "Normal muscle soreness that shows up a day or two after a new or harder workout.",
    explanation:
      "DOMS is the stiff, achy feeling in muscles you worked, usually peaking 24-72 hours later. It's a dull ache in the muscle and fades as you move around. Pain is different: sharp, stabbing, in a joint, on one side only, getting worse with movement, or with swelling. That is a signal to stop and get it checked.",
    whyItMatters:
      "Knowing the difference keeps you from quitting over normal soreness and from pushing through a real injury. Mild soreness is fine; you don't need it to make progress.",
    introducePhase: 1,
    related: ["rest_day", "active_recovery", "progressive_overload"],
  },
  {
    key: "reps_sets_rest",
    term: "Reps, sets and rest",
    short: "A rep is one movement, a set is a group of reps, and rest is the break between sets.",
    explanation:
      "One rep (repetition) is doing the movement once, like standing up from a chair one time. A set is a group of reps done in a row, like 8 stand-ups. 'Two sets of eight' means do 8, rest, then do 8 more. Rest is the break between sets, often 60-90 seconds for beginners.",
    whyItMatters:
      "This is the language of every strength routine in the app. Resting the full time lets each set be done with good form.",
    introducePhase: 1,
    related: ["reps_in_reserve", "form"],
  },
  {
    key: "reps_in_reserve",
    term: "Reps in reserve",
    short: "How many more good reps you could have done when you stopped the set.",
    explanation:
      "Stop each set when you think you could do 2-3 more reps with good form. That leftover is your 'reps in reserve'. If you finished a set and could have done 10 more, it was too easy. If you couldn't have done even one more, it was too hard.",
    whyItMatters:
      "It keeps every set challenging enough to make you stronger while avoiding exhaustion, bad form and heavy soreness.",
    introducePhase: 1,
    related: ["reps_sets_rest", "rpe", "progressive_overload"],
  },
  {
    key: "form",
    term: "Form",
    short: "The way you perform an exercise: your body position and how you move.",
    explanation:
      "Good form means doing an exercise in the intended way, with control and the right body positions. Each exercise in the app lists cues and common mistakes. When form starts to slip because you're tired, that's the end of the set.",
    whyItMatters:
      "Good form makes sure the right muscles do the work and keeps joints safe. Five good reps beat ten sloppy ones.",
    introducePhase: 1,
    related: ["reps_in_reserve", "core"],
  },
  {
    key: "consistency_over_intensity",
    term: "Consistency over intensity",
    short: "Showing up regularly at an easy effort beats occasional hard workouts.",
    explanation:
      "Fitness builds from many easy-to-moderate sessions stacked up over weeks and months. Pushing hard once a week and then needing days to recover gets you less than three comfortable sessions. A 10-minute ride still counts.",
    whyItMatters:
      "The most common reason beginners stop is doing too much too soon. Easy and regular is how habits stick.",
    introducePhase: 1,
    related: ["progressive_overload", "rest_day"],
  },
  {
    key: "leaderboard",
    term: "Leaderboard",
    short: "The live ranking of riders' output shown on the Peloton screen during a class.",
    explanation:
      "The leaderboard ranks everyone taking the class by total output. It includes riders of every age and fitness level, many with years of training. You can hide it on the screen.",
    whyItMatters:
      "For a beginner, chasing the leaderboard is a fast way to overdo it. Ignore it, or hide it, and compare yourself only to your own past rides.",
    introducePhase: 1,
    related: ["output", "total_output"],
  },
  {
    key: "calorie_deficit",
    term: "Calorie deficit",
    short: "Eating fewer calories than your body uses, which is what causes fat loss.",
    explanation:
      "Calories measure the energy in food. Your body uses energy all day to live and move. When you take in a bit less than you use, your body makes up the difference from stored fat. A modest deficit (roughly 300-500 calories a day) is sustainable; a huge one makes you hungry, tired and likely to rebound.",
    whyItMatters:
      "Exercise helps a lot with health, but weight loss mostly comes from the food side. A gentle deficit lets you lose weight while still having energy to train.",
    introducePhase: 1,
    related: ["maintenance_calories", "protein", "trend_weight"],
  },
  {
    key: "protein",
    term: "Protein",
    short: "A nutrient in food that your body uses to build and repair muscle and other tissues.",
    explanation:
      "Protein is found in meat, fish, eggs, dairy, beans, tofu and more. It helps your muscles recover from exercise and keeps you feeling full longer than most carbs or fats. Spreading it across your meals works better than one big serving.",
    whyItMatters:
      "When you're eating a bit less to lose weight, enough protein helps you keep muscle and lose mostly fat. It also helps with hunger.",
    introducePhase: 1,
    related: ["calorie_deficit", "fiber"],
  },
  {
    key: "trend_weight",
    term: "Trend weight",
    short: "A smoothed average of your daily weigh-ins that shows your real direction.",
    explanation:
      "Your scale weight can swing 1-4 pounds from one day to the next from water, salt, food still in your gut and hormones, even when your body fat hasn't changed. Trend weight averages these ups and downs out so you can see whether you're actually heading down, up or holding steady.",
    whyItMatters:
      "A single high reading after a salty dinner isn't fat gain. Watching the trend instead of each day avoids a lot of needless discouragement.",
    introducePhase: 1,
    related: ["water_weight", "calorie_deficit", "sodium"],
  },

  // -------------------------------------------------------------------------
  // Phase 2: more riding and nutrition vocabulary
  // -------------------------------------------------------------------------
  {
    key: "output",
    term: "Output (watts)",
    short: "How much power you're producing at this moment, shown in watts.",
    explanation:
      "Output combines your cadence and resistance into one number: how hard you're working right now. Pedaling faster or adding resistance both raise it. It's measured in watts, the same unit as a light bulb.",
    whyItMatters:
      "It's a fair way to compare your own rides over time. Seeing the same effort produce more watts weeks later is a sign of real fitness gains.",
    introducePhase: 2,
    related: ["total_output", "cadence", "resistance", "power_zones"],
  },
  {
    key: "total_output",
    term: "Total output (kilojoules)",
    short: "The total work you did in a ride, shown in kilojoules (kJ).",
    explanation:
      "Total output adds up all your power over the whole ride. Longer or harder rides produce more kilojoules. It is not the same as calories burned, though the numbers happen to be roughly similar for cycling.",
    whyItMatters:
      "Comparing total output for the same class length over weeks shows your progress. Don't use it to compete with others.",
    introducePhase: 2,
    related: ["output", "leaderboard"],
  },
  {
    key: "endurance_ride",
    term: "Endurance ride",
    short: "A steady ride at a comfortable effort, designed to build your aerobic base.",
    explanation:
      "Endurance rides keep you at an easy-to-moderate effort for most of the class, where you can still talk. They build your heart and lungs' ability to keep going, which coaches call your 'aerobic base'.",
    whyItMatters:
      "This kind of riding gives the biggest health and fitness return for beginners, with the lowest risk. It should be most of your riding.",
    introducePhase: 2,
    related: ["talk_test", "low_impact_ride", "power_zones"],
  },
  {
    key: "recovery_ride",
    term: "Recovery ride",
    short: "A very easy, short ride meant to help you feel fresher, not to build fitness.",
    explanation:
      "A recovery ride is deliberately gentle, about 2-3 out of 10 effort, usually 15-20 minutes. The goal is to get blood moving and loosen stiff legs.",
    whyItMatters:
      "It lets you stay in the habit on tired days without digging a deeper hole. If it starts feeling hard, you're going too hard.",
    introducePhase: 2,
    related: ["active_recovery", "rest_day"],
  },
  {
    key: "active_recovery",
    term: "Active recovery",
    short: "Light movement on a recovery day, like a walk, easy ride or gentle stretching.",
    explanation:
      "Active recovery means moving gently instead of doing nothing. Light activity can ease stiffness and soreness better than sitting all day, as long as it stays truly easy.",
    whyItMatters:
      "It's a good fit for desk workers whose bodies stiffen with sitting. It keeps you moving without taking away from recovery.",
    introducePhase: 2,
    related: ["recovery_ride", "rest_day", "doms"],
  },
  {
    key: "class_difficulty",
    term: "Class difficulty rating",
    short: "The 1-10 rating on each Peloton class, based on how hard other riders found it.",
    explanation:
      "Each class shows a difficulty score from 1 to 10 that comes from riders' ratings after taking it. It reflects how hard the class felt to the people who took it, who may be much fitter than you. Look for low-rated classes when starting.",
    whyItMatters:
      "Choosing classes rated around 5-7 or lower, and low-impact or beginner classes, helps you avoid jumping into something far too hard.",
    introducePhase: 2,
    related: ["low_impact_ride", "leaderboard"],
  },
  {
    key: "core",
    term: "Core",
    short: "The muscles around your belly, sides, lower back and hips that keep your trunk steady.",
    explanation:
      "Your core isn't just your 'six-pack'. It includes deep muscles that wrap around your middle like a corset, the muscles along your spine, and your hips. Their main job is to keep your spine stable while your arms and legs move.",
    whyItMatters:
      "A strong core helps your back handle long days of sitting and keeps you steady on the bike. Exercises like dead bugs and bird dogs train it safely.",
    introducePhase: 2,
    related: ["form", "mobility_vs_flexibility"],
  },
  {
    key: "mobility_vs_flexibility",
    term: "Mobility vs. flexibility",
    short: "Flexibility is how far a muscle can stretch; mobility is how well you can move a joint through its range with control.",
    explanation:
      "Flexibility is passive: how far you can be stretched. Mobility is active: how freely and comfortably you can move on your own. Stretching helps flexibility; gentle movement drills like cat-cow and open books help mobility.",
    whyItMatters:
      "For everyday comfort and riding, mobility is what you feel: being able to bend, twist and reach without stiffness.",
    introducePhase: 2,
    related: ["cool_down", "core"],
  },
  {
    key: "maintenance_calories",
    term: "Maintenance calories (TDEE)",
    short: "The number of calories your body uses in a day; eating that much keeps your weight steady.",
    explanation:
      "TDEE stands for total daily energy expenditure: the calories you burn living, digesting food and moving. Apps and formulas can only estimate it. The best estimate comes from tracking what you eat and how your trend weight responds over a few weeks.",
    whyItMatters:
      "Your calorie target is set relative to this number. If your trend weight isn't moving after a few weeks, the estimate gets adjusted.",
    introducePhase: 2,
    related: ["calorie_deficit", "trend_weight"],
  },
  {
    key: "fiber",
    term: "Fiber",
    short: "The part of plant foods your body doesn't digest, which helps fullness, digestion and heart health.",
    explanation:
      "Fiber comes from vegetables, fruit, beans, whole grains, nuts and seeds. It slows digestion so you stay full longer and helps keep blood sugar and cholesterol in check. Most adults eat far less than the recommended 25-38 grams a day. Increase it gradually and drink water to avoid bloating.",
    whyItMatters:
      "High-fiber meals make a calorie deficit much easier to stick to, because you feel full on less.",
    introducePhase: 2,
    related: ["protein", "calorie_deficit"],
  },
  {
    key: "water_weight",
    term: "Water weight",
    short: "Short-term weight changes from water your body holds on to, not from fat.",
    explanation:
      "Your body stores water along with carbohydrates and in response to salt, hard exercise and stress. A salty restaurant meal or a new workout can add 1-3 pounds of water overnight that disappears within days. It's not fat.",
    whyItMatters:
      "Understanding water weight stops you from panicking over a jump on the scale, especially after starting a new strength routine.",
    introducePhase: 2,
    related: ["trend_weight", "sodium"],
  },
  {
    key: "sodium",
    term: "Sodium",
    short: "A mineral mostly eaten as salt; too much can raise blood pressure.",
    explanation:
      "Most sodium comes from restaurant food, packaged foods, bread, deli meats and sauces, not the salt shaker. A common guideline is to stay under about 2,300 mg a day. A single fast-food or take-out meal can contain more than that.",
    whyItMatters:
      "Keeping sodium in check supports healthy blood pressure, and it reduces day-to-day water-weight swings.",
    introducePhase: 2,
    related: ["water_weight", "saturated_fat"],
  },

  // -------------------------------------------------------------------------
  // Phase 3: training structure and more nutrition detail
  // -------------------------------------------------------------------------
  {
    key: "progressive_overload",
    term: "Progressive overload",
    short: "Making workouts a little harder over time so your body keeps adapting.",
    explanation:
      "Your body adapts to what you ask of it, then needs a slightly bigger challenge to keep improving. That can mean one more rep, an extra set, a slower tempo, a harder version of an exercise, or a slightly longer ride. Small steps every week or two are plenty.",
    whyItMatters:
      "It's how you keep getting stronger and fitter, and doing it gradually is how you avoid injury and burnout.",
    introducePhase: 3,
    related: ["reps_in_reserve", "deload_week", "consistency_over_intensity"],
  },
  {
    key: "heart_rate_zones",
    term: "Heart rate zones",
    short: "Ranges of heartbeats per minute that roughly match easy, moderate and hard effort.",
    explanation:
      "Heart rate zones split your heart rate into bands, usually five, from very easy (zone 1) to very hard (zone 5). Peloton can display them if you wear a heart rate monitor. Zone 2 roughly matches 'easy, can still talk'. Heat, caffeine, poor sleep, stress and some medications all shift your heart rate, so check it against how you feel.",
    whyItMatters:
      "They're an extra, objective check that easy rides are actually easy. Use them alongside RPE and the talk test, not instead of them.",
    introducePhase: 3,
    related: ["max_heart_rate", "rpe", "talk_test"],
  },
  {
    key: "max_heart_rate",
    term: "Max heart rate estimate",
    short: "A rough guess of the highest your heart rate can go, usually 220 minus your age.",
    explanation:
      "The common formula (220 minus age) gives about 180 for a 40-year-old, but real people can be 10-20 beats higher or lower than this guess. Beta-blockers and some other medications lower heart rate and make the formula unreliable. We never test your true maximum; that would require an all-out effort.",
    whyItMatters:
      "Heart rate zones are built from this estimate, so treat zone numbers as approximate. If your zones don't match how hard things feel, trust how you feel and the talk test.",
    introducePhase: 3,
    related: ["heart_rate_zones", "rpe"],
  },
  {
    key: "intervals",
    term: "Intervals",
    short: "Alternating periods of harder work with periods of easier recovery within one workout.",
    explanation:
      "An interval workout switches between 'on' efforts and 'off' recovery, for example 2 minutes at a moderate push followed by 2 minutes easy. In this program, early intervals stay at a moderate effort, never all-out.",
    whyItMatters:
      "Once you have a base, gentle intervals add variety and improve fitness. Introduced later and kept conservative.",
    introducePhase: 3,
    related: ["endurance_ride", "power_zones", "rpe"],
  },
  {
    key: "power_zones",
    term: "Power zones",
    short: "Seven effort ranges based on your output in watts, used in Peloton Power Zone classes.",
    explanation:
      "Power zones divide your possible output into seven bands, from zone 1 (very easy) to zone 7 (all-out sprint). The ranges are personal and are calculated from your FTP. Power Zone classes tell you which zone to ride in, so the effort is matched to you rather than to a resistance number.",
    whyItMatters:
      "They make effort personal and precise. We hold off until you've built a base and have a sensible FTP estimate.",
    introducePhase: 4,
    related: ["ftp", "output", "endurance_ride"],
  },
  {
    key: "ftp",
    term: "FTP (functional threshold power)",
    short: "Roughly the highest output in watts you could hold steady for about an hour.",
    explanation:
      "FTP is the anchor number your power zones are calculated from. It's usually measured with a 20-minute all-out test, which is very hard. We don't test it early: an all-out effort isn't safe or useful for someone just starting to exercise, and your number will change quickly in the first months anyway. Later, it can be estimated from normal rides or a gentler test.",
    whyItMatters:
      "Accurate power zones need a reasonable FTP, but there's no rush. Building the habit and your aerobic base matters far more at first.",
    introducePhase: 4,
    related: ["power_zones", "output"],
  },
  {
    key: "deload_week",
    term: "Deload week",
    short: "A planned easier week, usually every 4-6 weeks, to let your body catch up.",
    explanation:
      "During a deload week you keep the same routine but cut back, for example fewer sets, shorter rides or lower effort. Your body absorbs the training you've done and you come back feeling fresher.",
    whyItMatters:
      "It prevents built-up fatigue and nagging aches. Feeling like you could do more during a deload means it's working.",
    introducePhase: 3,
    related: ["progressive_overload", "rest_day"],
  },
  {
    key: "saturated_fat",
    term: "Saturated fat",
    short: "A type of fat found mostly in red meat, butter, cheese and fried or baked goods.",
    explanation:
      "Saturated fat is mostly solid at room temperature. Eating a lot of it can raise LDL ('bad') cholesterol. A common guideline is to keep it under about 10% of daily calories, roughly 20 grams on a 2,000-calorie day. Swapping some for olive oil, nuts, fish and avocado helps.",
    whyItMatters:
      "Heart health matters as much as weight. Restaurant and fast food can blow through a day's worth in one meal.",
    introducePhase: 3,
    related: ["sodium", "added_sugar"],
  },
  {
    key: "added_sugar",
    term: "Added sugar",
    short: "Sugar put into foods and drinks during processing or cooking, not the sugar naturally in fruit or milk.",
    explanation:
      "Labels list 'added sugars' separately from total sugar. Soda, sweetened coffee drinks, desserts, flavored yogurt, cereal and sauces are big sources. A common guideline is to keep added sugar under about 10% of calories, and many experts suggest around 36 grams a day or less for men.",
    whyItMatters:
      "Added sugar adds calories without keeping you full. Sugary drinks are often the easiest place to cut calories without feeling hungry.",
    introducePhase: 3,
    related: ["calorie_deficit", "saturated_fat", "fiber"],
  },
];

/** Extra casual phrasings that should resolve to an entry. Lowercase, no punctuation. */
const ALIASES: Record<string, string[]> = {
  resistance: ["resistance knob", "knob", "the knob", "resistance percent", "resistance percentage"],
  cadence: ["rpm", "rpms", "revolutions per minute", "pedal speed", "spin speed"],
  output: ["watts", "watt", "power output", "power"],
  total_output: ["kilojoules", "kj", "total work"],
  power_zones: ["power zone", "pz", "power zone training", "power zone class", "zones"],
  ftp: ["functional threshold power", "ftp test", "threshold"],
  rpe: ["rate of perceived exertion", "perceived exertion", "effort scale", "effort level", "how hard"],
  talk_test: ["talking test", "conversation pace", "conversational pace"],
  heart_rate_zones: ["heart rate zone", "hr zones", "hr zone", "zone 2", "heart zones"],
  max_heart_rate: ["max hr", "maximum heart rate", "220 minus age", "max heart rate"],
  warm_up: ["warmup", "warming up"],
  cool_down: ["cooldown", "cooling down"],
  low_impact_ride: ["low impact", "low impact class", "low impact ride"],
  endurance_ride: ["endurance", "endurance class", "aerobic base", "base building"],
  intervals: ["interval", "interval training", "hiit", "intervals class"],
  recovery_ride: ["recovery class", "easy ride"],
  rest_day: ["rest days", "day off", "days off"],
  active_recovery: ["active rest"],
  doms: ["delayed onset muscle soreness", "sore muscles", "soreness", "muscle soreness", "sore"],
  progressive_overload: ["overload", "progression", "progressing"],
  reps_sets_rest: ["rep", "reps", "set", "sets", "repetitions", "repetition", "rest between sets"],
  reps_in_reserve: ["rir", "reps left in the tank", "in reserve"],
  form: ["technique", "good form", "proper form"],
  core: ["core muscles", "abs", "core strength"],
  mobility_vs_flexibility: ["mobility", "flexibility", "stretching"],
  deload_week: ["deload", "deloading", "easy week"],
  consistency_over_intensity: ["consistency", "consistent"],
  calorie_deficit: ["deficit", "caloric deficit", "calorie deficit"],
  maintenance_calories: ["tdee", "maintenance", "total daily energy expenditure", "maintenance calories"],
  protein: ["proteins"],
  fiber: ["fibre", "dietary fiber"],
  trend_weight: ["weight trend", "daily weight", "weight fluctuation", "weight fluctuations", "scale weight"],
  water_weight: ["water retention", "bloating", "bloated"],
  saturated_fat: ["sat fat", "saturated fats"],
  sodium: ["salt"],
  added_sugar: ["added sugars", "sugar", "sugars"],
  leaderboard: ["leader board", "rankings", "ranking"],
  class_difficulty: ["difficulty rating", "class rating", "difficulty", "class difficulty"],
};

/** Lowercase, strip punctuation (keep letters/digits/spaces), collapse spaces. */
function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[_\-/]/g, " ")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Remove question wrappers like "what does ... mean", "what is a ...", "explain ...". */
function stripQuestion(s: string): string {
  let out = s;
  const patterns: RegExp[] = [
    /^(hey|ok|okay|so|coach)\s+/,
    /^(can you |could you |please )?(explain|define|describe|tell me about|tell me what)\s+/,
    /^what (does|do|is|are|s|was|were)\s+/,
    /^whats\s+/,
    /^(the )?(meaning|definition) of\s+/,
    /^(i dont know|i dont understand|im confused about|confused about)\s+(what\s+)?/,
    /^(a|an|the|my|your)\s+/,
    /\s+(mean|means|meaning|stand for|stands for)$/,
    /\s+(on|in) (the )?(peloton|bike|app|screen|class)$/,
    /\s+(is|are)$/,
    /\s+please$/,
  ];
  for (let pass = 0; pass < 3; pass++) {
    for (const p of patterns) out = out.replace(p, "").trim();
  }
  return out;
}

interface Candidate {
  phrase: string;
  entry: GlossaryEntry;
}

const CANDIDATES: Candidate[] = (() => {
  const list: Candidate[] = [];
  for (const entry of GLOSSARY) {
    const phrases = new Set<string>([norm(entry.key), norm(entry.term)]);
    // Term without any parenthetical, e.g. "Cadence (RPM)" -> "cadence"
    phrases.add(norm(entry.term.replace(/\(.*?\)/g, "")));
    // Text inside parentheses, e.g. "RPE (rate of perceived exertion)" -> "rate of perceived exertion"
    for (const m of entry.term.matchAll(/\(([^)]*)\)/g)) if (m[1]) phrases.add(norm(m[1]));
    for (const a of ALIASES[entry.key] ?? []) phrases.add(norm(a));
    for (const p of phrases) if (p) list.push({ phrase: p, entry });
  }
  // Longest phrase first so "total output" beats "output", "added sugar" beats "sugar".
  return list.sort((a, b) => b.phrase.length - a.phrase.length);
})();

/**
 * Look up a glossary entry by key, term, or a casual question such as
 * "what does resistance mean" or "What's FTP?". Case-insensitive.
 */
export function getGlossaryEntry(keyOrTerm: string): GlossaryEntry | undefined {
  const raw = keyOrTerm.trim();
  if (!raw) return undefined;
  const direct = GLOSSARY.find((g) => g.key === raw);
  if (direct) return direct;

  const n = norm(raw);
  const q = stripQuestion(n);
  // 1) exact match on the cleaned question or the normalized text
  for (const text of [q, n]) {
    const exact = CANDIDATES.find((c) => c.phrase === text);
    if (exact) return exact.entry;
  }
  // 2) longest known phrase contained in the text, on word boundaries
  const padded = ` ${n} `;
  const hit = CANDIDATES.find((c) => padded.includes(` ${c.phrase} `));
  return hit?.entry;
}

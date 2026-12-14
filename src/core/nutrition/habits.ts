/**
 * Small eating habits, one at a time.
 *
 * For someone who doesn't want to overhaul their diet: practise one easy
 * habit until it sticks, keep it, then add the next. No calorie counting,
 * no foods banned, nothing for the children to track. Every idea here is
 * free of peanuts and tree nuts (checked by tests against NUT_TERMS).
 */
import { cite } from "../evidence";

export interface Habit {
  key: string;
  title: string;
  /** One sentence: what to do. */
  action: string;
  /** Why it helps, in plain words. */
  why: string;
  /** Concrete, easy ways to do it. */
  ideas: string[];
  evidence: string[];
}

export const HABITS: Habit[] = [
  {
    key: "water_with_meals",
    title: "Water with every meal",
    action: "Drink a full glass of water with each meal.",
    why: "It's the easiest habit there is, and a glass of water before eating helps you feel full sooner.",
    ideas: ["Fill a glass before you sit down, so it's already there.", "Keep a water bottle on your desk and refill it at lunch.", "Sparkling water counts."],
    evidence: cite("dennis2010", "nasemWater2005"),
  },
  {
    key: "swap_one_drink",
    title: "Swap one sugary drink",
    action: "Replace one soda, sweet coffee drink or juice a day with water, sparkling water, unsweetened tea or black coffee.",
    why: "Drinks with sugar add a lot of calories without filling you up. One swap a day adds up over months.",
    ideas: ["Order your usual coffee with half the syrup, then none.", "Keep cold sparkling water in the fridge.", "Diet soda is a fine stepping stone."],
    evidence: cite("malik2013", "ahaSugar2009"),
  },
  {
    key: "protein_breakfast",
    title: "Protein at breakfast",
    action: "Have a source of protein with breakfast.",
    why: "Protein keeps you full longer, so mid-morning snacking gets easier to skip. It also helps you keep muscle as you get fitter.",
    ideas: ["Two eggs, any style.", "Greek yogurt with berries.", "Cottage cheese with fruit.", "A slice of whole-grain toast with turkey or cheese."],
    evidence: cite("leidy2015", "issnProtein2017"),
  },
  {
    key: "fruit_or_veg_daily",
    title: "Add one fruit or vegetable",
    action: "Add one fruit or vegetable to a meal you already eat.",
    why: "You don't remove anything. Adding produce brings fiber and volume, which helps you feel satisfied.",
    ideas: ["A banana or apple with breakfast.", "Baby carrots or snap peas next to lunch.", "A bag of frozen vegetables microwaved into dinner."],
    evidence: cite("rolls2005", "dga2020"),
  },
  {
    key: "eat_slowly",
    title: "Slow down at dinner",
    action: "Take at least 15 minutes to eat dinner, and put your fork down between bites.",
    why: "Fullness takes a while to register. Eating slowly gives your body time to tell you it's had enough.",
    ideas: ["Sit at the table, not in front of a screen.", "Chat with the family between bites.", "Start with a smaller first serving; you can always get more."],
    evidence: cite("ohkuma2015"),
  },
  {
    key: "half_plate_veg",
    title: "Half the plate vegetables",
    action: "At dinner, fill half your plate with vegetables or salad before adding the rest.",
    why: "Vegetables are filling and low in calories, so the same full plate does more for you.",
    ideas: ["Roast a tray of vegetables on Sunday for the week.", "Bagged salad with your favourite dressing counts.", "Kids can have the same meal; just serve your plate this way."],
    evidence: cite("rolls2005", "dga2020"),
  },
  {
    key: "plan_snacks",
    title: "Plan your afternoon snack",
    action: "Decide your afternoon snack in the morning and have it ready.",
    why: "Snacks chosen when you're already hungry tend to be whatever is closest. Planning ahead makes the better choice the easy one.",
    ideas: ["An apple with a cheese stick.", "Greek yogurt.", "Hummus with cucumber or carrot sticks.", "Air-popped popcorn."],
    evidence: cite("gardner2012"),
  },
  {
    key: "kitchen_closed",
    title: "Close the kitchen after dinner",
    action: "After dinner and the dishes, the kitchen is closed for the night.",
    why: "Evening snacking is often habit, not hunger. A clear end to eating removes a lot of easy calories.",
    ideas: ["Brush your teeth soon after dinner.", "Have herbal tea or sparkling water if you want something.", "If you're truly hungry, have fruit or yogurt."],
    evidence: cite("gardner2012"),
  },
  {
    key: "whole_grain_swap",
    title: "One whole-grain swap",
    action: "Swap one refined grain a day for a whole grain.",
    why: "Whole grains have more fiber, which keeps you fuller and is good for your heart.",
    ideas: ["Whole-wheat bread instead of white.", "Oatmeal instead of sugary cereal.", "Brown rice or half-and-half rice."],
    evidence: cite("dga2020", "aha2021"),
  },
  {
    key: "cook_one_more",
    title: "One more meal at home",
    action: "Cook or assemble one more meal a week at home instead of takeout.",
    why: "Home meals tend to be smaller and lighter than restaurant ones, and you choose what goes in.",
    ideas: ["Sheet-pan chicken and vegetables.", "Tacos with a bagged salad.", "Breakfast for dinner: eggs, toast and fruit."],
    evidence: cite("dga2020"),
  },
];

/**
 * Days in the practice window, and how many of them make a habit "stuck".
 * Habits form through repeating one action in the same situation; missing a
 * day now and then doesn't undo it. Automaticity takes weeks to months, so
 * "ready" here means "done most days", the point to add the next habit, not
 * "fully automatic".
 */
export const HABIT_WINDOW_DAYS = 14;
export const HABIT_STICK_DAYS = 10;
export const HABIT_RULE_EVIDENCE = cite("lally2010", "gardner2012");

export function getHabit(key: string): Habit | undefined {
  return HABITS.find((h) => h.key === key);
}

export interface HabitProgress {
  doneInWindow: number;
  windowDays: number;
  /** Enough days done to keep it and add the next one. */
  ready: boolean;
  message: string;
}

/**
 * `doneDates` are the days the habit was done; `startedOn` when practice began.
 * Ready once it was done on at least 10 of the last 14 days. Before two weeks
 * have passed, readiness is judged on the days so far, with no shortcut.
 */
export function habitProgress(doneDates: string[], startedOn: string, today: string): HabitProgress {
  const day = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86_400_000);
  const t = day(today);
  const since = Math.max(day(startedOn), t - HABIT_WINDOW_DAYS + 1);
  const windowDays = t - since + 1;
  const doneInWindow = new Set(doneDates.filter((d) => day(d) >= since && day(d) <= t)).size;
  const ready = windowDays >= HABIT_WINDOW_DAYS && doneInWindow >= HABIT_STICK_DAYS;
  let message: string;
  if (ready) message = "This one has stuck. Keep doing it, and add the next habit when you're ready.";
  else if (windowDays < HABIT_WINDOW_DAYS) message = `Day ${windowDays} of ${HABIT_WINDOW_DAYS}. Aim for most days; missing one is fine.`;
  else if (doneInWindow >= HABIT_STICK_DAYS - 3) message = "Almost there. A few more days and it's yours.";
  else message = "Not sticking yet. That's normal. Keep going, or pick an easier habit for now.";
  return { doneInWindow, windowDays, ready, message };
}

/** The next habit to suggest: the first one not yet kept or skipped. */
export function nextHabit(kept: string[], skipped: string[] = []): Habit | undefined {
  return HABITS.find((h) => !kept.includes(h.key) && !skipped.includes(h.key)) ?? HABITS.find((h) => !kept.includes(h.key));
}

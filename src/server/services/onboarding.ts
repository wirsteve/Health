import { getProfile, updateProfile, today, getPrivateHealth } from "./profile";
import { getProgramState, regenerateWeek } from "./training";
import { currentTargets, listWeights } from "./nutrition";
import { seedRecipes, generateWeekMealPlan } from "./meals";
import { morningBriefing } from "./briefings";
import { logDecision } from "./decisions";
import { weekStart } from "@/core/dates";

export class OnboardingIncomplete extends Error {}

/** Build the first week, targets, recipes, meal plan and morning briefing. */
export async function completeOnboarding() {
  const p = await getProfile();
  if (!(await listWeights(30)).length) throw new OnboardingIncomplete("Add your current weight first.");
  if (!(await getPrivateHealth())) throw new OnboardingIncomplete("Please complete the health questions first — they keep your plan safe.");
  const t = await today();
  await getProgramState();
  await regenerateWeek(weekStart(t), "First week planned");
  await currentTargets(t);
  await seedRecipes();
  await generateWeekMealPlan(weekStart(t), { force: true });
  await updateProfile({ onboardingCompletedAt: new Date(), onboardingStep: 99 });
  await logDecision({ date: t, domain: "program", title: "Program started", rationale: [`Welcome${p.name ? `, ${p.name}` : ""}. You're starting at level 1: building the habit with short, easy sessions.`, "Progress to the next level happens when you're ready — based on how consistently you train and how the workouts feel, not on the calendar."] });
  await morningBriefing(t);
  return { ok: true };
}

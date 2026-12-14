import { route, HttpError } from "@/server/api";
import { getProfile, updateProfile, today, getPrivateHealth } from "@/server/services/profile";
import { getProgramState, regenerateWeek } from "@/server/services/training";
import { currentTargets, listWeights } from "@/server/services/nutrition";
import { seedRecipes, generateWeekMealPlan } from "@/server/services/meals";
import { morningBriefing } from "@/server/services/briefings";
import { logDecision } from "@/server/services/decisions";
import { weekStart } from "@/core/dates";

export const POST = route(async () => {
  const p = await getProfile();
  if (!(await listWeights(30)).length) throw new HttpError(400, "Add your current weight first.");
  if (!(await getPrivateHealth())) throw new HttpError(400, "Please complete the health questions first — they keep your plan safe.");
  const t = await today();
  await getProgramState();
  await regenerateWeek(weekStart(t), "First week planned");
  await currentTargets(t);
  await seedRecipes();
  await generateWeekMealPlan(weekStart(t), { force: true });
  await updateProfile({ onboardingCompletedAt: new Date(), onboardingStep: 99 });
  await logDecision({ date: t, domain: "program", title: "Program started", rationale: [`Welcome, ${p.name}. You're starting at level 1: building the habit with short, easy sessions.`, "Progress to the next level happens when you're ready — based on how consistently you train and how the workouts feel, not on the calendar."] });
  await morningBriefing(t);
  return { ok: true };
});

import { route, HttpError } from "@/server/api";
import { completeOnboarding, OnboardingIncomplete } from "@/server/services/onboarding";

export const POST = route(async () => {
  try {
    return await completeOnboarding();
  } catch (e) {
    if (e instanceof OnboardingIncomplete) throw new HttpError(400, e.message);
    throw e;
  }
});

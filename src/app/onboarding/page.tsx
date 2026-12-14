import { redirect } from "next/navigation";
import { getProfile, getPrivateHealth, EMPTY_PRIVATE_HEALTH } from "@/server/services/profile";
import { listWeights } from "@/server/services/nutrition";
import { Wizard } from "./wizard";

export const dynamic = "force-dynamic";

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ edit?: string }> }) {
  const { edit } = await searchParams;
  const profile = await getProfile();
  const editStep = edit != null && /^[1-7]$/.test(edit) ? Number(edit) : undefined;
  if (profile.onboardingCompletedAt && editStep == null) redirect("/today");
  const ph = await getPrivateHealth();
  const weights = await listWeights(30);
  return <Wizard profile={JSON.parse(JSON.stringify(profile))} health={ph?.data ?? EMPTY_PRIVATE_HEALTH} latestWeightKg={weights.at(-1)?.weightKg ?? null} pelotonMode={process.env.PELOTON_MODE ?? "live"} editStep={editStep} />;
}

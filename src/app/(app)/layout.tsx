import { redirect } from "next/navigation";
import { TabBar } from "@/components/tab-bar";
import { TimezoneSync } from "@/components/timezone-sync";
import { getProfile } from "@/server/services/profile";
import { env } from "@/server/env";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getProfile();
  if (!profile.onboardingCompletedAt) redirect("/onboarding");
  return (
    <div className="mx-auto min-h-dvh max-w-[560px] px-4 pb-[calc(84px+var(--safe-bottom))] pt-[calc(12px+var(--safe-top))]">
      <TimezoneSync current={profile.timezone} serverDefault={env().APP_TIMEZONE} />
      {children}
      <TabBar />
    </div>
  );
}

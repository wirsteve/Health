import Link from "next/link";
import { RestorePatterns } from "@/components/noticed";
import { PageHeader } from "@/components/page-header";
import { NotificationSettings, PermissionToggles, PelotonSettings, AppleHealthImport, ClearanceToggle, ClinicianTargets, MemoryList, PrivacyControls, LogoutButton, SignedInDevices, ClaudeConnector, TimezoneSetting } from "@/components/settings-sections";
import { getProfile, getSafetyStatus, getPrivateHealth } from "@/server/services/profile";
import { listIntegrationsPublic } from "@/server/services/integrations";
import { pelotonStatus } from "@/server/services/peloton";
import { catalogStats } from "@/server/services/classes";
import { listMemories } from "@/server/services/coach";
import { listDecisions } from "@/server/services/decisions";
import { vapidPublicKey } from "@/server/services/notify";
import { fmtWeight, timeAgo } from "@/lib/format";
import { listSessions } from "@/server/services/sessions";
import { currentSessionId } from "@/server/current-session";
import { healthLinkStatus } from "@/server/services/health-link";
import { dataQuality } from "@/server/services/data-quality";
import { DataCheck } from "@/components/data-check";
import { FreshStart } from "@/components/fresh-start";
import { getProgramState } from "@/server/services/training";
import { HistoryFill } from "@/components/history-fill";
import { headers } from "next/headers";
import { MCP_PATH, publicOrigin } from "@/server/oauth";
import { connectorEnabled, listConnectedApps } from "@/server/services/connector";

async function devices() {
  const now = Date.now();
  const list = await listSessions(await currentSessionId());
  return list.map((s) => ({ id: s.id, device: s.device, current: s.current, lastSeen: s.current ? "now" : timeAgo(s.lastSeenAt, now) }));
}

async function healthLinkView() {
  const now = Date.now();
  const l = await healthLinkStatus();
  return { configured: l.configured, fromServerSetting: l.fromServerSetting, lastReceived: l.lastReceivedAt ? timeAgo(l.lastReceivedAt, now) : null, lastKinds: l.lastKinds };
}

async function claudeView() {
  const now = Date.now();
  const [enabled, apps, h] = await Promise.all([connectorEnabled(), listConnectedApps(), headers()]);
  return {
    url: `${publicOrigin(h, process.env.APP_BASE_URL ?? "http://localhost:3000")}${MCP_PATH}`,
    enabled,
    apps: apps.map((a) => ({ id: a.id, name: a.name, connected: timeAgo(a.connectedAt.toISOString(), now), lastUsed: a.lastUsedAt ? timeAgo(a.lastUsedAt.toISOString(), now) : null })),
  };
}

export const dynamic = "force-dynamic";

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="scroll-mt-4" id={`s-${id}`}>
      <h2 id={id} className="section-title">
        {title}
      </h2>
      <div className="rounded-lg bg-paper p-4">{children}</div>
    </section>
  );
}

const LEVEL: Record<string, string> = {
  proceed: "Screening: OK to start gradually.",
  proceed_with_constraints: "Screening: OK to start, with some limits on intensity.",
  clearance_recommended: "Screening: talking to your doctor before moderate exercise is recommended.",
  stop_and_see_clinician: "Screening: see a clinician before exercising.",
};

const EDIT_LINKS = [
  { step: 1, label: "About you, weight and goal" },
  { step: 2, label: "Your week and available time" },
  { step: 3, label: "Health check questions" },
  { step: 4, label: "Medical history, medications, sleep and diet" },
  { step: 5, label: "Food, family and allergies" },
  { step: 6, label: "Equipment" },
];

export default async function SettingsPage() {
  const [profile, safety, ph, integrations, peloton, catalog, memories, decisions, sessions, healthLink, claude, quality, program] = await Promise.all([getProfile(), getSafetyStatus(), getPrivateHealth(), listIntegrationsPublic(), pelotonStatus(), catalogStats(), listMemories(), listDecisions(40), devices(), healthLinkView(), claudeView(), dataQuality(), getProgramState()]);
  const ct = (profile.clinicianTargets ?? {}) as { sodiumMaxMg?: number; caloriesMin?: number; proteinMaxG?: number; note?: string };
  const meta = peloton.meta as { username?: string; catalogRefreshedAt?: string };
  const stats = catalog as { total?: number; count?: number };

  return (
    <>
      <PageHeader title="Settings" settings={false}>
        <LogoutButton />
      </PageHeader>
      <div className="space-y-6 pb-8">
        <Section id="profile" title="You">
          <p className="text-[15px]">
            {profile.name}, {profile.ageYears}. Goal weight {fmtWeight(profile.goalWeightKg, profile.units, 0)}. Household avoids: {profile.dietary.householdAllergens.map((a) => a.replace("_", " ")).join(", ") || "nothing listed"}.
          </p>
          <ul className="mt-2 divide-y divide-line text-[15px]">
            {EDIT_LINKS.map((l) => (
              <li key={l.step}>
                <Link href={`/onboarding?edit=${l.step}`} className="flex justify-between py-2.5">
                  <span>{l.label}</span>
                  <span className="text-spruce">Edit</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-3">
            <TimezoneSetting current={profile.timezone} />
          </div>
        </Section>

        <Section id="health" title="Health and safety">
          <div className="space-y-3 text-[15px]">
            {safety.screening ? (
              <>
                <p className="font-medium">{LEVEL[safety.screening.level]}</p>
                {safety.screening.reasons.length > 0 && (
                  <ul className="list-disc space-y-1 pl-5 text-slate">
                    {safety.screening.reasons.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p>No health screening on file yet.</p>
            )}
            {safety.hold && <p className="font-semibold text-alert">Workouts are paused{safety.holdReason === "screening" ? " until medical clearance is confirmed" : " after a reported symptom"}.</p>}
            {safety.screening && safety.screening.clearanceRecommended && <ClearanceToggle obtained={safety.clearanceObtained} />}
            <p className="hint text-[13px]">Private health details are encrypted on the server{ph?.screeningCompletedAt ? `, screening completed ${new Date(ph.screeningCompletedAt).toLocaleDateString("en-US", { timeZone: profile.timezone })}` : ""}. They are only shared with the AI if you allow it below.</p>
            <div className="border-t border-line pt-3">
              <ClinicianTargets current={ct} />
            </div>
          </div>
        </Section>

        <Section id="notifications" title="Briefings and notifications">
          <NotificationSettings prefs={profile.notificationPrefs} pushConfigured={Boolean(process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY)} vapidKey={vapidPublicKey()} />
        </Section>

        <Section id="peloton" title="Peloton">
          <PelotonSettings connected={peloton.connected} mode={peloton.mode} username={meta.username ?? null} lastSyncAt={peloton.lastSyncAt ? new Date(peloton.lastSyncAt).toISOString() : null} catalogCount={stats.total ?? stats.count ?? 0} catalogRefreshedAt={meta.catalogRefreshedAt ?? null} timeZone={profile.timezone} />
        </Section>

        <Section id="apple" title="Apple Health">
          <div className="space-y-4">
            <HistoryFill h={quality.history} />
            <AppleHealthImport link={healthLink} />
          </div>
        </Section>

        <Section id="data" title="Data check">
          <DataCheck q={quality} imperial={profile.units === "imperial"} />
        </Section>

        <Section id="claude" title="Claude app">
          <ClaudeConnector url={claude.url} enabled={claude.enabled} apps={claude.apps} />
        </Section>

        <Section id="permissions" title="What each connection may do">
          <p className="mb-3 text-[14px] text-slate">
            AI provider: {process.env.LLM_PROVIDER && process.env.LLM_PROVIDER !== "none" ? process.env.LLM_PROVIDER : "none configured (rule-based answers only)"}. API keys live only in the server&apos;s environment and never reach this page.
          </p>
          <PermissionToggles integrations={integrations.map((i) => ({ ...i, lastSyncAt: i.lastSyncAt ? new Date(i.lastSyncAt).toISOString() : null }))} />
        </Section>

        <Section id="memory" title="What the coach remembers">
          <MemoryList memories={memories.map((m) => ({ id: m.id, content: m.content, kind: m.kind }))} />
          <p className="mt-4 text-[15px] text-slate">
            Patterns the coach notices in your workouts (usual times, days that slip, what gets in the way) are on{" "}
            <Link href="/training#noticed-title" className="text-spruce">
              Training
            </Link>
            , each with what it&apos;s based on.
          </p>
          <div className="mt-2">
            <RestorePatterns />
          </div>
        </Section>

        <Section id="decisions" title="Why the plan changed">
          {decisions.length === 0 ? (
            <p className="text-[15px] text-slate">No changes yet.</p>
          ) : (
            <ol className="space-y-3 text-[15px]">
              {decisions.map((d) => (
                <li key={d.id}>
                  <p className="text-[13px] text-slate">
                    {new Date(`${d.date}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}, {d.domain}
                    {d.createdBy !== "engine" ? `, ${d.createdBy}` : ""}
                  </p>
                  <p className="font-medium">{d.title}</p>
                  <p className="text-slate">{d.rationale}</p>
                </li>
              ))}
            </ol>
          )}
        </Section>

        <Section id="devices" title="Signed-in devices">
          <SignedInDevices sessions={sessions} />
        </Section>

        <Section id="program" title="Your program">
          <FreshStart level={program.level} startedOn={program.programStartedOn} />
        </Section>

        <Section id="privacy" title="Your data">
          <PrivacyControls />
        </Section>

        <p className="hint text-[12px]">This app gives general fitness and nutrition guidance. It doesn&apos;t diagnose conditions or replace your doctor, and it never suggests changing medication.</p>
      </div>
    </>
  );
}

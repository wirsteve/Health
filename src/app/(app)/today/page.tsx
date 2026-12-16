import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { WorkoutHero, type SessionVM } from "@/components/workout-hero";
import { MorningCheckin, RateWorkout, SafetyHold } from "@/components/checkin";
import { Meter } from "@/components/meter";
import { BriefingPanel, GenerateBriefing } from "@/components/briefing-panel";
import { getBriefing, latestBriefing, morningBriefing, sessionView } from "@/server/services/briefings";
import { getPlanForDate, latestCheckin, recentWorkouts } from "@/server/services/training";
import { daySummary } from "@/server/services/nutrition";
import { getSafetyStatus, getProfile, today } from "@/server/services/profile";
import { dayLabel, hourIn } from "@/lib/format";
import { BodySignalsCard } from "@/components/body-signals";
import { todaysBodySignals } from "@/server/services/health-days";
import { healthLinkStatus } from "@/server/services/health-link";
import { syncFreshness } from "@/core/analytics/data-quality";
import { appleHistory } from "@/server/services/data-quality";

export const dynamic = "force-dynamic";

interface Morning {
  greeting?: string;
  objective?: string;
  recovery?: string[];
  meals?: Array<{ meal: string; title: string; slug: string | null; kind: string; note?: string; adultPortion?: string }>;
  concept?: { key: string; term: string; short: string; explanation: string } | null;
  coachNote?: string | null;
}

/** The request time (server-side). */
function nowMs() {
  return Date.now();
}

/** True when `at` is no more than `hours` in the past (server-side, per request). */
function isWithinHours(at: Date, hours: number) {
  return Date.now() - at.getTime() < hours * 3600 * 1000;
}

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ briefing?: string }> }) {
  const { briefing: which } = await searchParams;
  const date = await today();
  const profile = await getProfile();
  const morning = ((await getBriefing(date, "morning")) ?? (await morningBriefing(date))) as Morning;
  const [planned, safety, checkin, day, recent, body, link] = await Promise.all([getPlanForDate(date), getSafetyStatus(), latestCheckin(date, "morning"), daySummary(date, hourIn(profile.timezone)), recentWorkouts(3), todaysBodySignals(), healthLinkStatus()]);
  const history = await appleHistory(link.configured, date);
  const sessions = (await Promise.all(planned.map(sessionView))) as unknown as SessionVM[];
  const unrated = recent.find((w) => w.rpe == null && isWithinHours(w.startedAt, 36));
  const extra = which === "weekly" || which === "evening" ? await latestBriefing(which) : null;
  const t = day.targets;
  const sync = syncFreshness(link.configured, link.lastReceivedAt, nowMs());

  return (
    <>
      <PageHeader title={dayLabel(date)} sub={morning.greeting ?? (profile.name ? `Hi, ${profile.name}.` : "Hi.")} />
      <div className="space-y-5">
        {extra && <BriefingPanel kind={which as "weekly" | "evening"} date={extra.date} content={extra.content} />}
        {(which === "weekly" || which === "evening") && !extra && (
          <section className="rounded-lg bg-paper p-4">
            <p className="mb-3 text-[15px]">No {which} review yet. It runs automatically at your scheduled time.</p>
            <GenerateBriefing kind={which} />
          </section>
        )}
        {safety.hold && <SafetyHold reason={safety.holdReason} />}
        {(sync.status === "late" || sync.status === "never") && (
          <p role="status" className="rounded-md bg-caution-wash p-3 text-[14px]">
            {sync.message}{" "}
            <Link href="/settings#s-data" className="font-medium text-spruce underline">
              Data check
            </Link>
          </p>
        )}
        {history.status === "thin" && sync.status === "ok" && (
          <p role="status" className="rounded-md bg-wash p-3 text-[14px]">
            The coach has only {history.daysWith} day{history.daysWith === 1 ? "" : "s"} of Apple Health. Send your past year once from Health Auto Export; it takes about a minute.{" "}
            <Link href="/settings#s-apple" className="font-medium text-spruce underline">
              Show me how
            </Link>
          </p>
        )}
        {!safety.hold && <BodySignalsCard s={body} />}
        {!checkin && !safety.hold && <MorningCheckin />}
        {unrated && <RateWorkout workout={{ id: unrated.id, title: unrated.title ?? unrated.discipline, minutes: Math.round(unrated.durationSec / 60) }} />}

        {!safety.hold && sessions.map((s, i) => <WorkoutHero key={s.id} s={s} primary={i === 0} />)}
        {!safety.hold && sessions.length === 0 && <p className="hint">Nothing planned today. A relaxed 10–20 minute walk is a great default.</p>}

        {morning.objective && (
          <section>
            <h2 className="section-title">One thing today</h2>
            <p className="text-[17px] leading-snug">{morning.objective}</p>
          </section>
        )}

        {t && (
          <section aria-labelledby="fuel">
            <div className="flex items-baseline justify-between">
              <h2 id="fuel" className="section-title">
                Food so far
              </h2>
              <Link href="/nutrition" className="text-[15px] font-medium text-spruce">
                Log food
              </Link>
            </div>
            <div className="space-y-3 rounded-lg bg-paper p-4">
              <p className="text-[15px] text-slate">
                <span className="num text-[2rem] leading-none text-ink">{Math.max(0, Math.round(t.calories - day.totals.kcal)).toLocaleString()}</span> kcal left of about {t.calories.toLocaleString()}
                {day.totals.estimatedShare > 0.3 && <span className="tag-estimate ml-2">mostly estimates</span>}
              </p>
              <Meter label="Protein" value={day.totals.proteinG} max={t.proteinG} unit="g" />
              <Meter label="Fiber" value={day.totals.fiberG} max={t.fiberG} unit="g" />
              <Meter label="Water" value={day.waterMl} max={t.waterMl} unit="ml" />
              {day.advice[0] && <p className="hint text-[14px]">{day.advice[0]}</p>}
            </div>
          </section>
        )}

        {morning.meals && morning.meals.length > 0 && (
          <section aria-labelledby="meals-today">
            <h2 id="meals-today" className="section-title">
              On the menu
            </h2>
            <ul className="group-list">
              {morning.meals.map((m) => (
                <li key={m.meal}>
                  <Link href={m.slug ? `/meals/recipe/${m.slug}` : "/meals"} className="flex items-center justify-between gap-3 px-4 py-3">
                    <span>
                      <span className="block text-[13px] capitalize text-slate">{m.meal}</span>
                      <span className="font-medium">{m.title}</span>
                      {m.note && <span className="block text-[13px] text-slate">{m.note}</span>}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        {morning.recovery && morning.recovery.length > 0 && (
          <section>
            <h2 className="section-title">Recovery</h2>
            <ul className="space-y-1 text-[15px]">
              {morning.recovery.map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
          </section>
        )}

        {morning.concept && (
          <section className="rounded-lg border border-line p-4">
            <h2 className="text-[1.3rem]">Today&apos;s idea: {morning.concept.term}</h2>
            <p className="mt-1 text-[15px]">{morning.concept.short}</p>
            <details className="mt-2 text-[15px]">
              <summary className="cursor-pointer font-medium text-spruce">Explain more</summary>
              <p className="mt-2">{morning.concept.explanation}</p>
            </details>
          </section>
        )}

        {morning.coachNote && (
          <section>
            <h2 className="section-title">From your coach</h2>
            <p className="text-[15px] leading-relaxed">{morning.coachNote}</p>
            <p className="hint mt-1 text-[12px]">Written by the AI coach from your data. It can be wrong; the plan and numbers above are calculated, not generated.</p>
          </section>
        )}

        <nav className="flex gap-4 pb-4 text-[15px]" aria-label="Other briefings">
          <Link className="text-spruce" href="/today?briefing=evening">
            Evening review
          </Link>
          <Link className="text-spruce" href="/today?briefing=weekly">
            Weekly review
          </Link>
        </nav>
      </div>
    </>
  );
}

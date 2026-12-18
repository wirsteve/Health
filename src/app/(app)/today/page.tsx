import Link from "next/link";
import { after } from "next/server";
import { PageHeader } from "@/components/page-header";
import { WorkoutHero, type SessionVM } from "@/components/workout-hero";
import { MorningCheckin, RateWorkout, SafetyHold } from "@/components/checkin";
import { Meter } from "@/components/meter";
import { BriefingPanel, GenerateBriefing, WorkoutNote } from "@/components/briefing-panel";
import { heartbeat } from "@/server/services/jobs";
import { safeErrorMessage } from "@/server/errors";
import { localTimeIn } from "@/core/dates";
import { getBriefing, latestBriefing, morningBriefing, sessionView } from "@/server/services/briefings";
import { getPlanForDate, latestCheckin, recentWorkouts } from "@/server/services/training";
import { daySummary } from "@/server/services/nutrition";
import { getSafetyStatus, getProfile, today } from "@/server/services/profile";
import { dayLabel, hourIn } from "@/lib/format";
import { BodySignalsCard } from "@/components/body-signals";
import { todaysBodySignals } from "@/server/services/health-days";
import { todaysPlan } from "@/server/services/daily-plan";
import { MissedCheck } from "@/components/back-on-track";
import { pendingMiss } from "@/server/services/back-on-track";
import { TodayPlanCard, PlanChecklist, PlanHabits, PlanUnknowns } from "@/components/today-plan";

export const dynamic = "force-dynamic";

interface Morning {
  greeting?: string;
  objective?: string;
  recovery?: string[];
  meals?: Array<{ meal: string; title: string; slug: string | null; kind: string; note?: string; adultPortion?: string }>;
  concept?: { key: string; term: string; short: string; explanation: string } | null;
  coachNote?: string | null;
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
  const [planned, safety, checkin, day, recent, body, plan] = await Promise.all([getPlanForDate(date), getSafetyStatus(), latestCheckin(date, "morning"), daySummary(date, hourIn(profile.timezone)), recentWorkouts(3), todaysBodySignals(), todaysPlan(date)]);
  const sessions = (await Promise.all(planned.map(sessionView))) as unknown as SessionVM[];
  const unrated = recent.find((w) => w.rpe == null && isWithinHours(w.startedAt, 36));
  const extra = which === "weekly" || which === "evening" ? await latestBriefing(which) : null;
  // After the evening time, today's wrap-up leads the page; a workout note shows the day it happened (D-062).
  const { hour, minute } = localTimeIn(profile.timezone);
  const evening = !which && `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}` >= profile.notificationPrefs.eveningTime ? await getBriefing(date, "evening") : null;
  const workoutNote = await getBriefing(date, "post_workout");
  const miss = safety.hold ? null : await pendingMiss(date);
  // Opening the app is one of the moments the coach can catch up on check-ins that are due.
  after(() => heartbeat().then(() => undefined, (e) => console.error("[today] check-ins failed:", safeErrorMessage(e))));
  const t = day.targets;

  return (
    <>
      <PageHeader title={dayLabel(date)} sub={morning.greeting ?? (profile.name ? `Hi, ${profile.name}.` : "Hi.")} />
      <div className="space-y-5">
        {!safety.hold && extra && <BriefingPanel kind={which as "weekly" | "evening"} date={extra.date} content={extra.content} />}
        {!safety.hold && (which === "weekly" || which === "evening") && !extra && (
          <section className="rounded-lg bg-paper p-4">
            <p className="mb-3 text-[15px]">No {which} review yet. It runs automatically at your scheduled time.</p>
            <GenerateBriefing kind={which} />
          </section>
        )}
        {evening && <BriefingPanel kind="evening" date={date} content={evening} />}
        {safety.hold && <SafetyHold reason={safety.holdReason} />}
        {!safety.hold && <TodayPlanCard plan={plan} />}
        {!checkin && !safety.hold && (
          <div id="checkin" className="scroll-mt-4">
            <MorningCheckin />
          </div>
        )}
        {unrated && <RateWorkout workout={{ id: unrated.id, title: unrated.title ?? unrated.discipline, minutes: Math.round(unrated.durationSec / 60) }} />}
        {workoutNote && <WorkoutNote content={workoutNote} />}
        {miss && <MissedCheck miss={miss} today={date} />}
        <PlanChecklist plan={plan} />

        {!safety.hold && sessions.some((s) => s.kind !== "rest") && (
          <section aria-labelledby="how-title" className="space-y-3">
            <h2 id="how-title" className="section-title">
              The workout
            </h2>
            {sessions
              .filter((s) => s.kind !== "rest")
              .map((s) => (
                <WorkoutHero key={s.id} s={s} primary={false} />
              ))}
          </section>
        )}

        <PlanHabits plan={plan} />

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

        {!safety.hold && <BodySignalsCard s={body} />}
        <PlanUnknowns plan={plan} />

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

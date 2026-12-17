import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { WeekActions, LogWorkout, PelotonSync } from "@/components/training-actions";
import { RateWorkout } from "@/components/checkin";
import { BusyWeekButton, CuePicker } from "@/components/back-on-track";
import { Noticed } from "@/components/noticed";
import { currentPatterns } from "@/server/services/patterns";
import { getWeek, getProgramState, recentWorkouts } from "@/server/services/training";
import { pelotonStatus } from "@/server/services/peloton";
import { getPermissions } from "@/server/services/integrations";
import { getProfile, getSafetyStatus, today } from "@/server/services/profile";
import { listDecisions } from "@/server/services/decisions";
import { getLevel, MAX_LEVEL } from "@/core/training/levels";
import { addDays, weekStart as mondayOf } from "@/core/dates";
import { zoneOf, weekdayShort, dayLabel } from "@/lib/format";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = { completed: "Done", skipped: "Skipped", moved: "Moved", swapped: "Swapped", planned: "" };
const DISCIPLINE_LABEL: Record<string, string> = { cycling: "Ride", strength: "Strength", stretching: "Stretch", yoga: "Yoga", walking: "Walk", running: "Run", meditation: "Meditation", cardio: "Cardio", other: "Workout" };

export default async function TrainingPage({ searchParams }: { searchParams: Promise<{ week?: string; rate?: string }> }) {
  const sp = await searchParams;
  const t = await today();
  const ws = sp.week && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? mondayOf(sp.week) : mondayOf(t);
  const [week, st, recent, peloton, safety, decisions] = await Promise.all([getWeek(ws), getProgramState(), recentWorkouts(28), pelotonStatus(), getSafetyStatus(), listDecisions(8)]);
  const stackPerm = await getPermissions("peloton");
  const patterns = ws === mondayOf(t) ? await currentPatterns(t) : [];
  const profile = await getProfile();
  const timeZone = profile.timezone;
  const busyWeek = profile.schedule.busyWeekOf === mondayOf(t);
  const level = getLevel(st.level);
  const days = Array.from({ length: 7 }, (_, i) => addDays(ws, i));
  const byDay = new Map(days.map((d) => [d, week.sessions.filter((s) => s.date === d && s.status !== "moved")]));
  const planned = week.sessions.filter((s) => s.kind !== "rest" && s.status !== "moved");
  const done = planned.filter((s) => s.status === "completed");
  const maxDayMin = Math.max(30, ...days.map((d) => (byDay.get(d) ?? []).reduce((a, s) => a + (s.kind === "rest" ? 0 : s.targetMinutes), 0)));
  const rateId = sp.rate ? Number(sp.rate) : null;
  const toRate = rateId ? recent.find((w) => w.id === rateId && w.rpe == null) : null;

  return (
    <>
      <PageHeader title="Training" sub={`Level ${level.level} of ${MAX_LEVEL}: ${level.phaseName}`} />
      <div className="space-y-6">
        {toRate && <RateWorkout workout={{ id: toRate.id, title: toRate.title ?? toRate.discipline, minutes: Math.round(toRate.durationSec / 60) }} />}
        {safety.hold && (
          <p role="alert" className="rounded-lg border-2 border-alert bg-paper p-4 text-[15px] font-semibold text-alert">
            Workouts are paused for safety. The plan below is on hold; see the Today tab.
          </p>
        )}

        <section aria-labelledby="week-title">
          <div className="mb-2 flex items-baseline justify-between">
            <h2 id="week-title" className="text-[1.4rem]">
              {ws === mondayOf(t) ? "This week" : `Week of ${dayLabel(ws)}`}
            </h2>
            <span className="num text-[15px] text-slate">
              {done.length}/{planned.length} done
            </span>
          </div>
          <div className="grid grid-cols-7 gap-1" aria-hidden="true">
            {days.map((d) => {
              const ss = byDay.get(d) ?? [];
              return (
                <a key={d} href={`#d-${d}`} className={`flex flex-col items-center rounded-md py-1.5 ${d === t ? "bg-paper" : ""}`}>
                  <span className={`text-[12px] ${d === t ? "font-bold text-ink" : "text-slate"}`}>{weekdayShort(d)}</span>
                  <span className="mt-1 flex h-12 w-3 flex-col justify-end gap-0.5">
                    {ss.map((s) => (
                      <span key={s.id} className="w-full rounded-sm" style={{ height: `${s.kind === "rest" ? 4 : Math.max(6, Math.round((s.targetMinutes / maxDayMin) * 46))}px`, background: zoneOf(s.intensity, s.kind).color, opacity: s.status === "completed" ? 1 : s.status === "skipped" ? 0.25 : 0.6 }} />
                    ))}
                  </span>
                </a>
              );
            })}
          </div>
          <nav className="mt-2 flex justify-between text-[15px]" aria-label="Weeks">
            <Link className="text-spruce" href={`/training?week=${addDays(ws, -7)}`}>
              Previous week
            </Link>
            {ws !== mondayOf(t) && (
              <Link className="text-spruce" href="/training">
                This week
              </Link>
            )}
            <Link className="text-spruce" href={`/training?week=${addDays(ws, 7)}`}>
              Next week
            </Link>
          </nav>
        </section>

        <ol className="group-list">
          {days.map((d) => {
            const ss = byDay.get(d) ?? [];
            return (
              <li key={d} id={`d-${d}`} className="px-4 py-3">
                <p className={`text-[13px] ${d === t ? "font-bold text-ink" : "text-slate"}`}>{d === t ? `Today, ${dayLabel(d)}` : dayLabel(d)}</p>
                {ss.length === 0 && <p className="text-slate">Nothing planned</p>}
                {ss.map((s) => (
                  <Link key={s.id} href={s.kind === "rest" ? "#" : `/training/session/${s.id}`} className="mt-1 flex items-center gap-3">
                    <span className="h-8 w-1 shrink-0 rounded-full" style={{ background: zoneOf(s.intensity, s.kind).color }} />
                    <span className="flex-1">
                      <span className={`font-medium ${s.status === "skipped" ? "text-mist line-through" : ""}`}>{s.title}</span>
                      {s.kind !== "rest" && <span className="num ml-2 whitespace-nowrap text-[15px] text-slate">{s.targetMinutes} min</span>}
                    </span>
                    {STATUS[s.status] && <span className={`text-[13px] ${s.status === "completed" ? "font-semibold text-spruce" : "text-slate"}`}>{STATUS[s.status]}</span>}
                  </Link>
                ))}
              </li>
            );
          })}
        </ol>

        {ws === mondayOf(t) && <WeekActions />}

        {ws === mondayOf(t) && !safety.hold && (
          <section aria-labelledby="fit-title">
            <h2 id="fit-title" className="section-title">
              Fitting it in
            </h2>
            <div className="space-y-4 rounded-lg bg-paper p-4 text-[15px]">
              <div className="space-y-2">
                <p className="text-slate">
                  {busyWeek
                    ? `This is a busy week: every session is cut to ${profile.schedule.busyDayMinutes} minutes or less. Next week goes back to normal by itself.`
                    : `A rough week? Cut every remaining session to ${profile.schedule.busyDayMinutes} minutes. Short sessions keep the habit going, and nothing piles up.`}
                </p>
                <BusyWeekButton on={busyWeek} minutes={profile.schedule.busyDayMinutes} quiet />
              </div>
              <div className="space-y-2">
                <p className="text-slate">When does your workout usually fit? The coach sends one reminder then, only on days it&apos;s still to do.</p>
                <CuePicker current={profile.schedule.workoutCue ?? null} />
              </div>
            </div>
          </section>
        )}

        {ws === mondayOf(t) && <Noticed patterns={patterns} />}

        <section aria-labelledby="level-title">
          <h2 id="level-title" className="section-title">
            Where you are
          </h2>
          <div className="rounded-lg bg-paper p-4 text-[15px]">
            <p className="font-semibold">{level.focus}</p>
            <p className="mt-1 text-slate">
              You move up when your recent weeks show you&apos;re ready: most sessions done, effort in range, soreness and sleep OK. There are no fixed dates.
              {st.levelStartedOn && ` At this level since ${dayLabel(st.levelStartedOn)}.`}
            </p>
            {st.ftpWatts && <p className="mt-1 text-slate">Peloton FTP on file: {st.ftpWatts} W. It isn&apos;t used to set targets until you&apos;re past the beginner phase.</p>}
          </div>
        </section>

        <section aria-labelledby="recent-title">
          <div className="flex items-baseline justify-between">
            <h2 id="recent-title" className="section-title">
              Recent workouts
            </h2>
            <PelotonSync connected={peloton.connected} canStack={stackPerm.manageStack === true} />
          </div>
          {recent.length === 0 ? (
            <p className="hint">No workouts yet. {peloton.connected ? "Sync Peloton or log one by hand." : "Connect Peloton in Settings, or log one by hand."}</p>
          ) : (
            <ul className="group-list">
              {recent.slice(0, 12).map((w) => (
                <li key={w.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <span>
                    <span className="block font-medium">{w.title ?? DISCIPLINE_LABEL[w.discipline] ?? w.discipline}</span>
                    <span className="text-[13px] text-slate">
                      {w.instructor ? `${w.instructor}, ` : ""}
                      {w.startedAt.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone })}
                      {w.source === "fixture" && " (demo data)"}
                    </span>
                  </span>
                  <span className="text-right">
                    <span className="num block whitespace-nowrap">{Math.round(w.durationSec / 60)} min</span>
                    {w.rpe != null ? (
                      <span className="num whitespace-nowrap text-[13px] text-slate">effort {w.rpe}/10</span>
                    ) : (
                      <Link href={`/training?rate=${w.id}`} className="whitespace-nowrap text-[13px] text-spruce">
                        Rate it
                      </Link>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3">
            <LogWorkout />
          </div>
        </section>

        {decisions.filter((x) => x.domain === "training").length > 0 && (
          <section aria-labelledby="changes-title">
            <h2 id="changes-title" className="section-title">
              Recent plan changes
            </h2>
            <ul className="space-y-3 text-[15px]">
              {decisions
                .filter((x) => x.domain === "training")
                .slice(0, 4)
                .map((x) => (
                  <li key={x.id}>
                    <span className="font-medium">{x.title}.</span> <span className="text-slate">{x.rationale}</span>
                  </li>
                ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}

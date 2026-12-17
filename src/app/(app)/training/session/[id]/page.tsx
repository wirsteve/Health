import Link from "next/link";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db/client";
import { sessionView } from "@/server/services/briefings";
import { WorkoutHero, type SessionVM } from "@/components/workout-hero";
import { RestTimer } from "@/components/rest-timer";
import { getExercise } from "@/core/training/exercises";
import { videoSearchUrl } from "@/core/training/trainer";
import type { RoutineDef, RoutineBlock } from "@/core/types";
import { getSafetyStatus, today } from "@/server/services/profile";
import { feelsFor, learnedMoves, routinesForPlanned } from "@/server/services/training";
import { MoveDemo } from "@/components/move-demo";
import { MoveFeel } from "@/components/move-feel";
import type { Feel } from "@/core/training/move-feel";
import { GuidedWorkout } from "@/components/guided-workout";
import { guidedSteps } from "@/core/training/guided";
import { lastTimeFor } from "@/server/services/guided";

export const dynamic = "force-dynamic";

function dose(b: RoutineBlock) {
  const per = b.perSide ? " each side" : "";
  const work = b.reps ? `${b.reps} reps${per}` : b.seconds ? `${b.seconds} s${per}` : "";
  return (b.sets > 1 ? `${b.sets} sets × ${work}` : work) + (b.load ? `, ${b.load}` : "");
}

/** Answers to "how did it feel?" for the main workout: only for strength, once the day has come. */
interface FeelProps {
  plannedId: number;
  answers: Record<string, Feel>;
  notes: Record<string, string>;
}

function Routine({ r, label, learned, feel }: { r: RoutineDef; label: string; learned: Set<string>; feel?: FeelProps }) {
  return (
    <section aria-label={label}>
      <h2 className="section-title">
        {label}: {r.title} <span className="num font-normal text-slate">({r.minutes} min)</span>
      </h2>
      <ol className="group-list">
        {r.blocks.map((b, i) => {
          const e = getExercise(b.exerciseKey);
          if (!e) return null;
          const easier = e.easier ? getExercise(e.easier) : undefined;
          const isNew = !learned.has(b.exerciseKey);
          return (
            <li key={`${b.exerciseKey}-${i}`} className="px-4 py-3">
              <details open={isNew}>
                <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
                  <span>
                    <span className="block font-semibold">
                      {e.name}
                      {isNew && <span className="ml-2 rounded bg-caution-wash px-1.5 py-0.5 align-middle text-[12px] font-medium">New move</span>}
                    </span>
                    <span className="num text-[15px] text-slate">{dose(b)}</span>
                  </span>
                  <span className="text-[13px] text-spruce">Show me</span>
                </summary>
                <div className="mt-2 space-y-2 text-[15px]">
                  <MoveDemo exerciseKey={b.exerciseKey} name={e.name} className="max-w-[260px]" />
                  <p>{e.whatItIs}</p>
                  <ol className="list-decimal space-y-1 pl-5">
                    {e.howTo.map((h) => (
                      <li key={h}>{h}</li>
                    ))}
                  </ol>
                  {e.cues.length > 0 && <p className="text-slate">Think: {e.cues.join("; ")}.</p>}
                  {e.commonMistakes.length > 0 && <p className="text-slate">Avoid: {e.commonMistakes.join("; ")}.</p>}
                  {easier && <p>Too hard or uncomfortable? Do {easier.name.toLowerCase()} instead.</p>}
                  <p>
                    <a href={videoSearchUrl(e.name)} target="_blank" rel="noopener noreferrer" className="font-semibold text-spruce">
                      Find a video of this move
                    </a>{" "}
                    <span className="text-slate">(a YouTube search; pick one from a qualified trainer)</span>
                  </p>
                  {e.safetyNotes?.map((n) => (
                    <p key={n} className="text-alert">
                      {n}
                    </p>
                  ))}
                </div>
              </details>
              {feel?.notes[b.exerciseKey] && <p className="mt-2 rounded-lg bg-wash px-3 py-2 text-[14px]">{feel.notes[b.exerciseKey]}</p>}
              {b.sets > 1 && b.restSec > 0 && (
                <div className="mt-2">
                  <RestTimer seconds={b.restSec} />
                </div>
              )}
              {feel && <MoveFeel plannedId={feel.plannedId} exerciseKey={b.exerciseKey} name={e.name} initial={feel.answers[b.exerciseKey]} />}
            </li>
          );
        })}
      </ol>
      {r.notes.length > 0 && (
        <ul className="hint mt-2 space-y-1 text-[14px]">
          {r.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [row] = await getDb().select().from(schema.plannedWorkouts).where(eq(schema.plannedWorkouts.id, Number(id)));
  if (!row) notFound();
  const s = (await sessionView(row)) as unknown as SessionVM;
  const safety = await getSafetyStatus();
  const [r, learned, answers, now] = await Promise.all([routinesForPlanned(row), learnedMoves(row.date), feelsFor(row.id), today()]);
  const feel: FeelProps | undefined = r.main?.kind === "strength" && row.date <= now && !safety.hold ? { plannedId: row.id, answers, notes: r.feelNotes } : undefined;
  // The guided workout (D-065): today's (or a missed earlier) session that isn't done yet.
  // Still rendered once done, so the confirmation survives the refresh after saving (the panel hides itself on a fresh load).
  const steps = !safety.hold && row.date <= now && (row.status === "planned" || row.status === "completed") && r.main ? guidedSteps(r) : [];
  const lastTime = steps.length ? await lastTimeFor([...new Set(steps.map((x) => x.exerciseKey))], row.date) : {};

  return (
    <div className="space-y-5 pt-4">
      <Link href="/training" className="text-[15px] text-spruce">
        Back to Training
      </Link>
      {safety.hold ? (
        <p role="alert" className="rounded-lg border-2 border-alert bg-paper p-4 font-semibold text-alert">
          Workouts are paused for safety. See the Today tab for details.
        </p>
      ) : (
        <WorkoutHero s={s} primary guided />
      )}
      {steps.length > 0 && <GuidedWorkout plannedId={row.id} steps={steps} lastTime={lastTime} done={row.status !== "planned"} />}
      {r.warmup && <Routine r={r.warmup} label="Warm-up" learned={learned} />}
      {r.main && <Routine r={r.main} label={s.kind === "strength" ? "Workout" : "Routine"} learned={learned} feel={feel} />}
      {r.cooldown && <Routine r={r.cooldown} label="Cool-down" learned={learned} />}
    </div>
  );
}

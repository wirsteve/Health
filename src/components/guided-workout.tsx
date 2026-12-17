"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { MoveDemo } from "@/components/move-demo";
import { suggestedFeel, setsLine, type GuidedStep, type LoggedSet } from "@/core/training/guided";
import type { Feel } from "@/core/training/move-feel";

type Phase = "intro" | "step" | "rest" | "summary" | "saved";
const FEEL_LABEL: Record<Feel, string> = { easy: "Too easy", right: "About right", hard: "Too hard" };
const RPE_WORDS: Record<number, string> = { 1: "Barely anything", 3: "Easy", 5: "Moderate", 7: "Hard", 9: "Very hard", 10: "All out" };

function doseText(s: GuidedStep) {
  const side = s.perSide ? " each side" : "";
  return s.reps != null ? `${s.reps} reps${side}` : s.seconds != null ? `${s.seconds} seconds${side}` : "";
}

/** Keep the phone's screen on while the workout runs, where the browser allows it. */
function useWakeLock(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    (navigator as Navigator & { wakeLock: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock.request("screen").then(
      (l) => (lock = l),
      () => undefined,
    );
    return () => void lock?.release().catch(() => undefined);
  }, [on]);
}

/**
 * The guided workout (D-065): one set at a time with the dose, a cue, what he
 * did last time and an easier version; the rest timer runs by itself between
 * sets; at the end, logged reps suggest how each move felt and one save logs
 * everything.
 */
export function GuidedWorkout({ plannedId, steps, lastTime, done = false }: { plannedId: number; steps: GuidedStep[]; lastTime: Record<string, string>; done?: boolean }) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>("intro");
  const [i, setI] = useState(0);
  const [startedAt, setStartedAt] = useState(0);
  const [log, setLog] = useState<Record<string, LoggedSet>>({});
  const [easierFor, setEasierFor] = useState<string[]>([]);
  const [reps, setReps] = useState<number>(steps[0]?.reps ?? 0);
  const [hold, setHold] = useState<number | null>(null);
  const [rest, setRest] = useState(0);
  const [feels, setFeels] = useState<Record<string, Feel>>({});
  const [rpe, setRpe] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const top = useRef<HTMLElement>(null);
  useWakeLock(phase === "step" || phase === "rest");

  const step = steps[i];
  const easier = step && easierFor.includes(step.exerciseKey) ? step.easier : null;

  function go(next: number, latest: Record<string, LoggedSet> = log) {
    if (next >= steps.length) return finish(latest);
    setI(next);
    setReps(steps[next]!.reps ?? 0);
    setHold(null);
    setPhase("step");
  }

  function record(entry: Partial<LoggedSet>) {
    if (!step) return;
    const k = `${step.exerciseKey}:${step.set}`;
    const next = { ...log, [k]: { exerciseKey: step.exerciseKey, set: step.set, reps: step.reps != null ? reps : null, seconds: step.seconds, easier: Boolean(easier), ...entry } };
    setLog(next);
    if (step.restSec > 0) {
      setRest(step.restSec);
      setPhase("rest");
    } else go(i + 1, next);
  }

  function skipMove() {
    if (!step) return;
    let n = i + 1;
    while (n < steps.length && steps[n]!.exerciseKey === step.exerciseKey && steps[n]!.part === step.part) n++;
    go(n);
  }

  function finish(latest: Record<string, LoggedSet> = log) {
    // Suggest how each rated move felt from what was logged; he can change it.
    const suggested: Record<string, Feel> = {};
    for (const s of steps.filter((x) => x.rated)) {
      if (suggested[s.exerciseKey]) continue;
      const f = suggestedFeel(s, Object.values(latest).filter((l) => l.exerciseKey === s.exerciseKey));
      if (f) suggested[s.exerciseKey] = f;
    }
    setFeels((f) => ({ ...suggested, ...f }));
    setPhase("summary");
  }

  // Rest countdown, advancing by itself at zero.
  useEffect(() => {
    if (phase !== "rest") return;
    const t = setTimeout(() => {
      if (rest > 1) return setRest(rest - 1);
      if ("vibrate" in navigator) navigator.vibrate?.(200);
      go(i + 1);
    }, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, rest]);

  // Timed holds.
  useEffect(() => {
    if (hold == null || phase !== "step") return;
    if (hold <= 0) {
      if ("vibrate" in navigator) navigator.vibrate?.([120, 80, 120]);
      return;
    }
    const t = setTimeout(() => setHold((h) => (h == null ? h : h - 1)), 1000);
    return () => clearTimeout(t);
  }, [hold, phase]);

  useEffect(() => {
    if (phase !== "intro") top.current?.scrollIntoView({ block: "start" });
  }, [phase, i]);

  const minutes = startedAt ? Math.max(1, Math.round((Date.now() - startedAt) / 60_000)) : 1;
  const rated = useMemo(() => [...new Map(steps.filter((s) => s.rated).map((s) => [s.exerciseKey, s])).values()], [steps]);
  const loggedSets = Object.values(log);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/training/finish", { body: { plannedId, minutes, rpe, sets: loggedSets, feels } });
      setSaved(`Saved: ${minutes} minutes, ${loggedSets.length} ${loggedSets.length === 1 ? "set" : "sets"}. Your next session follows from how it went.`);
      setPhase("saved");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  // A session already done shows nothing, unless it was just saved here.
  if (!steps.length || (done && phase === "intro")) return null;

  const progress = phase === "summary" || phase === "saved" ? steps.length : i;
  return (
    <section ref={top} aria-label="Guided workout" className="scroll-mt-4 rounded-lg bg-paper p-5">
      {phase === "intro" && (
        <div className="space-y-3">
          <h2 className="text-[1.5rem] leading-tight">Do it with me</h2>
          <p className="text-[15px]">One set at a time: what to do, one thing to think about, and the rest timer between sets. Log your reps as you go and the next session adjusts.</p>
          <button
            type="button"
            className="btn w-full"
            onClick={() => {
              setStartedAt(Date.now());
              go(0);
            }}
          >
            Start guided workout
          </button>
        </div>
      )}

      {(phase === "step" || phase === "rest") && step && (
        <div className="mb-3">
          <div className="flex items-baseline justify-between text-[13px] text-slate">
            <span>{step.part}</span>
            <span className="num">
              {progress + 1} of {steps.length}
            </span>
          </div>
          <div role="progressbar" aria-label="Workout progress" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={progress} className="mt-1 h-1.5 overflow-hidden rounded-full bg-wash">
            <div className="h-full rounded-full bg-spruce" style={{ width: `${Math.round((progress / steps.length) * 100)}%` }} />
          </div>
        </div>
      )}

      {phase === "step" && step && (
        <div className="space-y-3">
          <div>
            <p className="text-[14px] text-slate">
              Set {step.set} of {step.sets}
            </p>
            <h2 className="text-[2rem] leading-[1.05]">{easier ? easier.name : step.name}</h2>
            <p className="num mt-1 text-[1.35rem]">{doseText(step)}</p>
            {step.load && !easier && <p className="text-[14px] text-slate">{step.load}</p>}
          </div>
          {lastTime[step.exerciseKey] && !easier && (
            <p className="text-[15px]">
              Last time: <span className="num font-semibold">{lastTime[step.exerciseKey]}</span>. Match it, or one more with good form.
            </p>
          )}
          {easier ? <p className="rounded-md bg-wash px-3 py-2 text-[15px]">Easier version. {easier.tip}</p> : step.cue && <p className="rounded-md bg-wash px-3 py-2 text-[15px]">Think: {step.cue}</p>}
          <details className="text-[15px]">
            <summary className="cursor-pointer font-medium text-spruce">Show me</summary>
            <MoveDemo exerciseKey={easier ? easier.key : step.exerciseKey} name={easier ? easier.name : step.name} className="mt-2 max-w-[240px]" />
          </details>

          {step.reps != null && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-[15px] font-medium" id={`reps-${i}`}>
                Reps done
              </span>
              <div className="flex items-center gap-2" role="group" aria-labelledby={`reps-${i}`}>
                <button type="button" className="btn-quiet h-11 w-11 text-[1.3rem]" aria-label="One fewer rep" onClick={() => setReps((r) => Math.max(0, r - 1))}>
                  −
                </button>
                <output className="num w-10 text-center text-[1.6rem]" aria-live="polite">
                  {reps}
                </output>
                <button type="button" className="btn-quiet h-11 w-11 text-[1.3rem]" aria-label="One more rep" onClick={() => setReps((r) => Math.min(200, r + 1))}>
                  +
                </button>
              </div>
            </div>
          )}

          {step.seconds != null && hold == null && (
            <button type="button" className="btn-quiet w-full" onClick={() => setHold(step.seconds!)}>
              Start {step.seconds}-second timer{step.perSide ? " (first side)" : ""}
            </button>
          )}
          {step.seconds != null && hold != null && (
            <p className="num text-center text-[2.4rem]" aria-live="polite">
              {hold > 0 ? `${hold}s` : step.perSide ? "Switch sides" : "Done"}
            </p>
          )}

          <button type="button" className="btn w-full" onClick={() => record(step.seconds != null && hold != null && hold > 0 ? { seconds: step.seconds - hold } : {})}>
            {i === steps.length - 1 ? "Finish" : "Set done"}
          </button>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-[15px]">
            {step.easier && !easier && (
              <button type="button" className="font-medium text-spruce" onClick={() => setEasierFor((e) => [...e, step.exerciseKey])}>
                Too hard? Easier version
              </button>
            )}
            <button type="button" className="font-medium text-slate" onClick={skipMove}>
              Skip this move
            </button>
            <button type="button" className="font-medium text-slate" onClick={() => finish()}>
              End workout
            </button>
          </div>
        </div>
      )}

      {phase === "rest" && step && (
        <div className="space-y-3 text-center">
          <p className="text-[15px] text-slate">Rest</p>
          <p className="num text-[3.4rem] leading-none" aria-live="polite" aria-atomic="true">
            {rest}s
          </p>
          {steps[i + 1] && (
            <p className="text-[15px]">
              Next: {steps[i + 1]!.name}, set {steps[i + 1]!.set} of {steps[i + 1]!.sets}
            </p>
          )}
          <button type="button" className="btn-quiet w-full" onClick={() => go(i + 1)}>
            Skip rest
          </button>
        </div>
      )}

      {phase === "summary" && (
        <div className="space-y-4">
          <div>
            <h2 className="text-[1.6rem] leading-tight">Nice work</h2>
            <p className="num text-[15px] text-slate">
              {minutes} {minutes === 1 ? "minute" : "minutes"}, {loggedSets.length} {loggedSets.length === 1 ? "set" : "sets"} logged
            </p>
          </div>
          {rated.map((s) => {
            const sets = loggedSets.filter((l) => l.exerciseKey === s.exerciseKey);
            const line = setsLine(sets);
            // Only moves he actually did get asked how they felt.
            if (!sets.length) return null;
            return (
              <div key={s.exerciseKey}>
                <p className="font-semibold">{s.name}</p>
                <p className="text-[14px] text-slate">{line ? `You did ${line}; the plan said ${doseText(s)}.` : "Done."}</p>
                <div role="group" aria-label={`How did ${s.name} feel?`} className="mt-1 flex gap-2">
                  {(Object.keys(FEEL_LABEL) as Feel[]).map((f) => (
                    <button key={f} type="button" aria-pressed={feels[s.exerciseKey] === f} onClick={() => setFeels((x) => ({ ...x, [s.exerciseKey]: f }))} className={`flex-1 rounded-lg px-2 py-2 text-[14px] font-semibold ${feels[s.exerciseKey] === f ? "bg-spruce text-on-accent" : "bg-wash text-ink"}`}>
                      {FEEL_LABEL[f]}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
          {rated.some((s) => loggedSets.some((l) => l.exerciseKey === s.exerciseKey)) && <p className="hint text-[13px]">Pre-filled from your reps: 2 or more over on every set reads as too easy; the easier version, or 3 or more short, as too hard. Change any that&apos;s wrong.</p>}
          <div>
            <p className="font-semibold">How hard was the whole workout?</p>
            <div role="group" aria-label="Effort, 1 to 10" className="mt-1 grid grid-cols-5 gap-1.5">
              {Array.from({ length: 10 }, (_, n) => n + 1).map((n) => (
                <button key={n} type="button" aria-pressed={rpe === n} aria-label={`${n}${RPE_WORDS[n] ? `, ${RPE_WORDS[n]}` : ""}`} onClick={() => setRpe(n)} className={`num rounded-lg py-2 text-[15px] font-semibold ${rpe === n ? "bg-spruce text-on-accent" : "bg-wash text-ink"}`}>
                  {n}
                </button>
              ))}
            </div>
            <p className="hint mt-1 text-[13px]">{rpe ? (RPE_WORDS[rpe] ?? (rpe < 5 ? "Easy" : rpe < 7 ? "Moderate" : "Hard")) : "1 is barely anything, 10 is all out. Most beginner sessions land around 4–6."}</p>
          </div>
          <button type="button" className="btn w-full" disabled={busy} onClick={save}>
            {busy ? "Saving…" : "Save workout"}
          </button>
          {error && (
            <p role="alert" className="text-[14px] text-alert">
              {error}
            </p>
          )}
        </div>
      )}

      {phase === "saved" && (
        <div className="space-y-3">
          <p role="status" className="text-[15px] font-semibold">
            {saved}
          </p>
          <Link href="/today" className="btn-quiet w-full">
            Back to Today
          </Link>
        </div>
      )}

      {(phase === "step" || phase === "rest") && (
        <p className="mt-4 text-[13px] text-slate">Stop straight away for chest pain, faintness or unusual breathlessness. If it doesn&apos;t pass quickly, call 911.</p>
      )}
    </section>
  );
}

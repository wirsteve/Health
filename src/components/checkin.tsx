"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { Scale } from "./ui/choice";
import { SYMPTOM_CODES } from "@/core/safety/symptoms";

const SYMPTOMS = SYMPTOM_CODES.filter((c) => c.id !== "sharp_joint_pain").map((c) => ({ id: c.id, label: c.label.charAt(0).toUpperCase() + c.label.slice(1) }));

interface Result {
  readiness: { status: string; message: string; reasons: string[] } | null;
  adjustments: string[];
  safetyMessage: string | null;
}

export function MorningCheckin() {
  const router = useRouter();
  const [sleep, setSleep] = useState("7");
  const [energy, setEnergy] = useState<number | null>(null);
  const [soreness, setSoreness] = useState<number | null>(null);
  const [stress, setStress] = useState<number | null>(null);
  const [pain, setPain] = useState(false);
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [showSymptoms, setShowSymptoms] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<Result>("/api/checkins", { body: { kind: "morning", sleepHours: Number(sleep) || null, energy, soreness, stress, pain, symptoms } });
      setResult(r);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (result) {
    return (
      <section className="rounded-lg bg-paper p-4" role="status">
        {result.safetyMessage ? (
          <p className="font-semibold text-alert">{result.safetyMessage}</p>
        ) : (
          <>
            <p className="font-semibold">{result.readiness?.message ?? "Thanks — logged."}</p>
            {result.adjustments.length > 0 && <p className="hint mt-1">{result.adjustments.join(" ")}</p>}
          </>
        )}
      </section>
    );
  }

  return (
    <section className="rounded-lg bg-paper p-4" aria-labelledby="checkin-title">
      <h2 id="checkin-title" className="text-[1.4rem]">
        How are you this morning?
      </h2>
      <p className="hint mb-4 text-[14px]">Thirty seconds. Today&apos;s workout adapts to your answers.</p>
      <div className="space-y-4">
        <label className="flex items-center justify-between gap-3">
          <span className="text-[15px] font-medium">Hours of sleep</span>
          <input className="field num w-24 text-center text-xl" inputMode="decimal" value={sleep} onChange={(e) => setSleep(e.target.value)} />
        </label>
        <Scale label="Energy" min={1} max={5} value={energy} onChange={setEnergy} lowLabel="Drained" highLabel="Great" />
        <Scale label="Muscle soreness" min={0} max={10} value={soreness} onChange={setSoreness} lowLabel="None" highLabel="Very sore" />
        <Scale label="Stress" min={1} max={5} value={stress} onChange={setStress} lowLabel="Calm" highLabel="Very high" />
        <label className="flex items-center gap-3 text-[15px]">
          <input type="checkbox" className="h-5 w-5 accent-[var(--color-spruce)]" checked={pain} onChange={(e) => setPain(e.target.checked)} />
          Sharp or joint pain (not normal soreness)
        </label>
        <button type="button" className="text-[15px] font-medium text-slate underline-offset-2 hover:underline" aria-expanded={showSymptoms} onClick={() => setShowSymptoms(!showSymptoms)}>
          {showSymptoms ? "Hide" : "Any of these?"} Chest pain, dizziness, palpitations…
        </button>
        {showSymptoms && (
          <fieldset className="space-y-2">
            <legend className="sr-only">Symptoms</legend>
            {SYMPTOMS.map((s) => (
              <label key={s.id} className="flex items-center gap-3 text-[15px]">
                <input type="checkbox" className="h-5 w-5 accent-[var(--color-alert)]" checked={symptoms.includes(s.id)} onChange={(e) => setSymptoms(e.target.checked ? [...symptoms, s.id] : symptoms.filter((x) => x !== s.id))} />
                {s.label}
              </label>
            ))}
          </fieldset>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-3 text-[14px] text-alert">
          {error}
        </p>
      )}
      <button className="btn mt-4 w-full" onClick={submit} disabled={busy}>
        {busy ? "Saving…" : "Save check-in"}
      </button>
    </section>
  );
}

export function RateWorkout({ workout }: { workout: { id: number; title: string; minutes: number } }) {
  const router = useRouter();
  const [rpe, setRpe] = useState<number | null>(null);
  const [soreness, setSoreness] = useState<number | null>(null);
  const [pain, setPain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function submit() {
    if (!rpe) return;
    setBusy(true);
    try {
      const r = await api<Result>(`/api/workouts/${workout.id}`, { method: "PATCH", body: { rpe, soreness: soreness ?? undefined, pain } });
      setMsg(r.safetyMessage ?? "Saved. This helps decide when you're ready for more.");
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="rounded-lg bg-paper p-4" aria-label="Rate your workout">
      <h2 className="text-[1.3rem]">How did &ldquo;{workout.title}&rdquo; feel?</h2>
      <p className="hint mb-3 text-[14px]">{workout.minutes} minutes. 1 = very easy, 10 = all-out.</p>
      {msg ? (
        <p role="status">{msg}</p>
      ) : (
        <div className="space-y-4">
          <Scale label="Effort" min={1} max={10} value={rpe} onChange={setRpe} />
          <Scale label="Soreness now" min={0} max={10} value={soreness} onChange={setSoreness} />
          <label className="flex items-center gap-3 text-[15px]">
            <input type="checkbox" className="h-5 w-5" checked={pain} onChange={(e) => setPain(e.target.checked)} />
            Any sharp or joint pain
          </label>
          <button className="btn w-full" disabled={!rpe || busy} onClick={submit}>
            Save
          </button>
        </div>
      )}
    </section>
  );
}

export function SafetyHold({ reason }: { reason: string | null }) {
  const router = useRouter();
  const [resolved, setResolved] = useState(false);
  const [checked, setChecked] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const screening = reason === "screening";
  async function resume() {
    try {
      const r = await api<{ cleared: boolean; message: string }>("/api/training/action", { body: { action: "clear_hold", symptomsResolved: resolved, sawClinicianOrNotNeeded: checked } });
      setMsg(r.message);
      if (r.cleared) router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  return (
    <section className="rounded-lg border-2 border-alert bg-paper p-4" role="alert">
      <h2 className="text-[1.5rem] text-alert">Workouts are paused</h2>
      <p className="mt-1 text-[15px]">
        {screening ? "Your health answers suggest seeing a clinician before starting exercise. Once you've been cleared, confirm it in Settings → Health." : "You reported a symptom that needs attention before exercising again."}
      </p>
      <p className="mt-2 text-[15px] font-semibold">If you have chest pain, trouble breathing, fainting, or signs of a stroke, call 911 now.</p>
      {!screening && (
        <div className="mt-3 space-y-2 text-[15px]">
          <label className="flex items-center gap-3">
            <input type="checkbox" className="h-5 w-5" checked={resolved} onChange={(e) => setResolved(e.target.checked)} /> The symptoms have fully gone
          </label>
          <label className="flex items-center gap-3">
            <input type="checkbox" className="h-5 w-5" checked={checked} onChange={(e) => setChecked(e.target.checked)} /> A clinician checked me, or it was clearly unrelated (e.g. a cold that&apos;s over)
          </label>
          <button className="btn-quiet" disabled={!resolved || !checked} onClick={resume}>
            Resume gently
          </button>
          {msg && <p>{msg}</p>}
        </div>
      )}
    </section>
  );
}

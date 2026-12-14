"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { Chips, Field } from "./ui/choice";

export function WeekActions() {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(action: "reschedule" | "regenerate") {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ message?: string }>("/api/training/action", { body: { action } });
      setMsg(r?.message ?? (action === "reschedule" ? "The rest of your week has been rearranged." : "This week has been rebuilt."));
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button className="btn-quiet" disabled={busy} onClick={() => run("reschedule")}>
          Fit missed sessions into the rest of the week
        </button>
        <button className="btn-quiet" disabled={busy} onClick={() => run("regenerate")}>
          Rebuild this week
        </button>
      </div>
      {msg && (
        <p role="status" className="text-[15px]">
          {msg}
        </p>
      )}
    </div>
  );
}

const DISCIPLINES = [
  { value: "cycling", label: "Bike" },
  { value: "strength", label: "Strength" },
  { value: "walking", label: "Walk" },
  { value: "stretching", label: "Stretch" },
  { value: "yoga", label: "Yoga" },
  { value: "running", label: "Run" },
  { value: "other", label: "Other" },
];

export function LogWorkout() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [discipline, setDiscipline] = useState("walking");
  const [minutes, setMinutes] = useState("20");
  const [rpe, setRpe] = useState("");
  const [title, setTitle] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  async function save() {
    setMsg(null);
    try {
      await api("/api/workouts", { body: { discipline, minutes: Number(minutes), rpe: rpe ? Number(rpe) : null, title: title || undefined } });
      setMsg("Logged.");
      setOpen(false);
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  if (!open)
    return (
      <div>
        <button className="btn-quiet" onClick={() => setOpen(true)}>
          Log a workout by hand
        </button>
        {msg && <span className="ml-3 text-[15px]">{msg}</span>}
      </div>
    );
  return (
    <div className="space-y-3 rounded-lg bg-paper p-4">
      <p className="text-[15px] font-medium">What did you do?</p>
      <Chips options={DISCIPLINES} value={[discipline]} onChange={(v) => setDiscipline(v[0] ?? discipline)} label="What did you do?" />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Minutes">
          <input className="field num" inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        </Field>
        <Field label="Effort 1–10 (optional)">
          <input className="field num" inputMode="numeric" value={rpe} onChange={(e) => setRpe(e.target.value)} />
        </Field>
      </div>
      <Field label="Name (optional)">
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Walk with the kids" />
      </Field>
      {msg && <p className="text-[14px] text-alert">{msg}</p>}
      <div className="flex gap-2">
        <button className="btn" onClick={save} disabled={!Number(minutes)}>
          Save workout
        </button>
        <button className="btn-quiet" onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export function PelotonSync({ connected, canStack = false }: { connected: boolean; canStack?: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!connected) return null;
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-3">
      <button
        className="btn-quiet"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          try {
            const r = await api<{ ok: boolean; imported?: number; error?: string }>("/api/peloton", { body: { action: "sync" } });
            setMsg(r.ok ? `Synced: ${r.imported ?? 0} new.` : (r.error ?? "Sync failed."));
            router.refresh();
          } catch (e) {
            setMsg((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Syncing…" : "Sync Peloton now"}
      </button>
      {canStack && (
        <button
          className="btn-quiet"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const r = await api<{ ok: boolean; error?: string; numClasses?: number }>("/api/peloton", { body: { action: "stack" } });
              setMsg(r.ok ? "Today's classes are in your Peloton stack." : (r.error ?? "Couldn't update the stack."));
            } catch (e) {
              setMsg((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          Add today&apos;s classes to my stack
        </button>
      )}
      {msg && <span className="text-[14px]">{msg}</span>}
    </span>
  );
}

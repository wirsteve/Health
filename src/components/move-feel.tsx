"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

type Feel = "easy" | "right" | "hard";
const LABEL: Record<Feel, string> = { easy: "Too easy", right: "About right", hard: "Too hard" };
const NEXT: Record<Feel, string> = {
  easy: "Got it. Say too easy again next time and you get more.",
  right: "Got it. Same again next time.",
  hard: "Got it. Next time is a bit easier.",
};

/** "How did it feel?" for one move. The answer sets the next session's dose. */
export function MoveFeel({ plannedId, exerciseKey, name, initial }: { plannedId: number; exerciseKey: string; name: string; initial?: Feel }) {
  const [feel, setFeel] = useState<Feel | undefined>(initial);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  async function pick(f: Feel) {
    const next = feel === f ? null : f;
    setBusy(true);
    setError("");
    try {
      await api("/api/training/feel", { body: { plannedId, exerciseKey, feel: next } });
      setFeel(next ?? undefined);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save that. Try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-2">
      <p className="text-[14px] text-slate">How did it feel?</p>
      <div role="group" aria-label={`How did ${name} feel?`} className="mt-1 flex gap-2">
        {(Object.keys(LABEL) as Feel[]).map((f) => (
          <button key={f} type="button" disabled={busy} aria-pressed={feel === f} onClick={() => pick(f)} className={`flex-1 rounded-lg px-2 py-2 text-[14px] font-semibold ${feel === f ? "bg-spruce text-on-accent" : "bg-wash text-ink"}`}>
            {LABEL[f]}
          </button>
        ))}
      </div>
      {feel && !error && (
        <p role="status" className="mt-1 text-[14px] text-slate">
          {NEXT[feel]}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-1 text-[14px] text-alert">
          {error}
        </p>
      )}
    </div>
  );
}

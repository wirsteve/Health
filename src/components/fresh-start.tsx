"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";

const PHRASE = "start fresh";

/** Restart the program from today (D-067). Measurements stay; only the abandoned plan is cleared. */
export function FreshStart({ level, startedOn }: { level: number; startedOn: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  return (
    <div className="space-y-2 text-[15px]">
      <p>
        Level {level}
        {startedOn ? `, started ${new Date(`${startedOn}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}` : ""}.
      </p>
      <p className="hint text-[13px]">
        Haven&apos;t been training? Start fresh puts you back at level 1 from today, clears earlier planned sessions that didn&apos;t happen so they stop counting as missed, and measures weight progress from your latest weigh-in. Workouts you did, weigh-ins, sleep, steps, food and check-ins are all kept.
      </p>
      {!open ? (
        <button className="btn-quiet" onClick={() => setOpen(true)}>
          Start fresh
        </button>
      ) : (
        <form
          className="space-y-2"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setMsg(null);
            try {
              const r = await api<{ clearedPlanned: number }>("/api/training/action", { body: { action: "fresh_start", confirm: PHRASE } });
              setMsg(`Done. Level 1 starts today${r.clearedPlanned ? `, and ${r.clearedPlanned} missed session${r.clearedPlanned === 1 ? " was" : "s were"} cleared` : ""}.`);
              setOpen(false);
              setTyped("");
              router.refresh();
            } catch {
              setMsg("Couldn't start fresh. Try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <label className="block text-[13px]" htmlFor="fresh-start-confirm">
            Type <span className="font-semibold">{PHRASE}</span> to confirm
          </label>
          <input id="fresh-start-confirm" className="field w-full" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
          <div className="flex gap-2">
            <button type="submit" className="btn" disabled={busy || typed.trim().toLowerCase() !== PHRASE}>
              {busy ? "Starting…" : "Start fresh"}
            </button>
            <button type="button" className="btn-quiet" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {msg && (
        <p role="status" className="text-[13px] text-slate">
          {msg}
        </p>
      )}
    </div>
  );
}

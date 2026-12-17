"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { OBSTACLES } from "@/core/training/obstacles";
import { WORKOUT_CUES } from "@/core/training/adherence";

interface Reply {
  text: string;
  action: "busy_week" | "pick_cue" | null;
}

/** "What got in the way?" after a planned workout didn't happen (D-063). One tap, then a next step that fits. */
export function MissedCheck({ miss, today }: { miss: { plannedId: number; date: string; title: string }; today: string }) {
  const [reply, setReply] = useState<Reply | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function pick(reason: string) {
    setBusy(true);
    setErr(null);
    try {
      setReply((await api<{ reply: Reply }>("/api/training/obstacle", { body: { plannedId: miss.plannedId, reason } })).reply);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const title = miss.title.charAt(0).toLowerCase() + miss.title.slice(1);
  const weekday = new Date(`${miss.date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
  const heading = miss.date === yesterdayOf(today) ? `Yesterday's ${title} didn't happen` : `${miss.title} on ${weekday} didn't happen`;
  return (
    <section className="rounded-lg bg-paper p-4" aria-labelledby="missed-title">
      <h2 id="missed-title" className="text-[1.3rem]">
        {heading}
      </h2>
      {!reply ? (
        <>
          <p className="hint mb-3 text-[14px]">No catching up needed. What got in the way? One tap helps the coach plan around it.</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label="What got in the way?">
            {OBSTACLES.map((o) => (
              <button key={o.key} type="button" disabled={busy} onClick={() => pick(o.key)} className="rounded-lg bg-wash px-3 py-2 text-[14px] font-semibold text-ink">
                {o.label}
              </button>
            ))}
          </div>
          {err && (
            <p role="alert" className="mt-2 text-[14px] text-alert">
              {err}
            </p>
          )}
        </>
      ) : (
        <div className="mt-2 space-y-3 text-[15px]">
          <p role="status">{reply.text}</p>
          {reply.action === "busy_week" && <BusyWeekButton on={false} />}
          {reply.action === "pick_cue" && <CuePicker current={null} refresh={false} />}
        </div>
      )}
    </section>
  );
}

const yesterdayOf = (d: string) => {
  const x = new Date(`${d}T12:00:00Z`);
  x.setUTCDate(x.getUTCDate() - 1);
  return x.toISOString().slice(0, 10);
};

/** Turn this week's busy setting on or off: every remaining session shrinks to the busy-day length. */
export function BusyWeekButton({ on, minutes, quiet }: { on: boolean; minutes?: number; quiet?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  async function toggle() {
    setBusy(true);
    try {
      const r = await api<{ busyWeekOf: string | null; minutes: number }>("/api/training/busy-week", { body: { on: !on } });
      setMsg(r.busyWeekOf ? `Done. The rest of this week's sessions are at most ${r.minutes} minutes. Next week goes back to normal by itself.` : "Done. The rest of this week is back to your usual plan.");
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (msg) return <p role="status">{msg}</p>;
  return (
    <button type="button" className={on || quiet ? "btn-quiet w-full" : "btn w-full"} disabled={busy} onClick={toggle}>
      {on ? "End the busy week" : `Make this a busy week${minutes ? ` (${minutes}-minute sessions)` : ""}`}
    </button>
  );
}

/** When the workout usually happens; the coach sends a reminder then if today's workout is still to do. */
/** `refresh: false` inside the missed-workout card, which a refresh would remove before its answer is read. */
export function CuePicker({ current, refresh = true }: { current: { key: string; time: string } | null; refresh?: boolean }) {
  const router = useRouter();
  const [key, setKey] = useState(current?.key ?? null);
  const [time, setTime] = useState(current?.time ?? null);
  const [msg, setMsg] = useState<string | null>(null);
  async function save(k: string | null, t?: string) {
    try {
      const r = await api<{ cue: { key: string; time: string } | null }>("/api/training/cue", { body: { key: k, time: t } });
      setKey(r.cue?.key ?? null);
      setTime(r.cue?.time ?? null);
      setMsg(r.cue ? `Reminder set for ${r.cue.time}, on days with a workout still to do.` : "Reminder turned off.");
      if (refresh) router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2" role="group" aria-label="When does your workout usually fit?">
        {WORKOUT_CUES.map((c) => (
          <button key={c.key} type="button" aria-pressed={key === c.key} onClick={() => save(c.key)} className={`rounded-lg px-3 py-2 text-[14px] font-semibold ${key === c.key ? "bg-spruce text-on-accent" : "bg-wash text-ink"}`}>
            {c.label}
          </button>
        ))}
      </div>
      {key && (
        <div className="flex items-center gap-3 text-[15px]">
          <label htmlFor="cue-time">Remind me at</label>
          <input id="cue-time" type="time" className="rounded-lg border border-line bg-paper px-2 py-1" value={time ?? ""} onChange={(e) => setTime(e.target.value)} onBlur={() => time && save(key, time)} />
          <button type="button" className="text-[14px] font-medium text-spruce" onClick={() => save(null)}>
            Turn off
          </button>
        </div>
      )}
      {key && <p className="hint text-[14px]">{WORKOUT_CUES.find((c) => c.key === key)?.plan}</p>}
      {msg && (
        <p role="status" className="text-[14px]">
          {msg}
        </p>
      )}
    </div>
  );
}

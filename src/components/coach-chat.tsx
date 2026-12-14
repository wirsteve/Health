"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/lib/client";
import { inlineRuns } from "@/lib/inline-markup";

type Action = { type: "swap_short"; plannedId: number; minutes: number; label: string } | { type: "swap_mobility"; plannedId: number; label: string } | { type: "log_food"; items: unknown[]; label: string } | { type: "open"; href: string; label: string };

export interface Msg {
  id: number | string;
  role: "user" | "assistant";
  content: string;
  meta: { source?: string; intent?: string; actions?: Action[] };
}

const STARTERS = ["I only have 15 minutes today", "My legs are sore", "What is resistance on the bike?", "Can I have pizza tonight?", "I'm eating at Chipotle", "I missed 3 workouts", "Why isn't my weight going down?", "Am I getting in better shape?"];

function Bubble({ m, onAction, done }: { m: Msg; onAction: (a: Action, key: string) => void; done: Set<string> }) {
  const mine = m.role === "user";
  const safety = m.meta.source === "safety";
  return (
    <li className={`flex ${mine ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-[16px] leading-snug ${mine ? "rounded-br-md bg-spruce text-on-accent" : safety ? "rounded-bl-md border-2 border-alert bg-paper" : "rounded-bl-md bg-paper"}`}>
        <p className="whitespace-pre-wrap">
          {inlineRuns(m.content).map((r, i) => (r.bold ? <strong key={i}>{r.text}</strong> : r.italic ? <em key={i}>{r.text}</em> : <span key={i}>{r.text}</span>))}
        </p>
        {!mine && m.meta.actions && m.meta.actions.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {m.meta.actions.map((a, i) => {
              const key = `${m.id}-${i}`;
              if (a.type === "open")
                return (
                  <Link key={key} href={a.href} className="btn-quiet py-1.5 text-[14px]">
                    {a.label}
                  </Link>
                );
              return (
                <button key={key} className="btn-quiet py-1.5 text-[14px]" disabled={done.has(key)} onClick={() => onAction(a, `${m.id}-${i}`)}>
                  {done.has(key) ? "Done" : a.label}
                </button>
              );
            })}
          </div>
        )}
        {!mine && m.meta.source === "llm" && <p className="mt-1 text-[11px] text-slate">AI-written from your data; numbers come from the app&apos;s calculations.</p>}
      </div>
    </li>
  );
}

export function CoachChat({ initial, llm }: { initial: Msg[]; llm: boolean }) {
  const router = useRouter();
  const [msgs, setMsgs] = useState<Msg[]>(initial);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Set<string>>(new Set());
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [msgs.length]);

  async function send(message: string) {
    if (!message.trim() || busy) return;
    const temp: Msg = { id: `u${Date.now()}`, role: "user", content: message, meta: {} };
    setMsgs((m) => [...m, temp]);
    setText("");
    setBusy(true);
    try {
      const r = await api<{ text: string; source: string; intent: string; actions: Action[] }>("/api/coach", { body: { message } });
      setMsgs((m) => [...m, { id: `a${Date.now()}`, role: "assistant", content: r.text, meta: { source: r.source, intent: r.intent, actions: r.actions } }]);
    } catch (e) {
      setMsgs((m) => [...m, { id: `e${Date.now()}`, role: "assistant", content: (e as Error).message, meta: {} }]);
    } finally {
      setBusy(false);
    }
  }

  async function onAction(a: Action, key: string) {
    try {
      if (a.type === "swap_short") await api("/api/training/action", { body: { action: "swap_short", plannedId: a.plannedId, minutes: a.minutes } });
      if (a.type === "swap_mobility") await api("/api/training/action", { body: { action: "swap_mobility", plannedId: a.plannedId } });
      if (a.type === "log_food") {
        const h = new Date().getHours();
        await api("/api/nutrition/log", { body: { meal: h < 10 ? "breakfast" : h < 14 ? "lunch" : h >= 17 ? "dinner" : "snack", method: "coach", items: a.items } });
      }
      setDone((d) => new Set(d).add(key));
      router.refresh();
    } catch (e) {
      setMsgs((m) => [...m, { id: `e${Date.now()}`, role: "assistant", content: (e as Error).message, meta: {} }]);
    }
  }

  return (
    <div className="flex min-h-[calc(100dvh-12rem)] flex-col">
      <ul className="flex-1 space-y-3 pb-4" aria-live="polite">
        {msgs.length === 0 && (
          <li className="text-[15px] text-slate">
            Ask about today&apos;s workout, food, soreness, or anything you&apos;re unsure about. {llm ? "" : "No AI provider is configured, so answers come from the app's built-in rules."}
          </li>
        )}
        {msgs.map((m) => (
          <Bubble key={m.id} m={m} onAction={onAction} done={done} />
        ))}
        {busy && <li className="text-[14px] text-slate">Thinking…</li>}
      </ul>
      {/* Clear the sticky composer and the tab bar when scrolling the newest message into view. */}
      <div ref={end} className="scroll-mb-[calc(9.5rem+env(safe-area-inset-bottom))]" />
      {msgs.length < 2 && (
        <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
          {STARTERS.map((s) => (
            <button key={s} className="shrink-0 rounded-full bg-wash px-3 py-1.5 text-[14px]" onClick={() => send(s)}>
              {s}
            </button>
          ))}
        </div>
      )}
      <form
        className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] flex gap-2 bg-chalk py-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        <input className="field flex-1" value={text} onChange={(e) => setText(e.target.value)} placeholder="Message your coach" aria-label="Message your coach" maxLength={2000} />
        <button className="btn" disabled={busy || !text.trim()}>
          Send
        </button>
      </form>
      <p className="pb-2 text-center text-[11px] text-slate">Not medical advice. For chest pain, fainting or trouble breathing, call 911.</p>
    </div>
  );
}

export function ClearChat() {
  const router = useRouter();
  return (
    <button
      className="text-[14px] text-slate"
      onClick={async () => {
        if (!confirm("Clear the conversation? Saved memories are kept.")) return;
        await api("/api/coach", { method: "DELETE" });
        router.refresh();
      }}
    >
      Clear chat
    </button>
  );
}

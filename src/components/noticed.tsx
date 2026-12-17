"use client";
import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import type { Pattern } from "@/core/coach/patterns";

/** What the coach has noticed in his own records (D-064): each with what it rests on, and a way to say it's wrong. */
export function Noticed({ patterns }: { patterns: Pattern[] }) {
  const router = useRouter();
  const [gone, setGone] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  async function dismiss(key: string) {
    try {
      await api("/api/patterns", { body: { key } });
      setGone((g) => [...g, key]);
      setMsg("Forgotten. The coach won't bring it up for 90 days.");
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    }
  }
  const shown = patterns.filter((p) => !gone.includes(p.key));
  return (
    <section aria-labelledby="noticed-title">
      <h2 id="noticed-title" className="section-title">
        What I&apos;ve noticed
      </h2>
      {shown.length === 0 ? (
        <p className="rounded-lg bg-paper p-4 text-[15px] text-slate">Nothing yet. After a few weeks of workouts the coach points out what works for you: the times you usually train, the days that slip, what gets in the way.</p>
      ) : (
        <ul className="group-list">
          {shown.map((p) => (
            <li key={p.key} className="space-y-1 px-4 py-3 text-[15px]">
              <p className="font-semibold">{p.title}</p>
              <p>{p.text}</p>
              {p.suggestion && (
                <Link href={p.suggestion.href} className="block font-medium text-spruce">
                  {p.suggestion.text}
                </Link>
              )}
              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="text-[13px] text-slate">Pattern from {p.basis}. Not a cause.</span>
                <button type="button" className="shrink-0 text-[13px] font-medium text-slate underline" onClick={() => dismiss(p.key)} aria-label={`That's not right: ${p.title}`}>
                  Not right
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {msg && (
        <p role="status" className="mt-2 text-[14px]">
          {msg}
        </p>
      )}
    </section>
  );
}

/** Bring back every pattern he marked "Not right". */
export function RestorePatterns() {
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-3 text-[14px]">
      <button
        type="button"
        className="font-medium text-spruce"
        onClick={() =>
          api("/api/patterns", { method: "DELETE" }).then(
            () => setMsg("Done. Forgotten patterns can show again on Training."),
            (e: Error) => setMsg(e.message),
          )
        }
      >
        Show forgotten patterns again
      </button>
      {msg && <span role="status">{msg}</span>}
    </div>
  );
}

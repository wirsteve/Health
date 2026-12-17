"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client";
import { dayLabel } from "@/lib/format";

type Content = Record<string, unknown>;
const arr = <T,>(v: unknown) => (Array.isArray(v) ? (v as T[]) : []);
const str = (v: unknown) => (typeof v === "string" ? v : null);

export function BriefingPanel({ kind, date, content }: { kind: "weekly" | "evening"; date: string; content: Content }) {
  return (
    <section className="rounded-lg bg-paper p-4" aria-label={kind === "weekly" ? "Weekly review" : "Evening review"}>
      <h2 className="text-[1.5rem]">{kind === "weekly" ? "Your week" : "Today in review"}</h2>
      <p className="hint mb-3 text-[14px]">{dayLabel(date)}</p>
      {kind === "weekly" ? <Weekly c={content} /> : <Evening c={content} />}
      {str(content.coachNote) && <p className="mt-3 border-t border-line pt-3 text-[15px] leading-relaxed">{str(content.coachNote)}</p>}
    </section>
  );
}

function Weekly({ c }: { c: Content }) {
  const s = (c.summary ?? {}) as Record<string, unknown>;
  const prog = c.progression as { title?: string; rationale?: string[] } | null;
  const nut = c.nutritionChange as { changed?: boolean; calories?: number; proteinG?: number } | null;
  const v = c.verdict as { headline?: string; streak?: string | null; inTheWay?: string | null; focus?: string } | undefined;
  return (
    <div className="space-y-3 text-[15px]">
      {v?.headline && (
        <div className="space-y-1">
          <p className="text-[1.1rem] font-semibold leading-snug">{v.headline}</p>
          {v.streak && <p>{v.streak}</p>}
          {v.inTheWay && <p className="text-slate">What got in the way: {v.inTheWay}.</p>}
          {v.focus && (
            <p className="rounded-md bg-wash px-3 py-2">
              <span className="font-semibold">Next week&apos;s focus:</span> {v.focus}
            </p>
          )}
        </div>
      )}
      <ul className="space-y-1">
        {!v?.headline && <li>{String(s.sessions ?? "")}</li>}
        {!/ of 0 planned/.test(String(s.minutes ?? "")) && <li>{String(s.minutes ?? "")}</li>}
        {s.avgRpe != null && <li>Average effort {String(s.avgRpe)}/10</li>}
        <li>Food logged on {String(s.foodDaysLogged ?? 0)} of 7 days</li>
      </ul>
      {prog && (
        <div>
          <h3 className="font-semibold">Training next week</h3>
          <p>{prog.title}</p>
          {prog.rationale?.map((r) => (
            <p key={r} className="text-slate">
              {r}
            </p>
          ))}
        </div>
      )}
      {nut && "calories" in nut && (
        <div>
          <h3 className="font-semibold">Food targets</h3>
          <p>{nut.changed ? `Adjusted to about ${nut.calories} kcal and ${nut.proteinG} g protein, based on your weight trend.` : `Unchanged: about ${nut.calories} kcal and ${nut.proteinG} g protein.`}</p>
        </div>
      )}
      {arr<{ weekday: string; title: string; minutes: number }>(c.nextWeek).length > 0 && (
        <div>
          <h3 className="font-semibold">Coming up</h3>
          <ul>
            {arr<{ weekday: string; title: string; minutes: number; date: string }>(c.nextWeek).map((w) => (
              <li key={w.date + w.title}>
                <span className="inline-block w-12 text-slate">{w.weekday.slice(0, 3)}</span> {w.title} <span className="num text-slate">{w.minutes} min</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {arr<{ title: string; rationale: string }>(c.changes).length > 0 && (
        <details>
          <summary className="cursor-pointer font-medium text-spruce">What changed and why</summary>
          <ul className="mt-2 space-y-2">
            {arr<{ title: string; rationale: string }>(c.changes).map((d, i) => (
              <li key={i}>
                <span className="font-medium">{d.title}.</span> {d.rationale}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Evening({ c }: { c: Content }) {
  const n = (c.nutrition ?? {}) as { totals?: { kcal: number; proteinG: number }; targets?: { calories: number; proteinG: number } | null; advice?: string[] };
  return (
    <div className="space-y-3 text-[15px]">
      {arr<string>(c.lines).map((l) => (
        <p key={l}>{l}</p>
      ))}
      {n.totals && n.targets && (
        <p>
          Food: <span className="num">{Math.round(n.totals.kcal)}</span> of about {n.targets.calories} kcal, <span className="num">{Math.round(n.totals.proteinG)}</span> of {n.targets.proteinG} g protein.
        </p>
      )}
      {arr<string>(n.advice).map((a) => (
        <p key={a} className="text-slate">
          {a}
        </p>
      ))}
      {arr<{ title: string; minutes: number }>(c.tomorrow).length > 0 && !arr<string>(c.lines).some((l) => l.startsWith("Tomorrow")) && (
        <p>
          Tomorrow:{" "}
          {arr<{ title: string; minutes: number }>(c.tomorrow)
            .map((t) => `${t.title} (${t.minutes} min)`)
            .join(", ")}
        </p>
      )}
    </div>
  );
}

export function GenerateBriefing({ kind }: { kind: "weekly" | "evening" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      className="btn-quiet"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await api(`/api/briefings/${kind}`, { method: "POST" }).catch(() => null);
        setBusy(false);
        router.refresh();
      }}
    >
      {busy ? "Preparing…" : kind === "weekly" ? "Run the weekly review now" : "Run the evening review now"}
    </button>
  );
}

/** The coach's note after a workout (D-062), shown on Today the day it happened. */
export function WorkoutNote({ content }: { content: Content }) {
  const lines = arr<string>(content.lines);
  if (!lines.length) return null;
  return (
    <section className="rounded-lg bg-paper p-4" aria-label="After your workout">
      <h2 className="text-[1.3rem]">After your workout</h2>
      <div className="mt-2 space-y-2 text-[15px]">
        {lines.map((l) => (
          <p key={l}>{l}</p>
        ))}
      </div>
    </section>
  );
}

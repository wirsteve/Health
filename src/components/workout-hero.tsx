"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ExternalLink, Check, Timer, ChevronDown } from "lucide-react";
import { api } from "@/lib/client";
import { zoneOf } from "@/lib/format";
import { EffortScale } from "./effort-scale";
import type { SessionDetail } from "@/core/training/program";
import type { TrainerWorkout } from "@/core/training/trainer";

export interface SessionVM {
  id: number;
  date: string;
  kind: string;
  title: string;
  minutes: number;
  intensity: string;
  rpeTarget: string;
  status: string;
  rationale: string | null;
  detail: SessionDetail & { adjustmentNote?: string; swapNote?: string; originalTitle?: string; routineKey?: string };
  class: { id: string; title: string; instructor: string | null; durationMin: number; difficulty: number | null; url: string; verified: boolean; demo: boolean } | null;
  searchGuide: string | null;
  /** Strength and stretching days: the trainer's own workout, shown before any class. */
  trainer?: TrainerWorkout | null;
  /** Other Peloton classes at the same effort, and optional extras, with search steps. */
  swaps?: OptionVM[];
  addOns?: OptionVM[];
}

export interface OptionVM {
  title: string;
  description: string;
  minutes: number;
  guide: string | null;
  /** A class from the library that fits; `verified` only when Peloton listed it (demo classes have no link). */
  class?: { title: string; instructor: string | null; durationMin: number; url: string | null; verified: boolean } | null;
}

function Options({ title, intro, list }: { title: string; intro?: string; list: OptionVM[] }) {
  return (
    <div>
      <p className="font-semibold">{title}</p>
      {intro && <p className="hint">{intro}</p>}
      <ul className="mt-1 space-y-2">
        {list.map((o) => (
          <li key={o.title}>
            <span className="font-medium">{o.title}.</span> <span className="hint">{o.description}</span>
            {o.class?.verified && o.class.url ? (
              <p className="mt-0.5 text-[14px]">
                Try{" "}
                <a className="font-semibold text-spruce underline underline-offset-2" href={o.class.url} target="_blank" rel="noopener noreferrer">
                  {o.class.title}
                </a>
                {o.class.instructor ? ` with ${o.class.instructor}` : ""} ({o.class.durationMin} min).
              </p>
            ) : o.class ? (
              <p className="hint mt-0.5 text-[14px]">{o.class.title.startsWith("[DEMO]") ? o.class.title : `[DEMO] ${o.class.title}`}: an example, not a real class.</p>
            ) : null}
            {o.guide && !o.class?.verified && <p className="hint mt-0.5 text-[14px]">{o.guide}</p>}
          </li>
        ))}
      </ul>
    </div>
  );
}

const DISCIPLINE: Record<string, string> = { ride: "cycling", strength: "strength", mobility: "stretching", yoga: "yoga", walk: "walking", meditation: "meditation" };

export function WorkoutHero({ s, primary = true, guided = false }: { s: SessionVM; primary?: boolean; guided?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const z = zoneOf(s.intensity, s.kind);
  const done = s.status === "completed";

  async function act(label: string, fn: () => Promise<unknown>) {
    setBusy(label);
    setMsg(null);
    try {
      await fn();
      router.refresh();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (s.kind === "rest") {
    return (
      <section className="rounded-lg bg-paper p-5" style={{ borderLeft: `6px solid ${z.color}` }}>
        <h2 className="text-[2.1rem] leading-none">Rest day</h2>
        <p className="hint mt-2">{s.rationale ?? "Recovery is when fitness is built. A relaxed walk with the kids counts as a bonus, not a requirement."}</p>
      </section>
    );
  }

  return (
    <section className={`rounded-lg bg-paper ${primary ? "p-5" : "p-4"}`} style={{ borderLeft: `6px solid ${z.color}` }} aria-label={s.title}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-[15px] font-medium" style={{ color: "var(--color-slate)" }}>
          {z.label} {s.kind === "ride" ? "ride" : s.kind}
        </p>
        {done && (
          <span className="inline-flex items-center gap-1 rounded-full bg-spruce px-2.5 py-0.5 text-[13px] font-semibold text-on-accent">
            <Check size={14} aria-hidden /> Done
          </span>
        )}
      </div>
      <h2 className={`${primary ? "text-[2.6rem]" : "text-[1.9rem]"} mt-0.5 leading-[0.95]`}>{s.title.replace(/ · \d+ min$/, "")}</h2>
      <p className="num mt-1 text-[1.35rem] text-slate">{s.minutes} minutes</p>

      <div className="mt-4">
        <EffortScale target={s.rpeTarget} color={z.color} compact={!primary} />
        <p className="mt-2 text-[15px]">{s.detail.howHard}</p>
        {primary && s.detail.talkTest && <p className="hint mt-1 text-[14px]">Talk test: {s.detail.talkTest}</p>}
      </div>

      {s.detail.adjustmentNote && <p className="mt-3 rounded-md bg-wash px-3 py-2 text-[14px]">{s.detail.adjustmentNote}</p>}
      {s.detail.swapNote && <p className="mt-3 rounded-md bg-wash px-3 py-2 text-[14px]">{s.detail.swapNote}</p>}

      {s.trainer && (
        <div className="mt-4">
          <p className="font-semibold leading-snug">{s.trainer.intro}</p>
          {!guided && (
            <>
              <ol className="mt-2 divide-y divide-line border-y border-line">
                {s.trainer.moves.map((m, i) => (
                  <li key={`${m.exerciseKey}-${i}`} className="flex items-baseline justify-between gap-3 py-2">
                    <span className="font-medium">
                      {i + 1}. {m.name}
                      {m.load && <span className="block text-[13px] text-slate">{m.load}</span>}
                    </span>
                    <span className="num shrink-0 font-semibold">{m.dose}</span>
                  </li>
                ))}
              </ol>
              {!done && (
                <Link href={`/training/session/${s.id}`} className="btn mt-3 w-full">
                  Start the workout
                </Link>
              )}
            </>
          )}
        </div>
      )}

      {s.class ? (
        <div className="mt-4 rounded-md border border-line p-3">
          <p className="text-[13px] text-slate">{s.class.demo ? "Demo class (sample data — not a real Peloton class)" : s.trainer ? "Rather follow a class? This Peloton one fits" : "Suggested Peloton class"}</p>
          <p className="mt-0.5 font-semibold leading-snug">{s.class.title}</p>
          <p className="text-[14px] text-slate">
            {s.class.instructor ?? "Peloton"}, {s.class.durationMin} min{s.class.difficulty ? `, difficulty ${s.class.difficulty.toFixed(1)}` : ""}
          </p>
          {s.class.verified && (
            <a href={s.class.url} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-[15px] font-semibold text-spruce underline-offset-2 hover:underline">
              Open in Peloton <ExternalLink size={15} aria-hidden />
            </a>
          )}
        </div>
      ) : (
        s.searchGuide && (
          <div className="mt-4 rounded-md border border-dashed border-line p-3 text-[14px]">
            <p className="font-medium">{s.trainer ? "Rather follow a Peloton class?" : "Finding a class"}</p>
            <p className="hint mt-0.5">{s.searchGuide}</p>
          </div>
        )
      )}

      {!done && s.status === "planned" && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn" disabled={Boolean(busy)} onClick={() => act("done", () => api("/api/workouts", { body: { plannedWorkoutId: s.id, discipline: DISCIPLINE[s.kind] ?? "other", minutes: s.minutes, title: s.title } }))}>
            <Check size={18} aria-hidden /> {busy === "done" ? "Saving…" : "I did it"}
          </button>
          {s.detail.shortOptions?.length > 0 && (
            <button className="btn-quiet" disabled={Boolean(busy)} onClick={() => act("short", () => api("/api/training/action", { body: { action: "swap_short", plannedId: s.id, minutes: Math.min(...s.detail.shortOptions.map((o) => o.minutes)) } }))}>
              <Timer size={18} aria-hidden /> {busy === "short" ? "Swapping…" : "Short on time"}
            </button>
          )}
        </div>
      )}
      {msg && (
        <p role="alert" className="mt-2 text-[14px] text-alert">
          {msg}
        </p>
      )}

      <button type="button" className="mt-3 inline-flex items-center gap-1 text-[15px] font-medium text-slate" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronDown size={18} aria-hidden className={open ? "rotate-180" : ""} /> {open ? "Hide details" : "Warm-up, workout and cool-down"}
      </button>
      {open && (
        <div className="mt-2 space-y-3 text-[15px]">
          {[
            ["Warm-up", s.detail.warmup],
            ["Workout", s.detail.main],
            ["Cool-down", s.detail.cooldown],
          ].map(([label, items]) =>
            (items as string[])?.length ? (
              <div key={label as string}>
                <p className="font-semibold">{label as string}</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  {(items as string[]).map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
          {s.detail.pelotonTips && <p className="hint">{s.detail.pelotonTips}</p>}
          {s.detail.weightGuide?.length ? (
            <div>
              <p className="font-semibold">Which weights to grab</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {s.detail.weightGuide.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {s.swaps?.length ? <Options title="Not feeling the bike? Swap it" intro="Same effort, different class. Mark this workout done afterwards; the minutes count the same." list={s.swaps} /> : null}
          {s.addOns?.length ? <Options title={s.kind === "rest" ? "Optional on a rest day" : "Optional extras"} list={s.addOns} /> : null}
          {s.detail.routineKind && (s.kind === "strength" || s.kind === "mobility") && (
            <Link className="font-semibold text-spruce" href={`/training/session/${s.id}`}>
              Open the exercise guide
            </Link>
          )}
          {s.rationale && <p className="hint">Why this: {s.rationale}</p>}
          {s.detail.shortOptions?.length > 0 && (
            <div>
              <p className="font-semibold">If you&apos;re short on time</p>
              <ul className="mt-1 space-y-2">
                {s.detail.shortOptions.map((o) => (
                  <li key={o.title} className="flex items-start justify-between gap-2">
                    <span>
                      <span className="font-medium">{o.title}.</span> <span className="hint">{o.description}</span>
                    </span>
                    {s.status === "planned" && (
                      <button className="btn-quiet shrink-0 !min-h-[36px] !px-3 text-[14px]" onClick={() => act("short", () => api("/api/training/action", { body: { action: "swap_short", plannedId: s.id, minutes: o.minutes } }))}>
                        Use
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

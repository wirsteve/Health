import Link from "next/link";
import { Check, Circle, Timer, Leaf } from "lucide-react";
import type { DailyPlan, DayMode } from "@/core/coach/daily-plan";
import { EVIDENCE } from "@/core/evidence";

const MODE: Record<DayMode, { label: string; color: string }> = {
  train: { label: "Today's plan", color: "var(--color-zone-moderate)" },
  easier: { label: "Easier today", color: "var(--color-zone-easy)" },
  recover: { label: "Recovery day", color: "var(--color-zone-recovery)" },
  rest: { label: "Rest day", color: "var(--color-zone-rest)" },
  done: { label: "Done for today", color: "var(--color-spruce)" },
  paused: { label: "Paused", color: "var(--color-alert)" },
};

/** The answer to "what do I do today?": what, how hard, how long and why, with the two ways out. */
export function TodayPlanCard({ plan }: { plan: DailyPlan }) {
  const m = MODE[plan.mode];
  return (
    <section aria-labelledby="plan-title" className="overflow-hidden rounded-lg bg-paper">
      <div className="h-1.5" style={{ background: m.color }} aria-hidden />
      <div className="p-5">
        <p className="text-[15px] font-medium text-slate">{m.label}</p>
        <h2 id="plan-title" className="mt-0.5 text-[2.25rem] leading-[0.98]">
          {plan.headline}
        </h2>
        {plan.effort && (
          <p className="mt-2 text-[15px]">
            <span className="font-semibold">{plan.effort.label}</span>
            {plan.effort.rpe ? (
              <>
                , effort <span className="num">{plan.effort.rpe}</span> out of 10
              </>
            ) : null}
            .
            {plan.effort.talkTest ? ` ${plan.effort.talkTest}` : ""}
          </p>
        )}
        {plan.why.length > 0 && (
          <ul aria-label="Why" className="mt-3 space-y-1.5 text-[15px] leading-snug">
            {plan.why.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        {plan.mode !== "paused" && plan.mode !== "done" && (
          <ul aria-label="Other options" className="mt-4 divide-y divide-line border-y border-line text-[15px]">
            {plan.shorter && (
              <li className="flex items-start gap-2.5 py-2.5">
                <Timer size={18} aria-hidden className="mt-0.5 shrink-0 text-slate" />
                <span>{plan.shorter}</span>
              </li>
            )}
            <li className="flex items-start gap-2.5 py-2.5">
              <Leaf size={18} aria-hidden className="mt-0.5 shrink-0 text-slate" />
              <span>{plan.recovery}</span>
            </li>
          </ul>
        )}
        {plan.mode === "paused" && <p className="mt-3 text-[15px]">{plan.recovery}</p>}
        {plan.changes.length > 0 && (
          <div className="mt-4">
            <h3 className="text-[15px] font-semibold">Since yesterday</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-[14px] text-slate">
              {plan.changes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}

/** Things that can be ticked off today, each by doing it; Apple Health ticks steps by itself. */
export function PlanChecklist({ plan }: { plan: DailyPlan }) {
  if (!plan.checklist.length) return null;
  const done = plan.checklist.filter((c) => c.done).length;
  return (
    <section aria-labelledby="list-title">
      <div className="flex items-baseline justify-between">
        <h2 id="list-title" className="section-title">
          Today&apos;s list
        </h2>
        <span className="num text-[15px] text-slate">
          {done} of {plan.checklist.length}
        </span>
      </div>
      <ul className="group-list">
        {plan.checklist.map((c) => {
          const body = (
            <>
              {c.done ? <Check size={20} aria-hidden className="shrink-0 rounded-full bg-spruce p-0.5 text-on-accent" /> : <Circle size={20} aria-hidden className="shrink-0 text-mist" />}
              <span className={c.done ? "text-slate" : ""}>{c.label}</span>
              <span className="sr-only">{c.done ? ", done" : ", to do"}</span>
            </>
          );
          return (
            <li key={c.key}>
              {c.href && !c.done ? (
                <Link href={c.href} className="flex items-center gap-3 px-4 py-3">
                  {body}
                </Link>
              ) : (
                <div className="flex items-center gap-3 px-4 py-3">{body}</div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** One food priority and one everyday habit, each with its reason a tap away. */
export function PlanHabits({ plan }: { plan: DailyPlan }) {
  return (
    <section aria-labelledby="habits-title">
      <h2 id="habits-title" className="section-title">
        Two small things
      </h2>
      <div className="divide-y divide-line rounded-lg bg-paper">
        {[
          { key: "food", label: "Food", item: plan.nutrition },
          { key: "life", label: "Everyday", item: plan.lifestyle },
        ].map(({ key, label, item }) => (
          <div key={key} className="p-4">
            <p className="text-[13px] font-medium text-slate">{label}</p>
            <p className="mt-0.5 text-[16px] font-medium leading-snug">{item.text}</p>
            <details className="mt-1">
              <summary className="cursor-pointer text-[14px] text-spruce">Why</summary>
              <p className="mt-1 text-[14px] text-slate">{item.why}</p>
            </details>
          </div>
        ))}
      </div>
    </section>
  );
}

/** What the coach doesn't know yet, so a confident-looking plan isn't mistaken for a complete one. */
export function PlanUnknowns({ plan }: { plan: DailyPlan }) {
  const sources = plan.evidence.map((id) => EVIDENCE[id]).filter((e) => e != null);
  if (!plan.missing.length && !sources.length) return null;
  return (
    <section aria-labelledby="unknowns-title" className="rounded-lg border border-line p-4">
      <h2 id="unknowns-title" className="text-[1.1rem]">
        {plan.missing.length ? "What the coach doesn't know yet" : "How today's plan was made"}
      </h2>
      {plan.missing.length > 0 && (
        <ul className="mt-2 space-y-1.5 text-[14px]">
          {plan.missing.map((x) => (
            <li key={x.text}>
              {x.text}{" "}
              {x.href && (
                <Link href={x.href} className="font-medium text-spruce underline">
                  {x.href === "#checkin" ? "Check in" : "Fix this"}
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[13px] text-slate">The plan is calculated from your training plan, check-in and Apple Health with fixed rules. No AI decides it, and there is no made-up recovery score.</p>
      {sources.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-[14px] text-spruce">Sources</summary>
          <ul className="mt-1 space-y-1 text-[13px] text-slate">
            {sources.map((e) => (
              <li key={e.id}>
                {e.url ? (
                  <a href={e.url} target="_blank" rel="noopener noreferrer" className="underline">
                    {e.short}
                  </a>
                ) : (
                  e.short
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

import type { BodySignals, SignalItem } from "@/core/training/body-signals";

const FLAG_WORD: Record<string, string> = { usual: "Usual", low: "Low", high: "High", short: "Short" };

function Row({ i }: { i: SignalItem }) {
  const off = i.flag === "low" || i.flag === "high" || i.flag === "short";
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        <p className="text-[15px] font-medium">{i.label}</p>
        <p className="text-[13px] text-slate">
          {i.usual ? `Usual ${i.usual[0]}–${i.usual[1]} ${i.unit}. ` : ""}
          {i.text}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="num text-[1.25rem] font-semibold leading-tight" style={{ fontFamily: "var(--font-cond)" }}>
          {i.value == null ? "—" : `${i.value} ${i.unit}`}
        </p>
        {i.flag && (
          <span className={`inline-block rounded-sm px-1.5 text-[12px] font-medium ${off ? "bg-caution-wash text-ink" : "bg-wash text-slate"}`}>
            {i.flag === "high" ? "▲ " : off ? "▼ " : ""}
            {FLAG_WORD[i.flag]}
          </span>
        )}
      </div>
    </li>
  );
}

/** Today's HRV, resting heart rate and sleep against the owner's own last 30 days. Informs the check-in; changes nothing. */
export function BodySignalsCard({ s }: { s: BodySignals }) {
  if (s.status === "none") return null;
  return (
    <section aria-labelledby="body-today" className="rounded-lg bg-paper p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="body-today" className="text-[1.15rem]">
          Your body today
        </h2>
        <span className="tag-estimate">estimate</span>
      </div>
      <p className="mt-1 text-[15px] leading-snug">{s.headline}</p>
      {/* Open when something is off; otherwise one line, with the numbers a tap away. */}
      <details open={s.status === "watch" || s.status === "low"} className="mt-2">
        <summary className="cursor-pointer text-[14px] font-medium text-spruce">The numbers</summary>
        <ul className="mt-1 divide-y divide-line border-t border-line">
          {s.items.map((i) => (
            <Row key={i.key} i={i} />
          ))}
        </ul>
        <p className="mt-2 text-[12px] text-slate">From Apple Health, compared with your last 30 days. It doesn&apos;t change your plan by itself; your morning check-in does.</p>
      </details>
    </section>
  );
}

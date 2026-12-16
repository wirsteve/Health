import type { DataQuality } from "@/server/services/data-quality";
import { SOURCE_LABEL } from "@/server/services/data-quality";
import type { QualityStatus } from "@/core/analytics/data-quality";

const STATUS: Record<QualityStatus, { word: string; mark: string; off: boolean }> = {
  ok: { word: "OK", mark: "✓", off: false },
  gaps: { word: "Patchy", mark: "◐", off: true },
  stale: { word: "Stale", mark: "!", off: true },
  missing: { word: "Missing", mark: "–", off: true },
};

const KIND_LABEL: Record<string, string> = { weight_kg: "Weight", steps: "Steps", sleep_hours: "Sleep", resting_hr: "Resting heart rate", active_kcal: "Active calories", diet_kcal: "Food calories" };

const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function fmt(kind: string, v: number, imperial: boolean) {
  if (kind === "weight_kg") return imperial ? `${(v / 0.45359237).toFixed(1)} lb` : `${v.toFixed(1)} kg`;
  if (kind === "sleep_hours") return `${v.toFixed(1)} h`;
  if (kind === "resting_hr") return `${Math.round(v)} bpm`;
  if (kind.endsWith("kcal")) return `${Math.round(v).toLocaleString("en-US")} kcal`;
  return Math.round(v).toLocaleString("en-US");
}

/** Settings → Data check: what is arriving, what's missing or stale, and where sources disagree. */
export function DataCheck({ q, imperial }: { q: DataQuality; imperial: boolean }) {
  return (
    <div className="space-y-3">
      <p role="status" aria-label="Apple Health delivery" className={`text-[15px] ${q.sync.status === "late" || q.sync.status === "never" ? "rounded-md bg-caution-wash p-2" : ""}`}>
        {q.sync.message}
      </p>
      {q.settingWarning && (
        <p role="alert" className="rounded-md bg-caution-wash p-2 text-[14px]">
          {q.settingWarning}
        </p>
      )}
      <ul aria-label="Data over the last 14 days" className="divide-y divide-line border-y border-line">
        {q.streams.map((s) => {
          const st = STATUS[s.status];
          return (
            <li key={s.key} className="flex items-start justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="text-[15px] font-medium">{s.label}</p>
                <p className="text-[13px] text-slate">{s.note}</p>
              </div>
              <span className={`shrink-0 rounded-sm px-1.5 text-[12px] font-medium ${st.off ? "bg-caution-wash text-ink" : "bg-wash text-slate"}`}>
                <span aria-hidden="true">{st.mark} </span>
                {st.word}
              </span>
            </li>
          );
        })}
      </ul>
      {q.conflicts.length > 0 && (
        <div>
          <h3 className="text-[15px] font-medium">Sources that disagree</h3>
          <ul className="mt-1 space-y-1 text-[13px] text-slate">
            {q.conflicts.slice(0, 6).map((c) => (
              <li key={`${c.date}-${c.kind}`}>
                {shortDate(c.date)}, {KIND_LABEL[c.kind] ?? c.kind}: {c.readings.map((r) => `${fmt(c.kind, r.value, imperial)} from ${SOURCE_LABEL[r.source] ?? r.source}`).join(", ")}. Using {SOURCE_LABEL[c.used] ?? c.used}
                {c.kind === "weight_kg" ? " (the first weigh-in)" : " (the more complete total)"}.
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-[12px] text-slate">Trends and targets only use days that have data; nothing is filled in or guessed.</p>
    </div>
  );
}

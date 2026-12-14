"use client";

export function Chips<T extends string | number>({ options, value, onChange, multi = false, label }: { options: Array<{ value: T; label: string }>; value: T[]; onChange: (v: T[]) => void; multi?: boolean; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <button
            type="button"
            key={String(o.value)}
            aria-pressed={on}
            onClick={() => onChange(multi ? (on ? value.filter((v) => v !== o.value) : [...value, o.value]) : [o.value])}
            className={`min-h-[40px] rounded-full border px-3.5 text-[15px] ${on ? "border-spruce bg-spruce text-on-accent" : "border-line bg-paper text-ink"}`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function YesNo({ label, help, value, onChange }: { label: string; help?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-start justify-between gap-4 px-4 py-3">
      <div>
        <p className="text-[15px] leading-snug">{label}</p>
        {help && <p className="hint mt-0.5 text-[13px]">{help}</p>}
      </div>
      <div role="radiogroup" aria-label={label} className="flex shrink-0 overflow-hidden rounded-full border border-line">
        {[
          { v: false, t: "No" },
          { v: true, t: "Yes" },
        ].map((o) => (
          <button key={o.t} type="button" role="radio" aria-checked={value === o.v} onClick={() => onChange(o.v)} className={`min-h-[36px] min-w-[52px] px-3 text-sm font-medium ${value === o.v ? (o.v ? "bg-zone-moderate text-ink" : "bg-ink text-paper") : "bg-paper text-slate"}`}>
            {o.t}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[15px] font-medium">{label}</span>
      {children}
      {hint && <span className="hint mt-1 block text-[13px]">{hint}</span>}
    </label>
  );
}

export function Scale({ label, min, max, value, onChange, lowLabel, highLabel }: { label: string; min: number; max: number; value: number | null; onChange: (v: number) => void; lowLabel?: string; highLabel?: string }) {
  const nums = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <fieldset>
      <legend className="mb-1.5 text-[15px] font-medium">{label}</legend>
      <div className="flex gap-1">
        {nums.map((n) => (
          <button key={n} type="button" aria-pressed={value === n} onClick={() => onChange(n)} className={`num h-11 flex-1 rounded-md text-lg ${value === n ? "bg-ink text-paper" : "bg-paper text-ink"}`}>
            {n}
          </button>
        ))}
      </div>
      {(lowLabel || highLabel) && (
        <div className="hint mt-1 flex justify-between text-[12px]">
          <span>{lowLabel}</span>
          <span>{highLabel}</span>
        </div>
      )}
    </fieldset>
  );
}

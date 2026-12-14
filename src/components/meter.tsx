/** Thin horizontal progress meter. `over` switches to the alert tone for upper limits. */
export function Meter({ value, max, label, unit, limit = false, estimate = false }: { value: number; max: number; label: string; unit: string; limit?: boolean; estimate?: boolean }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  const over = limit && value > max;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-[15px]">
        <span className="font-medium">{label}</span>
        <span className="num text-slate">
          <span className="text-ink">{Math.round(value).toLocaleString()}</span> / {Math.round(max).toLocaleString()} {unit}
          {limit && <span className="ml-1 text-[13px]">max</span>}
          {estimate && <span className="tag-estimate ml-1">est.</span>}
        </span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-wash" role="meter" aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)} aria-label={label}>
        <div className={`h-full rounded-full ${over ? "bg-alert" : "bg-spruce"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

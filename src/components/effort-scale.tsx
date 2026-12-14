/** RPE 1–10 with the target range filled in the zone color. The app's signature element. */
export function parseRpe(target: string): [number, number] | null {
  const m = target.match(/(\d+)\s*[–-]\s*(\d+)/);
  if (m) return [Number(m[1]), Number(m[2])];
  const one = target.match(/(\d+)/);
  return one ? [Number(one[1]), Number(one[1])] : null;
}

export function EffortScale({ target, color, compact = false }: { target: string; color: string; compact?: boolean }) {
  const r = parseRpe(target);
  if (!r) return null;
  return (
    <div aria-label={`Target effort ${target} out of 10`} role="img">
      <div className="flex gap-[3px]">
        {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => {
          const on = n >= r[0] && n <= r[1];
          return (
            <div key={n} className="flex flex-1 flex-col items-center">
              <div className={`${compact ? "h-2" : "h-3.5"} w-full rounded-[3px]`} style={{ background: on ? color : "var(--color-wash)" }} />
              {!compact && <span className={`num mt-1 text-[13px] ${on ? "font-semibold text-ink" : "text-mist"}`}>{n}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

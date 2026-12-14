"use client";
import { useEffect, useState } from "react";

/** Tap to start a rest countdown between sets. Vibrates at zero where supported. */
export function RestTimer({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => {
    if (left == null) return;
    if (left <= 0) {
      if ("vibrate" in navigator) navigator.vibrate?.(200);
      const t = setTimeout(() => setLeft(null), 1500);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  if (seconds <= 0) return null;
  return (
    <button type="button" className="btn-quiet num min-w-[7.5rem] text-[15px]" onClick={() => setLeft(left == null ? seconds : null)} aria-live="polite">
      {left == null ? `Rest ${seconds}s` : left > 0 ? `${left}s — tap to stop` : "Go"}
    </button>
  );
}

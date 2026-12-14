"use client";
/**
 * Small, dependency-free SVG charts for the Progress tab.
 * Specs follow the dataviz method: 2px lines, ≤24px columns with 4px rounded
 * data-ends, hairline solid grid, dashed reference lines with name + number,
 * crosshair tooltips on lines, per-mark tooltips on columns, and a table view.
 * Palette: validated categorical slots 1–2 on the white chart surface.
 */
import { useEffect, useMemo, useRef, useState } from "react";

import { SERIES } from "@/lib/chart-colors";
export { SERIES };
// Theme tokens (globals.css), so charts follow light and dark mode. Colors are set through
// `style` rather than SVG presentation attributes so that var() resolves everywhere.
const GRID = "var(--color-wash)";
const AXIS_TEXT = "var(--color-slate)";
const REF = "var(--color-slate)";
const SURFACE = "var(--color-paper)";

function useWidth(fallback = 340) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver((e) => setW(Math.max(240, Math.round(e[0]!.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return { ref, w };
}

function niceTicks(min: number, max: number, count = 4) {
  if (min === max) {
    min -= 1;
    max += 1;
  }
  const span = max - min;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? mag * 10;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

const fmtTick = (v: number) => (Math.abs(v) >= 10_000 ? `${Math.round(v / 1000)}K` : v.toLocaleString(undefined, { maximumFractionDigits: 1 }));

interface Tip {
  x: number;
  y: number;
  title: string;
  rows: Array<{ color?: string; value: string; label: string }>;
}

function Tooltip({ tip, width }: { tip: Tip | null; width: number }) {
  if (!tip) return null;
  const left = Math.min(Math.max(tip.x - 80, 0), width - 160);
  return (
    <div className="pointer-events-none absolute z-10 w-40 rounded-md bg-ink px-3 py-2 text-[13px] text-paper shadow-lg" style={{ left, top: Math.max(0, tip.y - 8), transform: "translateY(-100%)" }} role="status">
      <p className="text-[12px] opacity-80">{tip.title}</p>
      {tip.rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2">
          {r.color && <span className="inline-block h-0.5 w-3" style={{ background: r.color }} aria-hidden="true" />}
          <span className="num text-[15px] font-semibold">{r.value}</span>
          <span className="opacity-80">{r.label}</span>
        </p>
      ))}
    </div>
  );
}

export function TableView({ caption, columns, rows }: { caption: string; columns: string[]; rows: Array<Array<string | number>> }) {
  return (
    <details className="mt-2 text-[14px]">
      <summary className="cursor-pointer text-spruce">Show as table</summary>
      <div className="mt-2 max-h-64 overflow-auto">
        <table className="w-full text-left">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr className="text-slate">
              {columns.map((c) => (
                <th key={c} className="py-1 pr-3 font-medium">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="num">
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-line">
                {r.map((c, j) => (
                  <td key={j} className="py-1 pr-3">
                    {c}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

export interface LineSeries {
  name: string;
  color: string;
  mode: "line" | "dots";
  points: Array<{ x: string; y: number | null }>;
}

/** Time series with a shared x (ISO dates). Crosshair snaps to the nearest date and lists every series. */
const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

export function LineChart({ series, height = 180, unit, reference, label }: { series: LineSeries[]; height?: number; unit: string; reference?: { value: number; name: string }; label: string }) {
  const xLabel = shortDate;
  const { ref, w } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const xs = useMemo(() => [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort(), [series]);
  const values = series.flatMap((s) => s.points.map((p) => p.y).filter((v): v is number => v != null));
  if (reference) values.push(reference.value);
  if (xs.length < 2 || values.length === 0) return <p className="text-[15px] text-slate">Not enough data yet.</p>;
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const pad = { l: 40, r: 12, t: 12, b: 24 };
  const iw = w - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const y0 = ticks[0]!;
  const y1 = ticks[ticks.length - 1]!;
  const sx = (i: number) => pad.l + (xs.length === 1 ? iw / 2 : (i / (xs.length - 1)) * iw);
  const sy = (v: number) => pad.t + ih - ((v - y0) / (y1 - y0)) * ih;
  const idx = new Map(xs.map((x, i) => [x, i]));
  const xTickIdx = [0, Math.floor((xs.length - 1) / 2), xs.length - 1];

  const tip: Tip | null =
    hover == null
      ? null
      : {
          x: sx(hover),
          y: pad.t,
          title: xLabel(xs[hover]!),
          rows: series.flatMap((s) => {
            const p = s.points.find((q) => q.x === xs[hover]);
            return p?.y != null ? [{ color: s.color, value: `${fmtTick(Math.round(p.y * 10) / 10)} ${unit}`, label: s.name }] : [];
          }),
        };

  function onMove(clientX: number, rect: DOMRect) {
    const px = clientX - rect.left;
    const i = Math.round(((px - pad.l) / iw) * (xs.length - 1));
    setHover(Math.min(xs.length - 1, Math.max(0, i)));
  }

  return (
    <div ref={ref} className="relative">
      {series.length > 1 && (
        <ul className="mb-1 flex flex-wrap gap-4 text-[13px] text-slate" aria-label="Legend">
          {series.map((s) => (
            <li key={s.name} className="flex items-center gap-1.5">
              {s.mode === "line" ? <span className="inline-block h-0.5 w-4" style={{ background: s.color }} /> : <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />}
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <svg
        width={w}
        height={height}
        role="img"
        aria-label={label}
        tabIndex={0}
        className="touch-none outline-none focus-visible:ring-2 focus-visible:ring-zone-easy"
        onPointerMove={(e) => onMove(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setHover((h) => Math.min(xs.length - 1, (h ?? -1) + 1));
          if (e.key === "ArrowLeft") setHover((h) => Math.max(0, (h ?? xs.length) - 1));
        }}
        onBlur={() => setHover(null)}
      >
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={w - pad.r} y1={sy(t)} y2={sy(t)} style={{ stroke: GRID }} strokeWidth={1} />
            <text x={pad.l - 6} y={sy(t)} dy="0.32em" textAnchor="end" fontSize={11} style={{ fill: AXIS_TEXT, fontVariantNumeric: "tabular-nums" }}>
              {fmtTick(t)}
            </text>
          </g>
        ))}
        {xTickIdx.map((i) => (
          <text key={i} x={sx(i)} y={height - 6} textAnchor={i === 0 ? "start" : i === xs.length - 1 ? "end" : "middle"} fontSize={11} style={{ fill: AXIS_TEXT }}>
            {xLabel(xs[i]!)}
          </text>
        ))}
        {series
          .filter((s) => s.mode === "dots")
          .map((s) =>
            s.points
              .filter((p) => p.y != null)
              .map((p) => <circle key={`${s.name}-${p.x}`} cx={sx(idx.get(p.x)!)} cy={sy(p.y!)} r={4} style={{ fill: s.color, stroke: SURFACE }} strokeWidth={2} />),
          )}
        {series
          .filter((s) => s.mode === "line")
          .map((s) => {
            const pts = s.points.filter((p) => p.y != null);
            const d = pts.map((p, i) => `${i ? "L" : "M"}${sx(idx.get(p.x)!).toFixed(1)},${sy(p.y!).toFixed(1)}`).join("");
            const last = pts[pts.length - 1];
            return (
              <g key={s.name}>
                <path d={d} fill="none" style={{ stroke: s.color }} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                {last && <circle cx={sx(idx.get(last.x)!)} cy={sy(last.y!)} r={4} style={{ fill: s.color, stroke: SURFACE }} strokeWidth={2} />}
              </g>
            );
          })}
        {reference && (
          <g>
            <line x1={pad.l} x2={w - pad.r} y1={sy(reference.value)} y2={sy(reference.value)} style={{ stroke: REF }} strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={w - pad.r} y={sy(reference.value) - 4} textAnchor="end" fontSize={11} style={{ fill: AXIS_TEXT }}>
              {reference.name} {fmtTick(reference.value)}
            </text>
          </g>
        )}
        {hover != null && <line x1={sx(hover)} x2={sx(hover)} y1={pad.t} y2={pad.t + ih} style={{ stroke: AXIS_TEXT }} strokeWidth={1} />}
      </svg>
      <Tooltip tip={tip} width={w} />
    </div>
  );
}

export interface Column {
  key: string;
  label: string;
  value: number;
  detail?: string;
}

/** Columns from a single baseline. One series, so no legend; value printed on the last column only. */
export function ColumnChart({ data, height = 170, unit, reference, label, color = SERIES[0] }: { data: Column[]; height?: number; unit: string; reference?: { value: number; name: string }; label: string; color?: string }) {
  const { ref, w } = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  if (!data.length) return <p className="text-[15px] text-slate">Not enough data yet.</p>;
  const maxV = Math.max(...data.map((d) => d.value), reference?.value ?? 0, 1);
  const ticks = niceTicks(0, maxV, 3);
  const pad = { l: 40, r: 12, t: 16, b: 24 };
  const iw = w - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const top = ticks[ticks.length - 1]!;
  const band = iw / data.length;
  const bw = Math.min(24, Math.max(4, band - 2));
  const sy = (v: number) => pad.t + ih - (v / top) * ih;
  const bx = (i: number) => pad.l + i * band + (band - bw) / 2;
  const every = Math.ceil(data.length / 6);
  const last = data.length - 1;

  const tip: Tip | null = hover == null ? null : { x: bx(hover) + bw / 2, y: sy(data[hover]!.value), title: data[hover]!.label, rows: [{ value: `${fmtTick(Math.round(data[hover]!.value))} ${unit}`, label: data[hover]!.detail ?? "" }] };

  return (
    <div ref={ref} className="relative">
      <svg width={w} height={height} role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={w - pad.r} y1={sy(t)} y2={sy(t)} style={{ stroke: GRID }} strokeWidth={1} />
            <text x={pad.l - 6} y={sy(t)} dy="0.32em" textAnchor="end" fontSize={11} style={{ fill: AXIS_TEXT, fontVariantNumeric: "tabular-nums" }}>
              {fmtTick(t)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const h = Math.max(0, sy(0) - sy(d.value));
          const x = bx(i);
          const y = sy(d.value);
          const r = Math.min(4, h, bw / 2);
          const path = h > 0 ? `M${x},${sy(0)} V${y + r} Q${x},${y} ${x + r},${y} H${x + bw - r} Q${x + bw},${y} ${x + bw},${y + r} V${sy(0)} Z` : "";
          return (
            <g key={d.key}>
              {path && <path d={path} style={{ fill: color }} opacity={hover == null || hover === i ? 1 : 0.55} />}
              <rect
                x={pad.l + i * band}
                y={pad.t}
                width={band}
                height={ih}
                fill="transparent"
                tabIndex={0}
                aria-label={`${d.label}: ${Math.round(d.value)} ${unit}${d.detail ? `, ${d.detail}` : ""}`}
                onPointerEnter={() => setHover(i)}
                onPointerLeave={() => setHover(null)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
                className="outline-none"
              />
              {i % every === 0 && (
                <text x={x + bw / 2} y={height - 6} textAnchor="middle" fontSize={11} style={{ fill: AXIS_TEXT }}>
                  {d.label}
                </text>
              )}
              {i === last && d.value > 0 && (
                <text x={x + bw / 2} y={y - 4} textAnchor="middle" fontSize={11} fontWeight={600} style={{ fill: "var(--color-ink)", fontVariantNumeric: "tabular-nums" }}>
                  {fmtTick(Math.round(d.value))}
                </text>
              )}
            </g>
          );
        })}
        <line x1={pad.l} x2={w - pad.r} y1={sy(0)} y2={sy(0)} style={{ stroke: "var(--color-line)" }} strokeWidth={1} />
        {reference && (
          <g pointerEvents="none">
            <line x1={pad.l} x2={w - pad.r} y1={sy(reference.value)} y2={sy(reference.value)} style={{ stroke: REF }} strokeWidth={1.5} strokeDasharray="6 4" />
            <text x={pad.l + 2} y={sy(reference.value) - 4} fontSize={11} style={{ fill: AXIS_TEXT }}>
              {reference.name} {fmtTick(reference.value)}
            </text>
          </g>
        )}
      </svg>
      <Tooltip tip={tip} width={w} />
    </div>
  );
}

import { LB_PER_KG } from "@/core/units";

export type Units = "imperial" | "metric";

export function fmtWeight(kg: number | null | undefined, units: Units, digits = 1) {
  if (kg == null) return "—";
  return units === "imperial" ? `${(kg * LB_PER_KG).toFixed(digits)} lb` : `${kg.toFixed(digits)} kg`;
}
export function toKg(value: number, units: Units) {
  return units === "imperial" ? value / LB_PER_KG : value;
}
export function fromKg(kg: number, units: Units) {
  return units === "imperial" ? kg * LB_PER_KG : kg;
}
export function fmtInt(n: number | null | undefined) {
  return n == null ? "—" : Math.round(n).toLocaleString("en-US");
}
export function weekdayShort(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
}
export function dayLabel(iso: string) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
}

export const ZONE: Record<string, { color: string; label: string }> = {
  recovery: { color: "var(--color-zone-recovery)", label: "Recovery" },
  easy: { color: "var(--color-zone-easy)", label: "Easy" },
  moderate: { color: "var(--color-zone-moderate)", label: "Moderate" },
  moderate_plus: { color: "var(--color-zone-hard)", label: "Moderately hard" },
};
export function zoneOf(intensity: string, kind?: string) {
  if (kind === "rest") return { color: "var(--color-zone-rest)", label: "Rest" };
  return ZONE[intensity] ?? ZONE.easy!;
}

/** Current local hour (0–23) in an IANA time zone. */
export function hourIn(timeZone: string, now = new Date()) {
  return Number(new Intl.DateTimeFormat("en-US", { hour: "numeric", hourCycle: "h23", timeZone }).format(now));
}

/** "just now", "12 min ago", "3 h ago", "yesterday", "5 days ago". */
export function timeAgo(iso: string, now: number): string {
  const min = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (min < 2) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

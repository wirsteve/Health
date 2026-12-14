/**
 * Intelligent rescheduling of missed workouts.
 * Principles: no "make-up" stacking, no punishment, no doubling up, keep hard days apart,
 * keep the rest day, and simply let go of sessions that don't fit.
 */
import type { ISODate } from "../types";
import type { PlannedSession } from "./program";

export interface RescheduleResult {
  moves: Array<{ from: ISODate; to: ISODate; title: string }>;
  dropped: Array<{ date: ISODate; title: string }>;
  message: string;
}

const isKey = (s: PlannedSession) => s.kind === "ride" || s.kind === "strength";
const isHard = (s: PlannedSession) => s.kind === "strength" || s.intensity === "moderate" || s.intensity === "moderate_plus";
const dayMs = 86_400_000;

/**
 * @param week all sessions of the current week (Mon–Sun)
 * @param missed sessions that were missed (date < today, not completed)
 * @param today today's date; only days >= today may receive moved sessions
 * @param restDay weekday (0=Sun) never used for moves
 */
export function rescheduleMissed(week: PlannedSession[], missed: PlannedSession[], today: ISODate, restDay: number, maxMinutesPerDay: number): RescheduleResult {
  const moves: RescheduleResult["moves"] = [];
  const dropped: RescheduleResult["dropped"] = [];
  const future = (d: ISODate) => d >= today;
  const load = new Map<ISODate, PlannedSession[]>();
  for (const s of week) if (future(s.date) && s.kind !== "rest") load.set(s.date, [...(load.get(s.date) ?? []), s]);

  const days = [...new Set(week.map((s) => s.date))].filter(future).sort();
  // Move at most ONE missed session per week; the rest are let go. Prefer strength (harder to replace) then the longest ride.
  const candidates = missed.filter(isKey).sort((a, b) => (a.kind === b.kind ? b.targetMinutes - a.targetMinutes : a.kind === "strength" ? -1 : 1));
  let moved = false;
  for (const m of candidates) {
    if (moved) {
      dropped.push({ date: m.date, title: m.title });
      continue;
    }
    const slot = days.find((d) => {
      if (new Date(`${d}T00:00:00Z`).getUTCDay() === restDay) return false;
      const sessions = load.get(d) ?? [];
      if (sessions.some(isKey)) return false; // never two key sessions on one day
      const minutes = sessions.reduce((a, s) => a + s.targetMinutes, 0) + m.targetMinutes;
      if (minutes > maxMinutesPerDay) return false;
      // keep hard sessions off consecutive days
      if (isHard(m)) {
        const neighbours = [new Date(Date.parse(d) - dayMs), new Date(Date.parse(d) + dayMs)].map((x) => x.toISOString().slice(0, 10));
        if (neighbours.some((n) => (load.get(n) ?? []).some((s) => isHard(s) && (s.kind === m.kind || m.kind === "strength")))) return false;
      }
      return true;
    });
    if (slot) {
      moves.push({ from: m.date, to: slot, title: m.title });
      load.set(slot, [...(load.get(slot) ?? []), { ...m, date: slot }]);
      moved = true;
    } else {
      dropped.push({ date: m.date, title: m.title });
    }
  }

  let message: string;
  if (missed.length === 0) message = "Nothing missed — nice work.";
  else if (moves.length && !dropped.length) message = `Moved "${moves[0]!.title}" to ${moves[0]!.to}. No need to double up or make anything else up.`;
  else if (moves.length) message = `Moved "${moves[0]!.title}" to ${moves[0]!.to}. The other missed session${dropped.length > 1 ? "s are" : " is"} simply let go — skipping doesn't need to be repaid.`;
  else message = "Missed sessions are simply let go — there's no room to move them without crowding your week, and that's okay. Pick up with the next one.";
  if (missed.length >= 3) message += " Busy week? Next week's plan will stay at the same level, and you can tap 'Short on time' for 10–15 minute versions.";
  return { moves, dropped, message };
}

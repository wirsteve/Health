/**
 * Class lengths Peloton actually publishes, per discipline. Peloton films most
 * classes at a handful of lengths; a plan that asks for a length they rarely
 * make (a 15-minute ride, say) leaves the owner hunting through a thin list.
 * Every planned class length is rounded DOWN to the nearest common one, so the
 * plan never asks for more time than it set out to, and an easy day stays easy.
 * Pure: no I/O.
 */
import type { PelotonDiscipline } from "./program";

export const CLASS_LENGTHS: Record<PelotonDiscipline, readonly number[]> = {
  // 15-minute rides exist but are few; 10 and 20 are where the library is.
  cycling: [5, 10, 20, 30, 45, 60, 75, 90],
  strength: [5, 10, 15, 20, 30, 45],
  stretching: [5, 10, 15, 20],
  yoga: [5, 10, 15, 20, 30, 45, 60],
  walking: [10, 20, 30, 45, 60],
  meditation: [5, 10, 15, 20, 30],
  cardio: [5, 10, 15, 20, 30, 45],
};

/** The longest common class length that fits in `minutes`, or the shortest one if none does. */
export function classLengthFor(discipline: PelotonDiscipline, minutes: number): number {
  const lengths = CLASS_LENGTHS[discipline];
  let best = lengths[0]!;
  for (const l of lengths) if (l <= minutes + 1e-9) best = l;
  return best;
}

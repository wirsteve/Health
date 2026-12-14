/**
 * Peloton classes beyond the bike. The bike stays the core of the plan; these
 * are swaps for easy rides, short add-ons and rest-day extras that the user
 * opts into. Every one keeps the same effort as the session it sits beside, so
 * none of them changes a target or a level. Enjoyment predicts sticking with
 * exercise (rhodes2009); yoga and walking count as flexibility, balance and
 * light aerobic work (acsmQuantity2011).
 */
import { cite } from "../evidence";

export type PelotonExtra = "yoga" | "walk" | "cardio" | "arms" | "meditation";

export const PELOTON_EXTRAS: { key: PelotonExtra; label: string; what: string }[] = [
  { key: "yoga", label: "Yoga", what: "Every other stretching day becomes a beginner yoga class." },
  { key: "walk", label: "Outdoor walks", what: "Swap an easy ride for an audio walk outside, and an optional walk on rest days." },
  { key: "cardio", label: "Low-impact cardio", what: "Swap an easy ride for a no-jumping cardio class." },
  { key: "arms", label: "Arms with light weights", what: "An optional 5-minute arms class after easy rides, with your light dumbbells." },
  { key: "meditation", label: "Meditation", what: "An optional 5-minute wind-down on rest days." },
];

export const ALL_EXTRAS: PelotonExtra[] = PELOTON_EXTRAS.map((x) => x.key);

/** Arms add-ons start once the habit is in place (level 2, nominal weeks 3-4). */
export const ARMS_FROM_LEVEL = 2;

export const VARIETY_EVIDENCE = cite("rhodes2009", "acsmQuantity2011");

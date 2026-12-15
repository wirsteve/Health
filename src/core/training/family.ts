/**
 * Moving with the kids: everyday family activities a parent can log as a
 * bonus. They never count toward the plan's progression (the pocket app keeps
 * them as extras), so a busy family week can't push the plan up or down.
 * Pure data.
 */
import { cite } from "../evidence";

export interface FamilyActivity {
  key: string;
  title: string;
  /** One plain sentence on how to make it a little more active. */
  how: string;
  /** A typical length, used as the default when logging. */
  minutes: number;
}

export const FAMILY_ACTIVITIES: FamilyActivity[] = [
  { key: "walk", title: "Family walk", how: "Push the stroller or let the kids lead. Walk fast enough that talking takes a bit of effort.", minutes: 20 },
  { key: "playground", title: "Playground", how: "Don't just watch: climb, chase and push the swings.", minutes: 20 },
  { key: "bike", title: "Bike or scooter ride", how: "Ride or jog alongside while they pedal or scoot.", minutes: 20 },
  { key: "ball", title: "Ball games in the yard", how: "Kick, throw and run for the ball yourself.", minutes: 15 },
  { key: "dance", title: "Kitchen dance party", how: "Three or four songs, everyone moving.", minutes: 10 },
  { key: "swim", title: "Swimming together", how: "Stay in the water and keep moving with them.", minutes: 30 },
];

export const FAMILY_EVIDENCE = cite("bellows2008", "pag2018");

export function getFamilyActivity(key: string): FamilyActivity | undefined {
  return FAMILY_ACTIVITIES.find((a) => a.key === key);
}

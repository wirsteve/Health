/**
 * The ideas behind the plan, in plain words, each tied to the evidence the
 * rules cite. Shown on the You tab as "Why this plan works". Pure data.
 */
import { cite } from "../evidence";

export interface Principle {
  title: string;
  text: string;
  evidence: string[];
}

export const PRINCIPLES: Principle[] = [
  {
    title: "Some beats none",
    text: "The biggest health gains come from going from very little activity to some. A 10-minute ride on a busy day still counts, and a missed day never has to be made up.",
    evidence: cite("ekelund2019", "pag2018"),
  },
  {
    title: "Two short strength sessions a week",
    text: "Every guideline asks for strength work twice a week. In large studies the biggest benefits came at about 30 to 60 minutes a week in total, and short sessions built on a few big moves keep most of the gains.",
    evidence: cite("pag2018", "momma2022", "iversen2021"),
  },
  {
    title: "Easy most of the time, built up slowly",
    text: "Most rides are at a pace where you can talk. That builds your base without wrecking you, and the plan only steps up after weeks that felt manageable with nothing hurting.",
    evidence: cite("acsmQuantity2011"),
  },
  {
    title: "Short on time? Harder, not longer",
    text: "Each workout fits the time you set. Once you have a base, a ride that had to be cut short can become intervals: they build fitness at least as well as longer steady riding, and cut body fat about as much in less time. Guidelines count a hard minute as two moderate ones.",
    evidence: cite("milanovic2015", "wewege2017", "who2020"),
  },
  {
    title: "It's about how you feel, too",
    text: "Regular exercise eases low mood, with walking, yoga and strength training among the most effective, and exercise programmes improve how people feel about their bodies.",
    evidence: cite("noetel2024", "campbell2009"),
  },
  {
    title: "Built for parents",
    text: "Activity usually drops when kids arrive. So every session fits the time you set, works at home, and a busy day can shrink to 10 minutes. Moving with the kids, like a walk, a bike ride or the playground, counts as a bonus, never as homework.",
    evidence: cite("bellows2008", "pag2018"),
  },
  {
    title: "Do it together",
    text: "People are more likely to become active when their partner does. Each of you gets your own plan, and Today shows how the other is doing.",
    evidence: cite("jackson2015"),
  },
  {
    title: "Pick what you enjoy",
    text: "Enjoying a workout is one of the strongest predictors of keeping it up, so the plan offers walks, yoga and other classes as swaps rather than one kind of workout.",
    evidence: cite("rhodes2009"),
  },
];

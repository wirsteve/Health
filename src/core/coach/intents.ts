/**
 * Rule-based intent detection for the coach. Used to (1) route to deterministic
 * engines that compute the facts the answer must be based on, and (2) answer
 * fully when no LLM is configured.
 */
export type CoachIntent =
  | "short_on_time"
  | "soreness"
  | "glossary"
  | "can_i_have"
  | "restaurant"
  | "missed_workouts"
  | "weight_plateau"
  | "progress"
  | "today_plan"
  | "log_food"
  | "remember"
  | "general";

export interface IntentResult {
  intent: CoachIntent;
  minutes?: number;
  term?: string;
  food?: string;
  bodyArea?: string;
  memory?: string;
}

const RULES: Array<{ intent: CoachIntent; re: RegExp }> = [
  { intent: "remember", re: /^(please )?(remember|note) (that )?/i },
  { intent: "short_on_time", re: /\b(only (have|got)|just (have|got)|short on time|busy|no time|quick workout|(\d+)\s*(min|minutes))\b/i },
  { intent: "soreness", re: /\b(sore|soreness|aching|achy|stiff|tight|doms)\b/i },
  { intent: "glossary", re: /\b(what (is|are|does|do)|what's|explain|don'?t understand|meaning of|mean\b)/i },
  { intent: "restaurant", re: /\b(restaurant|order(ing)?|eating out|takeout|take-out|drive[- ]?thru|menu|chipotle|mcdonald|olive garden|applebee|subway|panera|chili'?s|taco bell)\b/i },
  { intent: "can_i_have", re: /\b(can i (have|eat|get)|is it ok(ay)? (to|if i) (have|eat)|should i (have|eat)|am i allowed)\b/i },
  { intent: "missed_workouts", re: /\b(missed|skipped|didn'?t (do|work out|exercise|ride)|fell off|haven'?t (worked out|exercised|ridden))\b/i },
  { intent: "weight_plateau", re: /\b(weight (isn'?t|is not|not) (going down|dropping|decreasing|moving|changing)|plateau|not losing|stuck at|gained weight|why (isn'?t|is) my weight)\b/i },
  { intent: "progress", re: /\b(getting (in )?better shape|making progress|am i (improving|progressing|fitter)|any progress|getting fitter|is it working)\b/i },
  { intent: "today_plan", re: /\b(what should i (do|ride|eat) today|today'?s (workout|plan)|what'?s (my|the) (plan|workout))\b/i },
  { intent: "log_food", re: /^(i )?(had|ate|drank)\b/i },
];

export function detectIntent(message: string): IntentResult {
  const m = message.trim();
  for (const r of RULES) {
    if (!r.re.test(m)) continue;
    const res: IntentResult = { intent: r.intent };
    if (r.intent === "short_on_time") {
      const mm = m.match(/(\d+)\s*(min|minutes|mins)/i);
      res.minutes = mm ? Number(mm[1]) : 15;
    }
    if (r.intent === "glossary") {
      const t = m.match(/(?:what (?:is|are|does|do)|what's|explain|meaning of|understand(?: what)?)\s+(?:a |an |the |my )?([a-z0-9 \-']+?)(?:\s+(?:mean|means|is|on the bike|on peloton))?[?.!]*$/i);
      res.term = t?.[1]?.trim();
    }
    if (r.intent === "can_i_have") {
      const f = m.match(/(?:have|eat|get)\s+(?:some |a |an |the )?(.+?)(?:\s+(?:tonight|today|for dinner|for lunch|now))?[?.!]*$/i);
      res.food = f?.[1]?.trim();
    }
    if (r.intent === "soreness") {
      const a = m.match(/\b(legs?|quads?|hamstrings?|glutes?|butt|back|lower back|shoulders?|arms?|chest|core|abs|calves|knees?|hips?|neck)\b/i);
      res.bodyArea = a?.[1]?.toLowerCase();
    }
    if (r.intent === "remember") res.memory = m.replace(/^(please )?(remember|note) (that )?/i, "").trim();
    return res;
  }
  return { intent: "general" };
}

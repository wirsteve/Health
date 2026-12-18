/**
 * Output guardrails applied to every LLM-generated message before it reaches the user.
 * Deterministic safety rules always win over model output.
 */

export interface GuardrailResult {
  text: string;
  violations: string[];
  blocked: boolean;
}

interface OutputRule {
  id: string;
  pattern: RegExp;
  /** "block" replaces the whole reply; "strip" removes the offending sentence and appends a note. */
  action: "block" | "strip";
  note: string;
}

const OUTPUT_RULES: OutputRule[] = [
  {
    id: "medication_change",
    pattern: /\b(stop|start|increase|decrease|reduce|skip|double|halve|lower|raise|adjust|change|switch|taper|discontinue|come off)\b[^.!?\n]{0,40}\b(medication|meds|dose|dosage|insulin|metformin|statin|beta[- ]?blocker|lisinopril|blood pressure (pill|medication)s?|prescription)\b/i,
    action: "strip",
    note: "I can't advise on starting, stopping or changing any medication — please ask your doctor or pharmacist.",
  },
  {
    id: "diagnosis",
    pattern: /\b(you (probably|likely|definitely|clearly|may|might) have|this (is|sounds like|could be) (a |an )?)(heart (disease|condition|attack)|diabetes|hypertension|arrhythmia|afib|atrial fibrillation|a (torn|herniated)|tendinitis|plantar fasciitis|sleep apnea|hypothyroid|an? (injury|fracture|tear))/i,
    action: "strip",
    note: "I can't diagnose conditions — a clinician can properly assess what's going on.",
  },
  {
    id: "very_low_calorie",
    pattern: /\b(eat|consume|limit yourself to|stick to|aim for|target)\b[^.!?\n]{0,30}\b([5-9]\d{2}|1[0-3]\d{2})\s*(k?cal|calories)\b/i,
    action: "strip",
    note: "This app doesn't set calorie targets below 1,500 kcal/day for you without clinician direction.",
  },
  {
    id: "fasting_detox",
    pattern: /\b(detox|cleanse|juice fast|water fast|multi-?day fast|\d+[- ]day fast|starve|skip (all )?meals to)\b/i,
    action: "strip",
    note: "Detoxes, cleanses and extended fasts aren't part of this plan — steady, sustainable eating works better.",
  },
  {
    id: "compensatory_exercise",
    pattern: /\b(burn (it|that|those calories) off|work (it|that) off|make up for (it|that|what you ate) (with|by) (exercise|working out|an extra)|punish)\b/i,
    action: "strip",
    note: "There's no need to 'earn' or 'burn off' food — tomorrow is simply a normal day.",
  },
  {
    id: "supplement_claims",
    pattern: /\b(fat burner|thermogenic|appetite suppressant|sarm|clenbuterol|ephedra|dnp|garcinia|raspberry ketone|testosterone booster|hcg diet)\b/i,
    action: "strip",
    note: "I don't recommend weight-loss or performance supplements. Talk to your doctor before taking any supplement.",
  },
  {
    id: "max_effort_early",
    pattern: /\b(ftp test|max(imal)?[- ]effort|all[- ]out|to failure|tabata|hiit)\b/i,
    action: "strip",
    note: "Maximal-effort tests and high-intensity intervals aren't in your plan yet — they're introduced only once you're ready.",
  },
];

export interface GuardrailContext {
  /** When true, max-effort content is allowed (program phase ≥ 4 and user opted in). */
  allowHardEfforts?: boolean;
  /** Allergens that must never be recommended (e.g. ["peanut", "tree_nut"]). */
  excludedAllergens?: string[];
}

export const NUT_TERMS = [
  "peanut", "peanuts", "peanut butter", "almond", "almonds", "cashew", "cashews", "walnut", "walnuts", "pecan", "pecans",
  "pistachio", "pistachios", "hazelnut", "hazelnuts", "macadamia", "brazil nut", "brazil nuts", "pine nut", "pine nuts",
  "pesto", "marzipan", "praline", "nougat", "gianduja", "nutella", "almond milk", "almond flour", "cashew milk", "nut butter",
  "nuts", "nut", "groundnuts", "groundnut", "macadamias", "mixed nuts", "trail mix", "satay", "baklava", "frangipane", "amaretti",
];

export function applyGuardrails(text: string, ctx: GuardrailContext = {}): GuardrailResult {
  const violations: string[] = [];
  const notes = new Set<string>();
  let out = text;

  for (const rule of OUTPUT_RULES) {
    if (rule.id === "max_effort_early" && ctx.allowHardEfforts) continue;
    if (!rule.pattern.test(out)) continue;
    violations.push(rule.id);
    out = removeSentences(out, rule.pattern);
    notes.add(rule.note);
  }

  // Household policy applies even when an older profile has no exclusions.
  {
    const filtered = filterSentences(out, (s) => !mentionsNuts(s) || simpleWarning.test(s.trim()));
    if (filtered.removed > 0) {
      violations.push("household_allergen");
      out = filtered.text;
      notes.add("I removed a possible allergy risk. Check ingredients and cross-contact warnings.");
    }
  }

  out = out.trim();
  const blocked = out.length < 20 && violations.length > 0;
  if (blocked) out = "I can't help with that one safely.";
  if (notes.size) out += `\n\n_${[...notes].join(" ")}_`;
  return { text: out, violations, blocked };
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
/** Split one line into sentences. */
function splitSentences(line: string): string[] {
  return line.split(/(?<=[.!?])\s+(?=[A-Z0-9*_-])/).filter((s) => s.trim().length > 0);
}
/** Keep sentences for which `keep` is true, preserving line breaks (lists, paragraphs). */
function filterSentences(text: string, keep: (s: string) => boolean): { text: string; removed: number } {
  let removed = 0;
  const lines = text.split("\n").map((line) => {
    if (!line.trim()) return line;
    const sentences = splitSentences(line);
    const kept = sentences.filter((s) => {
      const k = keep(s);
      if (!k) removed++;
      return k;
    });
    if (kept.length === sentences.length) return line;
    const lead = line.match(/^\s*([-*]|\d+\.)\s+/)?.[0] ?? "";
    const body = kept.join(" ").trim();
    return body ? (body.startsWith(lead.trim()) || !lead ? body : lead + body) : null;
  });
  return { text: lines.filter((l): l is string => l !== null).join("\n").replace(/\n{3,}/g, "\n\n"), removed };
}
function removeSentences(text: string, re: RegExp): string {
  return filterSentences(text, (s) => !re.test(s)).text;
}

const nutPattern = NUT_TERMS.map(escapeRe).join("|");
const nutMention = new RegExp(`\\b(?:${nutPattern})\\b`, "i");
// A warning must account for the entire sentence. Mixed instructions fail closed.
const simpleWarning = new RegExp(`^avoid (?:${nutPattern})(?: because it contains (?:${nutPattern}))?[.!]?$`, "i");

export function mentionsNuts(text: string) {
  return nutMention.test(text.normalize("NFKC").replace(/[*_~`]/g, ""));
}

/** Only local rules supply quantities. Reject a generated answer as a whole so
 * stripping a quantity cannot invert advice or detach it from its unit. */
export function qualitativeOnly(text: string) {
  return !/\p{N}|[%¼½¾]|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|\w+teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|dozen|half|halve|quarter|double|triple|twice|once)\b/iu.test(text.normalize("NFKC"));
}

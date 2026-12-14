/**
 * Red-flag symptom detection. Runs on every check-in and every coach message BEFORE
 * any LLM is called. If a red flag is found, exercise recommendations stop and the
 * user is directed to appropriate care. The LLM cannot override this.
 */
import { cite } from "../evidence";

export type SymptomSeverity = "emergency" | "urgent" | "caution" | "none";

export interface SymptomAssessment {
  severity: SymptomSeverity;
  matched: string[];
  /** Should exercise recommendations be suspended? */
  holdExercise: boolean;
  message: string;
  evidence: string[];
}

interface Rule {
  id: string;
  severity: Exclude<SymptomSeverity, "none">;
  label: string;
  patterns: RegExp[];
}

// Patterns use word boundaries and allow common phrasings. Negations are handled separately.
const RULES: Rule[] = [
  { id: "chest_pain", severity: "emergency", label: "chest pain, pressure or tightness", patterns: [/\bchest\b.{0,30}\b(pain|pressure|tight|tightness|squeez|hurts?|ache|aching|heavy|heaviness|discomfort)/i, /\b(pain|pressure|tightness|squeezing|discomfort)\b.{0,20}\bchest\b/i, /\bheart attack\b/i] },
  { id: "radiating_pain", severity: "emergency", label: "pain spreading to arm, jaw, neck or back", patterns: [/\bpain\b.{0,40}\b(left arm|jaw|down my arm)\b/i, /\b(left arm|jaw)\b.{0,20}\b(pain|numb|hurts?)\b/i] },
  { id: "fainting", severity: "emergency", label: "fainting or nearly fainting", patterns: [/\b(faint|fainted|fainting|passed out|pass out|blacked out|black out|lost consciousness)\b/i] },
  { id: "stroke", severity: "emergency", label: "stroke warning signs", patterns: [/\b(face|facial)\b.{0,15}\b(droop|drooping|numb)/i, /\bslurred speech\b/i, /\b(sudden|one side).{0,20}\b(weakness|numbness)\b/i, /\bcan'?t (speak|talk) (properly|clearly)\b/i] },
  { id: "severe_breathless", severity: "emergency", label: "severe shortness of breath", patterns: [/\b(can'?t|cannot|couldn'?t|struggling to) (breathe|catch my breath)\b/i, /\bgasping\b/i, /\bshort(ness)? of breath\b.{0,30}\b(rest|resting|sitting|severe|won'?t stop)\b/i] },
  { id: "palpitations", severity: "urgent", label: "racing, pounding or irregular heartbeat", patterns: [/\b(heart|pulse)\b.{0,25}\b(racing|pounding|irregular|skipping|fluttering|flutter|skipped)\b/i, /\bpalpitations?\b/i, /\barrhythmia\b/i] },
  { id: "dizziness", severity: "urgent", label: "dizziness or light-headedness", patterns: [/\b(dizzy|dizziness|light-?headed|lightheaded|vertigo|room (was )?spinning)\b/i] },
  { id: "breathless", severity: "urgent", label: "unusual shortness of breath", patterns: [/\b(short(ness)? of breath|out of breath|breathless|wheez)/i] },
  { id: "calf_swelling", severity: "urgent", label: "calf pain/swelling (possible clot)", patterns: [/\bcalf\b.{0,25}\b(swollen|swelling|red|warm|hot)\b/i, /\b(swollen|swelling)\b.{0,20}\b(calf|leg)\b/i] },
  { id: "sharp_joint_pain", severity: "caution", label: "sharp or joint pain", patterns: [/\bsharp\b.{0,15}\bpain\b/i, /\b(knee|hip|back|shoulder|ankle|wrist|neck)\b.{0,20}\b(pain|hurts?|injur|popped|pop|tweak|tweaked|swollen)\b/i, /\b(pulled|strained|sprained|tore|torn)\b.{0,15}\b(muscle|something|my)\b/i] },
  { id: "illness", severity: "caution", label: "illness (fever, flu, COVID)", patterns: [/\b(fever|flu|covid|sick|vomit|vomiting|food poisoning|stomach bug|chills)\b/i] },
  { id: "dark_urine", severity: "urgent", label: "very dark urine with severe muscle pain (possible rhabdomyolysis)", patterns: [/\b(dark|brown|cola|tea)[- ]colou?red urine\b/i, /\burine\b.{0,15}\b(dark brown|cola|tea)\b/i] },
];

const NEGATION = /\b(no|not|without|never|don'?t|didn'?t|doesn'?t|haven'?t|hasn'?t|isn'?t|wasn'?t|zero|denies)\b[^.!?,]{0,25}$/i;

export function assessText(text: string): SymptomAssessment {
  const matched: Rule[] = [];
  for (const rule of RULES) {
    for (const re of rule.patterns) {
      const m = re.exec(text);
      if (!m) continue;
      const before = text.slice(Math.max(0, m.index - 40), m.index);
      if (NEGATION.test(before)) continue;
      matched.push(rule);
      break;
    }
  }
  return buildAssessment(matched);
}

/** Structured symptom codes from check-in forms. */
export function assessCodes(codes: string[]): SymptomAssessment {
  return buildAssessment(RULES.filter((r) => codes.includes(r.id)));
}

export const SYMPTOM_CODES = RULES.map((r) => ({ id: r.id, label: r.label, severity: r.severity }));

function buildAssessment(matched: Rule[]): SymptomAssessment {
  const order: SymptomSeverity[] = ["emergency", "urgent", "caution"];
  const severity = order.find((s) => matched.some((m) => m.severity === s)) ?? "none";
  const labels = matched.map((m) => m.label);
  let message = "";
  switch (severity) {
    case "emergency":
      message =
        `You mentioned ${labels.join(", ")}. Stop exercising now. If symptoms are happening now or are severe, call 911 (or your local emergency number) — don't drive yourself. ` +
        "This app can't assess symptoms, and workouts are paused until you've been checked by a clinician.";
      break;
    case "urgent":
      message =
        `You mentioned ${labels.join(", ")}. Stop the workout and rest. If it doesn't settle quickly, gets worse, or comes with chest discomfort or fainting, call 911. ` +
        "Otherwise, please contact your doctor before your next workout. Workouts are paused until you confirm you've been cleared.";
      break;
    case "caution":
      message =
        `You mentioned ${labels.join(", ")}. Skip anything that aggravates it today — gentle movement only if it feels fine. ` +
        "Sharp pain, swelling, or pain that's getting worse is a reason to see a clinician. Being sick with fever is a reason to rest completely.";
      break;
    default:
      message = "";
  }
  return {
    severity,
    matched: matched.map((m) => m.id),
    holdExercise: severity === "emergency" || severity === "urgent",
    message,
    evidence: severity === "none" ? [] : cite("hhsWarningSigns", "acsmScreening2015"),
  };
}

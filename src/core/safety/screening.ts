/**
 * Preparticipation health screening, modelled on the ACSM 2015 algorithm
 * (Riebe et al.) with PAR-Q+-style plain-language questions.
 * This is NOT a diagnosis. It only decides whether to recommend medical clearance
 * before progressing beyond light-to-moderate exercise, and which constraints apply.
 */
import { cite } from "../evidence";

export interface ScreeningAnswers {
  /** Has the user done planned exercise ≥30 min at moderate intensity ≥3 days/week for the last 3 months? */
  currentlyActive: boolean;
  /** Known cardiovascular, metabolic (diabetes), or renal disease diagnosed by a clinician. */
  knownHeartDisease: boolean;
  knownDiabetes: boolean;
  knownKidneyDisease: boolean;
  /** Signs or symptoms suggestive of cardiovascular/metabolic/renal disease. */
  chestPainWithExertion: boolean;
  shortnessOfBreathAtRestOrMild: boolean;
  dizzinessOrFainting: boolean;
  palpitations: boolean;
  ankleSwelling: boolean;
  calfPainWhenWalking: boolean;
  knownHeartMurmur: boolean;
  unusualFatigue: boolean;
  /** Other relevant information (does not by itself trigger clearance but adds constraints). */
  highBloodPressure: boolean;
  highBloodPressureControlled?: boolean;
  bloodPressureMedication: boolean;
  /** Medications that may affect heart rate (e.g. beta blockers) — HR targets become unreliable. */
  heartRateAffectingMedication: boolean;
  jointProblems: string[]; // "knee" | "hip" | "low_back" | "shoulder" | "wrist" | "neck" | "ankle"
  recentSurgeryOrInjury: boolean;
  pregnant?: boolean;
  doctorSaidOnlySupervisedExercise: boolean;
  otherConditions?: string;
  medications?: string;
}

export interface ScreeningResult {
  clearanceRecommended: boolean;
  /** "stop" when symptoms are present now: no exercise recommendations until a clinician is seen. */
  level: "proceed" | "proceed_with_constraints" | "clearance_recommended" | "stop_and_see_clinician";
  reasons: string[];
  constraints: ExerciseConstraints;
  evidence: string[];
}

export interface ExerciseConstraints {
  maxIntensity: "light" | "moderate";
  avoidHeartRateTargets: boolean;
  avoidBreathHolding: boolean;
  avoidHighImpact: boolean;
  limitations: string[]; // contraindication tags, e.g. knee_pain
}

export const EMPTY_SCREENING: ScreeningAnswers = {
  currentlyActive: false,
  knownHeartDisease: false,
  knownDiabetes: false,
  knownKidneyDisease: false,
  chestPainWithExertion: false,
  shortnessOfBreathAtRestOrMild: false,
  dizzinessOrFainting: false,
  palpitations: false,
  ankleSwelling: false,
  calfPainWhenWalking: false,
  knownHeartMurmur: false,
  unusualFatigue: false,
  highBloodPressure: false,
  bloodPressureMedication: false,
  heartRateAffectingMedication: false,
  jointProblems: [],
  recentSurgeryOrInjury: false,
  doctorSaidOnlySupervisedExercise: false,
};

export function evaluateScreening(a: ScreeningAnswers): ScreeningResult {
  const reasons: string[] = [];
  const symptoms = [
    a.chestPainWithExertion && "chest pain or pressure with activity",
    a.shortnessOfBreathAtRestOrMild && "shortness of breath at rest or with mild effort",
    a.dizzinessOrFainting && "dizziness or fainting",
    a.palpitations && "a racing or irregular heartbeat",
    a.ankleSwelling && "ankle swelling",
    a.calfPainWhenWalking && "calf pain when walking",
    a.knownHeartMurmur && "a known heart murmur",
    a.unusualFatigue && "unusual fatigue with usual activities",
  ].filter(Boolean) as string[];
  const disease = [
    a.knownHeartDisease && "heart disease",
    a.knownDiabetes && "diabetes",
    a.knownKidneyDisease && "kidney disease",
  ].filter(Boolean) as string[];

  const limitations = new Set<string>();
  for (const j of a.jointProblems) limitations.add(`${j}_pain`);
  if (a.highBloodPressure) limitations.add("high_blood_pressure");

  const constraints: ExerciseConstraints = {
    maxIntensity: "moderate",
    avoidHeartRateTargets: a.heartRateAffectingMedication,
    avoidBreathHolding: a.highBloodPressure,
    avoidHighImpact: true, // beginner default; Peloton bike is low-impact anyway
    limitations: [...limitations],
  };

  let level: ScreeningResult["level"] = "proceed";
  let clearance = false;

  if (a.doctorSaidOnlySupervisedExercise) {
    clearance = true;
    level = "stop_and_see_clinician";
    reasons.push("A clinician has said you should only exercise with medical supervision. The app will not prescribe workouts until you confirm clearance.");
  }
  if (symptoms.length > 0) {
    // ACSM: signs/symptoms → discontinue/do not start, seek medical clearance.
    clearance = true;
    level = "stop_and_see_clinician";
    reasons.push(`You reported ${symptoms.join(", ")}. These can be signs of a heart or circulation problem. Please see a clinician before starting an exercise program.`);
  } else if (disease.length > 0) {
    // ACSM 2015: inactive + known disease (asymptomatic) → medical clearance recommended.
    // Already active + known disease → clearance recommended before VIGOROUS work (which this app doesn't prescribe early).
    if (!a.currentlyActive) {
      clearance = true;
      level = "clearance_recommended";
      constraints.maxIntensity = "light";
      reasons.push(`Because you have ${disease.join(" and ")} and aren't currently exercising regularly, ACSM recommends medical clearance before starting. Until then, the app keeps everything light (easy conversation pace).`);
    } else {
      level = "proceed_with_constraints";
      reasons.push(`Because you have ${disease.join(" and ")}, check with your clinician before any vigorous training. The app keeps intensity light-to-moderate.`);
    }
  }
  if (a.pregnant) {
    clearance = true;
    if (level === "proceed") level = "clearance_recommended";
    reasons.push("Pregnancy: please confirm your exercise plan with your clinician.");
  }
  if (a.recentSurgeryOrInjury) {
    clearance = true;
    if (level === "proceed") level = "clearance_recommended";
    constraints.maxIntensity = "light";
    reasons.push("Recent surgery or injury: get your clinician's OK and any movement restrictions before progressing.");
  }
  if (level === "proceed" && (limitations.size > 0 || a.heartRateAffectingMedication || a.highBloodPressure)) {
    level = "proceed_with_constraints";
  }
  if (a.highBloodPressure) {
    reasons.push(
      a.highBloodPressureControlled
        ? "High blood pressure (controlled): exercise is generally helpful; the app avoids breath-holding and long straining holds. Mention your plan to your clinician."
        : "High blood pressure that isn't confirmed as controlled: talk with your clinician before progressing beyond light-to-moderate exercise.",
    );
    if (!a.highBloodPressureControlled) {
      clearance = true;
      if (level !== "stop_and_see_clinician") level = "clearance_recommended";
    }
  }
  if (a.heartRateAffectingMedication) {
    reasons.push("One of your medications may change your heart rate response, so the app uses effort (RPE) and the talk test instead of heart-rate targets. Do not change any medication on your own.");
  }
  if (limitations.size > 0) {
    reasons.push(`Exercises that commonly aggravate ${[...limitations].map((l) => l.replace(/_/g, " ")).join(", ")} are swapped for gentler options.`);
  }
  if (level === "proceed") {
    reasons.push("No warning signs reported. Start light-to-moderate and build gradually. If anything changes, update your health information.");
  }

  return { clearanceRecommended: clearance, level, reasons, constraints, evidence: cite("acsmScreening2015", "acsmGuidelines11") };
}

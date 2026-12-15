"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { Chips, Field, YesNo } from "@/components/ui/choice";
import type { Profile, PrivateHealth } from "@/server/services/profile";
import type { ScreeningResult } from "@/core/safety/screening";
import { LB_PER_KG, CM_PER_IN } from "@/core/units";
import { DUMBBELL_SIZES_LB, KETTLEBELL_SIZES_LB } from "@/core/training/equipment";
import { ALL_EXTRAS, PELOTON_EXTRAS, type PelotonExtra } from "@/core/training/variety";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((label, value) => ({ value, label }));
const STEPS = ["Welcome", "About you", "Your week", "Health check", "Health details", "Food & family", "Equipment", "Peloton", "Ready"] as const;

export function Wizard({ profile, health, latestWeightKg, pelotonMode, editStep }: { profile: Profile; health: PrivateHealth; latestWeightKg: number | null; pelotonMode: string; editStep?: number }) {
  const router = useRouter();
  const editing = editStep != null;
  const [step, setStep] = useState(editing ? editStep : Math.min(profile.onboardingStep, STEPS.length - 1));
  const [p, setP] = useState(profile);
  const [h, setH] = useState(health);
  const [weightLb, setWeightLb] = useState(latestWeightKg ? (latestWeightKg * LB_PER_KG).toFixed(1) : "");
  const [goalLb, setGoalLb] = useState(p.goalWeightKg ? (p.goalWeightKg * LB_PER_KG).toFixed(0) : "");
  const totalIn = Math.round(p.heightCm / CM_PER_IN);
  const [ft, setFt] = useState(String(Math.floor(totalIn / 12)));
  const [inch, setInch] = useState(String(totalIn % 12));
  const [screening, setScreening] = useState<ScreeningResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pel, setPel] = useState({ username: "", password: "", result: "" });

  const sc = h.screening;
  const setSc = (patch: Partial<typeof sc>) => setH({ ...h, screening: { ...sc, ...patch } });

  async function saveStep(): Promise<boolean> {
    setError(null);
    setBusy(true);
    try {
      if (step === 1) {
        const w = Number(weightLb);
        const g = Number(goalLb);
        if (!p.name.trim()) throw new Error("Enter your first name.");
        if (!(p.ageYears >= 18 && p.ageYears <= 100)) throw new Error("Enter your age (18 or older).");
        if (!(w > 80 && w < 700)) throw new Error("Enter your current weight in pounds.");
        if (!(g > 80 && g < 700)) throw new Error("Enter a goal weight in pounds.");
        const heightCm = (Number(ft) * 12 + Number(inch)) * CM_PER_IN;
        await api("/api/profile", { method: "PATCH", body: { name: p.name, ageYears: p.ageYears, sex: p.sex, heightCm, goalWeightKg: g / LB_PER_KG, goalWeightConfirmed: true, occupationActivity: p.occupationActivity, onboardingStep: 2 } });
        await api("/api/nutrition/misc", { body: { action: "weight", weightKg: w / LB_PER_KG } });
      } else if (step === 2) {
        await api("/api/profile", { method: "PATCH", body: { schedule: p.schedule, notificationPrefs: p.notificationPrefs, onboardingStep: 3 } });
      } else if (step === 3 || step === 4) {
        const r = await api<{ screening: ScreeningResult }>("/api/private-health", { method: "PUT", body: h });
        setScreening(r.screening);
        await api("/api/profile", { method: "PATCH", body: { onboardingStep: step + 1 } });
      } else if (step === 5) {
        await api("/api/profile", { method: "PATCH", body: { household: p.household, dietary: p.dietary, onboardingStep: 6 } });
      } else if (step === 6) {
        await api("/api/profile", { method: "PATCH", body: { equipment: p.equipment, trainingPrefs: p.trainingPrefs, onboardingStep: 7 } });
      } else if (step === 0 || step === 7) {
        await api("/api/profile", { method: "PATCH", body: { onboardingStep: step + 1 } });
      }
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    if (await saveStep()) setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      await api("/api/onboarding/complete", { body: {} });
      router.replace("/today");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  async function connectPeloton() {
    setBusy(true);
    try {
      const r = await api<{ ok: boolean; error?: string }>("/api/peloton", { body: { action: "connect", username: pel.username, password: pel.password } });
      if (r.ok) {
        setPel({ username: "", password: "", result: "Connected. Importing your history…" });
        await api("/api/peloton", { body: { action: "sync" } });
        await api("/api/peloton", { body: { action: "catalog" } });
        setPel((x) => ({ ...x, result: "Connected and your workout history is imported." }));
      } else setPel((x) => ({ ...x, password: "", result: r.error ?? "Couldn't connect." }));
    } catch (e) {
      setPel((x) => ({ ...x, password: "", result: (e as Error).message }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto min-h-dvh max-w-[560px] px-5 pb-28 pt-[calc(20px+var(--safe-top))]">
      <div className="mb-6 flex gap-1" aria-hidden>
        {STEPS.map((s, i) => (
          <div key={s} className={`h-1 flex-1 rounded-full ${i <= step ? "bg-spruce" : "bg-line"}`} />
        ))}
      </div>
      <p className="hint" aria-live="polite">
        Step {step + 1} of {STEPS.length}
      </p>
      <h1 className="mb-5 mt-1 text-[2.2rem]">{STEPS[step]}</h1>

      {step === 0 && (
        <div className="space-y-4 text-[17px]">
          <p>{p.name ? `Hi ${p.name}. ` : ""}This app plans your workouts on the Peloton, sets realistic food targets, plans family dinners, and adjusts every week based on how things are actually going.</p>
          <p>It starts gently. The first month is about building the habit with short, easy sessions — nothing that leaves you wrecked.</p>
          <div className="group-list p-4 text-[15px]">
            <p className="font-semibold">Your information stays private</p>
            <p className="hint mt-1">Everything is stored on your own server. Medical answers are encrypted. Nothing is shared with any service unless you turn it on in Settings.</p>
          </div>
          <p className="hint text-[14px]">This app gives general fitness and nutrition coaching. It doesn&apos;t diagnose conditions or advise on medication, and it doesn&apos;t replace your doctor.</p>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4">
          <Field label="First name">
            <input className="field" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Age">
              <input className="field num text-xl" inputMode="numeric" value={p.ageYears} onChange={(e) => setP({ ...p, ageYears: Number(e.target.value) || 0 })} />
            </Field>
            <Field label="Sex (for calorie formulas)">
              <select className="field" value={p.sex} onChange={(e) => setP({ ...p, sex: e.target.value as "male" | "female" })}>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </Field>
          </div>
          <fieldset>
            <legend className="mb-1 text-[15px] font-medium">Height</legend>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center gap-2">
                <input aria-label="Feet" className="field num text-xl" inputMode="numeric" value={ft} onChange={(e) => setFt(e.target.value)} />
                <span>ft</span>
              </label>
              <label className="flex items-center gap-2">
                <input aria-label="Inches" className="field num text-xl" inputMode="numeric" value={inch} onChange={(e) => setInch(e.target.value)} />
                <span>in</span>
              </label>
            </div>
          </fieldset>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Current weight (lb)" hint="Weigh in the morning, before eating.">
              <input className="field num text-xl" inputMode="decimal" value={weightLb} onChange={(e) => setWeightLb(e.target.value)} placeholder="e.g. 205" />
            </Field>
            <Field label="Goal weight (lb)" hint="Pick a realistic first goal. You can change it any time in Settings.">
              <input className="field num text-xl" inputMode="decimal" value={goalLb} onChange={(e) => setGoalLb(e.target.value)} />
            </Field>
          </div>
          <Field label="Your workday">
            <select className="field" value={p.occupationActivity} onChange={(e) => setP({ ...p, occupationActivity: e.target.value as Profile["occupationActivity"] })}>
              <option value="sedentary">Mostly sitting (desk job)</option>
              <option value="light">Some walking around</option>
              <option value="moderate">On my feet most of the day</option>
              <option value="active">Physical work</option>
            </select>
          </Field>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-[15px] font-medium">Days you could usually work out</p>
            <Chips label="Available days" multi options={DAYS} value={p.schedule.availableDays} onChange={(v) => setP({ ...p, schedule: { ...p.schedule, availableDays: v } })} />
          </div>
          <div>
            <p className="mb-2 text-[15px] font-medium">Preferred full rest day</p>
            <Chips label="Rest day" options={DAYS} value={[p.schedule.restDay]} onChange={(v) => setP({ ...p, schedule: { ...p.schedule, restDay: v[0] ?? 0 } })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Typical time (minutes)">
              <input className="field num text-xl" inputMode="numeric" value={p.schedule.typicalMinutes} onChange={(e) => setP({ ...p, schedule: { ...p.schedule, typicalMinutes: Number(e.target.value) || 0 } })} />
            </Field>
            <Field label="On busy days (minutes)">
              <input className="field num text-xl" inputMode="numeric" value={p.schedule.busyDayMinutes} onChange={(e) => setP({ ...p, schedule: { ...p.schedule, busyDayMinutes: Number(e.target.value) || 0 } })} />
            </Field>
          </div>
          <div>
            <p className="mb-2 text-[15px] font-medium">Best time to train</p>
            <Chips label="Preferred time" options={[{ value: "morning", label: "Morning" }, { value: "midday", label: "Lunchtime" }, { value: "evening", label: "Evening" }]} value={[p.schedule.preferredTime]} onChange={(v) => setP({ ...p, schedule: { ...p.schedule, preferredTime: (v[0] ?? "morning") as Profile["schedule"]["preferredTime"] } })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Morning briefing">
              <input type="time" className="field" value={p.notificationPrefs.morningTime} onChange={(e) => setP({ ...p, notificationPrefs: { ...p.notificationPrefs, morningTime: e.target.value } })} />
            </Field>
            <Field label="Evening check-in">
              <input type="time" className="field" value={p.notificationPrefs.eveningTime} onChange={(e) => setP({ ...p, notificationPrefs: { ...p.notificationPrefs, eveningTime: e.target.value } })} />
            </Field>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <p className="hint">These questions follow the American College of Sports Medicine screening approach. Answers are encrypted and only used to keep your plan safe.</p>
          <div className="group-list">
            <YesNo label="In the last 3 months, have you exercised at least 30 minutes, 3 days a week?" value={sc.currentlyActive} onChange={(v) => setSc({ currentlyActive: v })} />
          </div>
          <h2 className="section-title">Has a clinician ever told you that you have…</h2>
          <div className="group-list">
            <YesNo label="A heart condition" value={sc.knownHeartDisease} onChange={(v) => setSc({ knownHeartDisease: v })} />
            <YesNo label="Diabetes (type 1 or 2)" value={sc.knownDiabetes} onChange={(v) => setSc({ knownDiabetes: v })} />
            <YesNo label="Kidney disease" value={sc.knownKidneyDisease} onChange={(v) => setSc({ knownKidneyDisease: v })} />
            <YesNo label="High blood pressure" value={sc.highBloodPressure} onChange={(v) => setSc({ highBloodPressure: v })} />
            {sc.highBloodPressure && <YesNo label="Is it currently well controlled?" value={Boolean(sc.highBloodPressureControlled)} onChange={(v) => setSc({ highBloodPressureControlled: v })} />}
            <YesNo label="That you should only exercise under medical supervision" value={sc.doctorSaidOnlySupervisedExercise} onChange={(v) => setSc({ doctorSaidOnlySupervisedExercise: v })} />
          </div>
          <h2 className="section-title">Recently, have you had…</h2>
          <div className="group-list">
            <YesNo label="Chest pain, pressure or discomfort with activity" value={sc.chestPainWithExertion} onChange={(v) => setSc({ chestPainWithExertion: v })} />
            <YesNo label="Shortness of breath at rest or with very light effort" value={sc.shortnessOfBreathAtRestOrMild} onChange={(v) => setSc({ shortnessOfBreathAtRestOrMild: v })} />
            <YesNo label="Dizziness or fainting" value={sc.dizzinessOrFainting} onChange={(v) => setSc({ dizzinessOrFainting: v })} />
            <YesNo label="A racing, pounding or irregular heartbeat" value={sc.palpitations} onChange={(v) => setSc({ palpitations: v })} />
            <YesNo label="Swollen ankles" value={sc.ankleSwelling} onChange={(v) => setSc({ ankleSwelling: v })} />
            <YesNo label="Calf pain when walking that goes away with rest" value={sc.calfPainWhenWalking} onChange={(v) => setSc({ calfPainWhenWalking: v })} />
            <YesNo label="A known heart murmur" value={sc.knownHeartMurmur} onChange={(v) => setSc({ knownHeartMurmur: v })} />
            <YesNo label="Unusual tiredness with everyday activities" value={sc.unusualFatigue} onChange={(v) => setSc({ unusualFatigue: v })} />
          </div>
          <h2 className="section-title">Other things that shape your plan</h2>
          <div className="group-list">
            <YesNo label="Do you take any medication that affects heart rate?" help="For example beta blockers. If unsure, check with your pharmacist." value={sc.heartRateAffectingMedication} onChange={(v) => setSc({ heartRateAffectingMedication: v })} />
            <YesNo label="Surgery or an injury in the last 6 months?" value={sc.recentSurgeryOrInjury} onChange={(v) => setSc({ recentSurgeryOrInjury: v })} />
          </div>
          <div>
            <p className="mb-2 mt-4 text-[15px] font-medium">Any joints that give you trouble?</p>
            <Chips
              label="Joint problems"
              multi
              options={[
                { value: "knee", label: "Knees" },
                { value: "hip", label: "Hips" },
                { value: "low_back", label: "Lower back" },
                { value: "shoulder", label: "Shoulders" },
                { value: "wrist", label: "Wrists" },
                { value: "neck", label: "Neck" },
                { value: "ankle", label: "Ankles" },
              ]}
              value={sc.jointProblems as string[]}
              onChange={(v) => setSc({ jointProblems: v })}
            />
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4">
          {screening && (
            <div className={`rounded-md p-4 ${screening.level === "stop_and_see_clinician" ? "bg-alert-wash" : screening.clearanceRecommended ? "bg-caution-wash" : "bg-paper"}`} role="status">
              <p className="font-semibold">{screening.level === "stop_and_see_clinician" ? "Please see a clinician before starting" : screening.clearanceRecommended ? "Medical clearance recommended" : "You're good to start gently"}</p>
              <ul className="mt-2 space-y-1.5 text-[15px]">
                {screening.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </div>
          )}
          <p className="hint">Optional, encrypted, and never sent anywhere without your permission. Write as much or as little as you like.</p>
          <Field label="Medical history">
            <textarea className="field min-h-[80px]" value={h.medicalHistory} onChange={(e) => setH({ ...h, medicalHistory: e.target.value })} />
          </Field>
          <Field label="Current medications" hint="Listed for your own records. The coach never suggests changing medication.">
            <textarea className="field min-h-[64px]" value={h.medications} onChange={(e) => setH({ ...h, medications: e.target.value })} />
          </Field>
          <Field label="Exercise limitations or movements that hurt">
            <textarea className="field min-h-[64px]" value={h.exerciseLimitations} onChange={(e) => setH({ ...h, exerciseLimitations: e.target.value })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Usual sleep (hours)">
              <input className="field num text-xl" inputMode="decimal" value={h.sleep.typicalHours ?? ""} onChange={(e) => setH({ ...h, sleep: { ...h.sleep, typicalHours: e.target.value ? Number(e.target.value) : null } })} />
            </Field>
            <Field label="Steps per day (if known)">
              <input className="field num text-xl" inputMode="numeric" value={h.currentActivity.stepsPerDay ?? ""} onChange={(e) => setH({ ...h, currentActivity: { ...h.currentActivity, stepsPerDay: e.target.value ? Number(e.target.value) : null } })} />
            </Field>
          </div>
          <Field label="A typical day of eating">
            <textarea className="field min-h-[64px]" placeholder="e.g. coffee, skip breakfast, sandwich at lunch, family dinner, snacks after kids' bedtime" value={h.diet.typicalDay} onChange={(e) => setH({ ...h, diet: { ...h.diet, typicalDay: e.target.value } })} />
          </Field>
          <Field label="Drinks (coffee, soda, alcohol)">
            <input className="field" value={h.diet.drinks} onChange={(e) => setH({ ...h, diet: { ...h.diet, drinks: e.target.value } })} />
          </Field>
          <Field label="Current activity besides the bike">
            <input className="field" value={h.currentActivity.description} onChange={(e) => setH({ ...h, currentActivity: { ...h.currentActivity, description: e.target.value } })} />
          </Field>
        </div>
      )}

      {step === 5 && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Adults at home">
              <input className="field num text-xl" inputMode="numeric" value={p.household.adults} onChange={(e) => setP({ ...p, household: { ...p.household, adults: Number(e.target.value) || 1 } })} />
            </Field>
            <Field label="Children">
              <input className="field num text-xl" inputMode="numeric" value={p.household.children} onChange={(e) => setP({ ...p, household: { ...p.household, children: Number(e.target.value) || 0 } })} />
            </Field>
          </div>
          <div>
            <p className="mb-2 text-[15px] font-medium">Foods your household avoids</p>
            <Chips
              label="Household allergens"
              multi
              options={[
                { value: "peanut", label: "Peanuts" },
                { value: "tree_nut", label: "Tree nuts" },
                { value: "milk", label: "Dairy" },
                { value: "egg", label: "Eggs" },
                { value: "wheat", label: "Wheat" },
                { value: "soy", label: "Soy" },
                { value: "fish", label: "Fish" },
                { value: "shellfish", label: "Shellfish" },
                { value: "sesame", label: "Sesame" },
              ]}
              value={p.dietary.householdAllergens}
              onChange={(v) => setP({ ...p, dietary: { ...p.dietary, householdAllergens: v } })}
            />
            <p className="hint mt-2 text-[13px]">These are excluded from every recipe, meal plan and suggestion. Packaged foods get a reminder to check labels for &ldquo;may contain&rdquo; warnings.</p>
          </div>
          <Field label="Foods you dislike (comma separated)">
            <input className="field" value={p.dietary.dislikes.join(", ")} onChange={(e) => setP({ ...p, dietary: { ...p.dietary, dislikes: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) } })} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Weeknight cooking time (min)">
              <input className="field num text-xl" inputMode="numeric" value={p.dietary.weeknightMaxMinutes} onChange={(e) => setP({ ...p, dietary: { ...p.dietary, weeknightMaxMinutes: Number(e.target.value) || 30 } })} />
            </Field>
            <Field label="Grocery budget">
              <select className="field" value={p.dietary.budget} onChange={(e) => setP({ ...p, dietary: { ...p.dietary, budget: e.target.value as Profile["dietary"]["budget"] } })}>
                <option value="tight">Tight</option>
                <option value="moderate">Moderate</option>
                <option value="flexible">Flexible</option>
              </select>
            </Field>
          </div>
        </div>
      )}

      {step === 6 && (
        <div className="space-y-5">
          <div>
            <p className="mb-2 text-[15px] font-medium">What do you have? The plan only uses what&apos;s selected.</p>
            <Chips
              label="Equipment"
              multi
              options={[
                { value: "peloton_bike_plus", label: "Peloton Bike+" },
                { value: "exercise_mat", label: "Exercise mat" },
                { value: "dumbbells", label: "Dumbbells" },
                { value: "kettlebell", label: "Kettlebell" },
                { value: "resistance_bands", label: "Resistance bands" },
                { value: "heart_rate_monitor", label: "Heart-rate monitor" },
                { value: "bathroom_scale", label: "Bathroom scale" },
              ]}
              value={p.equipment}
              onChange={(v) => setP({ ...p, equipment: v })}
            />
          </div>
          {p.equipment.includes("dumbbells") && (
            <div>
              <p className="mb-2 text-[15px] font-medium">Which dumbbell pairs? (lb)</p>
              <Chips
                label="Dumbbell pairs in pounds"
                multi
                options={DUMBBELL_SIZES_LB.map((n) => ({ value: n as number, label: String(n) }))}
                value={p.trainingPrefs.dumbbellsLb ?? []}
                onChange={(v) => setP({ ...p, trainingPrefs: { ...p.trainingPrefs, dumbbellsLb: [...v].sort((x, y) => x - y) } })}
              />
              <p className="hint mt-1 text-[13px]">Strength days start using them after four weeks of learning the moves without weight.</p>
            </div>
          )}
          {p.equipment.includes("kettlebell") && (
            <div>
              <p className="mb-2 text-[15px] font-medium">How heavy is the kettlebell? (lb)</p>
              <Chips
                label="Kettlebell weight in pounds"
                options={KETTLEBELL_SIZES_LB.map((n) => ({ value: n as number, label: String(n) }))}
                value={p.trainingPrefs.kettlebellLb ? [p.trainingPrefs.kettlebellLb] : []}
                onChange={(v) => setP({ ...p, trainingPrefs: { ...p.trainingPrefs, kettlebellLb: v[v.length - 1] ?? null } })}
              />
              <p className="hint mt-1 text-[13px]">It&apos;s usually printed on the side; 8 kg is about 18 lb. Kettlebell deadlifts start after four weeks, swings after eight.</p>
            </div>
          )}
          <div>
            <p className="mb-2 text-[15px] font-medium">Peloton classes besides the bike</p>
            <Chips
              label="Peloton classes besides the bike"
              multi
              options={PELOTON_EXTRAS.map((x) => ({ value: x.key, label: x.label }))}
              value={p.trainingPrefs.pelotonExtras ?? ALL_EXTRAS}
              onChange={(v) => setP({ ...p, trainingPrefs: { ...p.trainingPrefs, pelotonExtras: v as PelotonExtra[] } })}
            />
            <p className="hint mt-1 text-[13px]">These show up as swaps for easy rides, short add-ons and rest-day extras. They never change your targets.</p>
          </div>
          <Field label="Peloton instructors you like (optional)">
            <input className="field" value={p.trainingPrefs.favoriteInstructors.join(", ")} onChange={(e) => setP({ ...p, trainingPrefs: { ...p.trainingPrefs, favoriteInstructors: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) } })} />
          </Field>
          <Field label="Music you like (optional)">
            <input className="field" placeholder="e.g. pop, 90s, rock" value={p.trainingPrefs.musicGenres.join(", ")} onChange={(e) => setP({ ...p, trainingPrefs: { ...p.trainingPrefs, musicGenres: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) } })} />
          </Field>
        </div>
      )}

      {step === 7 && (
        <div className="space-y-4">
          <p>Connecting Peloton lets the coach import your rides automatically and suggest real classes from the library. Your password is used once to sign in and is never stored.</p>
          {pelotonMode === "fixture" && <p className="rounded-md bg-caution-wash p-3 text-[15px]">Demo mode: this server uses sample Peloton data. Any username works.</p>}
          <Field label="Peloton email or username">
            <input className="field" autoComplete="username" value={pel.username} onChange={(e) => setPel({ ...pel, username: e.target.value })} />
          </Field>
          <Field label="Peloton password">
            <input className="field" type="password" autoComplete="current-password" value={pel.password} onChange={(e) => setPel({ ...pel, password: e.target.value })} />
          </Field>
          <button type="button" className="btn-quiet" disabled={busy || !pel.username || !pel.password} onClick={connectPeloton}>
            {busy ? "Connecting…" : "Connect Peloton"}
          </button>
          {pel.result && (
            <p role="status" className="text-[15px]">
              {pel.result}
            </p>
          )}
          <p className="hint text-[14px]">You can skip this. Workouts can also be logged by hand or imported from Peloton&apos;s CSV download in Settings.</p>
        </div>
      )}

      {step === 8 && (
        <div className="space-y-4 text-[17px]">
          <p>Here&apos;s how it works from here:</p>
          <ul className="group-list text-[15px]">
            <li className="p-4">Each morning you&apos;ll get today&apos;s workout, three meal ideas and one thing to focus on.</li>
            <li className="p-4">After a ride, two quick questions: how hard it felt and how sore you are.</li>
            <li className="p-4">On Sunday the coach reviews your week, explains any changes, and plans next week&apos;s workouts, dinners and grocery list.</li>
          </ul>
          {screening?.level === "stop_and_see_clinician" && <p className="rounded-md bg-alert-wash p-3 text-[15px]">Workouts stay paused until you confirm medical clearance in Settings → Health. Nutrition and meal planning work right away.</p>}
        </div>
      )}

      {error && (
        <p role="alert" className="mt-4 text-[15px] text-alert">
          {error}
        </p>
      )}

      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-chalk/95 pb-[calc(12px+var(--safe-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto flex max-w-[560px] gap-3 px-5">
          {editing ? (
            <>
              <button type="button" className="btn-quiet" onClick={() => router.push("/settings")} disabled={busy}>
                Cancel
              </button>
              <button
                type="button"
                className="btn flex-1"
                disabled={busy}
                onClick={async () => {
                  if (await saveStep()) {
                    router.push("/settings");
                    router.refresh();
                  }
                }}
              >
                {busy ? "Saving…" : "Save changes"}
              </button>
            </>
          ) : null}
          {!editing && step > 0 && (
            <button type="button" className="btn-quiet" onClick={() => setStep(step - 1)} disabled={busy}>
              Back
            </button>
          )}
          {editing ? null : step < STEPS.length - 1 ? (
            <button type="button" className="btn flex-1" onClick={next} disabled={busy}>
              {busy ? "Saving…" : step === 7 ? (pel.result.startsWith("Connected") ? "Continue" : "Skip for now") : "Continue"}
            </button>
          ) : (
            <button type="button" className="btn flex-1" onClick={finish} disabled={busy}>
              {busy ? "Building your first week…" : "Build my plan"}
            </button>
          )}
        </div>
      </div>
    </main>
  );
}

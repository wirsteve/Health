/**
 * Fill an EMPTY database with a fictional demo user so you can try the app or
 * take screenshots. Every value here is invented; nothing is real health data.
 *
 *   PELOTON_MODE=fixture pnpm db:seed-demo
 *
 * Refuses to run if a profile has already completed onboarding, unless --force
 * (which first deletes ALL data).
 */
import { getDb, closeDb } from "../src/db/client";
import { getProfile, updateProfile, savePrivateHealth, EMPTY_PRIVATE_HEALTH, today } from "../src/server/services/profile";
import { addWeight, logFoodItems, previewText } from "../src/server/services/nutrition";
import { completeOnboarding } from "../src/server/services/onboarding";
import { connectWithPassword, syncWorkouts, refreshCatalog } from "../src/server/services/peloton";
import { recordCheckin } from "../src/server/services/training";
import { deleteData } from "../src/server/services/privacy";
import { addDays } from "../src/core/dates";
import { EMPTY_SCREENING } from "../src/core/safety/screening";

const LB = 0.45359237;

async function main() {
  if (process.env.PELOTON_MODE !== "fixture") {
    console.error("Run with PELOTON_MODE=fixture so the demo uses sample classes, never your real account.");
    process.exit(1);
  }
  getDb();
  const existing = await getProfile();
  if (existing.onboardingCompletedAt) {
    if (!process.argv.includes("--force")) {
      console.error("This database already has a profile. Re-run with --force to DELETE ALL DATA and seed the demo.");
      process.exit(1);
    }
    await deleteData("everything");
  }

  const t = await today();
  await updateProfile({ name: "Demo", ageYears: 38, sex: "male", heightCm: 180.3, goalWeightKg: 170 * LB, goalWeightConfirmed: true, occupationActivity: "sedentary", units: "imperial", onboardingStep: 8 });
  await savePrivateHealth({ ...EMPTY_PRIVATE_HEALTH, screening: { ...EMPTY_SCREENING }, sleep: { typicalHours: 6.5, quality: 3, notes: "" } });

  // 6 weeks of invented weigh-ins drifting slowly down with realistic day-to-day noise.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5;
  for (let i = 42; i >= 0; i--) {
    if (i % 7 === 3) continue; // some missed weigh-ins
    const lb = 205 - (42 - i) * 0.12 + rand() * 2.4;
    await addWeight({ weightKg: lb * LB, date: addDays(t, -i) });
  }

  await completeOnboarding();
  await connectWithPassword("demo", "demo-not-a-real-password");
  await syncWorkouts();
  await refreshCatalog();

  for (let i = 6; i >= 1; i--) {
    const d = addDays(t, -i);
    for (const [meal, text] of [
      ["breakfast", "2 eggs, a slice of whole wheat toast with butter, coffee with milk"],
      ["lunch", "turkey sandwich, an apple"],
      ["dinner", "chicken breast, 1 cup of rice, broccoli"],
    ] as const) {
      const p = previewText(text);
      if (p.items.length) await logFoodItems({ date: d, meal, method: "text", items: p.items });
    }
  }
  await recordCheckin({ kind: "morning", sleepHours: 7, energy: 4, soreness: 2, stress: 2, pain: false, symptoms: [] });
  console.log("Demo data ready. Sign in and open /today. (All data is fictional; Peloton classes are labelled as demo.)");
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => closeDb());

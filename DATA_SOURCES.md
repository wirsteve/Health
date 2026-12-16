# Data sources

Every kind of data the coach knows about: where it comes from, what it's called in each source, and what the app does with it. Apple Health is the primary source (D-048, D-051). Update this file whenever a source or a use changes.

## How data arrives

| Path | When | What | Code |
|---|---|---|---|
| Health Auto Export → `POST /api/ingest/health` | Hourly, while the phone is unlocked | Health Metrics (`data.metrics`) and Workouts (`data.workouts`) automations | `src/integrations/apple-health-ingest.ts` |
| iPhone Shortcut → same endpoint | When it runs | Flat one-day JSON (`steps`, `weight`, `sleep`, …) | `src/integrations/apple-health-flat.ts` |
| Settings → Bring in your history | Once, by hand | Apple's `export.zip`, read on the phone; only daily numbers and workouts from the last 365 days are sent | `src/integrations/apple-health.ts`, `src/app/api/import/apple-health/route.ts` |
| Peloton | Scheduled sync when connected; CSV upload | Workouts with output, cadence, resistance and class; the class catalog | `src/integrations/peloton*` |
| In-app logging | By hand | Food, check-ins, how moves felt, manual workouts | `src/app/api/*` |

Each day's value is stored once per kind and source in `health_metrics` (unique on date, kind and source). A resend replaces the day rather than adding to it. When several devices report the same thing (phone and watch steps, two food apps), each source keeps its own total and the largest wins, so nothing is counted twice.

## What's read today

| Data | Health Auto Export name | export.xml identifier | Stored as | Used for |
|---|---|---|---|---|
| Weight | `weight_body_mass` | `HKQuantityTypeIdentifierBodyMass` | `weight_entries` (first weigh-in of the day) | Trend weight, adaptive calorie targets, Progress |
| Body fat % | `body_fat_percentage` | `HKQuantityTypeIdentifierBodyFatPercentage` | `body_fat_pct` | Progress (scale estimate) |
| Steps | `step_count` | `HKQuantityTypeIdentifierStepCount` | `steps` | Progress |
| Active energy | `active_energy` | `HKQuantityTypeIdentifierActiveEnergyBurned` | `active_kcal` | Progress (watch estimate), never added to food targets |
| Resting heart rate | `resting_heart_rate` | `HKQuantityTypeIdentifierRestingHeartRate` | `resting_hr` | Check-in pre-fill and body signals on Today, against a 30-day baseline; Progress |
| Heart rate variability | `heart_rate_variability` | `HKQuantityTypeIdentifierHeartRateVariabilitySDNN` | `hrv_sdnn` | Body signals on Today against a 30-day baseline (D-054), Progress |
| VO2 max | `vo2_max` | `HKQuantityTypeIdentifierVO2Max` | `vo2max` | Progress (watch estimate) |
| Sleep | `sleep_analysis` (asleep, not in bed or awake) | `HKCategoryTypeIdentifierSleepAnalysis` | `sleep_hours`, dated to the wake-up day | Check-in pre-fill, body signals on Today, Progress |
| Food energy and macros | `dietary_energy`, `protein`, `carbohydrates`, `total_fat`, `fiber` | `HKQuantityTypeIdentifierDietary*` | `diet_*` | Nutrition page "from your food app"; not used for recalibration (D-049) |
| Workouts | `data.workouts` (v1, v2) | `<Workout>` | `workouts` (source `apple_health`) | Ticks off planned sessions; Peloton rides are skipped while the Peloton connection is on, and a Peloton sync upgrades them in place |

### Stored and shown on Progress, not yet used in decisions (D-053)

| Data | Health Auto Export name | export.xml identifier | Stored as |
|---|---|---|---|
| Lean body mass | `lean_body_mass` | `LeanBodyMass` | `lean_mass_kg` |
| Waist | `waist_circumference` | `WaistCircumference` | `waist_cm` |
| Walking heart rate | `walking_heart_rate_average` | `WalkingHeartRateAverage` | `walking_hr` |
| Cardio recovery | `cardio_recovery` | `HeartRateRecoveryOneMinute` | `hr_recovery` |
| Breathing rate | `respiratory_rate` | `RespiratoryRate` | `resp_rate` |
| Blood oxygen | `blood_oxygen_saturation` | `OxygenSaturation` | `spo2_pct` |
| Sleeping wrist temperature | `apple_sleeping_wrist_temperature` | `AppleSleepingWristTemperature` | `wrist_temp_c` (absolute, °C) |
| Blood pressure | `blood_pressure` (`systolic`, `diastolic`) | `BloodPressureSystolic`, `BloodPressureDiastolic` | `bp_systolic`, `bp_diastolic` |
| Resting energy | `basal_energy_burned` | `BasalEnergyBurned` | `resting_kcal` |
| Exercise minutes | `apple_exercise_time` | `AppleExerciseTime` | `exercise_min` |
| Stand hours | `apple_stand_hour` | `HKCategoryTypeIdentifierAppleStandHour` (Stood) | `stand_hours` |
| Walking and running distance | `walking_running_distance` | `DistanceWalkingRunning` | `distance_km` |
| Deep and REM sleep | `sleep_analysis` (`deep`, `rem`) | `SleepAnalysis` (AsleepDeep, AsleepREM) | `sleep_deep_h`, `sleep_rem_h` |
| Sodium, saturated fat, sugar, water | `sodium`, `saturated_fat`, `dietary_sugar`, `dietary_water` | `Dietary*` | `diet_sodium_mg`, `diet_satfat_g`, `diet_sugar_g`, `diet_water_ml` |

Identifiers without a prefix are `HKQuantityTypeIdentifier…`. Alternative Health Auto Export spellings are listed in `src/integrations/apple-health-metrics.ts`.

## History

The past year arrives through Health Auto Export's Manual Upload on the existing automation, prompted in Settings and on Today until it's in (D-057). Apple's export.zip is still accepted, and is the only route for lab results.

## Lab results (opt-in)

From the `clinical-records/*.json` FHIR files in Apple's `export.zip`, when Health Records is set up and the owner ticks "Also bring in lab results" in the history import (D-056). Read on the phone; only laboratory Observations are kept: test name, LOINC code, date, result (number, or text such as "Negative" or "<0.5"), unit, the lab's range and flag, and the reporting lab. Stored encrypted in `lab_results`. Shown on Progress → Lab results as reported (labelled with the lab's own range). Used by no rule, target, plan, briefing or connector tool.

## Not read yet

- **Medications** from clinical records. Lab results are read (below); medications are not yet.
- Workout heart rate zones, cycling power and cadence from Apple Health (Peloton supplies these when connected).

## Known gaps and quality risks

- Health Auto Export sends only while the phone is unlocked, so a day's totals can lag until the phone is used.
- Food totals arrive as of the last sync; a late dinner may be missing until the next send (D-049).
- An Apple Watch estimates VO2 max only now and then, so Progress shows the latest value within 30 days.
- Settings → Data check shows, for weight, steps, sleep, resting heart rate, HRV, active calories, the food log and workouts, how many of the last 14 days have data, whether a stream has gone stale or missing (with how to fix it), and days where two sources disagree and which one is used. Today shows a one-line nudge when Health Auto Export has been silent for 36 hours (D-055).

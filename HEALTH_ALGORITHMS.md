# Health algorithms

Every calculation the coach makes, where it lives and what it rests on. All of them are pure functions in `src/core`, each with unit tests in `tests/unit`. Evidence ids refer to `src/core/evidence.ts` and [EVIDENCE.md](EVIDENCE.md). A language model never computes any of these (AGENTS.md).

Each value shown to the owner is labelled as one of: **measured** (a device reading), **estimated** (a formula), **predicted** (a projection) or **self-reported** (a check-in).

## Nutrition

| Calculation | File | Method and constants | Evidence |
|---|---|---|---|
| Trend weight | `nutrition/trend.ts` | Exponentially weighted moving average, `TREND_ALPHA` 0.1, carried forward over days with no weigh-in. The weekly rate is a least-squares slope of the trend. | hall2011, thomas2013 |
| Starting maintenance | `nutrition/targets.ts` | Mifflin-St Jeor resting energy × an activity factor from desk/active job and planned exercise minutes. | mifflin1990, frankenfield2005 |
| Observed maintenance | `nutrition/adaptive.ts` | Average intake on complete log days minus the trend change × `KCAL_PER_KG` 7700 ÷ days, over the last 28 days. Needs ≥14 days, ≥10 complete log days and ≥6 weigh-ins, otherwise it returns reasons and no number. | hall2011, thomas2013 |
| Blended maintenance | `nutrition/targets.ts` | Weighted blend of observed and formula maintenance, with the observed weight capped at 0.85 by its confidence. | as above |
| Calorie target | `nutrition/targets.ts` | Deficit from a weekly rate of 0.5 % (gentle) or 0.75 % (moderate) of body weight, slowed to 0.25 % within 3 kg of goal. Capped at 1 % a week (`MAX_RATE_FRACTION`), `MAX_DEFICIT_KCAL` 750 and 25 % of maintenance. Never below `CALORIE_FLOOR` (1500 male, 1200 female) or a clinician's minimum. Rounded to 25 kcal. | obesityGuideline2013 |
| Weekly change limit | `nutrition/adaptive.ts` | A recalculated target moves at most `MAX_WEEKLY_TARGET_CHANGE` 150 kcal a week. | compensation2012 |
| Protein | `nutrition/targets.ts` | About 1.6 g/kg (range 1.4–2.0) of goal weight, or of weight at BMI 25 when no goal is set. | issnProtein2017, morton2018 |
| Fibre, sodium, saturated fat, added sugar, water | `nutrition/targets.ts` | Dietary Guidelines and AHA limits. | dga2025, dga2020, aha2021, ahaSugar2009, nasemWater2005 |
| Exercise add-back | `nutrition/targets.ts` | Policy-driven (none, half, planned); watch calorie estimates are never added in full. | compensation2012 |
| Plateau explanation | `nutrition/adaptive.ts` | Lists likely causes (logging gaps, water, too few days) before any target change. | thomas2013 |

## Training

| Calculation | File | Method and constants | Evidence |
|---|---|---|---|
| Levels | `training/levels.ts` | 10 levels over 52 weeks: weekly minutes, intensity mix, minimum weeks at a level, planned lighter weeks. | pag2018, acsmGuidelines11 |
| Weekly plan | `training/program.ts` | Places rides, strength and mobility on the owner's available days and minutes; rest days kept. | pag2018, who2020 |
| Readiness (today) | `training/readiness.ts` | From the morning check-in: sleep (<5 h −30, <6.5 h −15), poor sleep quality −10, energy (1 −25, 2 −12), soreness (≥7 −30, ≥5 −12), stress 5 −10, resting heart rate ≥7 bpm above the 30-day baseline −15. Score ≥75 green, ≥50 yellow, else red. Yellow trims time to 75 % and caps intensity at easy; red swaps to 10 min mobility. A safety symptom holds training entirely. Readiness never adds volume. | sleep2015, overtraining2013, acsmGuidelines11 |
| Body signals (Today) | `training/body-signals.ts` | HRV: 3-day geometric mean vs 30-day log mean − 1 SD. Resting heart rate: high at mean + max(5 bpm, 2 SD). Sleep: short under 6 h or 1.5 h under the 30-day median. Needs 14 days (HRV, RHR) or 7 nights (sleep). One flag → "go by how you feel"; two or more → suggest an easier session or rest. Informs the check-in; never changes the plan. | plews2013, javaloyes2019, buchheit2014, sleep2015 |
| Progression | `training/progression.ts` | Weekly: hold, advance, deload, step back or pause. Overtraining signals are average RPE ≥8, soreness ≥8, pain reports, ≥2 red days, sleep <6 h, rising effort at the same output, and resting heart rate elevated ≥3 days. Two signals → lighter week, three → step back a level. Under 50 % of planned minutes two weeks running → step back. Advancing needs the minimum weeks at the level, ≥80 % completion, comfortable RPE, and a volume increase within the allowed step. | acsmGuidelines11, acsmQuantity2011, overtraining2013 |
| Return from a break | `training/progression.ts` | A week or more off restarts one or two levels lower. | acsmGuidelines11 |
| Missed sessions | `training/reschedule.ts` | Moves a missed session only into free capacity; never stacks two hard days or doubles up. | lally2010 |
| Short on time | `training/time-budget.ts` | Shortens the same session to fit (rides ≥10 min, strength ≥10, mobility ≥5) or swaps in short intervals from level 7. | ekelund2019, milanovic2015, wewege2017, iversen2021, momma2022, who2020 |
| How a move felt | `training/move-feel.ts` | Adjusts reps by 2 or holds by 10 s per answer, at most +3 or −2 steps. | acsmResistance2009 |
| Equipment | `training/equipment.ts` | Dumbbells from level 3 (light ≤10 lb, heavy 12–40 lb); kettlebell deadlift from level 3, swing from level 5. | acsmResistance2009, jay2011, lake2012 |
| Class choice | `training/classes.ts` | Only classes from the verified Peloton catalog, filtered by discipline, length, class type and level gates. Hard formats are excluded in levels 1–4. | — (never invented) |
| Desk breaks | `training/desk-breaks.ts` | Three short breaks on work days. | dempsey2016, who2020, pag2018 |

## Analytics

| Calculation | File | Method | Evidence |
|---|---|---|---|
| Like-for-like ride comparisons | `analytics/progress.ts` | Compares only rides of the same discipline, class type and length. | — |
| Weekly consistency | `analytics/progress.ts` | Completed ÷ planned minutes per week. | lally2010 |
| Fitness verdict | `analytics/progress.ts` | Plain-language summary from output trend, consistency, endurance and effort; says "too early" when data is thin. | — |
| History fill | `analytics/data-quality.ts` (`historyStatus`) | Ask for the past year while the earliest Apple Health reading is under 30 days old and no send has reached back more than 7 days. Fill dates: today − 365 to today. | — (descriptive) |
| Data check | `analytics/data-quality.ts` | Per stream: days with data of the last 14 (today excluded), stale after 2–10 days depending on the stream, missing when nothing in 14 days. Source conflicts beyond 1 kg, 20 % of steps or sleep, 5 bpm, 25 % of active calories or 20 % of food calories. Sync late after 36 h. | — (descriptive, no score) |
| Milestones | `analytics/progress.ts` | Firsts and streaks from real workouts only. | — |

## Safety

| Rule | File | Evidence |
|---|---|---|
| Symptom screening and red flags (chest pain, fainting, severe breathlessness, irregular heartbeat) stop exercise and point to medical help | `safety/symptoms.ts`, `safety/guardrails.ts` | acsmGuidelines11 |
| Clinician limits (calorie floor, intensity cap, notes) override every engine | `safety/guardrails.ts` | — |
| Allergen filter: peanuts and tree nuts never recommended, no product called nut-free | `meals/allergens.ts` | — |

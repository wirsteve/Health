# Health algorithms

Every calculation the coach makes, where it lives and what it rests on. All of them are pure functions in `src/core`, each with unit tests in `tests/unit`. Evidence ids refer to `src/core/evidence.ts` and [EVIDENCE.md](EVIDENCE.md). A language model never computes any of these (AGENTS.md).

Each value shown to the owner is labelled as one of: **measured** (a device reading), **estimated** (a formula), **predicted** (a projection) or **self-reported** (a check-in).

## Nutrition

| Calculation | File | Method and constants | Evidence |
|---|---|---|---|
| Trend weight | `nutrition/trend.ts` | Exponentially weighted moving average, `TREND_ALPHA` 0.1, carried forward over days with no weigh-in. After more than `TREND_RESTART_GAP_DAYS` (21) days without a weigh-in the next one starts the trend afresh, and 7- and 30-day changes, noise and the weekly rate use only weigh-ins since that restart (D-067). The weekly rate is a least-squares slope of the trend. | hall2011, thomas2013 |
| Starting maintenance | `nutrition/targets.ts` | Mifflin-St Jeor resting energy × an activity factor from desk/active job and planned exercise minutes. | mifflin1990, frankenfield2005 |
| Observed maintenance | `nutrition/adaptive.ts` | Average intake on complete log days minus the weight slope (a least-squares line through the weigh-ins, kg a day) × `KCAL_PER_KG` 7700, over the last 28 days. A smoothed trend would lag a steady loss and bias the number low. Needs ≥14 days, ≥10 complete log days and ≥6 weigh-ins, otherwise it returns reasons and no number. | hall2011, thomas2013 |
| Blended maintenance | `nutrition/targets.ts` | Weighted blend of observed and formula maintenance, with the observed weight capped at 0.85 by its confidence. | as above |
| Calorie target | `nutrition/targets.ts` | Deficit from a weekly rate of 0.5 % (gentle) or 0.75 % (moderate) of body weight, slowed to 0.25 % within 3 kg of goal. Capped at 1 % a week (`MAX_RATE_FRACTION`), `MAX_DEFICIT_KCAL` 750 and 25 % of maintenance. Never below `CALORIE_FLOOR` (1500 male, 1200 female) or a clinician's minimum. Rounded to 25 kcal. | obesityGuideline2013 |
| Weekly change limit | `nutrition/adaptive.ts` | A recalculated target moves at most `MAX_WEEKLY_TARGET_CHANGE` 150 kcal from the target in effect a week earlier, however often it is recalculated; macros are rebuilt from the limited calories and the floor still applies. | compensation2012 |
| Protein | `nutrition/targets.ts` | About 1.6 g/kg (range 1.4–2.0) of goal weight, or of weight at BMI 25 when no goal is set. | issnProtein2017, morton2018 |
| Fibre, sodium, saturated fat, added sugar, water | `nutrition/targets.ts` | Dietary Guidelines and AHA limits. | dga2025, dga2020, aha2021, ahaSugar2009, nasemWater2005 |
| Exercise add-back | `nutrition/targets.ts` | Policy-driven (none, half, planned); watch calorie estimates are never added in full. | compensation2012 |
| Plateau explanation | `nutrition/adaptive.ts` | Lists likely causes (logging gaps, water, too few days) before any target change. | thomas2013 |

## Training

| Calculation | File | Method and constants | Evidence |
|---|---|---|---|
| Levels | `training/levels.ts` | 10 levels over 52 weeks: weekly minutes, intensity mix, minimum weeks at a level, planned lighter weeks. | pag2018, acsmGuidelines11 |
| Weekly plan | `training/program.ts` | Places rides, strength and mobility on the owner's available days and minutes; rest days kept. | pag2018, who2020 |
| Readiness (today) | `training/readiness.ts` | From the morning check-in: sleep (<5 h −30, <6.5 h −15), poor sleep quality −10, energy (1 −25, 2 −12), soreness (≥7 −30, ≥5 −12), stress 5 −10, resting heart rate ≥7 bpm above the 30-day baseline −15. Score ≥75 green, ≥50 yellow, else red. Yellow trims time to 75 % and caps intensity at easy; red swaps to 10 min mobility. A safety symptom holds training entirely. Readiness never adds volume. When intensity drops, the 1–10 range and talk test follow it. The result is stored with the check-in and read back by the daily plan; a session already eased isn't eased again. A red check-in on a rest day makes the day "Rest and recover". | sleep2015, overtraining2013, acsmGuidelines11 |
| Check-ins (evening, after a workout) | `coach/check-ins.ts` | Evening: workout done (or a different workout, which counts) / not done → "nothing to make up", the plan's short version offered 17:00–21:00 / rest day; count of finished list items; "describe dinner" if food is open; a sleep nudge (15 minutes earlier) when the 7-night average is under 6.5 h over ≥ 4 nights; tomorrow's main session. After a workout: the planned session it completed; under 75 % of planned minutes "still counts"; over 140 % "the planned length is plenty"; unplanned "counts toward your week"; similar-workout comparison; ask for effort; next session. Windows: morning until 12:00, evening until midnight, weekly on its day after its time or the next day. Notes only for workouts that ended in the last 12 hours. | lally2010, sleep2015 |
| Missed workouts (Today) | `training/obstacles.ts` | Asks about the latest planned non-rest session in the last 2 days with status planned and no workout recorded that local day, once. Replies: no time → offer a busy week (unless on); tired → the 7-night sleep average if < 6.5 h (≥ 4 nights); family → offer a reminder time if none; forgot → pick or change the reminder time; sick → rest; sore → gentle movement, sharp or joint pain: skip it and see a clinician if it hasn't settled in a few days; not feeling it → start the short version, stop after 5 minutes if you want. Never a catch-up session. | lally2010, ekelund2019, gollwitzer2006, sleep2015 |
| Busy week, workout reminder | `training/time-budget.ts`, `coach/check-ins.ts reminderDue` | Busy week: the rest of the current week rebuilt with weekday and weekend budgets equal to the busy-day minutes (minimums: ride 10, strength 10, mobility 5); ends the next Monday. Reminder: one push in [cue time, cue time + 2 h), capped at 23:59, only when today's plan is train or easier and the workout isn't done; one per day. | ekelund2019, gollwitzer2006 |
| Coaching memory (patterns) | `coach/patterns.ts` | Last 8 weeks. Usual time: ≥ 5 workouts of ≥ 5 min, ≥ 4 and ≥ 60 % in one window (before 10:00 before work, before 15:00 lunch, before 19:00 after work, later evening), typical time the median rounded to 15 min. Slipping weekday: ≥ 3 planned, done ≤ 1/3, other days ≥ 50 %, history ≥ 21 days. Days that work: ≥ 3 planned and ≥ 80 % done. Length: ≥ 5 done sessions planned ≥ 15 min, median done/planned < 0.75; suggested length the median done minutes rounded to 5 (≥ 10). Obstacle: ≥ 3 answers, top reason ≥ half. Effort: ≥ 4 ratings in 4 weeks averaging ≥ 7.5. Moves: rated too hard ≥ 2 times. Instructor: ≥ 4 Peloton classes, top ≥ 3 and ≥ 40 %. "Done" means marked done or any workout that day. Dismissed patterns stay hidden 90 days. Today's plan adds at most one pattern reason, only when training. | lally2010 |
| Guided workout | `training/guided.ts` | Order: warm-up, workout, cool-down; the workout runs as rounds when every move has the same sets and rests ≤ 60 s, otherwise all sets of a move in turn. Rest after each workout set (the block's rest), none after the last set or in warm-up and cool-down. Suggested feel from logged sets: easier version used or any set ≥ 3 reps short → too hard; every set ≥ 2 reps over → too easy; else about right; timed holds under 70 % of the target → too hard. The answer then follows the move-feel rules (D-046). | acsmResistance2009 |
| Weekly verdict (Sunday review) | `coach/weekly-verdict.ts` | Headline: done ≥ planned → full week; ≥ half → habit held; > 0 → it counts; 0 → starts fresh; extra unplanned workouts added. Streak: consecutive Monday–Sunday weeks (his time zone) with ≥ 1 workout, shown from 2. Focus (first that applies): nothing done → one short session; "no time" ≥ 2 → busy week; a slipping-weekday pattern; under half done → first two sessions; full week → same again; else keep the days that worked. | lally2010 |
| Daily plan (Today) | `coach/daily-plan.ts` | Fixed order: safety hold → paused; no planned session → done (if a workout was recorded today) or rest (walk to the step goal); check-in red → recover, yellow → easier (effort capped at easy, RPE 3–4); no check-in and (body signals low, or yesterday effort ≥ 8 or soreness ≥ 6) → the shortest version, easy; ≥ 5 days since the last workout → restart with the shortest version; otherwise the planned session. Pending clearance caps effort at easy. Never lengthens or hardens a session. What changed: plan decisions and workouts from yesterday, last night's sleep ≥ 1 h off the 7-night average, body signals outside usual. Food priority (first that applies): no targets; < 3 logged days of 7; protein < 80 % of target; fiber < 70 %; calories > 115 % ("nothing to make up for"). Habit: sleep average < 6.5 h (≥ 4 nights); average steps < 7,000; workday desk breaks; daylight. Step goal: 7-day average + 1,000, rounded to 500, 3,000–10,000, needs 4 days. No score. | acsmGuidelines11, overtraining2013, lally2010, sleep2015, paluch2022, dempsey2016, who2020 |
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
| Source reconciliation | `analytics/reconcile.ts` | One value per day and kind for every screen and rule. Daily totals (steps, energy, exercise, food): the most complete source; a re-send from the same source never lowers a total, except for days before today in a send known to carry whole days (an export file, or a Health Auto Export range other than "Since Last Sync"), which replace them. Sleep: a de-duplicated source (Health Auto Export, export file) before a summed one. Readings (resting HR, HRV, vitals, body composition): never the largest; trusted source first (apple_health, manual, ingest, Peloton), then the newest write. Not recorded, rather than zero: steps < 100, active or food calories 0, resting energy < 300, sleep < 0.5 h. Weight: typed by hand first, then the day's earliest weigh-in. Nights are dated by the wake-up day. | — (data handling) |
| History fill | `analytics/data-quality.ts` (`historyStatus`) | Ask for the past year while the earliest Apple Health reading is under 30 days old and no send has reached back more than 7 days. Fill dates: today − 365 to today. | — (descriptive) |
| Data check | `analytics/data-quality.ts` | Per stream: days with data of the last 14 (today excluded), stale after 2–10 days depending on the stream, missing when nothing in 14 days. Source conflicts beyond 1 kg, 20 % of steps or sleep, 5 bpm, 25 % of active calories or 20 % of food calories. Sync late after 36 h. | — (descriptive, no score) |
| Milestones | `analytics/progress.ts` | Firsts and streaks from real workouts only. | — |

## Safety

| Rule | File | Evidence |
|---|---|---|
| Symptom screening and red flags (chest pain, fainting, severe breathlessness, irregular heartbeat) stop exercise and point to medical help | `safety/symptoms.ts`, `safety/guardrails.ts` | acsmGuidelines11 |
| Clinician limits (calorie floor, intensity cap, notes) override every engine | `safety/guardrails.ts` | — |
| Allergen filter: peanuts and tree nuts never recommended, no product called nut-free | `meals/allergens.ts` | — |

## Data each rule needs

A rule that lacks its minimum says so and gives no number. All rules read reconciled data (above).

| Rule | Needs | Stale after |
|---|---|---|
| Daily plan: step goal | 4 days of steps in the last 7 | no goal shown, the rest day says "10–20 minute walk" |
| Daily plan: food priority from yesterday | 2 logged items yesterday and targets | asks for a log instead of judging |
| Daily plan: sleep change | 4 nights in the last 7 plus last night | not mentioned |
| Body signals: HRV, resting heart rate | 14 days in the last 30 | today's reading missing → that signal is skipped |
| Body signals: sleep | 7 nights in the last 30 | last night missing → skipped |
| Readiness: resting heart rate term | 7 days of baseline in the last 30, plus today's reading | today's reading missing → term skipped |
| Observed maintenance (calorie target) | 14 days, 10 complete log days, 6 weigh-ins in 28 days | weigh-ins older than 7 days pause recalibration |
| Weight trend | 2 weigh-ins; a direction needs ≥ 6 over 14+ days | — |
| Like-for-like ride trend | 4 rides of the same discipline, type and length | — |
| Progression | a full week of the plan | a week or more off → return-from-break rule |
| Data check streams | see `STREAMS` in `analytics/data-quality.ts` | 2–10 days by stream |


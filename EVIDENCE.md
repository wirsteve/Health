# Evidence

Each coaching rule points to the guideline or study it rests on. The citations live in code in `src/core/evidence.ts`. Rules cite them by id, and the app shows the sources alongside targets and decisions. This file explains how each source is applied. When a source is superseded, update `evidence.ts`, this file and [DECISIONS.md](DECISIONS.md) together.

The app uses these sources to set conservative defaults for a healthy beginner. It does not diagnose, prescribe or replace a clinician. Limits from your clinician (Settings → Health and safety → Clinician limits) override every calculated value.

## Safety and screening

| Rule | Where | Source |
|---|---|---|
| **Onboarding screening.** Asks about current activity, known heart, metabolic or kidney disease, and symptoms. Recommends medical clearance before going past light-to-moderate exercise when the ACSM algorithm says so. Until clearance is confirmed, plans stay light. The phone app no longer asks these questions (the owner's choice, D-037); it asks only about sore joints, and the server app keeps the full screening. | `core/safety/screening.ts` | ACSM preparticipation screening (Riebe et al., 2015) |
| **Red-flag symptoms.** The following stop exercise advice immediately and direct to emergency care (911): chest pain or pressure, pain spreading to arm, jaw, neck or back, fainting, stroke signs, severe breathlessness. | `core/safety/symptoms.ts` | AHA warning signs of heart attack and stroke |
| **Urgent symptoms.** These pause training until you confirm you've been checked: palpitations, dizziness, unusual breathlessness, calf swelling, dark urine with severe muscle pain. | same | AHA warning signs; ACSM Guidelines 11th ed. |
| **Caution symptoms.** Sharp or joint pain and illness switch to rest or mobility. | same | ACSM Guidelines 11th ed. |
| **Heart-rate medications** (for example beta blockers). Heart-rate zones are not used; effort is guided by RPE and the talk test instead. | `screening.ts`, `readiness.ts` | ACSM Guidelines 11th ed.; Foster 2008 (talk test) |
| **Output guardrails.** Blocked in any AI-written text: diagnosis, medication changes, very-low-calorie diets, fasting or detox plans, supplement claims, exercise as compensation for eating, and maximal or HIIT efforts before phase 4. | `core/safety/guardrails.ts` | AHA/ACC/TOS 2013 (no very-low-calorie diets without supervision); ACSM 2011 (gradual intensity) |

## Training

| Rule | Where | Source |
|---|---|---|
| **Long-term target.** 150–300 min per week of moderate aerobic activity plus muscle strengthening at least 2 days per week. Early weeks count any activity as progress. | `levels.ts`, `core/analytics/progress.ts` | Physical Activity Guidelines for Americans, 2nd ed. (2018); CDC adult recommendations |
| **Start light to moderate.** Progress duration and frequency before intensity. Early levels exclude HIIT, Tabata, Power Zone Max and FTP tests, and cap class difficulty. | `levels.ts`, `classes.ts` | ACSM Position Stand (Garber 2011); ACSM Guidelines 11th ed. |
| **Beginner strength.** 1–3 sets of 8–12 reps, 2–3 days per week, bodyweight first, progressed by reps and then by harder variations. | `routines.ts`, `exercises.ts` | ACSM resistance-training progression (2009) |
| **Warm-up and cool-down every session.** Mobility and stretching follow the same weekly rhythm. | `routines.ts` | ACSM Guidelines 11th ed.; Garber 2011 |
| **Intensity by RPE and talk test.** "Can talk in full sentences" for easy work, "short phrases" for moderate. No early maximal testing. | `glossary.ts`, `readiness.ts` | Foster 2008; CDC |
| **Readiness adjusts today, never adds.** Poor sleep, high soreness, stress or low energy shorten or soften the session or swap it for mobility. Readiness drops below 6.5 h of sleep and drops sharply below 5 h. | `readiness.ts` | AASM/SRS sleep consensus (Watson 2015); Meeusen 2013 |
| **Your body today.** Heart rate variability (a 3-day average, on a log scale) is low when it falls below your 30-day mean minus one standard deviation. Resting heart rate is high at your average plus 5 bpm or two standard deviations, whichever is more. Sleep is short under 6 h or 1.5 h under your usual. Nothing is judged until there are 14 days of readings. Two or more signs suggest an easier day; the card informs the morning check-in and never changes the plan itself. | `training/body-signals.ts` | Plews 2013; Javaloyes 2019; Buchheit 2014; AASM/SRS sleep consensus (Watson 2015) |
| **Overtraining watch.** High average RPE, high soreness, pain reports, low-readiness days, short sleep, rising effort at the same output, and raised resting heart rate each count as a signal. Two signals give a lighter week; three step back a level. | `progression.ts` | ECSS/ACSM consensus on overtraining (Meeusen 2013) |
| **Progress by readiness, not the calendar.** Advancing needs a minimum number of weeks at the level, high completion and comfortable effort. Weekly volume rises by no more than 25% or 20 minutes, whichever is larger. Planned deload weeks come from level 7. | `progression.ts` | ACSM Guidelines 11th ed.; Garber 2011 |
| **Missed workouts.** No doubling up and no punishment sessions. Low completion two weeks running makes the plan easier; returning after a break restarts at a lower level. | `progression.ts`, `reschedule.ts` | ACSM Guidelines 11th ed. (adherence and gradual return) |
| **Daily plan.** One plan for today with its reasons. A safety hold, then the morning check-in, decide; watch signals or a hard yesterday can only suggest the short, easy version before the check-in. After five or more days off, the restart is the short version with nothing to make up. Food advice never says to eat less after a big day. | `coach/daily-plan.ts` | ACSM Guidelines 11th ed.; overtraining consensus (Meeusen 2013); habit formation (Lally 2010) |
| **Personal step goal.** Your own 7-day average plus 1,000 steps, between 3,000 and 10,000, rather than a fixed 10,000. | `coach/daily-plan.ts` | Paluch et al. 2022, Lancet Public Health 7(3):e219–e228, [doi:10.1016/S2468-2667(21)00302-9](https://doi.org/10.1016/S2468-2667(21)00302-9) (via PubMed, PMID 35247352): mortality risk falls progressively with more daily steps, levelling off around 6,000–8,000 a day for adults over 60 and 8,000–10,000 for younger adults |
| **Desk breaks.** On weekdays, three suggested 2–3 minute breaks of light walking or simple bodyweight moves from the exercise library (sit-to-stands, calf raises, wall push-ups, chest stretch). Moves that are wrong for a joint you flagged are left out; after a pain check-in only walking is offered, and none after a red or hold check-in. They don't count toward workout minutes. | `training/desk-breaks.ts` | Dempsey 2016; WHO 2020 sedentary behaviour guideline (Bull 2020); PAG 2018 |
| **Kettlebell.** The user gives its weight. The hinge drill becomes a kettlebell deadlift from level 3 (a dumbbell deadlift wins when a heavy pair can be used); two-hand swings finish upper-body days from level 5, 2 × 10 then 3 × 10. Not used with low back pain; swings not with shoulder pain. Clear space around kids and pets. | `training/equipment.ts`, `training/exercises.ts` | Jay 2011 (RCT, PMID 21107513); Lake & Lauder 2012 (RCT, PMID 22580981); ACSM resistance training position stand 2009 |
| **Dumbbells.** The user ticks which pairs they own. The lightest pair at or under 10 lb is "light"; the lightest pair from 12 to 40 lb is "heavy". Dumbbell moves replace bodyweight ones from level 3 (nominal week 5), after four weeks of learning the movement without weight; deadlifts from level 4, carries from level 5. The heavy pair is only for squats, hinges, rows, bridges and carries, never overhead; raises use the light pair. A move flagged for a joint the user reported is never swapped in. Instructor calls (light, medium, heavy) are translated into the user's own pairs. | `training/equipment.ts` | ACSM resistance training progression 2009; ACSM Guidelines 11th ed. |
| **Classes beyond the bike.** Opt-in swaps for easy and recovery rides (an outdoor walk or a low-impact cardio class of the same length), a 5-minute arms class with the light pair after rides from level 2, beginner yoga on every other stretching day, and optional walks, meditation or restorative yoga on rest days. Swaps keep the same minutes and effort; add-ons don't count toward targets; none are offered on a safety hold or after a red check-in. Cardio is left out for knee, ankle or balance problems, arms for shoulder pain and yoga for wrist pain. | `training/variety.ts`, `training/program.ts` | Rhodes 2009 (enjoyment predicts sticking with activity); ACSM quantity and quality 2011 |
| **Time budget.** Setup asks for the longest workout that fits on weekdays and on weekends. Rides are trimmed to it in 5-minute class lengths (never under 10); strength is trimmed but never under 10 minutes, stretching never under 5. From level 7, outside deload weeks and with no intensity cap, one easy ride a week that lost at least 15 minutes becomes a short interval class (Intervals or HIIT & Hills, "comfortably hard", never all-out), never the day before or after another hard ride. Phone app only for now. | `training/time-budget.ts` | Ekelund 2019 (some beats none); Milanović 2015 (intervals and aerobic fitness); Wewege 2017 (intervals vs steady cardio for body fat, about 40% less time); Iversen 2021 and Momma 2022 (short strength sessions); WHO 2020 (a vigorous minute counts as two moderate) |
| **Why this plan works.** Eight plain-language principles on the You tab, each listing its sources: some beats none, two short strength sessions, easy most of the time, harder not longer when short on time, mood and body image, built for parents, training together, picking what you enjoy. | `training/principles.ts` | Ekelund 2019; PAG 2018; Momma 2022; Iversen 2021; ACSM 2011; Milanović 2015; Wewege 2017; WHO 2020; Noetel 2024 (exercise for depression); Campbell & Hausenblas 2009 (body image); Jackson 2015 (partners); Rhodes 2009 (enjoyment); Bellows-Riecken & Rhodes 2008 (parenthood) |
| **The trainer listens.** After each strength move the user answers too easy, about right or too hard. Two easy answers in a row add 2 reps or 10 seconds next time; a hard answer takes that off. Three steps up swaps to the harder version, two down to the easier one. Reps stay 4–15 and holds 10–60 seconds. Never a harder version flagged for a sore joint, needing other gear, or one the plan adds on its own schedule (swings, carries). Sets, rest and the weekly plan don't change. | `training/move-feel.ts` | ACSM resistance training position stand 2009 (progress by repetitions once the current load is comfortable on consecutive sessions; keep reps in reserve) |
| **The trainer's own workout.** Strength and stretching sessions are written as moves with sets × reps or seconds, rest between sets and an easier version. A busy-day routine runs as rounds. On a day the check-in softened, the intro says to go light and stop every set with plenty left; the check-in rules decide what else changes. Video links are searches, not chosen videos. | `training/trainer.ts` | ACSM resistance training position stand 2009; PAG 2018 |
| **Moving with the kids.** Family walks, playground time, bike rides and similar can be logged on Today as extras. They count as activity but never change the plan's progression. Strength and stretching sessions say they work at home with kids around. | `training/family.ts` | Bellows-Riecken & Rhodes 2008 (parents are less active; review, PMID 17919713); PAG 2018 (any amount of activity counts) |
| **If-then plan.** Setup asks when you'll ride (before work, at lunch, after work, after the kids are in bed) and shows it as a "When X, I will Y" plan on Today and in calendar events. | `training/adherence.ts` | Gollwitzer & Sheeran 2006 |
| **After a missed day.** One missed planned day: "don't miss twice, the short version counts". Two or more: restart with today's session or its short version. Never extra minutes or catch-up. | `adherence.ts`, pocket `missedInARow` | Lally 2010 (a single miss doesn't undo a habit) |
| **Exercise for health, food for the deficit.** Training targets are not raised to "burn off" food. | coach answers, `guardrails.ts` | ACSM Position Stand on weight loss (Donnelly 2009) |

## Nutrition

| Rule | Where | Source |
|---|---|---|
| **Resting energy** from Mifflin-St Jeor, treated as an estimate (about ±10% for most people). | `nutrition/targets.ts` | Mifflin 1990; Frankenfield 2005 |
| **Moderate deficit.** Aims for 0.5–0.75% of body weight per week, with the deficit capped at 750 kcal per day and 25% of maintenance. Absolute limits: never faster than 1% of body weight per week, and never below 1,500 kcal per day for men (1,200 for women). Loss slows near the goal and switches to maintenance there. | `targets.ts` | AHA/ACC/TOS obesity guideline (Jensen 2013) |
| **Recalibrate from the real trend.** Expenditure is back-calculated from intake and trend-weight change over up to 28 days, using about 7,700 kcal/kg for short windows only. Long-range projections are not shown as promises. | `nutrition/adaptive.ts` | Hall 2011; Thomas 2013 |
| **Trend weight, not daily weight.** Exponential smoothing over about 10 days. Daily swings are explained as water, salt and food volume. | `nutrition/trend.ts`, Progress tab | Turicchi 2020 |
| **No full exercise add-back.** Workout calories are off by default and capped when enabled. Device calorie numbers are treated as rough. | `targets.ts`, `daily.ts` | Shcherbina 2017; Thomas 2012 |
| **Protein** about 1.6 g per kg of goal weight per day (range 1.4–2.0). No need for very high intakes. | `targets.ts` | ISSN position stand (Jäger 2017); Morton 2018; consistent with DGA 2025–2030 (1.2–1.6 g/kg) |
| **Food pattern.** Vegetables, fruit, whole grains, lean and plant proteins, liquid plant oils; fewer highly processed foods. Used in meal planning and "healthier classics". | `core/meals/*` | Dietary Guidelines for Americans 2025–2030; AHA 2021 dietary guidance |
| **Limits.** Saturated fat under 10% of calories. Sodium under 2,300 mg (1,500 mg in heart-focused mode or as set by a clinician). Fiber about 14 g per 1,000 kcal. | `targets.ts` | DGA 2025–2030 and 2020–2025; AHA sodium recommendation |
| **Added sugar** capped at 36 g per day for men and 25 g for women, or 10% of calories if that is lower. | `targets.ts` | AHA added-sugar statement (Johnson 2009); DGA 2025–2030 (stricter than the previous 10%) |
| **Water** about 3.7 L total per day for men, about 80% of it from drinks. Thirst and urine color are the practical guides. | `targets.ts` | NASEM DRIs for water (2005) |
| **No crash diets, detoxes, fasting protocols or supplements.** The coach declines and explains. | `guardrails.ts`, coach intents | AHA/ACC/TOS 2013 |

## Eating habits (pocket page)

| Rule | Where | Source |
|---|---|---|
| **One habit at a time, kept when done most days.** A habit is kept once it was done on 10 of the last 14 days, and only then is the next one added. Missing a day doesn't reset anything. | `core/nutrition/habits.ts` (`habitProgress`) | Lally 2010; Gardner 2012 |
| **Water with meals.** A glass of water before meals helps you feel full. | `habits.ts` | Dennis 2010; NASEM water DRIs (2005) |
| **Swap one sugary drink.** | `habits.ts` | Malik 2013; AHA added-sugar statement (Johnson 2009) |
| **Protein at breakfast.** | `habits.ts` | Leidy 2015; ISSN (Jäger 2017) |
| **Half the plate vegetables, fruit or vegetables daily.** Lower energy density, more volume. | `habits.ts` | Ello-Martin, Ledikwe & Rolls 2005; DGA |
| **Eat more slowly.** | `habits.ts` | Ohkuma 2015 |
| **Plan snacks, close the kitchen after dinner.** Make the easy choice the default. | `habits.ts` | Gardner 2012 |
| **Whole grains, cook one more meal at home.** | `habits.ts` | DGA; AHA 2021 dietary guidance |
| No calorie counting, no banned foods, nothing for the children to track. Every idea leaves out peanuts and tree nuts, and tests check this against the guardrail list. | `habits.ts`, `tests/unit/habits.test.ts` | Household rule; AGENTS.md |

## Food allergy (household: peanuts and tree nuts)

| Rule | Where | Source |
|---|---|---|
| Recipes, plans, suggestions and AI output exclude peanuts and every tree nut. This includes ingredients that are easy to miss: almond flour, pesto, marzipan, praline, nut oils and nut milks. | `core/meals/allergens.ts`, `guardrails.ts` | FDA food allergen labeling (FALCPA, FASTER Act) |
| A product is never declared nut-free. "May contain" statements are voluntary, so every packaged food gets a reminder to read the label, every time. Restaurant meals get a cross-contact reminder. | `allergens.ts`, food logging | FDA allergen guidance |

## Keeping this current

- The 2020–2025 Dietary Guidelines were superseded by the **2025–2030 edition (January 2026)**. The app's sodium, saturated-fat and fiber numbers are unchanged. The added-sugar default was tightened to the AHA caps in line with the new edition's stricter direction (see DECISIONS.md, D-019). Its exact wording should be re-checked against the full text at dietaryguidelines.gov.
- ACSM's Guidelines are in their 11th edition (2021). Update `acsmGuidelines11` when a 12th edition is published.
- Each review: open `src/core/evidence.ts`, check every URL and edition, note changes in CHANGELOG.md and DECISIONS.md, and run the unit tests (they pin the numeric rules).

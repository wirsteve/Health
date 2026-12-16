# Product vision

## One sentence

A personal trainer, nutrition coach and health analyst that lives on one person's phone, knows his real data, tells him each morning exactly what to do and why, and helps him keep doing it for decades.

## Who it's for

One owner: a busy adult who is new to structured exercise. He has a desk job, a family and little spare time, and he owns a Peloton Bike+, an Apple Watch and a smart scale. His specifics (body, goals, medical history, household, schedule) live in the app's encrypted profile, not in this repository. A second household member can use the same app with their own profile later.

## What great looks like

- **He opens it every morning** because it saves him thinking. Today's session, how hard, how long, what to eat and one thing to focus on, all in about five seconds.
- **He trusts every number.** Each figure says whether it was measured, calculated, predicted or self-reported, and how sure we are. A wrong number costs more than a missing one.
- **He never types what his phone already knows.** Weight, sleep, heart data, workouts and food logged elsewhere arrive through Apple Health on their own.
- **Missing a day is normal.** The plan bends around real life: no backlog, no guilt, a shorter option for busy days, and a clear way back after a break.
- **Progress is visible beyond the scale.** Fitness, strength, resting heart rate, consistency and labs, shown as trends against his own baseline.
- **It feels premium.** It's calm, fast and legible, and it feels made for him rather than generic.

## Principles

1. **Rules decide, models phrase.** Safety, targets, plan changes and class choices come from deterministic code in `src/core` with cited evidence. A language model may only explain what the app computed.
2. **Conservative by default.** Start below what he could do, progress on demonstrated readiness, change calorie targets slowly and only on enough clean data.
3. **Explain everything.** Every recommendation has an accessible "why". Every automated change is logged in plain language.
4. **Least effort.** Collect automatically, pre-fill, give sensible defaults, and offer one-tap actions.
5. **Private by design.** His data lives on his server, encrypted where sensitive, and goes nowhere new without his say-so.
6. **Honest analytics.** Personal baselines over population norms, enough observations before any claim, and correlation never presented as cause.
7. **Real classes only.** Peloton classes must come from Peloton's catalog, with real links.

## What it is not

- Not a medical device. No diagnosis, prescribing or medication advice.
- Not gamified. No streak shaming, meaningless badges or motivational-quote filler.
- Not a social network.

## Benchmarks we learn from

| Product | What to learn from it |
|---|---|
| WHOOP and Oura | Readiness and recovery from personal baselines, and explaining them |
| MacroFactor | Adaptive expenditure from trend weight and intake, with conservative target changes |
| Fitbod | Strength progression from what he actually lifted and how it felt |
| Future | A coach that checks in and adapts |
| Gentler Streak | Recommendations that respect recovery and avoid all-or-nothing |
| Athlytic and Bevel | Making Apple Health data useful at a glance |
| Garmin and TrainingPeaks | Training load and periodization |
| Noom | Habit and behaviour change without shame |
| Apple Fitness and Withings | Simplicity, visual clarity and long-term trends |
| Peloton | Class discovery and motivation |

The ideas are adapted, not copied. Designs and code are original or appropriately licensed (see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).

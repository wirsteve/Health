# Backlog

Prioritized work. Each session starts at **Now**. Keep items small enough to ship on their own. When something is blocked, say on what and move on.

## Now (resume here)

1. **Read every useful Apple Health metric.** Add lean body mass, waist, walking heart rate, heart rate recovery, blood pressure, respiratory rate, wrist temperature, blood oxygen, resting energy, exercise minutes, stand hours, walking distance, sleep stages, sodium, saturated fat, sugar and water. Do it for both Health Auto Export and export.xml, and show them on Progress where useful. See DATA_SOURCES.md "Not read yet".
2. **Readiness from personal baselines.** Compare today's HRV, resting heart rate and sleep with the owner's rolling 30-day baseline, and show it on Today as an estimate, with its inputs and why. It nudges the check-in, never overrides it, and needs enough days of data before it says anything.
3. **Data quality view.** For each source: last received, days missing in the last 14, stale sources, and conflicts (for example, two scales disagreeing). Put it in Settings → Connections, with a one-line warning on Today when something important is stale.
4. **Lab results from Apple Health clinical records.** Read the FHIR `clinical-records/` folder from `export.zip` on the phone, opt in, and store it privately and encrypted. Show a long-term view with units, reference ranges, dates and sources. Keep it out of training and nutrition decisions.

## Next

- Weekly review 2.0: what went well, what changed and why, one focus for next week, from real data.
- Monthly review: trend weight, consistency, ride output like-for-like, and labs if present.
- Today redesign: one hero card answering "what do I do today?", with the reason and readiness on one screen. Screenshot-checked.
- Program: 5–60 minute options for every session, all from verified classes.
- Nutrition: suggested meals from family recipes that fit the remaining macros; less manual logging.
- Morning briefing push notification with today's plan.

## Later

- Strength set logging with load progression.
- Peloton strength and yoga classes as alternatives to built-in routines.
- Off-site backup step.
- Advanced analytics: ranges, seasonality and the effect of sleep on workouts (correlation, labelled as such).

## Blocked or waiting on the owner

- **Workouts from Apple Health.** The owner needs to add a second Health Auto Export automation with data type Workouts (steps in Settings → Apple Health).
- **Peloton connection.** Confirm a real account syncs workouts and class links; record the result in INTEGRATIONS.md.
- **One-time history import.** The owner runs Settings → Bring in your history with Apple's `export.zip`.

## Done recently

- Time zone follows the phone; dates on the client use the profile's zone (D-052).
- Apple Health history read on the phone, only numbers sent (works on Vercel).
- Apple Health workouts, VO2 max and body fat (D-051).
- "From Apple Health" section on Progress.

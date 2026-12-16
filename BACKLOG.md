# Backlog

Prioritized work. Each session starts at **Now**. Keep items small enough to ship on their own. When something is blocked, say on what and move on.

## Now (resume here)

Phase: intelligent personal coaching. Data integrity first (done: D-058), then the engine, then Today.

1. **Unified daily coaching engine** (`core/coach/daily-plan.ts`): one deterministic daily plan from sleep, HRV and resting HR against baselines, recent load and effort, adherence, weight trend, food logging, movement, equipment, time and safety limits. Output: what to do, how hard and how long, why, what changed since yesterday, a shorter option, a recovery option, one nutrition priority, one lifestyle step, and what's missing or uncertain. No invented score.
2. **Today redesign** around that plan: understood in five seconds, a checklist, one-tap logging, workouts recognised from Apple Health, supporting numbers behind disclosure.

## Next

- Coaching memory: structured, editable patterns (preferred times, instructors, missed-session patterns, obstacles, food favourites, move difficulty, habits that stuck, past recommendations and outcomes). Observation vs correlation vs evidence labelled.
- Proactive coaching: morning, post-workout, evening, weekly and monthly reviews; reliable scheduling on Vercel's free cron (one daily job) plus on-open generation; quiet hours, de-duplication, settings.
- Peloton: verify the live connection; 5–60 minute alternatives from verified classes; learned instructor and class preferences; vacations and inactivity; strength progression.
- Nutrition: meals that fit the remaining targets from pantry and family recipes, repeat logging, patterns from complete records only.
- Privacy and reliability audit: auth, connector scopes, encryption, logs, dependencies, backups, no-AI mode.
- Feed body signals into the morning briefing and the weekly review.

## Later

- Strength set logging with load progression.
- Peloton strength and yoga classes as alternatives to built-in routines.
- Off-site backup step.
- Medications from clinical records: list them, tracked only (no advice), opt-in like labs.
- Advanced analytics: ranges, seasonality and the effect of sleep on workouts (correlation, labelled as such).

## Blocked or waiting on the owner

- **Workouts from Apple Health.** The owner needs to add a second Health Auto Export automation with data type Workouts (steps in Settings → Apple Health).
- **Peloton connection.** Confirm a real account syncs workouts and class links; record the result in INTEGRATIONS.md.
- **Past year of history.** The owner taps Manual Upload in Health Auto Export with the dates Settings shows (D-057). Lab results still need Apple's export.zip, if he wants them.

## Done recently

- Data integrity: one reconciliation for every number, totals that can't shrink, not-recorded vs zero, wake-date sleep, Since Last Sync warning, data needs per rule (D-058).
- Past year through Health Auto Export's Manual Upload, prompted until it arrives; bulk storage (D-057).
- Lab results from Health Records: opt-in import, encrypted storage, Progress → Lab results (D-056).
- Settings → Data check and a Today nudge when Apple Health goes quiet (D-055).
- "Your body today" on Today: HRV, resting heart rate and sleep against a personal 30-day baseline (D-054).
- Every useful Apple Health metric read and shown on Progress (D-053).
- Time zone follows the phone; dates on the client use the profile's zone (D-052).
- Apple Health history read on the phone, only numbers sent (works on Vercel).
- Apple Health workouts, VO2 max and body fat (D-051).
- "From Apple Health" section on Progress.

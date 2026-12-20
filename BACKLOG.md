# Backlog

Prioritized work. Each session starts at **Now**. Keep items small enough to ship on their own. When something is blocked, say on what and move on.

## Now (resume here)

0. **Fresh start and Peloton library (D-067), shipped.** Check on real data: that the owner pressed Start fresh, that the library's last full refresh date advances daily (connector `get_today` → `pelotonLibrary`), that swaps show real class links, and that the daily cron still finishes inside 60 s.

Phase: intelligent personal coaching. Data integrity (D-058), the daily plan (D-059), the audit (D-060, D-061) and the personal-trainer set (D-062 to D-066) are done: the coach checks in on its own, asks what got in the way after a miss, learns patterns from his records, guides a workout set by set and reads the week on Sunday.

1. **Watch the trainer features on real data.** Workouts from Apple Health were still missing at the last check (see Blocked). Once rides arrive, check the after-workout note, the missed-workout card and "What I've noticed" on his real history, and tune thresholds if a pattern reads wrong.
2. **Proactive coaching**: a monthly review (trend weight, minutes per week, streak, the patterns that changed).
3. **Coaching memory, next**: food favourites and habits that stuck, outcomes of past suggestions, preferring a favourite instructor in class picks.
4. **Guided workout, next**: a guided version of the Peloton ride days (warm-up, the class link, cool-down, rating), and a spoken cue option.
5. Daily plan follow-ups: one-tap meal logging from the checklist (repeat yesterday's breakfast), weight trend in "what changed" once there are enough weigh-ins, and an e2e check of the rest and done modes.

## Next

- Peloton: verify the live connection; 5–60 minute alternatives from verified classes; learned instructor and class preferences; vacations and inactivity; strength progression.
- Nutrition: meals that fit the remaining targets from pantry and family recipes, repeat logging, patterns from complete records only.
- Audit follow-ups: backups and restore drill; a no-AI-mode check of every screen; make test fixtures obviously generic (some sample weights and equipment look like real values).
- Feed body signals into the morning briefing and the weekly review.

## Later

- Dumbbell load progression, if lighter-than-30 lb dumbbells are added to the equipment (reps, time and harder versions cover progression for now; D-065).
- Peloton strength and yoga classes as alternatives to built-in routines.
- Off-site backup step.
- Medications from clinical records: list them, tracked only (no advice), opt-in like labs.
- Advanced analytics: ranges, seasonality and the effect of sleep on workouts (correlation, labelled as such).

## Blocked or waiting on the owner

- **Workouts from Apple Health.** The owner needs to add a second Health Auto Export automation with data type Workouts (steps in Settings → Apple Health).
- **Peloton connection.** Confirm a real account syncs workouts and class links; record the result in INTEGRATIONS.md.
- **Past year of history.** The owner taps Manual Upload in Health Auto Export with the dates Settings shows (D-057). Lab results still need Apple's export.zip, if he wants them.

## Done recently

- Start fresh, rides at lengths Peloton films, one session a day in levels 1–2, real classes for swaps and extras, a batched self-resuming class library, and a weight trend that restarts after a long gap (D-067).

- Sunday review: the coach's read of the week, streak and one focus (D-066).
- Guided workout: one set at a time, rest timer, logged reps feeding the next session (D-065).
- Coaching memory: what the coach has noticed, with counts, on Training and in the daily plan (D-064).
- Getting back on track: what got in the way, busy week, workout reminder (D-063).
- The coach checks in on its own after workouts, in the evening and on Sundays (D-062).
- Daily plan: one deterministic plan on Today with reasons, options, changes, checklist, food and habit priorities and what's missing; the morning push says the same (D-059).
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

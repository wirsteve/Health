# Roadmap

This file has two parts: the **training roadmap** the app follows, and the **project roadmap** for the software itself.

## Training roadmap (52 weeks, gated by readiness)

The calendar below is a guide, not a schedule. You move to the next level only after the minimum time at your current one, with most planned minutes completed and effort feeling comfortable. A hard week, an illness or a busy month holds you in place, gives you a lighter week or steps you back a level. That is the plan working, not a setback. Details: [EVIDENCE.md](EVIDENCE.md#training) and `src/core/training/levels.ts`.

| Level | Phase | Nominal timing | Rides per week | Strength | Mobility | Max class difficulty | Min. weeks at level |
|---|---|---|---|---|---|---|---|
| 1 | Habit formation and movement fundamentals | Weeks 1–2 | 3 easy (10, 20, 10 min), 40 min total | 2 × 10 min | 2 × 5 min | 6.5 | 2 |
| 2 | Habit formation and movement fundamentals | Weeks 3–4 | 3 easy, 50 min | 2 × 12 min | 2 × 8 min | 6.5 | 2 |
| 3 | Cardiovascular foundation | Weeks 5–6 | 4 rides, 70 min (one steady) | 2 × 12 min | 2 × 8 min | 7.0 | 2 |
| 4 | Cardiovascular foundation | Weeks 7–8 | 4 rides, 80 min (first 30-minute ride) | 2 × 15 min | 2 × 10 min | 7.2 | 2 |
| 5 | Introduction to structured training | Weeks 9–10 | 4 rides, 100 min (gentle intervals) | 2 × 20 min | 2 × 10 min | 7.5 | 2 |
| 6 | Introduction to structured training | Weeks 11–12 | 4 rides, 110 min | 2 × 20 min | 2 × 10 min | 7.8 | 2 |
| 7 | Progressive fitness development | Months 4–5 | 4 rides, 125 min (45-minute endurance ride) | 2 × 25 min | 2 × 10 min | 8.2 | 3, lighter week every 4th |
| 8 | Progressive fitness development | Months 5–6 | 4 rides, 125 min | 3 × 25 min | 2 × 10 min | 8.5 | 3, lighter week every 4th |
| 9 | Long-term conditioning and weight management | Months 7–9 | 5 rides, 155 min | 3 × 25 min | 2 × 15 min | 8.8 | 4, lighter week every 4th |
| 10 | Long-term conditioning and weight management | Months 10–12 | 5 rides, 185 min | 3 × 30 min | 2 × 15 min | 9.0 | 4, lighter week every 4th |

Throughout the year:

- **Every session.** Starts with a warm-up and ends with a cool-down. Strength is bodyweight-based (chair, wall, floor), progressing by reps and then by harder variations.
- **What you'll learn.** One new idea at a time, timed to when it becomes useful: resistance, cadence, RPE and the talk test in level 1; trend weight at level 4; power zones and FTP not before level 5.
- **No maximal efforts early.** No maximal tests or HIIT in the first months. Hard class formats unlock gradually (levels 1–4 exclude intervals, climbs, power zone and HIIT classes).
- **Class lengths Peloton films.** Rides are planned at 5, 10, 20, 30, 45 or 60 minutes, rounded down, because 15-minute rides are rare in Peloton's library (D-067).
- **One thing a day early on.** In levels 1–2 a day never holds two planned sessions; stretching goes on a free day or stays as the post-ride stretch (D-067).
- **Starting over.** Settings → Your program → Start fresh restarts at level 1 from today, clears planned sessions that never happened, and keeps every measurement (D-067).
- **Short on time.** A day with only 10–15 minutes gets a shorter version of the same session instead of being skipped.
- **Missed days.** No make-up doubling. After a break of a week or more, the plan restarts a level or two lower and climbs back quickly.
- **Weekly review.** Each Sunday the review explains what changed and why. Every change is also written to Settings → Why the plan changed.

## Project roadmap

### Done (0.1)

- **Coaching engines.** Deterministic safety, training, nutrition, meal and analytics engines, with unit tests.
- **Onboarding** with health screening and private, encrypted health notes.
- **The six tabs.** Today, Training (with guided sessions), Nutrition (six logging methods), Meals (plans, pantry, grocery list), Progress and Coach.
- **Peloton.** Adapter with live, token, CSV and fixture modes; the catalog of verified classes.
- **Data sources.** Open Food Facts, USDA, recipe import, Apple Health export and push ingest; optional Anthropic or OpenAI-compatible model.
- **Scheduler and notifications.** pg-boss worker with briefings; Web Push and webhook notifications.
- **Settings.** Privacy export and deletion; permissions; clinician overrides; memories; decision log.
- **App shell.** PWA (manifest, icons, offline page).
- **Delivery.** Docker images, Compose, CI with unit, integration and end-to-end tests.

### Now: Apple Health first (0.2)

- **Done.** Health Auto Export push, Apple Health workouts, VO2 max and body fat, history import read on the phone, "From Apple Health" on Progress, time zone from the phone.
- **In progress.** Every useful Apple Health metric, readiness from personal baselines, a data-quality view and lab results from clinical records. Detail and order in [BACKLOG.md](BACKLOG.md).

### Next: coaching relationship (0.3)

- Weekly and monthly reviews from real data, a morning briefing, and a Today screen that answers "what do I do today?" at a glance.
- 5–60 minute options for every session from verified Peloton classes.

### Later

- **Backups.** An optional off-site copy step (for example restic or rclone) after `scripts/backup.sh`.
- **More logging, still optional.** Strength-set logging with simple load tracking once equipment is added (dumbbells, bands).
- **Peloton extras.** Guided strength and yoga classes from the Peloton catalog as alternatives to the built-in routines.
- **Meals.**
  - More recipes and seasonal rotation.
  - Cost estimates per plan.
  - A shared grocery list for the household (read-only link).

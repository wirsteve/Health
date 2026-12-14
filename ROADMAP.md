# Roadmap

This file has two parts: the **training roadmap** the app follows, and the **project roadmap** for the software itself.

## Training roadmap (52 weeks, gated by readiness)

The calendar below is a guide, not a schedule. You move to the next level only after the minimum time at your current one, with most planned minutes completed and effort feeling comfortable. A hard week, an illness or a busy month holds you in place, gives you a lighter week or steps you back a level. That is the plan working, not a setback. Details: [EVIDENCE.md](EVIDENCE.md#training) and `src/core/training/levels.ts`.

| Level | Phase | Nominal timing | Rides per week | Strength | Mobility | Max class difficulty | Min. weeks at level |
|---|---|---|---|---|---|---|---|
| 1 | Habit formation and movement fundamentals | Weeks 1–2 | 3 easy, 45 min total | 2 × 10 min | 2 × 5 min | 6.5 | 2 |
| 2 | Habit formation and movement fundamentals | Weeks 3–4 | 3 easy, 55 min | 2 × 12 min | 2 × 8 min | 6.5 | 2 |
| 3 | Cardiovascular foundation | Weeks 5–6 | 4 rides, 75 min (one steady) | 2 × 12 min | 2 × 8 min | 7.0 | 2 |
| 4 | Cardiovascular foundation | Weeks 7–8 | 4 rides, 90 min (first 30-minute ride) | 2 × 15 min | 2 × 10 min | 7.2 | 2 |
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

### Next: verify with real services

These need the owner's accounts or devices and can't be done from the development environment.

1. Connect a real Peloton account. Confirm login, sync, catalog search, class links and (optionally) Stacks. Record the result in INTEGRATIONS.md.
2. Install on the iPhone over HTTPS. Test Add to Home Screen, push notifications, camera barcode scanning and photo upload.
3. Build the Apple Health Shortcut and confirm a daily push arrives.
4. Exercise Open Food Facts and USDA (with a free key) on a handful of real barcodes and searches.
5. If an AI provider is enabled, review a week of briefings and chat answers against the guardrails.

### Later

- **Account and data hygiene.**
  - Revocable sessions: a server-side session list, so logout invalidates the token.
  - Encryption-key rotation command.
  - Automated encrypted backups (pg_dump plus age or restic) with a restore test.
- **Recipe import.** Pin the resolved address in recipe import (closes the DNS-rebinding gap in SECURITY.md).
- **Safari testing.** Add a WebKit project to the end-to-end tests in CI.
- **More logging, still optional.** Strength-set logging with simple load tracking once equipment is added (dumbbells, bands). Heart-rate-based readiness from Apple Health resting heart rate and HRV trends.
- **Peloton extras.** Guided strength and yoga classes from the Peloton catalog as alternatives to the built-in routines.
- **Meals.**
  - More recipes and seasonal rotation.
  - Cost estimates per plan.
  - A shared grocery list for the household (read-only link).
- **Appearance.** Dark mode.

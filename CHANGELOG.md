# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

- Enforce household allergy exclusions on mixed instructions and pause workout guidance, including cached briefings, during safety holds.
- Keep calculated replies local. Limit AI requests to permitted summaries and the current question. Reject generated quantities and require opt-in for unmatched food text.
- Invalidate connector grants on deletion, surface private health export errors, and wait for phone backup confirmation.
- Keep the food log schema private to its route for Webpack builds.

### Security

- Database errors no longer write health values to the server logs or send them back in error messages; only the error code is kept.
- After signing in, a crafted `next` link can no longer send you to another website.
- Failed sign-ins are counted in the database, so the 8-per-address and 30-overall limits hold on every server instance (Vercel runs several).
- The Claude connector no longer passes on the symptom behind a safety pause, only that workouts are paused.
- Briefings are generated only by a same-site POST, so a link from another site can't spend AI credit or write data.
- The Apple Health key in the header is checked before a large body is read, and a key set in the environment must be at least 16 characters.
- The Claude consent page warns not to press Allow on a link someone else sent.

### Changed

- Today now opens with one plan for the day: what to do, how hard and how long, and why; a shorter option and a gentler one; what changed since yesterday; a checklist (check-in, workout, a step goal from your own average, weigh-in, two meals) that Apple Health and your logs tick off; one food priority and one everyday habit, each with its reason; and what the coach doesn't know yet, with a link to fix each. The plan follows safety holds and your morning check-in; watch numbers can only suggest an easier day. There's no score. The morning notification says the same thing (D-059).

### Fixed

- Weight progress no longer shows a loss that didn't happen: after more than three weeks without a weigh-in, the next weigh-in starts the trend afresh instead of nudging an old average, so an old history can't produce a false "5 lb down" (D-067).
- The plan's log now gives the minutes the week actually holds, not the full week's when it was made mid-week.

- Workouts logged by hand for today now keep the time you logged them, instead of a placeholder time.
- Peloton rides that arrive through Apple Health are no longer dropped while the Peloton sign-in needs renewing; they're only left to the Peloton sync while that sync works.
- A poor morning check-in on a rest day now says rest and recover, without a step goal (D-061).
- The check-in's effect on the day is saved with it, so the plan doesn't change later in the day; a second check-in no longer eases the same workout twice; an eased workout shows the easier effort range and talk test (D-061).
- A short warm-up ride before a longer one no longer counts as the planned ride; the longer ride does (D-061).
- Week totals, days off and workout dates use your time zone; the weekly review covers the last full week when it runs on a day other than Sunday (D-061).
- Calorie targets change by at most 150 kcal per week, however many times they're recalculated, and the protein, carb and fat numbers match the limited calories (D-061).
- Maintenance from your intake and weigh-ins is no longer biased low during a steady loss (D-061).
- Progress counts a moved workout once and leaves the unfinished week out of the weekly average (D-061).
- A day Apple Health corrects downward is now corrected here too, when the send covers whole days (D-061).
- Health numbers from several sources are now combined the same way everywhere: resting heart rate and HRV no longer take the higher of two readings, a partial re-send can't shrink a day's steps, a nearly empty day (under 100 steps, 0 food calories) counts as no data rather than zero, and nights are dated by the morning you wake. The data check warns if Health Auto Export is set to send days in pieces (D-058).

### Added

- Start fresh: Settings → Your program restarts the program at level 1 from today, clears planned sessions that never happened so they stop counting as missed, and measures weight progress from the latest weigh-in. Nothing measured is deleted; you type "start fresh" to confirm (D-067).
- Other workouts with real classes: the swaps for an easy ride (outdoor walk, low-impact cardio and now a beginner yoga flow) and the optional extras each show a real Peloton class from the library with its link when one fits, instead of only search steps. The Claude connector reports them too, with the library's size and last refresh (D-067).

### Changed

- Rides are planned at lengths Peloton actually films (5, 10, 20, 30, 45 or 60 minutes, rounded down). Level 1 is now 10, 20 and 10 minutes; no level plans a 15-minute ride (D-067).
- In levels 1 and 2 a day holds one planned session: stretching goes on a free day, and a ride day keeps its post-ride stretch instead of a second session (D-067).
- Easy-ride walk swaps leave out power walks, hikes and walk-run intervals.
- The Peloton class library now covers low-impact cardio, beginner strength, beginner yoga and the newest low-impact rides, refreshes in batches that fit the hosted time limit (resuming the next day if needed), and drops classes Peloton no longer lists. Settings shows when it was last fully refreshed (D-067).

- The Sunday review now opens with the coach's read of the week: how it went without judgement, your streak of weeks with a workout, what got in the way, and one focus for next week (D-066).

- Do it with me: strength and stretching sessions can be followed one set at a time, with what to do, one thing to think about, what you did last time, the easier version a tap away and a rest timer that runs by itself. Log reps as you go; at the end they pre-fill how each move felt (you can change it), and one save records the workout and sets up the next session (D-065).

- The coach now learns from your own records: Training → What I've noticed shows when you usually work out, days that slip, sessions that run shorter than planned, what usually gets in the way, workouts that feel too hard, moves that keep feeling too hard and a favourite instructor. Each says how many workouts it's based on, may suggest a change you can make, and can be marked "Not right". A slipping weekday or hard-feeling workouts add a reason to that day's plan (D-064).

- Getting back on track: when a planned workout didn't happen, Today asks what got in the way with one tap and answers with a next step that fits, such as a busy week (every session cut to your busy-day length, ending by itself next Monday) or a reminder at the time your workout usually fits. Training → Fitting it in has both (D-063).

- The coach now checks in on its own: a note after each workout (which planned session it completed, how it compares, what's next), an evening wrap-up (what got done, nothing to make up, one sleep nudge, tomorrow's plan) and the Sunday review. They arrive as notifications and on Today. Before this, the scheduled check-ins never actually ran on the hosted app (D-062).

- Your past year now comes through Health Auto Export, with no file to export: until it arrives, Settings → Apple Health shows the Manual Upload steps with the exact dates, and Today shows a one-line reminder. It disappears by itself once the history is in. A year of data is stored in one send in seconds (D-057).
- Lab results from Health Records: tick "Also bring in lab results" before choosing your Apple Health export, and Progress → Lab results lists each test with its latest result, date, the lab's range, where it sits against that range, and earlier results. Stored encrypted, shown only to you, never used for training or food, never sent to the Claude connector, and deletable on the page (D-056).
- Settings → Data check: for each kind of data, how many of the last 14 days arrived, whether it's stale or missing and how to fix it, and days where two sources disagree with the one the app uses. Today shows a one-line nudge when Apple Health has been silent for a day and a half (D-055).
- Today: "Your body today" compares heart rate variability, resting heart rate and last night's sleep with your own last 30 days, says when they're off, and suggests an easier day when several are. It's labelled an estimate, needs 14 days of readings first, and leaves the decision to your morning check-in (D-054).
- Apple Health: lean mass, waist, walking heart rate, cardio recovery, breathing rate, blood oxygen, wrist temperature, blood pressure, resting energy, exercise minutes, stand hours, walking distance, deep and REM sleep, sodium, saturated fat, sugar and water are now read from Health Auto Export and from the history import, and shown on Progress with what kind of number each is. In Health Auto Export you can now simply select all metrics (D-053).
- Living documents for continuous development: CLAUDE.md (the standing product mandate, with no personal details), PRODUCT_VISION.md, BACKLOG.md, DATA_SOURCES.md, HEALTH_ALGORITHMS.md and DESIGN_SYSTEM.md. ROADMAP.md's project phases now point at the backlog.
- Apple Health workouts: a Health Auto Export automation with Data type Workouts sends your rides, walks and classes, and each one ticks off the matching planned session. Cardio fitness (VO2 max) and body fat from your scale show on Progress, labelled as estimates. Peloton rides that come through Apple Health count while the Peloton connection is off; a later Peloton sync upgrades them in place instead of counting them twice (D-051).
- Progress now has a "From Apple Health" section: the latest steps, sleep, resting heart rate and heart rate variability, and a table of the last 7 days, with when the sync last sent data. Before this, synced steps and heart rate variability were stored but shown nowhere.
- Apple Health without building a Shortcut: Settings → Apple Health now offers the Health Auto Export app first (paste the address and key, tick the numbers), with the Shortcut as the free option. Food totals (calories, protein, carbs, fat, fiber) from that app are read too.
- Claude connector: Settings → Claude app gives an address to add as a custom connector in Claude. After you press Allow on the coach's own sign-in page, Claude (on the web, phone or desktop) can read your plan, workouts, progress, weight, sleep and food, and answer questions about them. Read-only; nothing is shared until you allow it; Disconnect works at once. Private health notes are never shared (D-050).
- Food from MyFitnessPal (or any app that writes food to Apple Health) now arrives with the nightly Shortcut: the steps add calories and protein, the full app shows them on the Nutrition page ("From your food app, through Apple Health"), and the phone app adds them to its weekly averages.
- `scripts/peloton_catalog.py`: exports Peloton's class catalog (cycling, strength, running and more) to a CSV through Peloton's JSON API, with polite paging, rate-limit waits and sign-in again on an expired session.
- The Apple Health Shortcut steps limit weight and resting heart rate to today, so a day without a weigh-in no longer repeats the last weight under a new date (which would have dragged the weight trend). A smart scale that writes to Health, such as one using the VeSync app, needs nothing else.
- Apple Health sync in the hosted app: Settings → Apple Health → "Set up automatic sync" makes a sync key (stored only as a hash), shows the address and step-by-step iPhone Shortcut instructions, and reports when data last arrived and what it was. "Make a new key" and "Turn off sync" replace or remove the key. No server setting is needed any more.
- The sync endpoint accepts a simple one-day format, `{"steps": "8,412", "weight": "201.4 lb", "sleep": 25200}`, forgiving of units, thousands separators and common key spellings (`src/integrations/apple-health-flat.ts`).
- Phone app: "Paste from Apple Health" under Connect your data brings in today's numbers that a Shortcut copied, with a paste box as a fallback and the Shortcut steps.
- Phone app for two: add a person under You, switch at the top of the screen, and see the other's day under "Together today". Each person has their own plan, check-ins and progress.
- A time budget: setup asks for the longest workout on weekdays and weekends, and the plan trims every session to fit. From level 7 a ride cut by 15 minutes or more becomes a short interval class, once a week, never next to another hard ride (`src/core/training/time-budget.ts`).
- "Why this plan works" on the You tab: seven principles behind the plan, each with its research sources, and eight new evidence entries (Ekelund 2019, Iversen 2021, Momma 2022, Milanović 2015, Wewege 2017, Noetel 2024, Campbell & Hausenblas 2009, Jackson 2015).

- An installable phone app: `pnpm app:build` turns the pocket coach into a home-screen web app with its own icon, offline support, a backup and restore file, and calendar files for workouts and desk-break reminders (the phone's own calendar, no connector needed). `.github/workflows/app.yml` publishes it to GitHub Pages once Pages is turned on.

- Dumbbells in the pocket page: setup asks which pairs you own, and from level 3 strength days use dumbbell strength classes and swap dumbbell moves into the routine, naming which pair to hold. A guide translates an instructor's light, medium and heavy into your own weights.
- The server app uses the same dumbbell and class-choice rules: Settings → Equipment asks for dumbbell sizes (when "Dumbbells" is ticked) and Peloton class types; changing them rebuilds the rest of the week. Workout cards show the weight guide, swaps and extras, and the exercise guide names the dumbbell for each move.
- Peloton classes beyond the bike: opt-in swaps for easy rides (outdoor walk, low-impact cardio), a 5-minute arms class after rides, beginner yoga on every other stretching day, and optional walks, meditation or yoga on rest days.

- Peloton favorites in the phone app: importing the Peloton CSV now keeps each class's instructor, the You tab shows the instructors and class types you take most over the last year, and a workout's search steps name your favorite instructors for that kind of class (`src/core/training/peloton-history.ts`). Rows imported earlier gain their instructor when the file is imported again.

- "Moving with the kids" on the phone app's Today tab: log a family walk, playground time, a bike ride, ball games, a dance party or swimming. They show under "Also done" and never change the plan (`src/core/training/family.ts`). A new principle, "Built for parents", cites Bellows-Riecken & Rhodes 2008.

- Free hosting on Vercel with a Neon database: `vercel.json`, a cron endpoint that runs the worker's jobs once a day (`/api/cron/[job]`, protected by `CRON_SECRET`), and a one-time setup link for choosing the passphrase (`/login?setup=…`, stored hashed in the new `app_settings` table) (D-042).

- A personal trainer on strength and stretching days: both apps now lead with the coach's own workout (moves, sets × reps, rest, easier versions and how-to steps), with a Peloton class as the alternative. The phone app has tickable sets and a rest countdown; the hosted app has a "Start the workout" page. Each move links to a YouTube search for it. A check-in that softens the day says "Go light today" (`src/core/training/trainer.ts`, D-043).
- Moving drawings for every exercise: a simple figure shows the start and finish of each move. Moves you haven't done yet are marked "New move" and open with the drawing and steps; after that they sit under "Show me how". Reduced-motion users see the two positions side by side (`src/lib/move-demo.ts`, `src/lib/demos/`, D-045).
- "How did it feel?" after every strength move, in both apps: two "too easy" answers in a row add reps (then the harder version), one "too hard" takes reps off (then the easier version). Sore joints, missing gear and the plan's own schedule still decide which harder versions are allowed. The hosted app stores the answers in a new `move_feedback` table (migration `0005`), logs a decision when one changes the next workout, and includes them in the export (`src/core/training/move-feel.ts`, D-046).
- "Your moves" on the phone app's You tab: each move you've rated, how many answers, the last one, and what happens to it next time.
- Phone app data safety: damaged saves are repaired piece by piece instead of breaking the app, an unreadable save is kept aside, a failed save shows a warning, two open copies don't overwrite each other, and the installed app reminds you to make a backup every two weeks (D-047).
- Kettlebell support: setup asks for its weight; strength days use a kettlebell deadlift from level 3 and swings on upper-body days from level 5, never with a sore lower back or shoulder (`src/core/training/equipment.ts`, D-044, Jay 2011, Lake & Lauder 2012).

### Changed

- Clearer drawings for cat-cow (the back now visibly rounds and arches; the drawing engine has a bendable spine), the knee side plank (hips down, then lifted into a straight line) and the face-down Y raise (a bigger arm lift).
- The trainer's workout opens with what it is ("6 moves. Rest about 60 seconds between sets."), not "Today I'm your coach".

### Fixed

- The app's time zone now follows your phone. Nothing ever set it, so every account ran on the server default (New York) and days, reminders and Apple Health totals rolled over at the wrong hour. The first visit from a phone sets it, and Settings → You shows it with a one-tap "Use this phone's time zone" (D-052).
- Settings no longer hits a rendering mismatch when the phone and the server are in different time zones: the Peloton "Last sync" time is formatted in your time zone, not the browser's default.
- Settings → Apple Health → Bring in your history now reads `export.zip` on the phone and sends only the daily numbers and workouts from the last year. Uploading the file itself failed on the hosted app, because the file is far over the hosting upload limit.
- Apple Health sync from a Shortcut now adds up a list of samples (one per line, or a JSON array) for steps, sleep, active energy and food, so the Shortcut works without a Calculate Statistics step. Weight and resting heart rate still use the first (latest) value.
- Apple Health sync: the Shortcut can send its key as a `key` field in the JSON body instead of a header, because a header with no name made the iPhone fail with "The network connection was lost". A wrong or missing key now says so in plain words.
- A sign-in test could fail about once in 64 runs: it "tampered" with a token by changing its last two characters to `xx`, which sometimes left it unchanged. It now always changes a character in the signature.
- After signing in, the app returns to the full address you asked for, including its query (needed by the Claude connector's sign-in page); addresses starting `/\` are refused like `//`.
- The phone app's workout list now uses the kettlebell you entered in setup (the weekly plan already did).
- Phone app setup is now a short welcome with an example day, then four steps (about you, your week, your time, your gear) instead of one long form (D-040). The You tab groups the ten levels into five plainly named phases.

- The phone app publishes from the `main` branch, which now holds the finished work; working branches no longer deploy.
- The phone app no longer has a health questionnaire in setup. It asks only which joints are sore, so the plan can skip moves that load them. A pause or light-intensity cap left by an older answer is lifted. The daily check-in still says to stop and get help if you report chest pain or other warning signs.
- Pocket imports: a Peloton or Apple Health cardio class is kept (it was dropped before), and an outdoor walk or cardio class fills the easy ride it was offered as a swap for that day. Only planned sessions count toward the week's completed minutes, as on the server, so meditation, arms add-ons and other extras never push a level-up.
- The end-to-end journey waits for the coach's reply before leaving the page (the footer's "911" satisfied the old check early, so the safety hold could be cancelled mid-request) and for hydration after sign-in.
- The pocket page is redesigned. Today leads with a bike-console readout of the workout (minutes, effort, resistance) and turns the rest of the day into a checklist of rows that open in place, with one-tap buttons for desk breaks and the food habit. Tabs moved to the bottom of the screen and dropped from five to four (Progress and Setup merged into You). The blue and lime colours gave way to graphite, white and one coral accent, with Barlow type.
- The Apple Health JSON ingest (`normalizeIngest`) moved to `src/integrations/apple-health-ingest.ts`, so the browser bundle of the export parser leaves out zod.

### Added

- **Pocket ride coach.** `pnpm pocket:build` makes one phone-sized page that tells you today's Peloton workout, adjusts it from a morning check-in, logs what you did and reviews each week with the same core rules as the app. Peloton history imports from the website's CSV. No server needed.
- **Pocket page for beginners.** The pocket page now has a first-ride guide to setting up the bike and a daily one-minute lesson. A Food tab coaches one small eating habit at a time (`src/core/nutrition/habits.ts`, cited); there is no calorie counting and no idea uses peanuts or tree nuts. It imports Apple Health's `export.zip` in the browser, and the Week tab can add workouts to Google Calendar through the viewer's claude.ai connector. Sleep and resting heart rate from Apple Health prefill the morning check-in. A workout that arrives from both Peloton and Apple Health is counted once.
- **Sticking with it, and desk breaks.** The pocket page asks when you'll ride and shows an if-then plan, says "don't miss twice" after a missed day (never catch-up work), and suggests three short desk breaks on weekdays from the exercise library, filtered for flagged joints. A button adds three repeating weekday desk-break reminders to Google Calendar that don't block time (`src/core/training/desk-breaks.ts`, `adherence.ts`, cited).
- **Food totals from Apple Health.** The export parser reads dietary energy, protein, carbohydrate, fat and fibre (for example from MyFitnessPal) as daily `diet_*` metrics. It sums within each app and takes the larger app total, so two apps don't double count. The parser also accepts an async stream, so the same code runs in the browser.
- **Dark mode.** The app follows the device's light or dark setting. Dark colors are chosen steps, not an inversion, and the chart colors were re-validated for contrast and colour-blind separation on the dark surface.
- **WebKit in CI.** The end-to-end journey also runs in WebKit, Safari's engine, with the iPhone 13 profile.
- **Encrypted backups.** `scripts/backup.sh` streams `pg_dump` into age (public-key encryption, no plaintext on disk) with 30-day retention; `scripts/restore.sh` checks or restores a backup. CI runs a backup-and-restore round trip and compares row counts.
- **`pnpm rotate-key`.** Re-encrypts health details and connection credentials under a new `APP_ENCRYPTION_KEY` in one transaction, with a dry-run mode. Safe to run twice.
- **Signed-in devices.** Settings lists each signed-in device (a coarse label such as "Safari on iPhone" and when it was last active) and can sign out one device or all others.

### Security

- **Recipe import pins the checked address.** The connection now resolves the host through the same address check, so a DNS-rebinding answer at connect time is refused. This closes the gap previously listed in SECURITY.md.
- **Sessions are revocable.** Each sign-in creates a server-side session that the cookie must match. Signing out now ends the session on the server, so a copied cookie stops working. Sessions from before this change are refused; sign in again once after upgrading. Ended sessions are deleted after 30 days.

### Fixed

- **Class search steps** no longer ask for "difficulty about 10.0 or lower" when any difficulty is fine (stretching).
- **Coach, short on time.** If today's workout already fits the minutes you have, the coach now says so instead of offering a shorter swap. The swap message no longer repeats itself.
- **Coach formatting.** Bold and italic in answers render as formatting instead of showing `**` and `_` (text only; nothing else is interpreted).
- **Coach scrolling.** The newest answer is no longer hidden behind the message box.

### Changed

- **Profile defaults are generic.** The code no longer ships a name, age, height or goal for a specific person. Onboarding now asks for your first name and goal weight and checks your age (18 or older). Greetings drop the name when none is set. Migration `0002` changes the column defaults only; existing profiles keep their values.
- The package is named `coach`.

## [0.1.0] - 2026-12-14

First complete version. Everything is implemented and tested against fixtures. Live Peloton, food-database, AI-provider and on-device (iPhone) behaviour still needs to be verified with real accounts; see [ROADMAP.md](ROADMAP.md#next-verify-with-real-services).

### Added

- **Onboarding.**
  - A guided wizard: about you, your week (days, minutes, sleep, activity), health check (ACSM 2015 screening), health details (conditions, medications, limitations; encrypted), food and family, equipment, Peloton.
  - Each step can be edited later from Settings.
- **Training.**
  - A 10-level, 52-week roadmap gated by readiness.
  - Weekly plans fitted to available days and minutes.
  - Morning check-in readiness adjustments.
  - Weekly progression with deloads, step-backs, overtraining signals and plain-language reasons.
  - Missed-workout rescheduling with no doubling; return-from-break rules.
  - Guided bodyweight sessions with warm-ups, cool-downs, easier and harder variations, and a rest timer.
- **Peloton.**
  - Connect by password (used once), by pasted token, or by CSV import. Workout sync and session matching.
  - Recommendations only from a verified class catalog. Optional stack updates.
  - A fixture mode labelled `[DEMO]`.
- **Nutrition.**
  - Targets from Mifflin-St Jeor with a moderate deficit and hard floors.
  - Trend weight and adaptive expenditure.
  - Clinician overrides and a heart-focused mode.
  - Exercise calories not added back by default.
- **Food logging.** Natural language, search (USDA and Open Food Facts), barcode scanning, meal photo and label photo (with an AI provider), favorites, recent and repeat, restaurant estimates. Each entry is labelled with its confidence.
- **Meals.**
  - About 30 original nut-free family recipes; week plans with leftovers.
  - Pantry with "use what I have"; healthier versions of family classics.
  - Grocery list by department; recipe import from URLs or pasted text.
  - Children's portions never get targets.
- **Coach.**
  - Rule-based answers to common questions, with one-tap actions.
  - An optional Claude or OpenAI-compatible model, grounded on computed facts, with output guardrails and link stripping.
  - Saved memories.
- **Briefings.** Morning, post-workout, evening and Sunday weekly review, delivered by a pg-boss scheduler.
- **Notifications.** In-app, Web Push and webhook, with quiet hours and a test button.
- **Progress.** Trend weight vs. daily noise, adherence, like-for-like Peloton output, aerobic minutes vs. the guideline, milestones. Every chart has a table view.
- **Safety.** Red-flag symptom detection on every check-in and message (emergency, urgent and caution levels) with an exercise hold. Medical-clearance tracking.
- **Apple Health.** `export.zip` import, plus JSON push ingest for an iOS Shortcut or the Health Auto Export app.
- **Settings and privacy.** Notifications, Peloton, Apple Health, per-connection permissions, clinician limits, memories, decision log, JSON export, scoped deletion, and an audit log.
- **App shell.** Installable iPhone PWA with icons, an offline page, and a service worker that never caches pages or API data.
- **Delivery.** Docker images for the app and worker; Compose with a one-shot migration job.
- **CI.** GitHub Actions running lint, typecheck, unit (184), integration (16) and end-to-end (10) tests, the Docker builds, and a guard against committed secrets.
- **Documentation.** README, ARCHITECTURE, INTEGRATIONS, SECURITY, EVIDENCE, ROADMAP, DECISIONS, TEST_PLAN, THIRD_PARTY_NOTICES, AGENTS.

### Changed

- **Added-sugar cap.** It now defaults to the AHA limits (36 g per day for men, 25 g for women, or 10% of calories if lower), following the 2025–2030 Dietary Guidelines (D-019).

### Fixed (found while testing, before release)

- **Push notifications.** They failed in the worker because `web-push` was imported as a default export.
- **Login errors.** A wrong passphrase redirected back to the login page instead of showing the error.
- **Coach page.** It crashed in Chromium, where `scrollIntoView` returns a Promise that became an effect cleanup.
- **Progress chart colours** rendered black: the constants were imported across the client boundary.
- **Passphrase hashes** containing `$` were corrupted by Docker Compose interpolation.
- **Worker image.** The worker failed to start because runtime code imported the demo catalog from `tests/`.

# Decisions

Design decisions for the project, newest last. Each entry gives the context, the decision and its consequences. To change one, add a new entry that supersedes it; don't rewrite history.

The app also keeps its own **runtime** decision log in the database: plan changes, target changes and safety holds, each with its reasons. You can read it in Settings → Why the plan changed. This file is about how the software is built.

---

### D-001: Write our own code; use other projects as references only

**Context.** The requested repositories mix licenses:

- GPL-3.0: peloton-to-garmin, OpenNutriTracker
- AGPL-3.0: wger, mealie
- no license: peloton-mcp, peloton-api-spec, peloton-planner
- proprietary: fitness-copilot
- MIT: gymcoach, healthos, rowan-fitness-skill

See [docs/research/repo-research.md](docs/research/repo-research.md).

**Decision.** All application code is written independently in TypeScript. Copyleft and unlicensed projects were read only for facts (endpoints, field names, data shapes), which are not copyrightable. MIT and Apache projects informed the design, but no code was copied. Dependencies are permissive (MIT, Apache-2.0, ISC, BSD).

**Consequences.** There are no copyleft obligations, and the repository can stay private or be opened later. More code to own; [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) records what was consulted.

### D-002: One Next.js app plus one worker, sharing PostgreSQL

**Context.** The app needs a mobile UI, a REST API and a scheduler that survives restarts, with as few moving parts as possible on a home server.

**Decision.**

- Next.js (App Router) serves both pages and `/api/*`.
- A separate worker process runs pg-boss jobs.
- PostgreSQL holds application data, migrations (Drizzle) and the job queue.
- There is no Redis and no separate API service.

**Consequences.** Two containers plus the database. Services are shared code, so the API and the worker can't drift apart.

### D-003: The deterministic core decides, the language model only talks

**Context.** Safety, targets and plan changes must be correct, repeatable and explainable. A model can be wrong, can be unavailable, and costs money.

**Decision.**

- **Core logic.** `src/core` is pure code. Lint rules forbid IO imports there, and every rule that matters has unit tests.
- **Coach pipeline.** Symptom screening runs first, with no model involved. Facts come from core and the database. The model is optional and can only phrase those facts. Guardrails and link stripping run on its output.
- **Default.** `LLM_PROVIDER=none`, and every feature works without a model except photo and label estimates.

**Consequences.** Rule-based answers are less conversational. In exchange, the app is fully usable offline from any AI provider, and a model can't override safety or invent numbers.

### D-004: Single user, passphrase login, stateless signed session

**Context.** One owner. Multi-user accounts would add attack surface with no benefit.

**Decision.** A scrypt-hashed passphrase in `.env`, and an HS256-signed session cookie (30 days, HttpOnly, SameSite=Lax, Secure over HTTPS).

**Consequences.** Simple and robust. Logout can't revoke a stolen token before it expires; rotating `SESSION_SECRET` revokes all. Recorded as a known gap in SECURITY.md.

### D-005: Encrypt the most sensitive fields, not every row

**Decision.** AES-256-GCM application-level encryption for:

- private health answers (conditions, medications, limitations, clinician notes)
- integration credentials

Weight, food and workout rows stay queryable in plain columns.

**Consequences.** Analytics stay simple SQL. Disk and backup encryption are the owner's responsibility (documented).

### D-006: Peloton through three paths, and never an invented class

**Context.** Peloton has no public API. The user requires that classes and links are never fabricated.

**Decision.** Three ways to connect:

1. A password grant, the same flow as the Apache-licensed Home Assistant integration. The password is used once; only the encrypted token is kept.
2. A pasted bearer token.
3. The official website CSV export.

Recommendations come only from a cached catalog of classes the API actually returned, with ID, title, instructor, duration and URL. Fixture mode exists for development and is labelled `[DEMO]` everywhere, with no links. When Peloton is unavailable, the plan names a session type and length rather than a class.

**Consequences.** Live behaviour is unverified until it runs against a real account. Stacks are best-effort and off by default.

### D-007: A readiness-gated roadmap of 10 levels in 5 phases

**Context.** The requested 52-week structure is: weeks 1–4 habit, 5–8 cardio foundation, 9–12 structured introduction, months 4–6, months 7–12. Progression must depend on readiness, not dates.

**Decision.**

- **Levels.** Ten levels, each with nominal timing, a minimum number of weeks, session dosing, allowed class types and a maximum class difficulty.
- **Weekly decision.** Advance, hold, deload, step back or pause. It uses completion, RPE, soreness, pain, sleep, illness and readiness, and always gives plain-language reasons.
- **Volume cap.** Weekly volume may grow by at most 25% or 20 minutes.

**Consequences.** Calendar dates are only a guide. Slower progress is normal and is never framed as failure.

### D-008: No HIIT, maximal efforts or FTP tests early

**Decision.** Levels 1–4 exclude HIIT, Tabata, Power Zone Max, Pro Cyclist and FTP Test classes. Levels 5–6 still exclude the hardest formats. The output guardrails remove maximal-effort suggestions before phase 4.

**Consequences.** Fitness testing uses like-for-like ride comparisons (D-016) instead of maximal tests.

### D-009: Calorie targets from a formula, calibrated by the scale

**Decision.**

- Start from Mifflin-St Jeor times an activity factor, with a moderate deficit and hard floors.
- After at least 14 days of good data, blend in expenditure back-calculated from intake and trend weight, weighted by confidence.
- Workout calories are not added back by default.
- Clinician limits override everything.

**Consequences.** Early targets are estimates and say so. Partial logging days are excluded so they don't distort the calibration.

### D-010: Every food entry carries its confidence

**Decision.** Food logs record a confidence (`measured`, `label`, `database`, `estimate`, `photo_estimate`) and uncertainty notes, and the UI labels estimates.

**Consequences.** Coach answers can say "about" when the data is an estimate, and analytics can discount low-confidence days.

### D-011: Barcode scanning in the browser with self-hosted WebAssembly

**Context.** iPhone Safari has no native `BarcodeDetector`, and the CSP forbids third-party script CDNs.

**Decision.** Use the `barcode-detector` ponyfill (ZXing WebAssembly). The `.wasm` file is copied to `public/vendor` at dev and build time. The CSP allows `'wasm-unsafe-eval'`.

### D-012: An original recipe library and in-app meal planning, not a Mealie sidecar

**Decision.** About 30 original, inexpensive family recipes with ingredient-level nutrition. Plans favour leftovers and use what's in the pantry. Recipes can be imported from schema.org JSON-LD or pasted text.

**Consequences.** There is no extra AGPL service to run. Running Mealie alongside remains possible later through its REST API.

### D-013: Household allergens are a hard filter

**Decision.**

- Peanuts and all tree nuts are excluded from recipes, plans, suggestions and AI output. The built-in recipes also avoid coconut.
- Detection covers hidden forms such as pesto, marzipan, praline and nut flours, milks and oils.
- No product is ever called nut-free. Labels must be checked every time.

### D-014: Personal targets never apply to the children

**Decision.** Meal plans scale servings for the household. Calorie and macro targets are computed and shown only for the user's own portion. The app never produces targets or restrictions for children.

### D-015: The service worker never caches pages or API responses

**Decision.** Only static assets are cached. Navigation is network-first, with an offline page as the fallback.

**Consequences.** No health data persists in the browser's cache storage. The app needs a connection to show data.

### D-016: Progress is like-for-like, and the scale is a trend

**Decision.**

- Peloton output is only compared between rides of the same discipline, similar class type and similar length.
- Weight is shown as an exponentially smoothed trend alongside the daily readings.
- A change is called "real" only when it exceeds typical noise.

### D-017: Hand-written SVG charts with a validated palette

**Decision.** Small SVG chart components instead of a charting library. Two series colours (#257de0, #f47230) were validated for colour-vision deficiency. Every chart has tooltips, a legend for two or more series, and a table view.

**Consequences.** Less bundle weight and full control over accessibility. Orange's contrast warning is offset by labels and the table view.

### D-018: Passphrase hash format without `$`

**Context.** Docker Compose interpolates `$` in `.env` values, which silently corrupted `scrypt$...` hashes.

**Decision.** Hashes use `scrypt:<salt>:<hash>`. Verification accepts both separators for compatibility.

### D-019: Added-sugar cap follows the AHA limits by default

**Context.** The Dietary Guidelines 2025–2030 (January 2026) are stricter on added sugars than the previous "under 10% of calories".

**Decision.** The default cap is the lower of 36 g per day (men) or 25 g (women) and 10% of calories. Previously the AHA values applied only in heart-focused mode. The new edition is cited alongside the 2020–2025 one, whose sodium and fiber numbers are unchanged.

**Consequences.** The Nutrition meter is a little stricter. Existing stored targets update the next time targets are recalculated.

### D-020: End-to-end tests on Chromium with an iPhone viewport

**Context.** The development environment provides Chromium only.

**Decision.** Playwright uses the iPhone 13 viewport, touch and user agent on Chromium. Any uncaught browser error fails the test.

**Consequences.** WebKit-specific behaviour (Safari) is not covered automatically. It can be added in CI with `playwright install webkit` and a second project.

### D-021: Two container images and a one-shot migration job

**Decision.**

- **app** is the minimal standalone Next.js server.
- **worker** has production dependencies and tsx, and runs the scheduler and migrations.
- Compose runs `migrate` to completion before `app` and `worker` start.
- PostgreSQL publishes no port, and the app binds to 127.0.0.1.

### D-022: Notifications are short and free of medical detail

**Decision.** Notifications go out by Web Push (VAPID) and/or a webhook. Text is limited to a title and a short line, because it passes through Apple's push service or the webhook host. Quiet hours hold everything except safety messages.

### D-023: Default AI model and cost control

**Decision.**

- With `LLM_PROVIDER=anthropic`, the default model is `claude-opus-5-5`; `LLM_MODEL` can select a cheaper one.
- Server-side refusal fallback is on unless `LLM_DISABLE_FALLBACKS=true`.
- Chat is limited to 60 messages per hour and photo analysis to 30 per hour.

### D-024: No personal details in the code

**Decision.** The repository holds no name, age, height, weight or goal for any real person. Profile defaults are neutral (an empty name, age 40, 175 cm), and onboarding requires a name and a goal weight before it continues. Examples in tests, the demo seed and the glossary use made-up values.

**Why.** The repository may be public, and anyone can read a public repository and its history. Personal values belong in the database, entered through onboarding, never in source. Applied migrations (`0000`) keep their old default because an applied migration must not be edited; anyone who wants that removed from history should make the repository private or rewrite its history deliberately.

### D-025: Server-side sessions behind the signed cookie

**Decision.** The cookie stays a signed HS256 token, and it now carries a random session id (`jti`). The proxy accepts it only if a `sessions` row with that id exists, isn't signed out and hasn't expired. Signing out marks the row ended. Settings → Signed-in devices lists active rows and can end them. A row keeps only a coarse device label, never an IP address or the full user agent. If the database can't be reached, the proxy refuses the request.

**Why.** A stateless token stayed valid for 30 days after signing out, so a copied cookie could not be cancelled except by rotating `SESSION_SECRET`. One primary-key lookup per request is cheap for a single user. The signature is kept so random guesses are rejected before the database is touched.

### D-026: Pin the checked address with Node's own `lookup`

**Decision.** Recipe import fetches through a small client built on `node:http`/`node:https` whose `lookup` option resolves the name, rejects the connection if any answer isn't a public unicast address, and passes only the checked answers to the socket. It decompresses gzip, deflate and br, follows no redirects (the caller re-checks each hop) and ignores proxy settings.

**Why.** The platform fetch resolves DNS again when it connects, which left a rebinding gap. An undici `Agent` with `connect.lookup` would also work, but needs undici as a direct dependency whose version must match the one inside Node. Node's built-in `lookup` option closes the gap with no new dependency, and TLS still verifies the certificate against the hostname.

### D-027: Backups use age with a public key

**Decision.** `scripts/backup.sh` pipes `pg_dump --format=custom` into `age -r <public key>`. The private identity stays off the server. Restores need the identity and the `APP_ENCRYPTION_KEY` that was in use when the backup was made. A cron line, not the worker, schedules it, because the worker image has no `pg_dump` and backups should land on the host.

**Why.** age is small, audited, widely packaged and has no passphrase prompts to automate. Encrypting to a public key means a compromised server can't read past backups. The custom format restores into an empty database with `pg_restore --clean --if-exists` in one transaction.

### D-028: Dark mode follows the device

**Decision.** There is no in-app theme switch. The tokens in `globals.css` get dark values under `prefers-color-scheme: dark`, so every component that uses tokens adapts. Accents get lighter in dark mode, with dark text on them (`--color-on-accent`). Chart series use the same blue and orange slots, stepped for the dark card surface (`#338ced`, `#e76624`) and checked with the dataviz palette validator: both clear 3:1 against the surface, and the pair stays well separated for colour-blind readers. The status-bar colour follows the mode.

**Why.** On an iPhone the system setting is the natural control, and a second switch would just be one more setting to manage. Re-checking the chart colors keeps the weight and activity charts readable at night, not just inverted.

### D-029: A serverless pocket page built from `src/core`

**Decision.** `src/pocket/` bundles the core training rules into one HTML file with esbuild. The page keeps only state (setup, the safety result, week levels, check-ins and logs). Plans, readiness, progression and the safety hold all come from `src/core`, so the page and the app can't disagree. The safety check stores the outcome and its reasons, not the answers. Saved data goes to the viewer's private `data/users/<id>/` subtree when the page runs as a claude.ai artifact: one main document plus one per month, and only documents that changed are written. A copy is kept in local storage.

**Why.** The owner wanted a free phone page that names today's workout without running a server. Reusing core keeps the tested rules in one place. A browser page can't call the Peloton API (no credentials, and the host's content policy blocks it), so it gives the class filters instead of a class. That keeps the "never fabricate a class" rule. Workout history comes from Peloton's own CSV export.

### D-030: Food as small habits, and Apple Health as the hub for the pocket page

**Decision.** The pocket page coaches food with one habit at a time from a fixed, cited list in `src/core/nutrition/habits.ts`. Examples are water with meals, one fewer sugary drink, and protein at breakfast. A habit counts as kept once it was done on 10 of the last 14 days; then the next one is offered. Nothing asks for calories or weighing food. Food totals from Apple Health appear as averages, labelled as estimates and "just for awareness", and they never set a target. For other apps, the page reads Apple Health's export, which already gathers Peloton, Apple Watch, smart scales and food loggers such as MyFitnessPal. It does not add one connector per service. Calendar reminders go through the viewer's own Google Calendar connector.

**Why.** The owner asked for "easy ways to improve eating without revamping my whole diet". Habit research supports repeating one small action in the same context, and the listed changes each have evidence on their own (EVIDENCE.md, "Eating habits"). The owner also asked to "integrate with everything" and to fork other projects. A GitHub search for browser-side Apple Health parsers, habit-based nutrition apps and Peloton recommenders found nothing maintained and licensed that was better than what's here. Forking would also not solve the real limit: a page served from claude.ai can't sign in to Peloton or MyFitnessPal, because its content policy blocks other hosts. Apple Health's export works with all of them through one file. The parser was made stream-agnostic so the server and the page share it, and a small SHA-256 shim keeps workout ids identical in both. Live, automatic sync stays a feature of the self-hosted app.

### D-031: Coach the rest of the day, not just the workout

**Decision.** The pocket page adds three things that aren't workouts. (1) Desk breaks: on weekdays, three suggested 2–3 minute light breaks built only from exercise-library moves, so their contraindications apply. A tap counts each one, and optional repeating calendar reminders are set at 10:30, 13:30 and 15:30 as "free" time. They are not workout minutes, never feed progression, and disappear on a safety hold or a red check-in. (2) An if-then plan: Setup asks when the ride happens and shows "When X, I will Y" on Today and in calendar events. (3) A missed-day note: after one missed planned day it says "don't miss twice" and points to the short version; after two or more it says to restart small. It never adds minutes or a catch-up session.

**Why.** The owner asked to "think outside the box". For a beginner with a desk job and young kids, the main risks are not the programme. They are the eight sitting hours around it and quitting after the first missed week. Breaking up sitting has direct evidence (Dempsey 2016; WHO 2020). Planning when and where you'll act is one of the best-supported adherence tools (Gollwitzer 2006). A single miss doesn't undo a habit (Lally 2010), and "all or nothing" thinking after a miss is the common way people quit. Everything here is wording or light movement; plan numbers still come from `src/core`.

### D-032: The pocket page is a checklist, not a stack of cards

**Decision.** Today shows one dark "console" panel for the main workout, read the way the bike's own screen reads (big minutes, effort and resistance figures over a 1–10 effort strip), followed by the day as a list of rows: bike setup, check-in, each session, desk breaks, the food habit and one idea to learn. Each row has a status mark and opens in place; only one is open at a time. Desk breaks and the habit have a one-tap button on the row itself. Navigation is four tabs at the bottom of the screen; Progress, the imports and Setup live under You. Rows are separated by rules rather than boxed in grey cards, and the palette is graphite, white and a single coral accent in both light and dark modes.

**Why.** The owner called the previous page "awful". It was about 6,500 pixels of identical grey cards on Today, repeated its header on every tab, and kept the navigation out of thumb reach. A beginner opening it at 7 a.m. needs the answer ("easy ride, 15 minutes, effort 3–4") before anything else, and the rest should be a short list to tick through. No rule, number or safety behaviour changed: the view code only rearranges what `src/core` already computes.

### D-033: Use the user's dumbbells and the rest of the Peloton library

**Decision.** Setup asks which dumbbell pairs the user owns and which Peloton class types beyond cycling they'd enjoy (all are offered by default). From level 3 (nominal week 5) strength sessions become "Dumbbell strength": the Peloton search allows weighted beginner classes, and the built-in routine swaps in dumbbell moves one by one (deadlifts from level 4, carries from level 5). The heavy pair is the lightest pair between 12 and 40 lb; it is used only for squats, hinges, rows, bridges and carries, never overhead. The light pair (10 lb or less) is used for raises and arms classes. Easy and recovery rides offer an outdoor walk or a low-impact cardio class of the same length as a swap; easy rides from level 2 offer an optional 5-minute arms class; every other stretching session becomes beginner yoga; rest days list an optional walk, meditation or restorative yoga.

**Why.** The owner pointed out that their Peloton membership covers far more than cycling, and that they own light and heavy dumbbells. Bodyweight work alone runs out of challenge for the legs and back, and it has almost no pulling. Enjoyment is one of the most consistent predictors of sticking with exercise (Rhodes 2009), so the choice of class matters as much as the programme. Swaps keep the same minutes and effort, and add-ons don't count toward targets, so no number or level changes. The server app keeps its current behaviour until its profile passes equipment in. When the two pairs are far apart, the guide says to pick the lighter option when unsure and mentions that a middle pair is optional; it doesn't recommend buying one.

### D-034: The server app follows the same gear and class rules

**Decision.** Dumbbell sizes and Peloton class choices live in `trainingPrefs` (JSON, so no migration). Sizes count only while "Dumbbells" is ticked in Equipment. Class choices default to all of them, as on the pocket page. Changing either rebuilds the rest of the current week; completed sessions are kept. This supersedes the note in D-033 that the server app kept its old behaviour.

**Why.** One set of rules in `src/core` should give the same plan wherever it's viewed. Keeping the sizes under the existing "Dumbbells" tick means unticking it turns weights off without losing the sizes.

### D-035: Swaps count, extras don't

**Decision.** On the pocket page an imported outdoor walk or cardio class completes that day's easy ride when the ride offered it as a swap. Logs with no planned slot (extra walks, meditation, arms add-ons, yoga on a rest day) are kept in the history but never count toward the week's completed minutes.

**Why.** A swap is the same minutes at the same effort, so doing it is doing the plan. Extras are optional by design; letting them count would let a week of short meditation classes stand in for missed rides and push a level-up the body hasn't earned. The server already counted only planned sessions.

### D-036: Ship the coach as an installable web app, not an App Store app

**Decision.** The pocket coach also builds as a standalone web app (`pnpm app:build`) published with GitHub Pages: a manifest and icon for Add to Home Screen, a service worker for offline use, local storage on the phone, a backup file, and calendar files for reminders. The claude.ai artifact build is unchanged.

**Why.** The owner wants something that behaves like an app on their phone, not a page inside Claude, with as little setup as possible. A Home Screen web app needs no developer account, App Store review or yearly fee, and no server or database, and it updates when they next open it online. Push notifications on iPhone would need a server to send them, so reminders go through the phone's own calendar instead. Live Peloton sync also needs a server (Peloton's API can't be called from a web page), so imports stay file-based here; the full self-hosted app remains the route to automatic sync. Data that never leaves the phone is lost with the phone, so the app offers a backup file and says so on the You tab.

### D-037: No health questionnaire in the phone app

**Decision.** At the owner's request, the phone app's setup no longer asks the preparticipation questions (symptoms, known heart, metabolic or kidney disease, blood pressure, medication, recent surgery). It asks only which joints are sore; those still swap out moves that load them. State saved by an older version that paused workouts or capped intensity at light is lifted on load (`liftScreeningHold`). The red-flag check in the daily check-in stays: reporting chest pain, fainting or similar still stops exercise advice and says to get medical help. The server app keeps its full screening.

**Why.** The two people using the app know their own health and found the questionnaire a barrier to starting. The rules in `src/core/safety/screening.ts` are unchanged; the phone app simply stops asking. This narrows a safety feature on purpose, so it is recorded here rather than done quietly.

### D-038: Fit the plan to the time available; trade minutes for intensity only later

**Decision.** The phone app asks for the longest workout that fits on weekdays and on weekends, and `fitRidesToTime` trims each ride to it. From level 7, one easy ride a week that lost 15 or more minutes becomes a short interval class of the same trimmed length, never next to another hard ride and never in a deload week. Strength is trimmed with a 10-minute floor and stretching with a 5-minute floor. A setup saved before the question existed keeps its old plan until setup is saved again.

**Why.** The owners have limited time and want the most benefit from it. Trimming alone loses aerobic volume; intervals recover much of it in fewer minutes (Milanović 2015, Wewege 2017), and guidelines count vigorous minutes double (WHO 2020). Beginners need an easy base first, so intervals wait until level 7, where the plan already allows two quality rides. Short strength sessions keep most of their value (Iversen 2021, Momma 2022), so strength is never dropped to make time. The server app doesn't use the budget yet; it will once its settings ask the same question.

### D-039: Two people on one phone

**Decision.** The installed app keeps a short list of people on the phone, each with their own saved plan under their own storage key (the first keeps the original key, so an existing plan carries over). A switcher at the top changes who is using it, and Today shows the others' day under "Together today". In claude.ai there is one person per account, so the list isn't offered there. Backups and "Start over" cover the person currently selected.

**Why.** The owner and their spouse want to train together. Partners influence each other's activity (Jackson 2015), and seeing the other's day is a light, positive nudge. There is no server, so sharing one phone's storage is the simplest way to see both plans; each person can also install it on their own phone and use it alone.

### D-040: Set up in four short steps, with an example of a day first

**Decision.** First-time setup in the phone app is a short welcome (what the app does, an example of a day labelled as an example, and the Home Screen hint) followed by four steps: about you, your week, your time, your gear. Each step has Back and Next, and the week step needs at least two days before moving on. "Change your plan" on the You tab keeps the same questions on one page. The level ladder on the You tab is grouped into five plainly named phases.

**Why.** One long form asked a beginner for everything at once before showing anything of value. Short steps with a visible end are easier to finish, and seeing an example day first explains why the questions matter. Editing later is quicker on one page, where people already know what each question means.

### D-041: Family activity is a bonus, not part of the plan

**Decision.** The phone app's Today tab has a "Moving with the kids" row for logging family walks, playground time, bike rides, ball games, dancing or swimming. Each is saved as an extra workout (no plan slot), so it shows under "Also done" and in totals but never counts toward the weekly minutes that decide progression. Strength and stretching days add one line saying they work at home with kids around.

**Why.** Both users are parents of young children, and activity tends to drop with parenthood (Bellows-Riecken & Rhodes 2008). Counting family time as real activity is encouraging and true to the guidelines (any amount counts, PAG 2018), but its intensity is unknown, so letting it move the training level up or down would be guesswork.

### D-042: Free hosting on Vercel and Neon, with a one-time setup link

**Decision.** The full app can run on Vercel with a Neon database on their free plans. The build applies migrations; a daily Vercel cron calls `/api/cron/daily` (Peloton sync, class catalog, briefings) in place of the pg-boss worker. The first passphrase is chosen through a one-time setup link instead of a hash pasted into settings. Docker with the worker stays the fuller option.

**Why.** The owner wants sign-in, saved history and automatic Peloton sync without running a server or paying for one. The free plan allows one scheduled run a day, which is enough for a plan that changes week to week; Settings can sync on demand. Choosing the passphrase in the browser means nobody else, including whoever set up the hosting, ever handles it. Hosting on third-party services means they hold the data, which SECURITY.md now states.

### D-043: Strength and stretching days are led by the app's own trainer workout

**Decision.** On strength and stretching days both apps lead with the coach's own workout: numbered moves with sets and reps (or seconds), rest between sets, an easier version and how-to steps for each move. The phone app lets you tick each set and starts a rest countdown; the hosted app has a "Start the workout" page. When the morning check-in softened the session, the intro says "Go light today". The matching Peloton class moves under "Rather follow a Peloton class?". Each move links to a YouTube search for that move, not to a chosen video. Ride days still lead with the Peloton class.

**Why.** The owner wants a personal trainer, not a Peloton tracker: Peloton already tracks classes. A beginner on a short day does better with a few clear moves and a set count than with finding a class (ACSM 2009; PAG 2018 says muscle-strengthening work twice a week counts however it's done). The moves, doses and the "go light" change all come from `src/core`, not a model. We can't vet individual videos or know they will stay up, so a search, with a note to pick a qualified trainer, is the honest option; it never presents a video as checked.

### D-044: A kettlebell is optional gear, brought in after the hinge is learned

**Decision.** Setup in both apps asks for a kettlebell's weight. From level 3 the hip hinge drill becomes a kettlebell deadlift, unless a heavy dumbbell pair already gives a dumbbell deadlift. From level 5, upper-body strength days end with two-hand kettlebell swings (2 × 10, then 3 × 10 from level 6). Neither is used with a sore lower back, and the swing isn't used with a sore shoulder. The swing's safety notes say to clear the space of kids and pets.

**Why.** The owner has a light kettlebell. Swings are a hip hinge done fast, so the plan teaches the slow hinge first and adds load before speed (ACSM 2009). Kettlebell training reduced neck, shoulder and low back pain in working adults (Jay 2011), and twice-weekly swings built leg strength and power (Lake & Lauder 2012), so even a light bell earns its place. Putting swings on upper-body days gives the hips work twice a week without making leg days longer.

### D-045: Show every move with our own drawings, not photos or chosen videos

**Decision.** Every exercise has a simple animated drawing that moves slowly between its start and finish positions (`src/lib/move-demo.ts`, with the positions in `src/lib/demos/`). A move you haven't done in a completed workout yet is marked "New move", and its drawing and steps open by themselves; after that they fold away under "Show me how". With reduced motion turned on, the start and finish are shown side by side instead. The YouTube search link stays as an extra.

**Why.** The owner said he doesn't know how to do all the moves, and written steps alone don't teach a beginner. We looked at reusing an open exercise library from GitHub (free-exercise-db), but its own notes say the photos are not known to be public domain, so publishing them could break someone's copyright. Linking specific videos means vouching for content we can't check and that can disappear. Drawing the figure from joint angles is ours to publish, works offline, needs no network call that would reveal what you're doing, follows light and dark mode, and is checked by tests (every exercise has a drawing; nothing goes through the floor). The drawings are simple figures, not a replacement for a trainer watching you, which the copy keeps saying: stop if it hurts, and use the easier version.

### D-046: The trainer listens: each move's dose follows how it felt

**Decision.** After a strength move, both apps ask "How did it feel?" with three buttons: Too easy, About right, Too hard. Two "too easy" answers in a row add one step to that move next time (2 reps or 10 seconds); one "too hard" takes a step off. After three steps up the move becomes its harder version, after two steps down its easier version, and a note on the move says what changed and why. The answer never changes the session it was given in, only later ones. Rules: only main strength moves change (warm-ups, cool-downs and stretching stay as written); sets, rest and the weekly plan don't change; reps stay between 4 and 15 and holds between 10 and 60 seconds; a harder version is never one flagged for a sore joint, one that needs gear the user doesn't have, or one the plan brings in on its own schedule (kettlebell swings and carries); a swap never duplicates a move already in the workout. Answers can be taken back by tapping again. The hosted app keeps them in a `move_feedback` table, logs a decision when an answer moves the next dose, includes them in the data export and erases them with training data.

**Why.** The owner asked for a personal trainer, and the first thing a trainer does is watch how you handle a set and adjust. The ACSM position stand on progression (2009) recommends adding reps before load once the current work is comfortable on more than one session, and stopping sets with reps in reserve, which is what "two easy answers in a row, then a small step" does. Requiring two answers stops one good day from pushing a beginner too fast; a single "too hard" acts at once because erring easy is safe. The rule is a pure function in `src/core/training/move-feel.ts`; no model decides the dose.

### D-047: Phone app data must not disappear quietly

**Decision.** The phone app checks its saved data every time it loads (`repairState` in `src/pocket/logic.ts`): a damaged entry is dropped on its own instead of the whole plan being lost; a setup that doesn't make sense sends you back to setup; a save that can't be read at all is kept aside under a separate key before starting fresh. If the phone refuses to save (storage full, or private browsing), a warning stays at the top of the screen until a save works. Two open copies of the app pick up each other's changes instead of writing over them. After four workouts, and every two weeks after the last backup, Today shows "Time for a backup" in the installed app. Backups and data synced from the claude.ai account pass the same checks.

**Why.** The installed app keeps everything on the phone. Before this, a failed save was ignored silently and a malformed save could stop the app from loading, so weeks of history could be lost without warning. A backup reminder is the only way a phone-only app can survive a lost or reset phone.

### D-048: Apple Health connects through an iPhone Shortcut, with the key made in the app

**Decision.** Settings → Apple Health makes a random sync key, shows it once with the address and the Shortcut steps, and stores only its SHA-256 hash in `app_settings`. The Shortcut runs every evening and posts a flat one-day JSON object; the server reads it forgivingly (units, thousands separators, sleep in hours, minutes or seconds, common key spellings) and skips values outside believable ranges. The status line shows when data last arrived and which kinds. `HEALTH_INGEST_TOKEN` still works. The phone app, which has no server, gets "Paste from Apple Health": the same Shortcut copies the numbers and the app reads the clipboard.

**Why.** The owner asked for the app to connect to Apple Health. A website or home-screen web app can't read HealthKit; only a native iOS app can, and that needs a Mac, Xcode and an Apple developer account. A Shortcut is free, runs on the phone, and can send Health data on a schedule without the user opening anything. Asking a non-technical owner to set a server variable was a blocker, so the app makes the key itself. A hash is enough to check a key, so a database leak doesn't reveal it. The format is forgiving because Shortcuts turns numbers into text in ways that vary, and a strict format would fail silently on a phone where nobody sees the error. We can't ship a ready-made Shortcut file (signing one needs an Apple device), so the steps are written out in the app. The paid Health Auto Export app remains supported but isn't required.

### D-049: Food totals from Apple Health are shown, not used to recalibrate targets

**Decision.** Calories and protein that a diary app wrote to Apple Health arrive with the nightly Shortcut and appear on the hosted app's Nutrition page, labelled as coming from the food app and "as of the last sync". They are not merged into the in-app food log, and adaptive expenditure (the weekly target recalibration) still uses only food logged in the app.

**Why.** The Shortcut runs at 9 PM, so a day's total can miss a late dinner or snack. Adaptive expenditure would read that as eating less than you do, estimate a lower maintenance and lower the calorie target, which errs in the unsafe direction for a beginner. Keeping one source per number also avoids double counting when someone logs the same meal in both places. If a reliable way to send yesterday's complete total appears, this can be revisited with a DECISIONS entry and tests.

### D-050: Claude reads the app's data through a read-only MCP connector

**Decision.** The hosted app is a remote MCP server at `/api/mcp` with seven read-only tools (today, week, recent workouts, progress, health trends, nutrition, plan changes). Claude signs in with OAuth 2.1: dynamic client registration with a signed, stateless client id, authorization code with PKCE (S256 only), one-hour access tokens and rotating refresh tokens. The owner presses Allow on the app's own consent page; until then the connector is off. Settings → Claude app shows the address, the connected apps with Disconnect, and "Turn off and disconnect everything"; three permissions narrow what may be read. Codes may only go to Claude's callback or a loopback address. Private health notes, screening answers, memories and credentials have no tool. No tool changes anything.

**Why.** The owner asked for a personal trainer he can talk to, and the threads he shared showed people getting the most from Claude when it could see their real training data. A connector gives his own Claude app that view without the app paying for an AI key, and it works in the Claude phone app he already uses. Read-only keeps the rule that a model never decides plan changes or numbers: Claude can explain the plan and the numbers, while changes stay in the app where the deterministic rules and the decision log apply. The server's instructions carry the app's rules (no nuts, no diagnosis or supplements, red-flag symptoms mean stop and get help, estimates labelled, no invented classes), but Claude is outside the app, so those are instructions, not guarantees; the consent page and docs say so. We wrote the protocol handler by hand (about 150 lines) instead of adding the MCP SDK, because the app needs only tools and JSON replies, and fewer dependencies is less to audit. Access tokens name their sign-in row so Disconnect takes effect at once rather than when the token expires.

### D-051: Apple Health can be the only source; clinical records are not imported

**Decision.** Workouts that Health Auto Export sends (its `data.workouts`, version 1 or 2) are stored like any other workout and tick off the matching planned session, along with cardio fitness (VO2 max) and body fat percentage from the metrics. Peloton rides that reach Apple Health are kept when the Peloton connection is off. When it is on, they are skipped, and a later Peloton sync turns a ride that already came from Apple Health into the Peloton record in place, so the planned session it completed stays linked and nothing is counted twice. Clinical health records, medications and symptoms are not imported.

**Why.** The owner wants everything to come from Apple Health instead of entering it twice, and Peloton already writes every ride and class to Apple Health, so a Peloton password is no longer needed to keep the plan honest. Peloton's own record has more detail (output, cadence, the class), so it wins when both exist. The coach may not diagnose or act on medications (AGENTS.md), so clinical records would put the most sensitive data on a hosted database without changing anything the app does; as far as we can tell from its documentation, Health Auto Export doesn't send clinical records anyway. VO2 max and body fat are shown as estimates and don't change targets.

### D-052: The phone sets the time zone

**Decision.** The profile's time zone starts as the server's `APP_TIMEZONE`. On the first visit to any app page, the browser compares its own zone with the profile's; if the profile still has the server default and the phone is elsewhere, it saves the phone's zone. A zone chosen in Settings (anything other than the default) is never overwritten, so travelling doesn't move your days. Settings → You shows the zone and offers the phone's when they differ. Time zone names are checked against the runtime's list before saving. Dates shown by client components are formatted with the profile's zone, never the browser default, so server and phone render the same text.

**Why.** Nothing set the zone, so a hosted account ran on New York time wherever the owner lived, and every "today" (plan, steps, food, briefings) rolled over at the wrong hour. Asking the owner to type a zone is a chore he shouldn't need; the phone knows. Putting the owner's zone in the repository or a server variable would record where he lives in a public place, which the phone-side approach avoids.

### D-053: Read every useful Apple Health number, store it, decide with few

**Decision.** The Apple Health readers (export.xml and Health Auto Export) now also store lean body mass, waist, walking heart rate, cardio recovery, breathing rate, blood oxygen, sleeping wrist temperature, blood pressure, resting energy, exercise minutes, stand hours, walking and running distance, deep and REM sleep, sodium, saturated fat, sugar and water. One table (`src/integrations/apple-health-metrics.ts`) names, converts and range-checks each number for both readers. Health Auto Export names are accepted in every spelling known to have been used; an unknown name is ignored rather than guessed. Progress shows the newest reading of each, labelled measured, estimated or logged, in a compact list under the main tiles. None of them changes the plan or targets yet.

**Why.** Apple Health is the primary source, and the owner shouldn't have to pick metrics by hand ("select all" now works). Storing first and deciding later lets readiness and the data-quality view build on real history once they ship, each with its own tested rule. Using a number in a decision before there is a validated rule for it would be guessing.

### D-054: Body signals on Today inform the check-in, never replace it

**Decision.** Today shows "Your body today": heart rate variability, resting heart rate and last night's sleep compared with the owner's own last 30 days (`core/training/body-signals.ts`). HRV uses a 3-day average on a log scale against mean − 1 SD; resting heart rate is high at the average + max(5 bpm, 2 SD); sleep is short under 6 h or 1.5 h under the usual. Nothing is judged before 14 days of readings, and the card says how many it has. One sign off says "go by how you feel"; two or more suggest an easier session or rest. The card is labelled an estimate, opens its numbers only when something is off, and is hidden during a safety hold. It does not change the plan: the morning check-in still decides through readiness.ts.

**Why.** The coach collected HRV, resting heart rate and sleep but used only resting heart rate, against a fixed 7 bpm rule. Personal baselines are how HRV-guided training works in the research (Plews 2013, Javaloyes 2019), and they suit a beginner whose numbers will drift as fitness improves. Apple Watch HRV is sampled irregularly and is noisy, so a single reading must not move the plan; keeping the person's own judgement in the loop avoids false alarms costing trust, and a wearable never overrides how he actually feels.

### D-055: A data check instead of a data-quality score

**Decision.** Settings → Data check lists each kind of data the coach relies on with a plain status: OK, patchy (too few of the last 14 days), stale (stopped arriving) or missing, each with the specific fix. Thresholds are per stream: steps and active calories need 12 of 14 days, sleep, resting heart rate, HRV and the food log 10, weight 4 with up to a week between weigh-ins, workouts only something in the last 10 days. Days where two sources disagree beyond a tolerance (1 kg of weight, 20% of steps or sleep, 5 bpm) are listed with the reading the app uses: the first weigh-in, otherwise the more complete total. Today shows one line when Health Auto Export has been silent for 36 hours.

**Why.** A single "data quality score" would be an invented composite. Named statuses with the reason and the fix tell the owner what to do, and make it visible when a trend rests on thin data. Health Auto Export only sends while the phone is unlocked, so silent gaps are the most likely failure and deserve a nudge where he looks every day.

### D-056: Lab results are opt-in, encrypted, shown as reported and kept out of decisions

**Decision.** The history import can also read lab results from the `clinical-records/` FHIR files in Apple's `export.zip`, only when the owner ticks "Also bring in lab results". The phone reads them (`src/integrations/fhir-labs.ts`: laboratory Observations, DSTU2 or R4; entered-in-error and cancelled results skipped; comparators such as "<0.5" kept as text) and sends only the test name, LOINC code, date, result, unit, the lab's range and flag, and the reporting lab. The server stores each result encrypted (`lab_results.payload_enc`) with an HMAC of its identity as the duplicate key, so re-importing adds nothing and the stored key reveals nothing. Progress → Lab results groups them by test, newest first, with earlier results, the lab's own range and where the result sits against it in plain words ("Above the lab's range"), never an interpretation. Results are in the data export, removed by "Delete health data" or the page's own delete button, re-encrypted by key rotation, and not available to the Claude connector. No rule, target, plan or briefing reads them.

**Why.** The owner asked for everything in Apple Health, including Health Records. Labs are the most sensitive data in the app, so they get opt-in, encryption and the narrowest use: a long-term view he can bring to his clinician. Explaining what a result means, or letting it move training or food, would be medical judgement (CLAUDE.md, AGENTS.md). Comparing a number with the range the lab itself printed is arithmetic, not diagnosis, and it is how the lab report already reads. Medications in the same folder are left for later.

### D-057: The past year arrives through Health Auto Export, not a file

**Decision.** History comes through the Health Auto Export automation that already syncs every hour. While the coach has less than 30 days of Apple Health, Settings → Apple Health shows "Send your past year, once" with the exact Manual Upload steps and the Start and End dates to type, and Today shows one line pointing there. Any send that reaches back more than a week counts as a history fill, so the prompt goes away by itself, even for someone with little history to send. The recommended automation settings are Date Range "Default" (yesterday and today, so a missed day heals on the next run), hourly, Batch Requests on. Health data is now stored in bulk (1,000 rows per query), so a year in one send finishes well inside the hosting time limit. Apple's export file stays, under a section named for what only it can do: lab results.

**Why.** The owner asked for history to be automatic rather than something else to do. Apple lets no server read Health; only an app on the unlocked iPhone can send it, so one tap in the app already installed is the least work possible. The export.zip route needed the Health app, Files and a file picker, and was the reason history never arrived. Storing one row per query would have taken minutes for a year on a hosted database and timed out.

### D-058: One reconciliation for every number

**Decision.** `core/analytics/reconcile.ts` decides the one value for a day and kind, and every consumer (Today, Progress, body signals, readiness, nutrition, the data check and the Claude connector) reads through it. Daily totals keep the most complete source, and a re-send from the same source can no longer lower a stored total. Sleep prefers a de-duplicated total. Readings such as resting heart rate and HRV take the most trusted source, then the newest write, never the largest. Totals below a floor (under 100 steps, 0 food calories) mean "not recorded". Weight takes a typed weight first, then the earliest weigh-in. Health Auto Export nights are dated by their wake-up day. The sync records Health Auto Export's Date Range, and the data check warns when it is "Since Last Sync", which sends days in pieces. HEALTH_ALGORITHMS.md lists the data each rule needs.

**Why.** `health-days.ts` took the larger value for everything. That was right for totals but wrong for readings: the higher resting heart rate of two sources made baselines look worse and could flag a bad day that wasn't. Other code read raw rows in its own way (the last row, or the first), so two screens could disagree about the same day. A phone left on a desk produced "40 steps" days that counted as real data. And a send covering only part of a day could replace the whole day's total. The coaching engine built next depends on these numbers being right.

### D-059: One daily plan answers Today, and it never outranks the check-in or safety

**Decision.** `core/coach/daily-plan.ts` turns everything the coach knows into one plan for the day: a mode (train, easier, recover, rest, done, paused), a one-line headline, minutes, effort as a word plus the 1–10 range and the talk test, the reasons, what changed since yesterday, a shorter option, a recovery option, one food priority, one everyday habit, a checklist and what the coach doesn't know yet, each with a fix where there is one. `server/services/daily-plan.ts` assembles its input from reconciled data (D-058). Precedence is fixed: a safety hold pauses everything; then a finished workout or rest day; then this morning's check-in (red → recover, yellow → easier); only without a check-in can a low body signal or a hard yesterday (effort ≥ 8 or soreness ≥ 6) suggest the short, easy version, and the plan says the check-in decides. After five or more days off the short version is the restart, with nothing to make up. A pending medical clearance caps effort at easy. Nothing in it can make a session longer or harder than the training plan. The food priority is the first of: no targets, too few logs (log one meal), protein under 80 % of target, fiber under 70 %, calories over 115 % ("nothing to make up for"), otherwise a simple dinner rule; it never suggests eating less. The habit is the first of: short sleep (7-night average under 6.5 h), low steps (under 7,000 with a step goal), desk breaks on a workday, daylight on a day off. The step goal is the person's own 7-day average plus 1,000, rounded to 500, between 3,000 and 10,000, and needs four days of steps. Today now opens with this plan, then the check-in, the checklist, the workout, the two habits, food so far, the menu, body signals and "What the coach doesn't know yet" with the sources; the separate sync and history nudges are folded into that list. The morning push shows the same headline and first reason.

**Why.** Today had grown into a stack of cards (body signals, nudges, check-in, workout, food, menu, recovery tips, objective) that each answered part of the question, so the answer depended on reading all of them. Coaches lead with the decision and its reason, then the details; a beginner with little time needs the decision in five seconds and a way out (shorter or gentler) that still counts. Keeping wearables subordinate to the check-in follows D-054: Apple Watch HRV is noisy, and a watch that overrode how he feels would cost trust. There is no readiness or recovery score; each reason names the facts it used. Step goals start from his own average because the benefit of steps rises most steeply at low counts and a fixed 10,000 is arbitrary for a beginner (Paluch 2022). Listing what is missing keeps a confident-looking plan from being mistaken for a complete one.

### D-060: Audit fixes: safe error text, durable sign-in limits, nothing sensitive through the connector

**Decision.** An audit of security and correctness (December 2026) led to these rules. Every logged or returned error passes through `safeErrorMessage()`, which turns database errors into "Database error (code)". Failed sign-ins and setup attempts are counted in `audit_log` (IP as a keyed hash) and checked before scrypt runs. The post-sign-in address is resolved against the site's own origin. A `GET` never generates or writes. The connector reports a safety pause without its reason. Refresh-token reuse detection was considered and left out (SECURITY.md, known gaps).

**Why.** drizzle puts every bound value into its error message, and `route()` logged and returned that message, so one failed insert of a check-in note or a food log would copy health data into Vercel's logs. The in-memory limiter counted per instance, and Vercel runs several instances that restart often, so the passphrase, the only barrier, had a weaker limit than documented. The other fixes close specific paths found in the audit: a tab character in `next` that the URL parser strips, and symptom text in plan rationales that the connector forwarded to Anthropic.


### D-061: Audit fixes: the numbers a coach would catch

**Decision.** The correctness half of the December 2026 audit changed these rules. A red morning check-in on a rest day makes the day "Rest and recover", with no step goal. The readiness a check-in applied is stored on the check-in (`checkins.readiness`, `readiness_note`), and the plan reads it back instead of recomputing it from data that may have changed since; a second yellow check-in doesn't ease the same session twice. When the effort drops, the 1–10 range and the talk test drop with it, for every kind of session. Within a day, the longest workout claims the planned session, so a 5-minute warm-up doesn't complete a 30-minute ride. Week totals and days off use the profile's time zone. The weekly review covers this week on a Sunday and the last full week on any other day. The 150 kcal weekly limit is measured against the target from a week ago, and the macros are rebuilt from the limited number. Progress counts a moved session once and leaves the unfinished week out of the average. Observed maintenance uses a least-squares slope through the weigh-ins instead of the smoothed trend. A send that is known to carry whole days (an export file, or a Health Auto Export range other than "Since Last Sync") replaces earlier days' totals, so a corrected day can go down; today's totals still only rise. The plan's "last workout" looks back without a 30-day limit.

**Why.** Each was a place where a number could be wrong in a way the owner would notice. The smoothed trend lags a steady loss, so the old estimate read about 55 kcal a day low on perfect data and the target would drift too low. Limiting each recalculation against the last saved target let a week with several recalculations move 300 kcal or more. A warm-up claiming the ride marked a 30-minute session done after 5 minutes. A sick morning on a rest day showed a step goal. Totals that never go down (D-058) were right for partial sends but left a day stuck high after Apple Health corrected it.

### D-062: The coach checks in on its own, whenever something wakes it

**Decision.** The morning note, the evening wrap-up, the Sunday review and a note after each workout are sent without being asked. Vercel's free plan runs one scheduled job a day (about 5 a.m. local), so the coach also catches up whenever something wakes it: every Apple Health send (Health Auto Export sends hourly), opening Today, and that daily run (`jobs.ts heartbeat`, run after the response with `after()`). `core/coach/check-ins.ts dueCheckIns` gives each check-in a window: morning from its time until noon, evening from its time until midnight, the weekly review on its day after its time or the next day for the same week. A row in `app_settings` (`ran:<kind>:<date>`) claims each one, so two wake-ups at once send it once; a check-in already made (by opening Today or the button) is not sent again. Workouts that arrive through Apple Health or Peloton get a note only if they ended in the last 12 hours, so a history fill or a first Peloton sync sends nothing. A Peloton sync also runs on a wake-up when the last one is over two hours old. The evening wrap-up is built from the daily plan (D-059): what got done, nothing to make up for a missed session (with the short version as an offer between 5 and 9 p.m.), a finished list item count, one concrete sleep nudge when the 7-night average is under 6.5 h, and tomorrow's session. The workout note says which planned session it completed (shorter still counts; much longer gets "the planned length is plenty"), compares with similar past workouts, asks for the effort rating and says what's next. After the evening time Today opens with the wrap-up; the workout note shows on Today the day it happened. Quiet hours still hold pushes back (the in-app copy remains).

**Why.** None of the existing check-ins had ever been sent in production: the only scheduled run came before any of their times. A trainer who only speaks when asked isn't coaching; a short note after a workout and a no-guilt evening wrap-up are the moments that build the habit (Lally 2010) and keep a missed day from becoming a missed week. Tying the coach to things that already happen (the hourly Apple Health send) costs nothing and needs no paid scheduler.

### D-063: Getting back on track: one tap on what got in the way, a busy week, a reminder that fits

**Decision.** When a planned workout from the last two days didn't happen (no workout recorded that local day), Today asks once: "What got in the way?" with seven one-tap reasons (no time, too tired, family or kids, sick, sore or hurting, forgot, didn't feel like it). Only the latest miss is asked about. The answer is stored in a new `obstacles` table (one row per planned session) and `core/training/obstacles.ts obstacleReply` gives a fixed reply and at most one action: no time offers a busy week; family offers a reminder time if none is set; forgot always offers to pick or change it; tired mentions the 7-night sleep average when it's under 6.5 h; sick and sore say rest (sore points sharp or joint pain to a clinician if it hasn't settled in a few days); not feeling it gets the five-minute rule. A busy week (`schedule.busyWeekOf`, also on Training → Fitting it in) rebuilds the rest of the current week with every session fitted to the busy-day length (`time-budget.ts`) and ends by itself the next Monday. A workout cue (`schedule.workoutCue`: before work, lunch, right after work, after the kids are in bed, with an editable time) sends one reminder in the two hours after that time, only on a day whose workout is still to do, claimed once per day like the check-ins (D-062).

**Why.** Missing once doesn't undo a habit; the risk is the second miss (Lally 2010). A good trainer asks why and changes the plan to fit, rather than repeating the same plan or piling sessions up. The reasons map onto the two best-tested fixes for a busy beginner: make it smaller (a short session still counts, Ekelund 2019) and tie it to a fixed moment (implementation intentions, Gollwitzer 2006). The answers are also the raw material for coaching memory (next). Nothing here makes a session longer or harder, and nothing is a catch-up.

### D-064: Coaching memory: patterns from his own records, counted, editable, never causes

**Decision.** `core/coach/patterns.ts learnPatterns` looks at the last 8 weeks (workouts in his time zone, planned sessions and whether anything happened that day, answers to "what got in the way", move ratings, effort ratings) and reports only patterns with enough observations: the usual workout time (≥ 5 workouts, ≥ 60 % in one window, with a reminder suggestion), a weekday that slips (≥ 3 planned, ≤ 1 in 3 done while ≥ 50 % of other sessions are; needs 3 weeks of history), the days that work (≥ 80 %), sessions shorter than planned (≥ 5 done, median under 75 % of planned, with a suggested usual length), the most common obstacle (≥ 3 answers, ≥ half), high effort ratings (≥ 4 in 4 weeks averaging ≥ 7.5), moves rated too hard twice, and a favourite Peloton instructor (≥ 3 of ≥ 4 classes, ≥ 40 %). Each shows what it rests on and says "Not a cause." Training → What I've noticed lists them; "Not right" hides one for 90 days, and Settings can bring them all back. Two feed today's plan as one extra reason (a slipping weekday → "the short version is a fine choice today"; high ratings → keep it conversational). The AI coach sees the titles under the existing training-summary permission. The plan itself is never changed by a pattern; changes stay suggestions he makes in Settings or Training.

**Why.** A trainer who's worked with someone for two months knows when they actually train, which days fall apart and why. The app had all of that data and used none of it. Thresholds keep it from guessing from two data points, and labelling each as a pattern with its count keeps correlation from being presented as cause.

### D-065: A guided workout that logs sets and feeds the existing progression

**Decision.** A strength or mobility session that isn't done yet gets "Do it with me" on its page: the warm-up, workout and cool-down one set at a time (`core/training/guided.ts guidedSteps`), with the dose, one cue per set (sets take turns through the move's cues), what he did last time ("8, 8, 7 reps"), a drawing on demand, the easier version one tap away, a timer for timed holds, and a rest countdown that starts by itself after each workout set and moves on at zero. Same sets with rests of a minute or less run as rounds, as the trainer text already says. A reps stepper starts at the target. At the end, logged reps suggest each move's "how did it feel?": 2 or more over on every set → too easy; the easier version or a set 3 or more short → too hard; otherwise about right (timed holds: under 70 % of the time → too hard). He can change any answer, rates the whole session 1–10, and one save (`/api/training/finish`) stores the sets (`set_logs`), the move ratings (D-046's rules then set the next dose) and the workout, which completes the planned session and gets the after-workout note (D-062). The screen stays on while it runs where the browser allows it, and a stop line names the warning signs.

A fix with it: workouts logged by hand for today now get a real start time (now minus their length) instead of noon UTC, so the usual-time pattern (D-064) isn't skewed; older manual logs at noon UTC count as "time unknown".

**Why.** The workout page was a reference sheet: everything was there, but a beginner standing in the living room had to scroll, count and time it himself. Logging reps as you go is how a trainer knows whether to add more; reusing the "how did it feel?" rules keeps one progression system rather than two, and leaves the answer with him. Loads stay as they are (his dumbbells are 3 and 30 lb, too far apart for small jumps), so progression comes from reps, time and harder versions.

### D-066: The Sunday review opens with the coach's read of the week

**Decision.** The weekly review now starts with `core/coach/weekly-verdict.ts weeklyVerdict`: a headline that counts sessions without judgement (a full week; "the habit held" at half or more; "it counts" for less; for none, "nothing carries over, and next week starts fresh"; extra unplanned workouts credited), the streak of weeks in a row with at least one workout (from two weeks), what got in the way that week (the D-063 answers, by count), and one focus for next week: start again with one short session after an empty week; a busy week when "no time" came up twice; the slipping weekday from coaching memory (D-064); the first two sessions when under half were done; "same again" after a full week.

**Why.** The review listed numbers and left the conclusion to him. A coach says what the week meant and the one thing to do next, and the streak is recognition that doesn't depend on perfect weeks (Lally 2010: missing a day doesn't break habit formation).

### Coaching safety and privacy after the application audit

An active exercise hold takes precedence over stored and newly generated coaching. Household allergen warnings must match the entire sentence. Calculated answers and actions stay together on the server. The model can give qualitative guidance for open-ended questions, with only selected summary fields. This limits conversational context and may reject benign numbers, but prevents rewriting a calculated target. Backup attempts do not advance the reminder until sharing succeeds or the user confirms the download.

### D-067: A beginner-proof restart, lengths Peloton films, one thing a day, a library that stays current

**Decision.**
- **Class lengths.** `core/training/class-lengths.ts` lists the lengths Peloton films per discipline; every planned ride, deload ride and swap is rounded down to one. Cycling uses 5, 10, 20, 30, 45, 60, 75 and 90 minutes. Level 1's rides are 10, 20 and 10 minutes, level 2's 20, 10 and 20, and the recovery rides in levels 3 and 4 are 10 minutes. Weekly volume still rises within `volumeIncreaseAllowed`.
- **One thing a day.** Up to `FOCUS_UNTIL_LEVEL` (2), stretching is planned only on a day with nothing else; a ride day keeps its post-ride stretch.
- **Other workouts.** Easy and recovery rides offer a beginner yoga flow beside the walk and low-impact cardio swaps. Swaps and extras show a real class from the library (`peloton_api` only, with its link) when one fits, else the search steps. Walk swaps exclude power walks, hikes and walk-run intervals.
- **Library.** `CATALOG_PLAN` adds cardio, beginner strength and yoga, low-impact and beginner rides and the newest low-impact rides. Each browse call is one batched upsert; a run stops after 35 s and saves a cursor so the next daily run resumes; after a full pass, classes unseen for 45 days are removed unless a planned session points at one.
- **Fresh start.** `services/fresh-start.ts startFresh` (Settings → Your program, typed confirmation): level 1, week 1 from today, no carried deload or review, busy week cleared; planned sessions before today that never happened are deleted; the starting weight becomes the latest weigh-in of the last 14 days (or the next one). Workouts, weigh-ins, health metrics, food and check-ins are untouched; full deletion stays under Privacy.
- **Weight trend.** After more than 21 days without a weigh-in the trend restarts at the next weigh-in, and changes, noise and the weekly rate use only the current run.

**Why.** The owner asked for these directly. 15-minute rides are scarce in Peloton's library, so the plan sent him hunting; Peloton's other guided classes weren't offered as real classes; the library could go stale (and a daily run of one insert per class risked the hosted time limit); and someone who signs up and then doesn't train needs a way to start over without the abandoned plan counting against him. The weight trend fix came from an audit: one new weigh-in after a long gap moved a months-old average by a tenth, which could show a loss that didn't happen. Deleting data isn't needed for any of this: a restart that clears the abandoned plan and resets the baselines does it while keeping every measurement.

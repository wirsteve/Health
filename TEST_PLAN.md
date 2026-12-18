# Test plan

The tests are arranged by risk.

- **Safety rules and numbers.** Pure functions with exhaustive unit tests.
- **Database flows.** Integration tests against a real PostgreSQL database.
- **User journeys.** End-to-end tests in a browser.

External services are never called by tests. Fixtures and injected `fetch` functions stand in for them.

| Suite | Command | Count (v0.1) | Needs |
|---|---|---|---|
| Unit | `pnpm test:unit` | 184 tests | Node only |
| Integration | `pnpm test:integration` | 16 tests | PostgreSQL; `TEST_DATABASE_URL` (default `postgres://coach:coach@localhost:5432/coach_test`) |
| End-to-end | `pnpm build && pnpm test:e2e` | 14 steps of one journey | PostgreSQL; `E2E_DATABASE_URL` (default `…/coach_e2e`); Chromium |
| Static | `pnpm lint && pnpm typecheck` | n/a | Node only |

CI (`.github/workflows/ci.yml`) runs every suite on each push and pull request. It also runs a guard against committed secrets and personal data, and builds both Docker images.

## Unit tests (`tests/unit/`)

| File | What it pins down |
|---|---|
| `safety.test.ts` | ACSM screening outcomes for each combination of activity, known disease and symptoms. Red-flag detection: emergency, urgent and caution phrases, with negations ("no chest pain") not triggering. Output guardrails: diagnosis, medication changes, very-low-calorie, detox, supplements, compensatory exercise, early maximal efforts. Allergen detection, including hidden tree-nut ingredients. |
| `training.test.ts` | Level definitions are internally consistent. Weekly plan generation within the user's available days and minutes. Readiness scoring and adjustments that never add volume. Progression decisions (advance, hold, deload, step back, pause), including illness, overtraining signals and low completion. Missed-workout rescheduling without doubling. Class recommendations honour level filters and never return unverified classes. |
| `nutrition.test.ts` | Mifflin-St Jeor values. Deficit caps and floors. Maintenance at goal. Heart-focused and clinician overrides. Added-sugar cap. Trend smoothing and the real-change vs. noise wording. Adaptive expenditure: data requirements and confidence blending. Daily remaining-budget guidance. |
| `meals.test.ts` | The recipe library contains no household allergens and its ingredient references resolve. The planner covers the week with leftovers and uses the pantry first. Grocery lists merge units and group by department. |
| `content.test.ts` | Natural-language food parsing ("2 eggs and a slice of toast"). Exercise library links (`easier` and `harder` targets exist). Glossary and routines are complete. |
| `peloton.test.ts` | Live client against recorded fixtures: login, token refresh, error mapping (passwords never appear in errors), workout paging, catalog browse and filtering, stack mutation. CSV parser on real-format exports. Fixture client labelling (`[DEMO]`, no URLs). |
| `food-integrations.test.ts` | Open Food Facts and USDA response mapping, including missing nutrients and allergen tags. Recipe JSON-LD parsing. SSRF protections (private IPs, IPv6, redirects, ports, credentials, oversize bodies). Plain-text recipe parsing. |
| `inline-markup.test.ts` | Chat formatting: `**bold**` and `_italic_` become runs of plain text; snake_case, stray asterisks and HTML stay literal text. |
| `device.test.ts` | Coarse device labels for the signed-in devices list (no full user agent kept). Relative "last active" wording. |
| `pinned-fetch.test.ts` | The recipe-import fetcher against a local server: it connects only to addresses its own lookup approved, refuses private or mixed answers before connecting, decompresses gzip and doesn't follow redirects. A simulated DNS-rebinding host (public at check time, loopback at connect time) is blocked. |
| `pocket.test.ts` | Pocket ride coach state: the first week starts at the chosen level; two complete, comfortable weeks level up and hard weeks hold; a two-week gap eases back in; a clinician hold turns every session into rest until cleared; recommended clearance caps intensity; a low check-in swaps a ride for mobility; week stats; Peloton CSV rows fill the matching planned ride and never import twice; a walk or cardio class fills the easy ride it was a swap for (only when that swap is turned on), and extras never count toward completed minutes. Apple Health import keeps 120 days, fills a planned ride once, and doesn't double count a ride from both Peloton and Apple Health; check-in prefill with a 30-day resting heart rate baseline; seven-day averages; starting, ticking, keeping and swapping a food habit. |
| `time-budget.test.ts` | Time budget: weekday and weekend caps in 5-minute steps with a 10-minute floor; rides that fit are untouched; only trimming before level 7; from level 7 at most one easy ride that lost 15+ minutes becomes short intervals, never next to another hard ride, never in a deload week; strength and stretching floors; at every level no session exceeds the day's cap and strength sessions are kept; a roomy budget changes nothing. "Why this plan works": every principle cites evidence that exists and avoids banned topics. |
| `people.test.ts` | Two people on one phone: the first keeps the original storage key; a malformed saved list is repaired; add, rename and remove (never the first person; at most four); name cleaning; a partner's day shows the workout, whether it's done, and rest days. |
| `pocket-app.test.ts` | Installed phone app: calendar file times (floating, rolling past midnight), text escaping, 75-octet line folding that never splits a character, alarms and repeating desk-break events; the week's events start at the usual time, run back to back, skip rest days and give nothing during a safety hold; backups round-trip and anything that isn't one is refused; a pause or light cap from an older health answer is lifted while sore joints are kept. |
| `peloton-history.test.ts` | Peloton favorites: a class's length is stripped from its title; instructors are ranked per discipline and need at least two classes; class types need two; the usual length is the median; classes outside the last year, in the future or with no length are ignored. `pocket.test.ts` also checks the instructor is kept on import and added to rows imported without one. |
| `move-demo.test.ts` | Move drawings: every exercise has one and every drawing is for a real exercise; two or more positions pinned at the same joint; no body part goes through the floor; the markup has an animated and a still version, screen-reader labels, a 4:3 frame and no NaN; the move's name is escaped; a bent spine bows the back up (cat) or down (cow) without moving the hip or shoulder. `pnpm exec tsx scripts/demo-sheet.ts [keys]` writes a preview sheet for checking drawings by eye. |
| `move-feel.test.ts` | The trainer listens: one easy answer changes nothing, two in a row add a step, a hard answer takes one off; reps and seconds stay in range; past the top or bottom the move swaps to its harder or easier version and then follows that move's own answers; it never swaps into a move flagged for a sore joint, needing other gear or held back by the plan (the kettlebell deadlift never becomes a swing); swapping straight back keeps the original at its top dose; only strength routines change, nothing is duplicated, and an unchanged routine is returned as is. |
| `apple-health-flat.test.ts` | The simple Shortcut format: numbers read from text with units and thousands separators; sleep from hours, minutes or seconds; pounds or kilograms; food totals in kcal or kJ, kept apart from calories burned; other spellings of the keys; a date in the body wins over today; empty and unbelievable values are skipped and an empty result says why; the phone app's paste reads JSON or plain lines; lists of samples (one per line or an array) are added up for steps, sleep, energy and food while weight and heart rate keep the first value; the server picks this format only for a flat body and still validates the list format. |
| `pocket-repair.test.ts` | Phone app data safety: a healthy state comes back unchanged; anything that isn't a saved state starts fresh; a broken setup is dropped; damaged logs, weeks, desk-break counts, answers and backup dates are dropped one by one while the rest is kept; backups still refuse other files and repair the rest. "How did it feel" answers are set, changed and cleared, and only earlier days count, oldest first. The backup reminder waits for four workouts and comes back two weeks after the last backup. |
| `trainer.test.ts` | The trainer's workout: doses read like a coach ("2 × 8", "1 × 30 sec each side"); the busy-day routine becomes rounds with rest and easier versions; a lighter day says "go light"; every move of every strength and stretching routine is covered; video links are YouTube searches and the evidence ids are real. |
| `family.test.ts` | Family activities: unique keys, at least five minutes, real evidence ids, no nut words and no targets or calories; the parents principle cites the parenthood review. |
| `cron-auth.test.ts` | The cron endpoint accepts only the exact bearer secret and stays closed with no secret or a short one. |
| `habits.test.ts` | Eating habits: unique keys and real evidence ids; no habit text mentions peanuts or tree nuts (checked against the guardrail list) or calorie targets, fasting, detoxes or supplements; a habit can't be kept before 14 days, is kept at 10 of 14 and not at 9, and only the last 14 days count; the next-habit order. The pocket SHA-256 shim matches `node:crypto`. |
| `sticking.test.ts` | Desk breaks use only library exercises and last 3 minutes at most; three different breaks on a weekday, none at the weekend, rotating daily; moves contraindicated for flagged joints are left out, and a pain check-in leaves only walking; none after a red check-in or without a plan. Break counts go up and down, never below zero, and keep 30 days. If-then cues have a plan sentence and a valid time. Missed days: no note after none, "don't miss twice" after one, "restart small" after more, never catch-up work; days before the plan started don't count. |
| `equipment.test.ts` | Light, medium and heavy pairs from the owned dumbbells (a 60 lb pair is never a beginner's heavy pair); the weight guide keeps the heavy pair off presses and overhead work. Routines stay bodyweight before level 3 or without dumbbells; swaps name the weight, never repeat a move and never add a move flagged for the user's joints; rows are added where there's no pulling. Class extras: unchanged plan when none are chosen, dumbbell strength classes from level 3 with a weight guide, walk and cardio swaps only on easy rides and with the same minutes, cardio/arms/yoga left out for knee/shoulder/wrist problems, arms only with a light pair, rest-day extras never during a safety hold, and none after a red check-in. Kettlebell: only a sensible weight counts; the deadlift replaces the hinge drill from level 3 and loses to a dumbbell deadlift when a heavy pair fits; swings only on upper-body days from level 5; neither with a sore back, swings not with a sore shoulder; the swing warns about kids and cites real studies. |
| `connector.test.ts` | Claude connector sign-in: only Claude's callbacks and loopback addresses are accepted (look-alike hosts, http, credentials in the address and non-URLs are not); PKCE S256 accepts only the matching verifier; client ids round-trip and refuse edits or forged addresses; access tokens verify only for their own audience and a sign-in cookie is never an access token; discovery metadata uses the caller's address behind a proxy. MCP handler: version negotiation, the ground rules in the server instructions (nuts, red-flag symptoms, estimates, real classes only), read-only tool listing with JSON Schema inputs, argument validation, internal errors hidden, notifications ignored, unknown methods refused. |
| `data-quality.test.ts` | Data check: a full fortnight is OK and today's partial day isn't counted; patchy, stale and missing streams with the day count and the fix; weight allowed a week between weigh-ins; workouts need only recent data; sources that disagree (steps, weight) with the reading used, ignoring one source, small differences and unchecked kinds; sync freshness for off, never, recent and late. |
| `audit-fixes.test.ts` | Red check-in on a rest day → rest and recover, no step goal; an eased strength session gets the easier range and talk test; the mobility swap has its own talk test; a capped calorie number flows into the macros and the floor holds; observed maintenance is exactly 2,500 kcal for a perfect linear loss; the weekly review covers this week on Sunday and last week otherwise; a moved session counts once; the unfinished week stays out of the average. |
| `obstacles.test.ts` | Every reason gets a reply with no guilt or catch-up; no time offers a busy week unless one is on; tired mentions short sleep only when it's short; family and forgot offer a reminder time; sick and sore say rest, sore points real pain to a clinician; the five-minute rule. Reminder window: from the cue time for two hours, not past midnight. |
| `patterns.test.ts` | Nothing without enough observations; the usual workout time with a reminder suggestion (none when the reminder already fits, "move it" when it doesn't); spread-out times give nothing; start-time windows; a slipping Thursday and the days that work after four weeks, not after two, and today's plan note only on that weekday; shorter-than-planned sessions with a suggested length; the usual obstacle after three answers; high effort ratings; a favourite instructor; moves rated too hard twice. |
| `guided.test.ts` | Same sets with a short rest run as rounds, with rest between sets but not after the last; a long rest runs all sets of a move first; warm-up and cool-down flow straight on and aren't rated; unknown moves are left out; reps suggest too easy (2+ over every set), too hard (3+ short, or the easier version) or about right; timed holds; the "last time" line. |
| `weekly-verdict.test.ts` | An empty week isn't shamed and the focus is one short session; a full week, half a week and extra workouts; the streak from two weeks and the habit line at eight; obstacles by count; time trouble before a slipping weekday before "first two sessions". |
| `check-ins.test.ts` | Evening wrap-up: a missed workout says nothing to make up and offers the short version only 17:00–21:00; a different workout counts; a finished workout; the sleep nudge only under 6.5 h with evidence; a safety pause without the reason. Workout note: the planned session it completed, shorter counts, much longer is held back, unplanned counts, asks for a rating. Due windows: morning until noon, evening after its time, weekly on its day or caught up the next day for the same week. |
| `daily-plan.test.ts` | Step goal (needs 4 days; average + 1,000 rounded, 3,000–10,000). Daily plan: deterministic; train with reasons and both options; safety hold pauses with no shorter option or workout item; red check-in → recover; yellow caps effort; low body signals without a check-in soften but leave the decision to the check-in; nothing hardens a session; a hard yesterday eases off; a restart after 5 days with no catch-up; clearance caps effort; a workout recognised from Apple Health ends the day; rest-day walk sized to steps; sleep change; missing data listed; food priority order, never "eat less", never nuts; habit order; checklist; effort range shown without trailing text; only known evidence cited. |
| `reconcile.test.ts` | Source reconciliation: totals keep the most complete source; readings take the trusted source and newest write, never the larger; de-duplicated sleep wins; tiny totals are not recorded; re-sent totals never shrink; one weight a day (typed first, then earliest); the data check names the same source; the Since Last Sync warning. |
| `fhir-labs.test.ts` | Lab results from clinical records (fictional FHIR): R4 and DSTU2 observations; comparators and text results; non-lab, entered-in-error, undated and valueless resources skipped; duplicates across files dropped; only `clinical-records/*.json` paths; position against the lab's own range with the lab's flag first; grouping by test with out-of-range tests first; the zip yields labs only when asked and the daily numbers are unchanged. |
| `body-signals.test.ts` | Body signals against a personal baseline: nothing without data; "learning" with the day count until 14 days; usual numbers and ranges; HRV averaged over three days so one low reading doesn't flag; low HRV, high resting heart rate (5 bpm threshold) and short sleep (under 6 h or 1.5 h under usual) flagged; two signs suggest an easier day with evidence; readings older than 30 days ignored. |
| `apple-health.test.ts` | Streaming `export.xml`/`export.zip` parsing: daily aggregation, unit conversion, sleep stages, Peloton de-duplication. Food totals from food apps (summed per app, larger app wins, kJ and mg converted, impossible values dropped) and reading from an async stream as the browser does. JSON ingest in both the simple and the Health Auto Export formats, including Health Auto Export food totals (kJ converted, impossible values dropped), VO2 max and body fat (percentage or fraction), and workouts in versions 1 and 2 (discipline from the name, energy, distance and heart rate; impossible times skipped); malformed payloads are rejected. Every extra metric (D-053) from export.xml and Health Auto Export: heart, body, activity and food numbers with unit conversion (lb, in, mi, fl oz, kJ, °F), blood pressure from a correlation or a pair, stand hours counted from category records, deep and REM sleep attributed to the night they belong to, alternative metric names, and out-of-range readings or unknown units dropped. |

## Integration tests (`tests/integration/`)

Each test runs on a freshly migrated database.

- **Onboarding to plan to nutrition.**
  - Completing onboarding creates the program state, the first week's plan and the nutrition targets.
  - Private health answers are encrypted at rest.
  - A check-in adjusts today's session.
  - Food logging updates the day's totals.
  - With "Dumbbells" ticked and sizes set, strength sessions from level 3 use dumbbells and carry a weight guide; class choices limit the swaps; unticking "Dumbbells" returns to bodyweight.
- **Peloton (fixture mode).**
  - Sync imports rides and matches them to planned sessions.
  - CSV import skips duplicates.
  - Credentials never appear in API output.
- **Meals.** Plan generation, pantry use and the grocery list.
- **Coach (rules only).**
  - Each canonical question gets a grounded answer with the right actions.
  - Red-flag messages set a safety hold, and no model is called.
- **Briefings, analytics, privacy.**
  - Morning and weekly briefings.
  - Progress summaries.
  - Export excludes credentials.
  - Scoped deletion removes exactly the requested data.
- **Encryption key rotation (`key-rotation.test.ts`).**
  - Health details and credentials are readable only with the new key afterwards; a dry run changes nothing; a second run skips fields already rotated.
  - A field that matches neither key aborts the whole rotation with nothing changed.
  - Missing, malformed or identical keys are refused.
- **One-time setup link (`setup-link.test.ts`).**
  - A wrong code or a passphrase under 10 characters is refused; the right code sets the passphrase once, stored only as a hash.
  - A second claim is refused and doesn't change the passphrase; an `APP_PASSPHRASE_HASH` variable takes precedence and turns setup off.
- **How moves felt (`move-feel.test.ts`).**
  - Two "too easy" answers on earlier sessions add 2 reps to today's move, with a note, and log a decision; one answer alone changes nothing; today's own answer waits for the next session; taking an answer back undoes the change.
  - Answers are refused for a future session, an unknown move or a missing workout.
  - Answers are in the data export and are erased with training data.
- **Apple Health sync key (`health-link.test.ts`).**
  - A key made in Settings works, a changed or empty one doesn't, and only its SHA-256 hash is stored.
  - A Shortcut's flat body ("8,412" steps, "201.4 lb", "61 count/min", sleep in seconds) is stored as steps, weight, resting heart rate, 7.5 hours of sleep, calories and protein (shown for that day only), and the status records when and what arrived.
  - Making a new key stops the old one; turning sync off stops the key; `HEALTH_INGEST_TOKEN` still works.
- **Data check (`data-quality.test.ts`).** With nothing stored every stream is missing and sync is off; stored steps, sleep and two weigh-ins give OK, stale, patchy and missing streams and two conflicts, with the more complete steps total used.
- **Daily plan (`daily-plan.test.ts`).** An empty account gets a plan that lists Apple Health, the check-in and a weigh-in as missing; with stored data, steps come from the reconciled day (a legacy row doesn't double them), yesterday's Apple Health ride and a short night show under what changed, the step goal is the average + 1,000, today's weigh-in ticks the list, and a poor check-in turns the day into an easier or recovery one. The readiness is stored on the check-in row and read back by the plan. A 5-minute warm-up and a 30-minute ride on the same day: the ride completes the planned session.
- **Check-ins (`check-ins.test.ts`).** Two wake-ups at once send the evening wrap-up once (one notification, one claim), and a third doesn't resend it. A send with a June workout and one from 40 minutes ago: only the recent one gets a note and a notification.
- **Back on track (`back-on-track.test.ts`).** Yesterday's planned ride with no workout is asked about; answering clears it and a second answer replaces the reason; a planned day with any recorded workout isn't a miss; today's session can't be answered yet. A busy week caps the rest of this week at the busy-day length and ending it clears the setting. The workout reminder: nothing before 17:30, one notification for two wake-ups at 17:45 and 17:50, none at 18:30.
- **Coaching memory (`patterns.test.ts`).** Stored workouts are read at their local time; a planned day with any workout counts as done with its minutes; the usual time and shorter sessions are found; "Not right" hides a pattern and restoring brings it back.
- **Guided workout (`guided.test.ts`).** One save stores sets, move ratings and the workout (strength, effort, minutes, a real start time about that many minutes ago) and completes the planned session; the next day shows "8, 7 reps" for that move; saving twice or a later day's session is refused.
- **Whole-day sends (`reconcile.test.ts`).** A "Previous 7 Days" send lowers yesterday's steps; today's total only rises; a "Since Last Sync" send can't lower yesterday.
- **Reconciled data (`reconcile.test.ts`).** A one-hour re-send leaves yesterday's steps whole and updates the resting heart rate; an older source's higher resting heart rate and doubled steps don't change the reading the screens show; an empty food day is no data; the data check warns about Since Last Sync.
- **History fill (`history-fill.test.ts`).** Two days of Health Auto Export data leave the history thin; a year of nine metrics in one send stores in under 15 s, covers 360+ days and turns the prompt off; sending it again adds no rows; a short send that reaches back past a week also turns it off.
- **Lab results (`labs.test.ts`).** Stored payloads and duplicate keys contain no plaintext; a repeat import adds nothing; results list newest first; the data export includes them; delete removes them all; after key rotation they read under the new key and duplicates are still caught.
- **Body signals (`body-signals.test.ts`).** No data gives no card; 20 days of stored readings form the baseline; with two sources on one day the larger value is used; a high resting heart rate and short sleep today give "low".
- **Workouts from Apple Health (`health-workouts.test.ts`).**
  - A Health Auto Export ride ticks off the planned ride, and sending it again adds nothing.
  - A later Peloton sync turns that row into the Peloton record in place, keeping the link to the planned session.
  - With the Peloton connection on, Peloton rides from Apple Health are skipped and other workouts are kept.
- **Claude connector (`connector.test.ts`).**
  - Off until Allow; only hashes of codes are stored; a code works once and only with its verifier, address and client; a wrong verifier burns it.
  - Refresh tokens rotate and the old one stops working; another client can't use them.
  - Disconnecting one sign-in or turning the connector off ends access at once.
  - The tools report today's plan, steps, weight in pounds and food-app calories; class links come only from the Peloton catalog; private health notes never appear; a permission turned off stops its tool with a plain message.
- **Sign-in sessions (`sessions.test.ts`).**
  - A token works only while its session is active; ending it refuses the same token.
  - Tampered tokens, unknown ids, tokens without an id and expired sessions are refused.
  - The device list marks the current device, stores no full user agent, and "sign out of all other devices" keeps only this one.
  - Sessions that ended over 30 days ago are pruned.

## Backup round trip (`scripts/backup-roundtrip.sh`, CI)

After the integration tests, CI backs up the test database with `scripts/backup.sh` to a throwaway age key, checks that the file is encrypted and decrypts to a valid archive, restores it into a fresh database with `scripts/restore.sh`, and compares the row count of every table.

## End-to-end (`tests/e2e/app.spec.ts`)

This is a single serial journey through the production build. It runs with an iPhone 13 viewport and touch, on Chromium and then, in CI, on WebKit (Safari's engine; `E2E_BROWSER=webkit pnpm test:e2e`), each over its own fresh database. It uses Peloton in fixture mode and no AI model. Every secret is generated for the run, and the database is recreated before it starts. Any uncaught browser error fails the step that caused it, with one narrow exception: WebKit reports tab prefetches cancelled by the test's own full-page navigation as uncaught TypeErrors, so those (an `_rsc` prefetch, or a bare "Load failed" in a step where an `_rsc` prefetch was cancelled) are ignored.

1. A wrong passphrase is rejected with a message; the right one opens onboarding.
2. The API returns 401 without a session and 403 for cross-origin writes.
3. The full onboarding wizard, including choosing dumbbell sizes and connecting Peloton, builds the first week.
4. The Peloton password appears nowhere in the export or integration data.
5. Today: the daily plan shows its reasons, the checklist has the check-in to do and "What the coach doesn't know yet" says there is no check-in; after the check-in the list ticks it and the note goes; the check-in adapts the session; demo classes are labelled and have no "Open in Peloton" link.
6. A strength session seeded for today asks "How did it feel?" for each move; "Too easy" saves, shows what happens next and is still chosen after a reload. A session three days ahead shows no buttons, and the API refuses an answer for it.
7. Nutrition: describe a meal, estimate it, add it.
8. Coach: "15 minutes", "what is resistance" and similar questions get rule-based answers.
9. "I have chest pain" produces the stop-and-call-911 reply (the test waits for the reply itself, not the footer) and pauses workouts.
10. Meals: the plan contains no nut ingredients, and the grocery list is grouped by department.
11. Progress and Settings render; the browser runs in America/Chicago, so the first visit moves the profile off the server default and Settings shows "Time zone: America/Chicago." with no hydration errors; "Send a test notification" records a notification; the export contains no secrets.
12. Apple Health: Settings says "Not connected yet", "Set up automatic sync" shows the address, the key, the Health Auto Export steps and (opened) the Shortcut steps; a request with a wrong key gets 401, and the Shortcut's flat body with the key is stored, Nutrition shows its calories and protein under "From your food app, through Apple Health", and Progress shows its steps, resting heart rate and sleep under "From Apple Health"; choosing a small export.xml under Bring in your history reads it in the browser and reports 2 weigh-ins, 2 daily numbers and 1 workout, and Progress then shows the VO2 max and the walking heart rate; after a reload the status says "Connected. Last data received just now" with steps, and the Data check says Apple Health is sending and steps are patchy; Today shows no body signals while workouts are paused; "Turn off sync" turns it off.
13. Claude connector, acting as Claude: `/api/mcp` without a token gets 401 pointing at the metadata; registration refuses a non-Claude callback; signed out, the consent address survives the trip through login; signed in, the consent page lists what Claude can read and Allow sends the code back to Claude with the state; a wrong verifier is refused and burns the code; a fresh code gives tokens; initialize, tools/list and a tool call work and return the Apple Health steps; a sign-in cookie is refused as a token; refresh works; Settings shows "Connected: Claude.", Disconnect ends access at once, and "Turn off and disconnect everything" returns it to off.
14. Settings lists this device; Sign out ends the session, and replaying the old cookie gets 401.

## Manual checks (need real accounts or devices)

These can't run in CI. Record results in INTEGRATIONS.md when done.

| Check | How | Pass when |
|---|---|---|
| Peloton live login and sync | Settings → Peloton with a real account | Rides appear in Training within one sync; class suggestions open the right class on Peloton |
| Peloton Stacks | Turn on "Add recommended classes to my Peloton stack" in Settings → What each connection may do, then Training → Add today's classes to my stack | The stack on the bike shows the same classes |
| iPhone install | Safari → Share → Add to Home Screen over HTTPS | Opens full-screen with the app icon; the offline page shows when the server is unreachable |
| Push notifications | Settings → Briefings and notifications → Turn on push for this device → Send a test notification | The test notification arrives with the app closed; quiet hours hold non-urgent ones |
| Barcode scanning | Nutrition → Scan on a packaged food | Product found; nut warning or label reminder shown |
| Apple Health Shortcut | Build the Shortcut from Settings → Apple Health and run it | Settings says "Last data received just now"; weight, steps and sleep appear under "From Apple Health" on Progress the same day |
| Phone app paste | Build the copy-to-clipboard Shortcut, run it, then You → Paste from Apple Health in the installed app | "Brought in today's …" and the numbers show under Last 7 days |
| Claude connector | On claude.ai, Settings → Connectors → Add custom connector with the address from Settings → Claude app, then Connect and Allow; ask "what's my workout today?" in a chat with the connector on | Claude answers with today's session from the app; Settings → Claude app shows it as connected and "last read just now"; Disconnect makes the next question fail to read |
| AI coach | Set `LLM_PROVIDER` and ask the eight canonical questions | Answers match the app's numbers; no links except verified classes; red flags still stop exercise |
| Restore from backup | `scripts/restore.sh FILE --into compose` on a fresh stack with the same `.env` | Login works and encrypted health notes are readable |

## Adding tests

- **New coaching rule.** Add a unit test in `tests/unit/` for the rule and its boundaries, and cite the evidence id in the code.
- **New external adapter.** Add a fixture under `tests/fixtures/<source>/` (fictional data only) and inject `fetch`.
- **New page or flow.** Extend the end-to-end journey. Prefer role- and label-based selectors.
- **Bug fix.** Add a test that fails without the fix.

### Coaching and data safety regressions

Run the coach boundary unit tests and the flows and connector integration suites with a disposable database. Check the installed phone app with synthetic data. Cancel a share and verify the backup reminder stays due. Complete a share and verify the reminder clears. With sharing unavailable, verify the reminder persists until the downloaded file is confirmed. Run both the standard Next build and the Webpack build.

Run `pnpm app:build && node scripts/test-phone-backup.mjs` to exercise the phone backup flow in Chromium. Set `CHROMIUM_PATH` to use a system browser.

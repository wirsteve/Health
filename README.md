# Coach

A self-hosted, single-user fitness and nutrition coach for a beginner training mainly on a Peloton Bike+. It runs on your own server as an iPhone-friendly web app. All health data stays in your own PostgreSQL database.

What it does:

- **Training.** It builds an adaptive 52-week roadmap. You move forward when you are ready, not because the calendar says so.
- **Daily adjustments.** A morning check-in tunes today's workout, and soreness or a busy day turns it into a shorter or gentler session.
- **Peloton.** Real class suggestions from your account, each with a verified title, instructor, duration and link.
- **Nutrition.** Calorie and protein targets that recalibrate from your weight trend. Food logging by description, barcode, photo, label, search, recipe or restaurant.
- **Family meals.** Nut-free family meal plans with leftovers, a pantry and a grocery list grouped by department.
- **Coach.** A chat coach and scheduled briefings (morning, after a workout, evening, Sunday review). It answers from built-in rules, with an optional AI model writing from the app's own numbers.
- **Safety first.** Red-flag symptoms stop exercise advice and point to medical care. The AI can't override that.

It is **not** a medical device and does not diagnose, prescribe or adjust medication.

> **Just want the daily workout on your phone?** Install the [phone app](#phone-app-no-server). It needs no server, account or sign-in, and your data stays on the phone.

> **Status.** Personal project, version 0.1. See [What is and isn't verified](#what-is-and-isnt-verified) before you rely on any integration.

## Phone app (no server)

`src/pocket/` builds the coach as one self-contained page that runs the same training rules on the phone. The same code ships two ways:

- **Installable phone app** (`pnpm app:build`, published by `.github/workflows/app.yml` to GitHub Pages at `https://<owner>.github.io/<repo>/`). On iPhone, open the link in Safari, tap Share, then **Add to Home Screen**. Do this before setting up: iPhone keeps a Home Screen app's data apart from Safari's. It opens full screen from its own icon, works with no signal, keeps everything on the phone, offers a backup file to move to a new phone, and adds workouts and desk-break reminders to the phone's own calendar through a calendar file (tap **Add All**).
- **claude.ai artifact** (`pnpm pocket:build`). It saves to the artifact's private storage and uses the Google Calendar connector.

It is written for someone who has never worked out, and for a couple training side by side:

- **Two people, one phone:** add a person under You and switch at the top of the screen. Each gets their own plan, check-ins and progress, and Today shows how the other's day is going ("Together today").
- **Fits your time:** setup asks for the longest workout you can fit on weekdays and weekends, and every session fits inside it. From level 7, a ride that had to be cut a lot becomes a short interval class instead.
- **Why this plan works:** a card on You explains each idea behind the plan with its research sources.

- **Layout:** four tabs along the bottom (Today, Week, Food, You). Today opens with the workout as a bike-console readout (minutes, effort out of 10, resistance), and everything else for the day is a checklist row that opens in place.
- **Today:** the Peloton class to take, as step-by-step filters for the Peloton app, plus an effort meter and bodyweight strength and stretching routines. It also has a morning check-in and logging.
- **For beginners:** a first-ride guide to setting up the bike, and one short lesson a day from the glossary.
- **Sticking with it:** you pick when you'll ride (for example after the kids are in bed), and Today shows that as an if-then plan. After a missed day it says "don't miss twice" and points to the short version; it never asks you to catch up.
- **Desk breaks:** on weekdays, three 2–3 minute movement breaks for a sitting day, filtered for joints you flagged, with a counter. One button adds repeating weekday reminders to Google Calendar.
- **Week:** the weekly level-up review. A button adds the week's workouts to Google Calendar with a reminder.
- **Dumbbells:** tick which pairs you own. After four weeks of learning the moves without weight, strength days swap in dumbbell versions (goblet squat, Romanian deadlift, one-arm row, weighted bridge, farmer carry, lateral raise) and say which pair to hold, and what to grab when a Peloton instructor calls light, medium or heavy.
- **Kettlebell:** give its weight in setup. From week 5 the hip hinge drill becomes a kettlebell deadlift (unless your dumbbells already cover it), and from about week 9 upper-body days finish with kettlebell swings. Neither is used with a sore lower back.
- **More than the bike:** opt-in Peloton yoga, outdoor walks, low-impact cardio, arms with light weights and meditation. They appear as swaps for easy rides, short add-ons and rest-day extras, each with search steps; they never change your targets.
- **Your trainer:** strength and stretching days lead with the coach's own workout, not a class: numbered moves with sets and reps, tickable sets with a rest countdown, and for each move a moving drawing of how to do it, the steps and an easier version. Moves you haven't done before are marked "New move" and open by themselves. A link also searches YouTube for a video. A rough check-in turns it into "go light today". A matching Peloton class is offered as the alternative. After each move you tap **Too easy**, **About right** or **Too hard**, and the next workout adjusts that move: more reps, fewer, or the harder or easier version.
- **Your data stays put:** a damaged save is repaired instead of breaking the app, a failed save shows a warning, and the installed app reminds you to download a backup every two weeks.
- **Food:** one small eating habit at a time, such as water with every meal or swapping one sugary drink. It has no calorie counting and no diet overhaul. You keep a habit once you've done it on 10 of the last 14 days, then add the next one.
- **Parents:** a "Moving with the kids" row on Today logs family walks, playground time, bike rides and the like as a bonus that never changes the plan, and strength and stretching days note they work on the living-room floor with kids around.
- **You:** progress, "Your moves" (what your how-did-it-feel answers will do to each move next time), plan settings (including sore joints, which steer exercise choice; there is no health questionnaire), and imports for Apple Health's `export.zip` and the Peloton CSV. "Paste from Apple Health" brings in today's steps, weight, sleep and resting heart rate that a small iPhone Shortcut copies, without the big export. The Peloton file also shows your favorite instructors and class types, and the search steps name those instructors. Apple Health brings in workouts, sleep, resting heart rate, steps, weight and daily food totals from apps that write to it, such as MyFitnessPal. Sleep and resting heart rate prefill the check-in.

It does not do the AI coach or meal planning. Its reminders are calendar alerts, not push notifications.

```bash
pnpm app:build           # writes dist/app/ (page, manifest, service worker, icons)
pnpm pocket:build        # writes dist/pocket/index.html for claude.ai
```

To publish the phone app, turn on GitHub Pages once: the repository's Settings → Pages → Source: **GitHub Actions**. Each push to `main` that touches the app then redeploys it; the phone picks up the new version the next time it opens the app online. Any static host works too: serve `dist/app/` over HTTPS. As an artifact it saves your plan in your own private area of the artifact's storage, which nobody else can read, the artifact's owner included. Anywhere else it saves to the browser's local storage. Visitors who can only view a shared artifact also save to their own browser. Imports are files you pick, not live sync: a browser page can't sign in to Peloton, MyFitnessPal or Apple Health. For automatic sync, run the full app. The page never shows a specific class, because it can't reach Peloton's catalog. The calendar button uses the viewer's own Google Calendar connector on claude.ai, and it asks before adding anything.

## Free hosting (Vercel + Neon)

The full app also runs on Vercel's and Neon's free personal plans, with no server of your own:

1. Import this repository as a project in Vercel (sign in with GitHub). `vercel.json` sets the build to apply database migrations first, turns off preview builds for `claude/*` branches, and schedules one daily job.
2. In the project's **Storage** tab, create a **Neon** database and connect it. Vercel then sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED` itself.
3. Add these production environment variables (mark the secret ones Sensitive): `SESSION_SECRET` (at least 32 characters), `APP_ENCRYPTION_KEY` (32 random bytes, base64), `CRON_SECRET` (at least 16 characters), `SETUP_CODE` (a long random string), `APP_BASE_URL` (the production address) and `PELOTON_MODE=live`. `pnpm gen-keys` prints suitable values.
4. Redeploy, then open `https://<your-app>/login?setup=<SETUP_CODE>` and choose your passphrase. The link works once; after that the sign-in page asks for the passphrase.

Differences from Docker: there is no worker process, so Vercel calls `/api/cron/daily` once a day to sync Peloton workouts, refresh the class list and send any due briefings. You can also sync from Settings at any time. Keep a copy of `APP_ENCRYPTION_KEY`: without it, saved Peloton credentials and private health notes can't be read. Each person needs their own project and database, since the app is single-user.

## Quick start (Docker)

You need Docker with Compose v2 and about 2 GB of disk.

```bash
git clone <this repo> coach && cd coach
cp .env.example .env
```

Generate the secrets and paste them into `.env`. These commands need Node 22 and pnpm; or run them once inside the worker image (shown below).

```bash
pnpm install
pnpm gen-keys          # prints APP_ENCRYPTION_KEY, SESSION_SECRET, POSTGRES_PASSWORD, tokens, VAPID keys
pnpm hash-passphrase   # asks for your passphrase (12+ characters), prints APP_PASSPHRASE_HASH
```

Then start everything:

```bash
docker compose up -d --build
docker compose ps       # db healthy, migrate exited 0, app healthy, worker running
```

Open <http://localhost:3000>, sign in with your passphrase and work through onboarding (about 10 minutes).

**Back up `APP_ENCRYPTION_KEY` somewhere safe.** Health notes, medications and connection secrets are encrypted with it. Without the key they cannot be recovered.

Without Node on the host, generate the secrets with the worker image after the first build:

```bash
docker compose build
docker compose run --rm --no-deps worker node_modules/.bin/tsx scripts/gen-keys.ts
docker compose run --rm --no-deps -it worker node_modules/.bin/tsx scripts/hash-passphrase.ts
```

## Phone access (HTTPS)

iPhone home-screen apps, push notifications and the camera barcode scanner all need HTTPS. The app only listens on `127.0.0.1:3000`, so put something trusted in front of it.

**Tailscale (simplest).** Install Tailscale on the server and your phone, then run:

```bash
tailscale serve --bg 3000
```

The app is now at `https://<machine>.<tailnet>.ts.net`, reachable only from your own devices.

**Reverse proxy.** Use Caddy, nginx or Traefik with a real certificate, proxying to `127.0.0.1:3000`. Don't expose the app to the public internet without one.

After either option:

- Set `APP_BASE_URL` to the HTTPS address and run `docker compose up -d`.
- On the iPhone, open the address in Safari, then Share → Add to Home Screen.
- Turn on notifications in Settings → Briefings and notifications (iOS 16.4 or later).

## Configuration

Every setting is documented in [`.env.example`](.env.example). The ones you're most likely to change:

| Setting | What it does |
|---|---|
| `PELOTON_MODE` | `live` (connect your account in Settings), `fixture` (demo classes, clearly marked `[DEMO]`), or `disabled` |
| `LLM_PROVIDER` | `none` (built-in rules only), `anthropic`, or `openai_compatible` (for example a local Ollama). See [AI coach](#ai-coach). |
| `USDA_FDC_API_KEY` | Free key that enables USDA food search. Open Food Facts works without it. |
| `VAPID_*` | Web Push to the installed iPhone app |
| `NOTIFY_WEBHOOK_URL` | Also send every notification to ntfy, Home Assistant or similar |
| `HEALTH_INGEST_TOKEN` | Optional. Settings → Apple Health makes a sync key for the iOS Shortcut without it (see [INTEGRATIONS.md](INTEGRATIONS.md#apple-health)) |

You can also manage these in the app under **Settings**:

- notification times and quiet hours
- the Peloton connection
- Apple Health: automatic evening sync through an iPhone Shortcut (the app makes the key and lists the steps), and the full export import
- the Claude app: an address to add as a custom connector in Claude, so Claude can read your plan, workouts, weight, sleep and food (read-only; off until you press Allow), and a Disconnect button
- per-integration permissions
- clinician limits that override calculated targets
- saved coach memories
- the decision log
- data export and deletion

## AI coach

The app is fully usable with `LLM_PROVIDER=none`: every answer, briefing and plan change comes from deterministic rules. With an AI provider configured:

- Safety screening still runs first, in code.
- The model only receives facts the app computed (targets, plan, recent logs).
- Its reply passes through guardrails before you see it.
- Links it writes are removed. Peloton classes are only ever shown from the verified catalog.

Anthropic API keys come from <https://console.anthropic.com>. Usage is billed by Anthropic; set `LLM_MODEL=claude-haiku-5-5` for a lower-cost model.

## Everyday use

| Tab | Purpose |
|---|---|
| **Today** | Morning check-in, today's session (adjusted to how you feel), food so far, the coach's note |
| **Training** | This week's plan with reschedule, shorten and swap actions; guided strength sessions with a rest timer (with your dumbbells once you've picked their sizes in Settings → Equipment); swaps for easy rides and optional yoga, arms, walks or meditation; logging and Peloton sync |
| **Nutrition** | Targets and what's left today; log food six ways; favorites and repeat; marking a day complete |
| **Meals** | Week plan for the family, recipes, pantry, "use what I have", grocery list by department |
| **Progress** | Trend weight vs. daily noise, adherence, like-for-like Peloton output, aerobic minutes vs. the guideline |
| **Coach** | Chat. Try "I only have 15 minutes", "legs are sore", "pizza tonight?", "why isn't my weight going down?" |

## Development

```bash
pnpm install
cp .env.example .env                 # point DATABASE_URL at a local Postgres
pnpm db:migrate
PELOTON_MODE=fixture pnpm db:seed-demo   # optional: a fictional "Demo" user with 6 weeks of data
pnpm dev                              # http://localhost:3000
pnpm worker                           # scheduler, in a second terminal
```

Checks (CI runs all of them):

```bash
pnpm lint && pnpm typecheck
pnpm test:unit
pnpm test:integration   # needs a coach_test database (TEST_DATABASE_URL)
pnpm build && pnpm test:e2e   # needs a coach_e2e database (E2E_DATABASE_URL) and Chromium
E2E_BROWSER=webkit pnpm test:e2e   # the same journey in WebKit (Safari's engine); CI runs both
```

See [TEST_PLAN.md](TEST_PLAN.md) for what each suite covers, [ARCHITECTURE.md](ARCHITECTURE.md) for how the code is organized, and [AGENTS.md](AGENTS.md) for the rules any contributor, human or AI, must follow.

## Backups

`scripts/backup.sh` streams `pg_dump` straight into [age](https://age-encryption.org), so no unencrypted copy touches the disk. It encrypts to an age **public** key: the server can make backups but can't read them.

```bash
# once, on your own computer (not the server): create the key pair
age-keygen -o backup-key.txt          # keep this file in your password manager
age-keygen -y backup-key.txt          # prints the public key, age1...

# on the server
BACKUP_AGE_RECIPIENT=age1... scripts/backup.sh
```

Inside Compose the dump runs in the database container, so versions always match. Outside Compose (`BACKUP_SOURCE=url`), use a `pg_dump` of the server's major version, or set `PG_DUMP`/`PG_RESTORE` to the server's own tools (for example `docker exec -i <container> pg_dump`); a newer client writes settings an older server rejects on restore.

Backups go to `./backups` (ignored by Git; set `BACKUP_DIR` to change it), and ones older than 30 days are deleted (`BACKUP_KEEP_DAYS`). To run it nightly, add a crontab line such as `15 3 * * * cd /path/to/app && BACKUP_AGE_RECIPIENT=age1... scripts/backup.sh`, and copy `./backups` somewhere off the server.

Check or restore a backup on a machine that has `backup-key.txt`:

```bash
BACKUP_AGE_IDENTITY=backup-key.txt scripts/restore.sh backups/coach-<date>.dump.age --check
docker compose stop app worker
BACKUP_AGE_IDENTITY=backup-key.txt scripts/restore.sh backups/coach-<date>.dump.age --into compose
docker compose up -d
```

A backup holds personal health information and never belongs in this repository; `.gitignore` and CI block `*.age`, `*.dump`, `*.sql.gz` and `backups/`. It does not include `.env`. You need the `APP_ENCRYPTION_KEY` that was in use when the backup was made to read encrypted fields, so keep old keys as long as their backups. CI runs a backup-and-restore round trip on every push.

## Rotating the encryption key

Use this if `APP_ENCRYPTION_KEY` may have leaked, or on a schedule you choose. It re-encrypts health details and connection credentials in one transaction; if anything can't be decrypted, nothing changes. Keys are passed through the environment so they don't show up in the process list, and they are never printed.

```bash
docker compose stop app worker
export OLD_APP_ENCRYPTION_KEY='<current key>' NEW_APP_ENCRYPTION_KEY="$(openssl rand -base64 32)"
echo "$NEW_APP_ENCRYPTION_KEY"   # save it in your password manager first
docker compose run --rm -e OLD_APP_ENCRYPTION_KEY -e NEW_APP_ENCRYPTION_KEY migrate \
  node_modules/.bin/tsx scripts/rotate-key.ts --dry-run   # then again without --dry-run
# set APP_ENCRYPTION_KEY in .env to the new key, then:
docker compose up -d
```

Outside Docker, run `pnpm rotate-key` with the same two variables. Running it twice is safe. Old backups still need the old key, so keep it until they expire.

## What is and isn't verified

| Area | Status |
|---|---|
| Training engine, readiness, progression, safety screening, nutrition targets, trend weight, adaptive expenditure, meal planning, allergen filter | Implemented and covered by unit tests |
| Database flows: onboarding, logging, plan changes, privacy export and delete | Covered by integration tests against PostgreSQL |
| Full app in a browser: login, onboarding, every tab, emergency stop | Covered by Playwright end-to-end tests (Chromium, iPhone viewport) |
| Docker images and the scheduler | Built and run locally against PostgreSQL |
| **Peloton live API** | **Unverified.** Unofficial, reverse-engineered API; tested only against recorded fixtures. Peloton can change or block it at any time. CSV import from the Peloton website is the dependable fallback. |
| **Open Food Facts, USDA, recipe import, AI providers** | Implemented against published APIs and tested with fixtures. Not yet exercised against the live services. |
| Claude connector (MCP) | Sign-in (OAuth with PKCE), the tools and disconnecting are covered by unit, integration and end-to-end tests that act as Claude would. **Not yet tested** with claude.ai itself or the Claude phone app. |
| Web Push on iPhone, the Apple Health Shortcut | Implemented to the standards; the sync endpoint and key are covered by tests. Not yet tested on a device. |
| Pocket ride coach page | Logic covered by unit tests. Checked in Chromium at iPhone size, light and dark, against local storage, including an Apple Health import of a small synthetic `export.zip`. **Not yet tested:** saving to artifact storage; the Google Calendar buttons (workouts and desk-break reminders); a full-size export on a real iPhone. |
| Installable phone app | Calendar file, backup and restore covered by unit tests. Checked in Chromium at iPhone size from a local web server: manifest, setup, calendar file contents, backup, restore (and refusing a wrong file), and reopening offline through the service worker. **Not yet tested:** Add to Home Screen and opening the calendar file on a real iPhone (Safari isn't available here); the Pages deploy, which waits for Pages to be turned on. |

[INTEGRATIONS.md](INTEGRATIONS.md) has the details and the fallback for each.

## Documentation

| Document | Contents |
|---|---|
| [ARCHITECTURE.md](ARCHITECTURE.md) | Components, data flow, the deterministic core vs. the LLM |
| [INTEGRATIONS.md](INTEGRATIONS.md) | Peloton, food databases, Apple Health, AI, notifications: setup and limits |
| [SECURITY.md](SECURITY.md) | Threat model, how secrets and health data are protected |
| [EVIDENCE.md](EVIDENCE.md) | The guidelines and studies behind each coaching rule |
| [CLAUDE.md](CLAUDE.md) | The standing product mandate for development sessions |
| [PRODUCT_VISION.md](PRODUCT_VISION.md) | Who it's for and what great looks like |
| [BACKLOG.md](BACKLOG.md) | Prioritized work and where to resume |
| [DATA_SOURCES.md](DATA_SOURCES.md) | Every data type, its source and its use |
| [HEALTH_ALGORITHMS.md](HEALTH_ALGORITHMS.md) | Every calculation, its constants and evidence |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | Tokens, type, layout and component rules |
| [ROADMAP.md](ROADMAP.md) | The 52-week training roadmap and the project's own roadmap |
| [DECISIONS.md](DECISIONS.md) | Design decisions and why |
| [TEST_PLAN.md](TEST_PLAN.md) | What is tested and how |
| [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) | Dependencies, data licenses, projects consulted |
| [CHANGELOG.md](CHANGELOG.md) | Release history |
| [AGENTS.md](AGENTS.md) | Ground rules for contributors and coding agents |
| [docs/research/repo-research.md](docs/research/repo-research.md) | Repository and licensing research |

### Privacy and phone backups

Open-ended AI chat sends the message you type and permitted summaries. Calculated answers stay local. Review the AI permissions in Settings before sharing sensitive details. AI estimates for unmatched food descriptions require separate opt-in. For phone backups, check that your file is saved before confirming a browser download. Cancelling the share sheet leaves the reminder unchanged. A successful share means the destination accepted the file. Verify it is accessible before resetting your phone.

# Integrations

Every integration is optional, sits behind an adapter in `src/integrations/`, and can be switched off in **Settings → What each connection may do**. Status labels mean:

- **Tested with fixtures**: the code is exercised by automated tests against recorded or hand-written responses. It has not been confirmed against the live service.
- **Verified live**: confirmed against the real service. Nothing is in this state yet, because the development environment could not reach these services.

## Peloton

**Status:** tested with fixtures. Peloton has no public API. This adapter uses the same unofficial endpoints as several open-source projects (see [docs/research/repo-research.md](docs/research/repo-research.md) §1–5). Peloton can change or block them without notice, and using them may conflict with Peloton's terms of service. Decide for yourself; CSV import avoids the issue.

### Modes (`PELOTON_MODE`)

| Mode | Behaviour |
|---|---|
| `live` | Connect your account in Settings → Peloton. |
| `fixture` | A built-in demo catalog. Every class title starts with `[DEMO]`, has no link, and is never presented as a real class. For development, demos and tests. |
| `disabled` | No Peloton features. The app suggests generic rides by length and intensity instead. |

### Connecting (live mode)

Choose one of three ways, from most to least automated.

1. **Email and password.**
   - The app exchanges them once for a token (Auth0 password grant, as used by the Home Assistant Peloton integration) and discards the password.
   - The encrypted token is refreshed automatically.
   - Accounts with multi-factor sign-in may not work this way.
2. **Paste an access token.**
   - Sign in at members.onepeloton.com in a desktop browser and open the developer tools (Network tab).
   - Select any request to `api.onepeloton.com` and copy the value after `Bearer ` in its `Authorization` header.
   - In Settings → Peloton, choose "Session token" and paste it.
   - It expires (typically within days) and cannot be refreshed, so you'll need to paste a new one now and then.
3. **CSV import (no credentials).**
   - On members.onepeloton.com, go to your profile → Workouts → Download Workouts.
   - In Settings → Peloton, pick the file under "Peloton workouts CSV".
   - Imports history only: no class catalog or recommendations. Repeat whenever you like; duplicates are skipped.
   - The pocket ride coach page (`src/pocket/`) takes the same file under You → "Connect your data". It reads it in the browser and fills matching planned rides. From the instructor and title of each class it works out favourite instructors and class types over the last year (`src/core/training/peloton-history.ts`) and names those instructors in the matching search steps. This is its only Peloton connection, so it shows class filters and the user's own instructors, never specific classes.

### What it does

| Feature | Endpoint (unofficial) | Notes |
|---|---|---|
| Workout sync | `GET /api/user/{id}/workouts`, `GET /api/workout/{id}`, `/performance_graph` | Every 30 min between 05:00 and 23:00 local time. Stores output, duration, heart rate (if present) and class info. Matches rides to the day's planned session. |
| Class catalog | `GET /api/v2/ride/archived` (cycling, strength, stretching, yoga, walking, cardio and meditation, by duration and some class types; the newest low-impact rides too) | Refreshed daily from `CATALOG_PLAN` in `services/peloton.ts`, one batched write per browse call. A run stops after 35 seconds and the next one resumes where it stopped; after a full pass, classes not seen for 45 days are removed unless a planned session uses one (D-067). Only these cached classes, with their real ID, title, instructor, duration and URL, can appear as recommendations, including for swaps and extras. |
| Class links | `https://members.onepeloton.com/classes/cycling?modal=classDetailsModal&classId=<id>` | Built only from IDs the catalog returned |
| Stacks | GraphQL `ModifyStack` | Off by default (Settings → What each connection may do → "Add recommended classes to my Peloton stack"), then Training → "Add today's classes to my stack". Least certain part of the integration: it may fail even when sync works. |

If anything fails, the app keeps working. You see the error in Settings, the plan shows session types and lengths without specific classes, and you can log rides manually or by CSV.

### Catalog export script (`scripts/peloton_catalog.py`)

**Status:** tested against a local fake of the API (old login refused, rate limiting, an expired session, two pages, a duplicate). Not yet run against Peloton itself.

A standalone Python script for looking at Peloton's class catalog in a spreadsheet. It signs in with your own account (`PELOTON_USERNAME` and `PELOTON_PASSWORD` from the environment, never printed), pages through `GET /api/v2/ride/archived` for each `--category` (cycling, strength, running and others), and writes `id`, `title`, `instructor_id`, `instructor_name`, `duration` (seconds), `difficulty_rating_avg`, `original_air_time` (ISO 8601, UTC) and `fitness_discipline` to `exports/peloton-classes.csv`, which Git ignores. It waits 1.5 seconds between pages (never less than 0.5), honours `Retry-After` on 429 and server errors with up to four retries, and signs in again once if the session expires. Sign-in tries `POST /auth/login` first, then Peloton's newer OAuth login (`--auth` picks one). Accounts with two-factor sign-in can't use it. Needs `pip install requests`.

The app itself doesn't use the CSV: its class suggestions come from the TypeScript client, which stores the catalog with `source = 'peloton_api'`.

## Food data

| Source | Used for | Key | License of the data | Status |
|---|---|---|---|---|
| Built-in common foods (`src/core/food/common-foods.ts`) | Natural-language logging ("2 eggs and toast"), restaurant estimates | none | Values derived from USDA FoodData Central (public domain) | Unit-tested |
| Open Food Facts | Barcode lookups, packaged-food search | none (generic User-Agent) | ODbL (database), DbCL (contents), images CC-BY-SA | Tested with fixtures |
| USDA FoodData Central | Generic and branded food search | free key, `USDA_FDC_API_KEY` | Public domain (CC0) | Tested with fixtures |
| AI provider (vision) | Meal photo estimates, nutrition-label reading | AI provider key | n/a | Tested with a fake provider |

Notes:

- **Barcodes.** Scanning happens in the browser using ZXing WebAssembly, which works on iPhone Safari. The code is looked up on Open Food Facts first, then USDA branded foods. If neither has it, you can photograph the label or enter it manually.
- **Confidence.** Every logged item keeps how it was obtained: measured, label, database, estimate, or photo estimate. Estimates are labelled in the UI and in coach answers.
- **Allergens.** Ingredient text, allergen tags and "may contain" traces from Open Food Facts are checked for peanuts and tree nuts. A product with no match is never called nut-free: every packaged food comes with a reminder to read its label, because database entries can be incomplete or out of date.
- **Rate limits.** Open Food Facts asks for no search-as-you-type and roughly 10 searches per minute. Searches run only when you submit. Results are cached in the `foods` table.

## Recipes

- **Built-in library.** About 30 affordable, nut-free family recipes with leftovers in mind (`src/core/meals/recipes-data.ts`). Nutrition is computed from ingredients.
- **Import from a URL.** Reads schema.org `Recipe` data that most recipe sites embed. Nutrition is computed only from ingredients the app can identify; unknown ones are flagged. Recipes containing peanuts or tree nuts are saved but hidden from plans. The SSRF protections are in [SECURITY.md](SECURITY.md).
- **Paste text.** The same parser handles a pasted ingredient list.

## Apple Health

**Status:** export parsing and JSON ingest are tested with fixtures. The iOS Shortcut has not been tested on a device.

### One-off import of the full export

1. On iPhone: Health app → your profile picture → Export All Health Data. This produces `export.zip`, which can be hundreds of MB.
2. In Coach: Settings → Apple Health → Bring in your history → choose `export.zip` (save it to Files first).

The browser reads the file on the phone, with the same parser the pocket page uses, and posts only the daily numbers and workouts from the last 365 days as JSON (validated with zod). The file itself never leaves the phone, which also keeps the request well under a hosting platform's upload limit (4.5 MB on Vercel). A multipart upload of the file to the same endpoint still works on a self-hosted server. Only these are kept:

- daily weight
- resting heart rate and HRV
- cardio fitness (VO2 max) and body fat percentage, shown as estimates
- sleep hours
- steps and active energy
- daily food totals (energy, protein, carbohydrate, fat, fibre) that a food app such as MyFitnessPal wrote to Health; the larger app total wins each day
- workouts; Peloton rides are skipped while the Peloton connection is on (D-051)
- lab results, only if "Also bring in lab results" is ticked: laboratory Observations from the `clinical-records/` FHIR files (DSTU2 or R4), sent to `POST /api/labs` and stored encrypted (D-056). Status: tested with fictional FHIR records in both versions; not yet run on a real export with Health Records.

The pocket page (`src/pocket/`) imports the same `export.zip` in the browser, under Progress → Connect your data. It uses the same parser: the file is read on the device and never uploaded. It keeps daily numbers from the last 120 days and workouts. This is how the page reaches MyFitnessPal: in MyFitnessPal, allow it to write nutrition to Apple Health, then export. The import is manual; it is not live sync.

### Phone calendar (installed phone app)

**Status:** implemented and unit tested. Not yet tested on a real iPhone. The installed app has no connector, so "Add this week to my calendar" and "Remind me on work days" write an iCalendar file (`src/pocket/ics.ts`) on the phone: one event per remaining workout this week with a 15-minute alert, or three repeating weekday desk-break events marked free with an alert at the start. On iPhone the file opens straight into the calendar's **Add All** sheet; elsewhere it downloads. Each event has a stable id, so adding the week again after it changes updates calendars that honour ids. Others may show a duplicate.

### Google Calendar (pocket page as a claude.ai artifact)

**Status:** implemented, not yet tested end to end. As a claude.ai artifact, the Week tab's "Add this week to Google Calendar" button calls the viewer's own Google Calendar connector (`create_event` only). It creates one event per workout at the time set in Setup, with a 15-minute reminder. claude.ai asks the viewer to connect and approve; the page never sees a Google credential. Events it added are remembered, so pressing the button again doesn't duplicate them. It cannot edit or delete events. On Today, "Remind me on work days" creates three repeating weekday events (10:30, 13:30, 15:30, three minutes each, marked free so they don't block meetings) with a pop-up at the start, once.

### Automatic daily sync (iOS Shortcut)

**Status:** the endpoint, the key handling and the forgiving format are covered by unit, integration and end-to-end tests. The Shortcut itself has not been built and run on a real iPhone yet, so the exact step names in the Shortcuts app may differ slightly between iOS versions.

A web app can't read HealthKit, so a free iPhone Shortcut sends the numbers. Set it up from the app:

1. Settings → Apple Health → **Set up automatic sync**. The app makes a sync key, shows it once with the address to send to, and lists the Shortcut steps. Only a SHA-256 hash of the key is stored (`app_settings`, key `health_ingest_token_sha256`).
2. Build the Shortcut as listed (about five minutes): steps today (sum), today's latest weight, today's latest resting heart rate (both limited to today, so a day without a weigh-in sends nothing rather than repeating an old weight under today's date), last night's sleep (sum of durations, leaving out In Bed and Awake), then **Get Contents of URL** with method POST, header `Authorization: Bearer <key>` and a JSON body.
3. Add a daily Time of Day automation (for example 9:00 PM) set to Run Immediately.

Settings then shows "Connected. Last data received …" with what arrived. **Make a new key** replaces the key (the old Shortcut stops working); **Turn off sync** deletes it. `HEALTH_INGEST_TOKEN` in the server's environment still works alongside the key made in Settings.

The endpoint is `POST /api/ingest/health`. It also needs "Accept data from the Apple Health shortcut" on in Settings → What each connection may do (on by default).

**The simple format** the in-app steps produce, dated today in the app's time zone unless it has a `date`:

```json
{ "steps": "8,412", "weight": "201.4 lb", "resting_hr": "61 count/min", "sleep": 25200, "calories": "1,850 kcal", "protein": "96 g" }
```

Shortcuts often turn numbers into text with units or thousands separators, so each value may be a number or text, and the first number is used (`src/integrations/apple-health-flat.ts`). Weight is in pounds unless the key is `weight_kg` or the text or a `weight_unit` field says kg. Sleep is read as hours, minutes or seconds from the unit in the text or the key (`sleep_hours`, `sleep_minutes`, `sleep_seconds`); a bare number over 1,440 is seconds and over 24 is minutes. Food totals that a diary app such as MyFitnessPal wrote to Health: `calories` (kcal, or kJ if the text says so), `protein`, `carbs`, `fat` and `fiber` in grams. The hosted app shows them on the Nutrition page as "From your food app, through Apple Health", beside the in-app log, but they don't feed the weekly target recalibration (D-049). Other accepted keys: `hrv`, `active_energy`, and common spellings such as "Step Count" or "Resting Heart Rate". Empty values and values outside believable ranges are skipped; if nothing usable is left, the request fails with a message saying so and nothing is stored.

**The list format**, for several days at once:

```json
{
  "weights": [{ "date": "2026-12-14", "value": 201.4, "unit": "lb" }],
  "steps": [{ "date": "2026-12-13", "value": 8412 }],
  "sleepHours": [{ "date": "2026-12-14", "value": 6.9 }],
  "restingHeartRate": [{ "date": "2026-12-14", "value": 61 }]
}
```

Also accepted: `hrv` and `activeEnergy`, as lists of `{date, value}`. Any key can be left out.

The JSON format of the "Health Auto Export" app (a paid third-party app) is also accepted unchanged, with its `data.metrics[]` layout and metric names such as `weight_body_mass`, `step_count`, `sleep_analysis`, `resting_heart_rate`, `heart_rate_variability` and `active_energy`, plus food totals (`dietary_energy` in kcal or kJ, `protein`, `carbohydrates`, `total_fat`, `fiber`), which are shown and not used for recalibration (D-049). It also reads `vo2_max` and `body_fat_percentage` (a percentage or a fraction), and workouts from `data.workouts` (version 2 with `id` and `duration` in seconds, or version 1 with only `start` and `end`): the discipline comes from the workout name ("Indoor Cycling" is a ride), with active energy, distance and average heart rate when sent. Peloton rides from Apple Health are skipped only while the Peloton connection is on, and a Peloton sync upgrades a matching Apple Health ride in place (D-051). Since D-053 it also reads lean body mass, waist, walking heart rate, cardio recovery, respiratory rate, blood oxygen, sleeping wrist temperature, blood pressure (`blood_pressure` with `systolic` and `diastolic`), resting energy, exercise time, stand hours, walking and running distance, deep and REM sleep (from `deep` and `rem` on a totalled night, or single samples named Deep or REM), sodium, saturated fat, sugar and water. Each accepts the spellings listed in `src/integrations/apple-health-metrics.ts`; other metric names are ignored, so selecting all metrics is safe. Health Auto Export doesn't send clinical records; lab results come only from the history import above. Medications and symptoms are not read.

The key can also go in the JSON body as a `key` field instead of the `Authorization` header (it is removed before the numbers are read); the Shortcut steps use that, because the Shortcuts header editor proved easy to fill in wrongly. When a field holds a list of samples (Shortcuts writes one per line), steps, sleep, active energy and food are added up and weight and resting heart rate use the first value, so the Shortcut needs no Calculate Statistics step.

**History through the app (D-057).** The automation's Manual Upload (Start and End dates, then Begin Export) sends past days to the same address. Settings shows the dates to enter while the coach has under 30 days of history; a send reaching back more than a week marks the history as in. Batch Requests splits it into several requests, each stored on its own. Health data is written in bulk, so a year in one request stores in seconds. Recommended automation settings: Date Range Default (yesterday and today), Sync Frequency 1 hour, Summarize Data with Time Grouping by day, Batch Requests on. Health Auto Export only reads Health while the phone is unlocked (an Apple limit), and it doesn't send clinical records.

Settings → Apple Health offers that app first, because it needs no building: a REST API automation with the address, an `Authorization: Bearer <key>` header, the metrics ticked, JSON grouped by day, sent daily. The app's own menu names can differ slightly between versions. Status: tested with recorded payloads in its format; not yet run from the app on a phone.

A malformed body returns an error naming the problem, and nothing is stored.

### Phone app: "Paste from Apple Health"

**Status:** checked in Chromium with the clipboard and typed text; not yet tried with a real Shortcut on an iPhone.

The phone app has no server to send to, so its version of the Shortcut ends with **Dictionary** and **Copy to Clipboard** instead of Get Contents of URL. Under You → Connect your data, **Paste from Apple Health** reads the clipboard and adds today's numbers. If the phone doesn't share the clipboard, "Paste it yourself" offers a box to paste into. It accepts the same simple format, or plain lines such as `steps: 8412`. Nothing leaves the phone.

## Claude app (MCP connector)

Status: **tested with a simulated client** (the end-to-end tests register, sign in, call the tools and disconnect the way Claude does). Not yet tried from claude.ai.

The hosted app is also a remote MCP server, so the Claude app on your phone or computer can read your real data and answer questions such as "how did my rides go this month?" or "am I eating enough protein?". You don't need an AI key in the app for this: Claude does the talking, under your own Claude plan.

Set it up once (custom connectors need a paid Claude plan):

1. In Settings → Claude app, copy the address (`https://<your app>/api/mcp`).
2. On claude.ai: Settings → Connectors → Add custom connector. Name it "Fitness coach", paste the address, and choose Connect.
3. The coach's own sign-in page opens (sign in with your passphrase if asked) and says what Claude will be able to read. Press **Allow**.
4. In a chat, turn the connector on from the tools menu. Connectors added on claude.ai also work in the Claude phone and desktop apps.

What Claude can call. Every tool only reads, and each reports numbers the app already computed:

| Tool | Returns | Permission |
|---|---|---|
| `get_today` | Today's sessions (how hard, the trainer's moves, other workouts and extras, shorter versions), a Peloton class only when it came from Peloton's catalog, the size and date of the class library, meal ideas, food so far against targets | Plan and workouts (food part: food log) |
| `get_week` | This week's sessions and status, minutes, average effort and sleep from check-ins | Plan and workouts |
| `get_recent_workouts` | Workouts done in the last 1–90 days: duration, output, heart rate, effort | Plan and workouts |
| `get_progress` | Consistency by week, like-for-like ride trends, milestones, weight trend | Plan and workouts (weight part: health) |
| `get_health_trends` | Daily scale and trend weight, steps, sleep, resting heart rate, HRV, active calories, 7–90 days | Weight, sleep, steps and heart rate |
| `get_nutrition` | Food logged per day, the estimated targets, and totals from a food app through Apple Health, 1–30 days | Food log |
| `get_plan_changes` | The decision log: each automatic plan or target change and why | Plan and workouts |

How it works and what it refuses:

- **Off by default.** Nothing is readable until you press Allow on the consent page. Settings → What each connection may do → Claude app narrows what it may read; a turned-off kind returns a plain "turned off in Settings" message.
- **Sign-in.** OAuth 2.1: dynamic client registration, authorization code with PKCE (S256 only), refresh tokens that rotate on every use. Codes last 5 minutes and work once; a wrong verifier burns the code. Access tokens last an hour and name the sign-in they came from, so Disconnect (or turning the connector off) stops them at once. Only hashes of codes and refresh tokens are stored (`connector_grants`).
- **Where codes may go.** Registration and sign-in accept only Claude's callback (`https://claude.ai/api/mcp/auth_callback` or the `claude.com` one) or a loopback address for desktop apps such as Claude Code. Any other address is refused before anything is sent.
- **Never shared.** Private health notes, screening answers, medications, coach memories and integration credentials have no tool.
- **The app's rules travel with it.** The server's instructions to Claude say: repeat the app's numbers instead of working out new targets, call estimates estimates, no peanuts or tree nuts and never "nut-free", no diagnosis, medication, supplements, very-low-calorie diets, detoxes or fasting, stop and get help for chest pain and similar symptoms, and a Peloton class is real only if a tool returned it with a link. Claude is a separate product, so the app can't enforce what Claude writes; the app's own guardrails still apply to everything inside the app.
- **Endpoints.** `/api/mcp` (Streamable HTTP, JSON replies), `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`, `/api/oauth/register`, `/connect/authorize` (consent page), `/api/oauth/token`, `/api/oauth/revoke`.

## AI providers

| `LLM_PROVIDER` | Settings | Notes |
|---|---|---|
| `none` (default) | none | All coaching is rule-based. Photo and label estimates are unavailable; every other logging method works. |
| `anthropic` | `ANTHROPIC_API_KEY`, optional `LLM_MODEL` (default `claude-opus-5-5`; `claude-haiku-5-5` costs less) | Uses the official Anthropic SDK with adaptive thinking. If the model declines a request, it retries on the provider's recommended fallback model (turn off with `LLM_DISABLE_FALLBACKS=true`). |
| `openai_compatible` | `OPENAI_COMPATIBLE_BASE_URL`, optional key, `LLM_MODEL` | Any server with an OpenAI-style chat API, including local ones (Ollama, llama.cpp, vLLM). Vision features need a vision-capable model. |

What the model receives and what it is allowed to do are covered in [ARCHITECTURE.md](ARCHITECTURE.md#request-flow-the-coach) and [SECURITY.md](SECURITY.md#what-leaves-the-server). Usage is billed by the provider; the app rate-limits chat to 60 messages and photo analysis to 30 per hour.

## Notifications

| Channel | Setup | Status |
|---|---|---|
| In-app | Always on (Today tab and the notification list) | Tested |
| Web Push to the iPhone app | `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (`pnpm gen-keys`), HTTPS, app added to the Home Screen (iOS 16.4+), then Settings → Briefings and notifications → "Turn on push for this device" and "Send a test notification" | Implemented to the Web Push standard; not yet tested on a device |
| Webhook | `NOTIFY_WEBHOOK_URL`. Receives `POST {"title", "message", "url"}`, compatible with ntfy's JSON publishing and easy to adapt for Home Assistant. | Tested with a fake endpoint |

Notification text is kept short and free of medical detail, because it passes through Apple's push service or your webhook host. Quiet hours hold everything except safety messages.

## Scheduler

The worker uses **pg-boss**, a PostgreSQL-backed job queue, so schedules survive restarts and a job never runs twice at once.

| Job | When | What |
|---|---|---|
| `tick` | every 5 minutes | Sends briefings that are due in your timezone: morning, evening, and the Sunday weekly review (which also runs the weekly progression decision) |
| `peloton-sync` | every 30 minutes, 05:00–23:00 local | Imports new rides and sends a post-workout check-in prompt for each |
| `peloton-catalog` | daily, 04:17 | Refreshes the verified class catalog |

If the worker is down, nothing is lost: the next `tick` catches up on today's due briefings, and pages generate today's briefing on demand.

### AI sharing controls

In Settings, choose whether Coach can send your current open-ended question and generate briefing notes. Training and nutrition switches control the corresponding summaries. Private notes require separate permission and only apply to chat. Messages you type can themselves contain sensitive information. Unmatched food descriptions stay local unless you enable text estimates. Meal and label images have their own permission.

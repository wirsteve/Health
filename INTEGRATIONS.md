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
| Class catalog | `GET /api/v2/ride/archived` (cycling, filtered by duration, class type, difficulty) | Refreshed daily. Only these cached classes, with their real ID, title, instructor, duration and URL, can appear as recommendations. |
| Class links | `https://members.onepeloton.com/classes/cycling?modal=classDetailsModal&classId=<id>` | Built only from IDs the catalog returned |
| Stacks | GraphQL `ModifyStack` | Off by default (Settings → What each connection may do → "Add recommended classes to my Peloton stack"), then Training → "Add today's classes to my stack". Least certain part of the integration: it may fail even when sync works. |

If anything fails, the app keeps working. You see the error in Settings, the plan shows session types and lengths without specific classes, and you can log rides manually or by CSV.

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
2. In Coach: Settings → Apple Health → choose `export.zip`.

The file is streamed and parsed on the server and then discarded. Only these are kept:

- daily weight
- resting heart rate and HRV
- sleep hours
- steps and active energy
- daily food totals (energy, protein, carbohydrate, fat, fibre) that a food app such as MyFitnessPal wrote to Health; the larger app total wins each day
- non-Peloton workouts (Peloton rides are de-duplicated)

The pocket page (`src/pocket/`) imports the same `export.zip` in the browser, under Progress → Connect your data. It uses the same parser: the file is read on the device and never uploaded. It keeps daily numbers from the last 120 days and workouts. This is how the page reaches MyFitnessPal: in MyFitnessPal, allow it to write nutrition to Apple Health, then export. The import is manual; it is not live sync.

### Phone calendar (installed phone app)

**Status:** implemented and unit tested. Not yet tested on a real iPhone. The installed app has no connector, so "Add this week to my calendar" and "Remind me on work days" write an iCalendar file (`src/pocket/ics.ts`) on the phone: one event per remaining workout this week with a 15-minute alert, or three repeating weekday desk-break events marked free with an alert at the start. On iPhone the file opens straight into the calendar's **Add All** sheet; elsewhere it downloads. Each event has a stable id, so adding the week again after it changes updates calendars that honour ids. Others may show a duplicate.

### Google Calendar (pocket page as a claude.ai artifact)

**Status:** implemented, not yet tested end to end. As a claude.ai artifact, the Week tab's "Add this week to Google Calendar" button calls the viewer's own Google Calendar connector (`create_event` only). It creates one event per workout at the time set in Setup, with a 15-minute reminder. claude.ai asks the viewer to connect and approve; the page never sees a Google credential. Events it added are remembered, so pressing the button again doesn't duplicate them. It cannot edit or delete events. On Today, "Remind me on work days" creates three repeating weekday events (10:30, 13:30, 15:30, three minutes each, marked free so they don't block meetings) with a pop-up at the start, once.

### Automatic daily push (iOS Shortcut)

The endpoint is `POST /api/ingest/health` with the header `Authorization: Bearer <HEALTH_INGEST_TOKEN>`. Turn on "Accept data from the Apple Health shortcut" in Settings → What each connection may do.

The simplest body is:

```json
{
  "weights": [{ "date": "2026-12-14", "value": 201.4, "unit": "lb" }],
  "steps": [{ "date": "2026-12-13", "value": 8412 }],
  "sleepHours": [{ "date": "2026-12-14", "value": 6.9 }],
  "restingHeartRate": [{ "date": "2026-12-14", "value": 61 }]
}
```

Also accepted: `hrv` and `activeEnergy`, as lists of `{date, value}`. Any key can be left out.

The JSON format of the "Health Auto Export" app is also accepted unchanged, with its `data.metrics[]` layout and metric names such as `weight_body_mass`, `step_count`, `sleep_analysis`, `resting_heart_rate`, `heart_rate_variability` and `active_energy`.

To build the Shortcut on the iPhone:

1. In the Shortcuts app, create a new shortcut.
2. Add **Find Health Samples**: Type *Weight*, sorted by *Start Date*, latest first, limit 1.
3. Add **Find Health Samples** again: Type *Steps*, start date *is yesterday*. Add **Calculate Statistics** → *Sum*.
4. Add **Dictionary** and build the body above:
   - a `weights` list containing one dictionary with `date` (Format Date → ISO 8601), `value` and `unit`
   - a `steps` list built the same way
5. Add **Get Contents of URL** with:
   - URL `https://<your-server>/api/ingest/health`
   - Method POST
   - Header `Authorization` = `Bearer <your token>`
   - Request Body JSON = the dictionary
6. In Shortcuts → Automation, create a daily time automation (for example 7:30 AM) that runs the shortcut, and turn off "Ask Before Running".

The server only accepts requests over the same HTTPS address you use for the app. A malformed body returns an error naming the problem, and nothing is stored.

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

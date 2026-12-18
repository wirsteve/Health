# Architecture

One person, one server, one database. The design keeps three things apart:

- **What must be right every time** (safety, numbers, plan changes): pure TypeScript functions with unit tests.
- **What talks to the outside world** (database, Peloton, food databases, AI providers, push): adapters behind small interfaces.
- **What the user sees**: a Next.js app with server-rendered pages and a small REST API.

The optional language model sits at the edge. It can phrase things, but it never decides a number, a safety outcome or a class link.

## Components

```
 iPhone (PWA, Safari)
        │  HTTPS (Tailscale / reverse proxy)
        ▼
 ┌──────────────── app container ────────────────┐      ┌──── worker container ────┐
 │ Next.js (standalone)                          │      │ pg-boss scheduler        │
 │  src/proxy.ts     session + CSRF check        │      │  tick         */5 min    │
 │  src/app/(app)/*  pages (server components)   │      │  peloton-sync */30 min   │
 │  src/app/api/*    REST routes (zod-validated) │      │  catalog      daily      │
 │        │                                      │      │        │                 │
 │        ▼                                      │      │        ▼                 │
 │  src/server/services/*   IO + orchestration ◄─┼──────┼─ same services           │
 │        │            │                         │      └──────────────────────────┘
 │        ▼            ▼                         │
 │  src/core/*     src/integrations/*            │
 │  (pure logic)   Peloton, OFF, USDA, LLM,      │
 │                 recipe import, Apple Health   │
 └───────────────────────┬───────────────────────┘
                         ▼
                  PostgreSQL 16
        (app tables, drizzle migrations, pgboss schema)
```

| Path | Role | Rules |
|---|---|---|
| `src/core/` | Deterministic engines: safety screening and symptom detection, guardrails, training levels, readiness, progression, rescheduling, routines, nutrition targets, trend weight, adaptive expenditure, food parsing, meal planning, allergens, grocery lists, progress analytics, coach intents, evidence registry | No IO. ESLint blocks imports of the database, server, integrations, Next or React. Every rule that matters has a unit test. |
| `src/integrations/` | Adapters for external systems | Validate every payload with zod. Never log secrets. Fail with typed errors the services can degrade on. Each has a fixture or fake for tests. |
| `src/pocket/` | The standalone pocket ride coach page: `logic.ts` (state, weekly bookkeeping, imports and food habits over core), `app.ts` (DOM), `index.html` (shell and styles), `shims/node-crypto.ts` (SHA-256 so workout ids match the server). Bundled by `scripts/build-pocket.mjs`. | Browser-only. May import `src/core`, the Peloton CSV and Apple Health export parsers and the simple Shortcut format (`apple-health-flat.ts`), but not `apple-health-ingest.ts`, which pulls in zod); never the server or database. Decisions come from core. |
| `src/server/services/` | Read and write the database, call core and integrations, record decisions | Server-only. The only layer that imports `@/db`. |
| `src/server/` | `env.ts` config, `crypto.ts` (AES-256-GCM fields, scrypt passphrase), `session.ts` (signed cookie carrying a session id), `services/sessions.ts` (the server-side session list the proxy checks), `rate-limit.ts`, `api.ts` (route wrapper and error mapping), `oauth.ts` and `mcp.ts` (the Claude connector's sign-in helpers and MCP protocol handler; its tools are in `services/connector-tools.ts`) | Never imported by client components |
| `src/app/` | Pages, API routes, onboarding, login, offline page | Pages are server components that read through services. Interactive pieces live in `src/components/*` (client). |
| `src/worker/` | pg-boss jobs | Runs migrations on start. Jobs are idempotent and safe to retry. |
| `src/db/` | Drizzle schema, client and migrator | SQL migrations live in `drizzle/` |

## Data model (main tables)

- **You:** `profile`, `private_health` (encrypted fields), `program_state` (level, phase, deload counters)
- **Training:** `planned_workouts`, `move_feedback` (how each move felt, D-046), `workouts` (Peloton, manual, Apple Health), `checkins` (morning and post-workout), `peloton_classes` (verified catalog cache)
- **Body:** (read through `core/analytics/reconcile.ts`, D-058) `weight_entries`, `health_metrics` (resting HR, HRV, sleep, steps and the rest of Apple Health's daily numbers), `lab_results` (encrypted, opt-in, shown only, D-056)
- **Food:** `nutrition_targets` (versioned with a rationale), `foods` (cached OFF/USDA/manual items with their source), `food_logs`, `favorite_meals`, `water_logs`
- **Meals:** `recipes`, `meal_plans`, `pantry_items`, `grocery_lists`
- **Coach:** `coach_messages`, `memories`, `decisions` (the decision log), `briefings`
- **Plumbing:** `integrations` (encrypted credentials and permissions), `push_subscriptions`, `notifications`, `audit_log`, `sessions`, `app_settings`, `connector_grants` (Claude connector sign-ins; hashes only, D-050)

Every automated change to the plan or targets writes a row to `decisions`, with what changed, why and which evidence ids apply. Settings → Why the plan changed shows them.

## Request flow: the coach

```
message ──► symptoms.assessText()           deterministic red-flag check
              │ red flag ─► fixed safety reply, exercise hold, no LLM call
              ▼
           intents.detectIntent()            "15 minutes", "sore", "pizza", "missed 3"...
              ▼
           factsFor(intent)                  numbers from core + database, suggested actions
              ▼
     Open-ended question with AI enabled?
       no ─► rules answer with local calculations
       yes ─► llm.chat(current message + permitted fields from sharedContext)
                 ▼
              Reject generated quantities and URLs
                 ▼
              applyGuardrails()              block diagnosis, medication advice, extreme
                 │                           diets, supplements, nut ingredients, early HIIT
                 ▼                           blocked ─► rules answer instead
              reply (+ action buttons the user confirms)
```

Briefings (morning, post-workout, evening, Sunday review) follow the same pattern. `dueBriefings` decides which are due in the user's timezone (`core/coach/check-ins.ts`) and claims each in `app_settings` so it is sent once; `notify` respects quiet hours and notification permissions. On Vercel, where one scheduled run a day is allowed, `jobs.ts heartbeat` runs after every Apple Health send and every Today load (D-062); the worker's `tick` does the same where a worker runs.

## Training engine

- **Levels.** `levels.ts` defines 10 levels in 5 phases mapped to the 52-week framework. Each level sets session lengths, strength and mobility dosing, allowed Peloton class types, a maximum class difficulty and a minimum time at the level.
- **Weekly progression.** `progression.ts` runs once a week from completion, average RPE, soreness, pain reports, sleep, illness and readiness. It returns one of:
  - **advance**: only after the minimum weeks at the level, high completion and comfortable effort.
  - **hold**
  - **deload**
  - **step back**
  - **pause**: on safety holds.

  Every decision comes with plain-language reasons. Two or more overtraining signals force a lighter week.
- **Daily readiness.** `readiness.ts` scores the morning check-in. It can shorten or soften today's session, or swap it for mobility. It never adds volume.
- **Getting back on track.** `server/services/back-on-track.ts` finds the latest missed session (`pendingMiss`), stores the reason in `obstacles`, and sets `schedule.busyWeekOf` (then `regenerateWeek`) or `schedule.workoutCue`; replies come from `core/training/obstacles.ts`. The workout reminder rides on `dueBriefings` (D-063).
- **Coaching memory.** `server/services/patterns.ts` gathers 8 weeks of workouts, planned sessions, obstacles and move ratings for `core/coach/patterns.ts`, and keeps dismissed patterns in `app_settings` (`patterns:dismissed`). Training shows them; the daily plan takes one reason from them; the coach chat context gets their titles (D-064).
- **Guided workout.** The session page builds steps with `core/training/guided.ts` and last time's sets with `server/services/guided.ts lastTimeFor`; the client component runs the workout and posts once to `/api/training/finish` (`finishGuided`: `set_logs`, `setMoveFeel`, `logManualWorkout`), which then sends the after-workout note (D-065).
- **Daily plan.** `core/coach/daily-plan.ts` (pure) builds the day's plan from an input that `server/services/daily-plan.ts` assembles from the training plan, check-ins, reconciled Apple Health days, workouts, weights and food logs (D-059). Today and the morning push render it; it can only soften the planned session.
- **Rescheduling.** `reschedule.ts` handles missed sessions and returns after a break. There is no "make-up" doubling and no punishment workouts.
- **Peloton suggestions.** `classes.ts` filters the cached real catalog by level, duration and class type. A suggestion without a verified title, instructor, duration and URL is never shown. Fixture classes carry `[DEMO]` and no "Open in Peloton" link.

## Nutrition engine

- **Targets.** `targets.ts` starts from Mifflin-St Jeor times an activity factor and applies a moderate deficit. It has floors (1,500 kcal for men), a maximum rate of loss, and a protein target anchored to goal weight. Fiber, sodium, saturated fat and added sugar follow the Dietary Guidelines and AHA. Clinician limits always win.
- **Trend weight.** `trend.ts` applies exponential smoothing (about a 10-day window). Missing days carry the trend forward instead of inventing data.
- **Adaptive expenditure.** `adaptive.ts` back-calculates expenditure from intake and trend change over up to 28 days. It needs enough complete logging days and weigh-ins, and it blends with the formula by a confidence weight. Exercise calories are not added back by default.
- **Food logging.** Every food log stores how it was logged and a confidence (`measured`, `label`, `database`, `estimate`, `photo_estimate`), plus a list of uncertainty notes. Estimates are labelled as estimates in the UI.

## Meals

`planner.ts` builds a week from the recipe library. It:

- filters out anything with peanuts or tree nuts (word-level allergen detection plus an ingredient deny-list)
- prefers recipes that cover two dinners as leftovers
- uses pantry items first
- scales servings to the household

Only the user's own targets are compared with the user's portion. The children's portions are never given calorie targets. `grocery.ts` merges ingredients across recipes, subtracts the pantry and groups the rest by department.

## Frontend

- **Next.js App Router.** Pages render on the server and call services directly. Client components post to `/api/*` through `src/lib/client.ts`.
- **Styling.** Tailwind 4 with design tokens in `src/app/globals.css`. Dark mode follows the device setting by overriding the same tokens under `prefers-color-scheme: dark`; charts read them too. Barlow and Barlow Condensed are self-hosted.
- **Layout.** Mobile-first, single 560 px column, bottom tab bar.
- **Charts.** Hand-written SVG with tooltips and a table view (`src/components/charts.tsx`). Series colors are validated for color-vision deficiency.
- **PWA.** `public/manifest.webmanifest`, icons, and `public/sw.js`. The service worker caches only static assets, never pages or API responses (health data must not sit in a cache). When offline, navigation falls back to `/offline`.
- **Barcode scanning.** The `barcode-detector` ponyfill (ZXing WebAssembly, served from `/vendor`, same-origin under the CSP).

## Configuration and deployment

- `src/server/env.ts` validates environment variables with zod at first use.
- **Docker** (`Dockerfile`) has two targets:
  - `app`: the Next.js standalone server, non-root, with a health check on `/api/health`.
  - `worker`: tsx plus production dependencies. It runs the scheduler and the one-shot `migrate` job.
- **Compose** order: `db` healthy, then `migrate` completes, then `app` and `worker` start. PostgreSQL publishes no port.
- **CI** (`.github/workflows/ci.yml`): secret guard, lint, typecheck, unit, integration, build, Playwright, image builds.

## Replacing a piece

| To replace | Implement | Wire it in |
|---|---|---|
| LLM provider | `LlmProvider` in `src/integrations/llm/` | `getLlm()` in `llm/index.ts` and a new `LLM_PROVIDER` value |
| Peloton access | `PelotonClient` (see `fixture-client.ts` for the smallest example) | `src/integrations/peloton/index.ts` |
| Food database | Return `FoodRecord` from `src/integrations/types.ts` | `src/server/services/foods.ts` lookup order |
| Notifications channel | A sender in `src/server/services/notify.ts` | Settings → Briefings and notifications |
| Scheduler | Jobs are plain async functions exported from `src/worker/index.ts` | Any cron that calls them once |

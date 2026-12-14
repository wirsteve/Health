# AGENTS.md

Ground rules for anyone changing this repository, human or AI coding agent. Read this before you start; the rules under "Never" are not negotiable.

## What this is

A self-hosted, single-user fitness and nutrition coach. It is a Next.js PWA with PostgreSQL and a pg-boss worker. See [README.md](README.md) for setup and [ARCHITECTURE.md](ARCHITECTURE.md) for the layout.

## Never

1. **Never commit personal health information, real exports or credentials.** This covers `.env`, database dumps, Apple Health exports, Peloton CSVs, screenshots with real data, and real names in fixtures. Test data is fictional. CI rejects common secret and personal-data files, but you are the first line of defence.
2. **Never fabricate Peloton classes or links.** A class shown as real must come from the catalog the Peloton API returned (`peloton_classes` with `source = 'peloton_api'`). Demo data is marked `[DEMO]` and has no link. Model output is stripped of any URL that isn't a verified class.
3. **Never let a language model decide safety, numbers or plan changes.** Red-flag screening (`src/core/safety/symptoms.ts`) runs before any model call. Targets, plan changes and class choices come from `src/core`. A model may only phrase facts the app computed, and its output passes `applyGuardrails`.
4. **Never add diagnosis, prescribing, medication-change advice,** very-low-calorie diets, detoxes, fasting protocols or supplement recommendations. Never claim to replace a clinician. Clinician limits override calculated values.
5. **Never weaken a safety constraint to make a test pass or a feature work.** If a rule seems wrong, change it deliberately: update the evidence (EVIDENCE.md and `src/core/evidence.ts`), add a DECISIONS.md entry, and adjust the tests.
6. **Never send secrets to the browser.** Server configuration lives in `src/server/env.ts`. Don't create `NEXT_PUBLIC_*` variables for secrets. Never return or log integration credentials.
7. **Never present mock, fixture or untested integrations as production-ready.** Status labels in README.md and INTEGRATIONS.md must match reality.
8. **Never recommend peanuts or tree nuts** in recipes, plans, suggestions or prompts, and never call a product nut-free. Calorie or macro targets are for the user only, never for the children.

## Layout and boundaries

| Directory | May import | Must not |
|---|---|---|
| `src/core/` | other `src/core` files | DB, server, integrations, Next, React, network (enforced by ESLint) |
| `src/integrations/` | core types, zod | the DB. Each adapter takes an injectable `fetch`, and secrets are never logged. |
| `src/server/services/` | everything server-side | client-only modules |
| `src/components/` (`"use client"`) | `src/lib/*`, other components | `src/server/*`, `src/db/*`, env secrets |
| `src/app/**/page.tsx` (server) | services | values exported from `"use client"` modules (they arrive as references, not values; put shared constants in `src/lib/`) |

## Workflow

```bash
pnpm install
pnpm lint && pnpm typecheck
pnpm test:unit                      # fast; run constantly
pnpm test:integration               # needs Postgres (TEST_DATABASE_URL)
pnpm build && pnpm test:e2e         # needs Postgres (E2E_DATABASE_URL) and Chromium
```

- **New rule or number:** pure function in `src/core`, a unit test, and an evidence id via `cite(...)`. Automated plan or target changes also call `logDecision` with a plain-language rationale.
- **New API route:** wrap it in `route()` from `src/server/api.ts` and validate the body with zod. It is protected by the session and the CSRF check in `src/proxy.ts`. Only add a public path when the endpoint has its own authentication.
- **New external call:**
  - an adapter in `src/integrations/` with zod-validated responses and a fixture test
  - a permission toggle if it sends personal data
  - a row in INTEGRATIONS.md and in SECURITY.md under "What leaves the server"
- **Schema change:** edit `src/db/schema.ts`, then run `pnpm db:generate`. Commit the generated SQL in `drizzle/`. Never edit an applied migration.
- **UI:**
  - Mobile-first in the single 560 px column; use the design tokens in `globals.css`. Never hard-code a color: tokens carry the dark-mode values (use `text-on-accent` on spruce or alert fills, `bg-caution-wash`/`bg-alert-wash` for notices, `SERIES` for chart lines).
  - Plain, sentence-case copy written for a beginner.
  - Label every estimate as an estimate.
  - Make every interactive element reachable by role and label (the end-to-end tests rely on this).
- **Docs:** update the matching file in the same change:
  - README for setup and status
  - INTEGRATIONS, SECURITY, EVIDENCE as relevant
  - DECISIONS for design choices
  - CHANGELOG under `[Unreleased]`
  - TEST_PLAN for new suites

## Commit hygiene

- Small, focused commits with messages that say what and why.
- Before pushing, run lint, typecheck and the unit tests at minimum. Run the integration and end-to-end tests when you touch services, routes or pages.
- Check `git status` for stray files. Anything under `data/`, `exports/`, `backups/`, `uploads/` or ending in `.env`, `.sql.gz`, `.dump` or `.xml` from Apple Health must not be added.

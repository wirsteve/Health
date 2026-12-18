# Security and privacy

The app holds one person's health information: medical history, medications, symptoms, weight, food and workouts. It also holds account credentials (Peloton, AI provider keys). This document says what is protected, how, and where the limits are.

## Reporting a problem

This is a personal, single-user project. If you find a vulnerability, open a private security advisory on the repository. Don't file a public issue.

## Threat model

| Threat | Mitigation |
|---|---|
| Someone on the network opens the app | Passphrase login. Session cookie is `HttpOnly`, `SameSite=Lax`, and `Secure` when served over HTTPS. Each sign-in creates a server-side session; signing out ends it on the server, and Settings → Signed-in devices can end any other device's session. The app binds to `127.0.0.1` and is meant to be reached through Tailscale or an HTTPS reverse proxy. |
| Passphrase guessing | scrypt hash (N=16384, r=8, p=1, random salt) compared in constant time. Failed sign-ins are counted in the database (`server/services/auth-attempts.ts`), so the limit holds across every server instance: 8 per IP and 30 overall per 15 minutes (setup links: 5 and 20). The IP is stored only as a keyed hash. An in-memory limit in front of it saves a database query on bursts. After sign-in, the `next` address is resolved against the site's own origin, so a crafted link can't send you to another site. |
| Cross-site request forgery | `src/proxy.ts` rejects state-changing `/api/*` requests whose `Origin` is not this host. `SameSite=Lax` keeps the cookie off cross-site POSTs. |
| Cross-site scripting, clickjacking | React escaping; CSP `default-src 'self'`, `connect-src 'self'`, `frame-ancestors 'none'`, `form-action 'self'`; `X-Frame-Options: DENY`; `nosniff`. |
| Database or backup leak | Highest-risk fields are encrypted with AES-256-GCM using `APP_ENCRYPTION_KEY`, which lives only in `.env`: private health answers (conditions, medications, limitations, clinician notes) and every integration credential. PostgreSQL publishes no port in Compose. `scripts/backup.sh` encrypts every dump to an age public key, so the server can't read its own backups. |
| Secrets reaching the browser | All keys are read in `src/server/env.ts` (server-only). No `NEXT_PUBLIC_*` variable carries a secret; the VAPID *public* key is the only key sent to the browser. Integration credentials are never returned by any API, export or log. |
| Peloton password exposure | Used once to obtain a token, then discarded. Only the encrypted token is stored. It never appears in errors or logs (covered by an end-to-end test). Paste-a-token and CSV import avoid giving the app a password at all. |
| Server-side request forgery (recipe import) | http/https only, ports 80/443, no credentials in URLs. Every redirect hop is re-checked. Every DNS answer must be a public unicast address, and the connection uses only the answers that passed (the address is pinned, so DNS rebinding can't swap in a private one). 2 MB and 10 s limits, applied after decompression. |
| Health data in browser caches | The service worker caches only static assets, never pages or API responses. API responses with personal data send `Cache-Control: no-store` where it matters (export). |
| Data sent to third parties | See [What leaves the server](#what-leaves-the-server). Each integration can be switched off in Settings → What each connection may do. Health conditions are not shared with an AI provider unless you turn that on. |
| Committing personal data to Git | `.gitignore` covers `.env*`, exports, backups, dumps, Apple Health files and Peloton CSVs. `.dockerignore` keeps them out of images. CI fails if any such file is tracked. The demo seed uses a fictional person. |
| An AI model saying something unsafe | Deterministic red-flag screening runs before any model call. Output guardrails block diagnosis, medication changes, extreme diets, supplements and nut ingredients. Unknown links are removed. The model never decides numbers or plan changes. See [ARCHITECTURE.md](ARCHITECTURE.md#request-flow-the-coach). |

## Secrets

| Secret | Where it lives | If it leaks |
|---|---|---|
| `APP_PASSPHRASE_HASH` | `.env` | Offline guessing becomes possible. Change the passphrase (`pnpm hash-passphrase`) |
| `SESSION_SECRET` | `.env` | Signatures can be forged, but a forged token still needs a live session id from the database. Rotate it, which signs everyone out |
| Backup identity (`backup-key.txt`) | Your password manager, never the server | Anyone with it and a backup file can read the whole database. |
| `APP_ENCRYPTION_KEY` | `.env`, plus your own offline backup | Encrypted fields readable by whoever also has the database. Rotate it with `pnpm rotate-key` (see README, "Rotating the encryption key"). Keep the old key while old backups exist. |
| `POSTGRES_PASSWORD` | `.env` | Only reachable from the Compose network |
| `ANTHROPIC_API_KEY` / `OPENAI_COMPATIBLE_API_KEY` / `USDA_FDC_API_KEY` | `.env` | Revoke the key at the provider |
| Apple Health sync key | Made in Settings → Apple Health and shown once; the server keeps only its SHA-256 hash. Lives in your iPhone Shortcut | Someone could post fake weight or steps, but can't read anything. Settings → Apple Health → Make a new key (or Turn off sync), then update the Shortcut |
| `HEALTH_INGEST_TOKEN` (optional) | `.env`, and the iOS Shortcut | Same as the sync key. Rotate it and update the Shortcut |
| Claude connector tokens | Held by Claude after you press Allow. The server keeps only SHA-256 hashes of sign-in codes and refresh tokens; access tokens are signed, last an hour and name their sign-in | Someone could read your plan, workouts, weight, sleep and food (never private health notes) until you press Disconnect or "Turn off and disconnect everything" in Settings → Claude app, which works at once |
| `VAPID_PRIVATE_KEY` | `.env` | Someone could send push messages to your subscribed devices |
| Peloton token | Database, encrypted | Disconnect in Settings and change your Peloton password |

Generate secrets with `pnpm gen-keys`. Never paste them into chats, issues or commits.

### Hosted on Vercel and Neon

- **First sign-in.** With no `APP_PASSPHRASE_HASH`, the passphrase is chosen through a one-time link carrying `SETUP_CODE`. The code is compared in constant time, attempts are rate-limited, the first passphrase wins (a database insert that can't be repeated), and only its scrypt hash is stored, in `app_settings`. After that the code does nothing.
- **Scheduled jobs.** `/api/cron/*` is a public path that requires `Authorization: Bearer <CRON_SECRET>` (constant-time check; closed if the secret is missing or shorter than 16 characters). Responses carry only the job name and ok/failed.
- **Claude connector.** `/api/mcp` and the OAuth endpoints are public paths with their own authentication (bearer access token, PKCE) and are exempt from the CSRF origin check because they never use the sign-in cookie. The consent page and its Allow action need the normal signed-in session and the same-origin check. A sign-in cookie can't be used as an access token or the other way round: they are signed with different keys derived from `SESSION_SECRET` and carry different subjects. Codes may only be sent to Claude's callback or a loopback address. Sign-ins are audited (`connector.allowed`, `connector.revoked`, `connector.turned_off`) and pruned 30 days after they end.
- **Where data lives.** The database is Neon (a hosted PostgreSQL); the app runs on Vercel. Both providers can technically access what they host. Sensitive health notes and integration credentials stay encrypted with `APP_ENCRYPTION_KEY`, which is stored only as a Vercel sensitive variable.

## What leaves the server

| Destination | When | What is sent |
|---|---|---|
| Peloton (`auth.onepeloton.com`, `api.onepeloton.com`) | Connect, sync every 30 min (05:00–23:00), catalog daily | Your credentials or token; requests for your workouts and the class catalog |
| Open Food Facts | Barcode lookups and packaged-food search | The barcode or search text, with a generic User-Agent |
| USDA FoodData Central | Food search, if a key is set | The search text |
| AI provider | Open-ended chat, briefing notes and food estimates, if enabled | Chat sends the current message, including anything you type. Previous turns and memories stay local. Separate permissions control training summaries, nutrition summaries and private health notes. Only chat can include the latter. Photo estimates and unmatched food descriptions have separate switches. |
| Anthropic, through your Claude account | Only after you add the connector in Claude and press Allow, then whenever Claude calls a tool in a chat | The tool results: plan, workouts, weight, sleep, steps, heart rate, food log and targets, as allowed in Settings → What each connection may do → Claude app. Never private health notes, screening answers, memories, lab results or credentials. A day paused for safety is reported only as paused; the symptom you reported isn't passed on. Anthropic handles it under your Claude account's privacy settings |
| Recipe sites | When you import a recipe URL | A GET request to that URL |
| Your push service (Apple) and webhook | Notifications | Short notification text. Keep the webhook on a host you control. |

Lab results imported from Health Records go nowhere: no row in the table above receives them, the Claude connector has no tool for them, and the AI provider never sees them.

The pocket ride coach page (`src/pocket/`) has no server. When it runs as a claude.ai artifact, it saves your setup, which joints you said are sore, check-ins and workout logs to the viewer's private area of the artifact's storage on claude.ai. Elsewhere it uses the browser's local storage. A Peloton CSV you pick is read in the browser. Only the date, type, minutes, title and instructor of each workout are kept; the instructor is used to show favourite instructors. An Apple Health export is also read in the browser and never uploaded. From it the page keeps daily sleep, resting heart rate, steps, weight and food totals for the last 120 days, plus the date, type and minutes of workouts, in the same private storage. Food-habit progress (which habit and the days ticked) is stored there too.

The installed phone app (`pnpm app:build`, served by GitHub Pages) is the same page with no claude.ai storage: everything stays in the phone's local storage for that site, including the first names of the people using it, each person's plan under its own key. The host only serves the static files and receives ordinary page requests; it never receives your plan or logs. "Download a backup" writes your whole saved state to a JSON file you choose where to keep, so treat that file as private health information. The calendar buttons build a calendar file on the phone and hand it to the phone's calendar; nothing is sent anywhere. The service worker caches only the page, its icons and the fonts. Like the artifact, it loads the Barlow fonts from Google Fonts.

The artifact page's one outbound call is optional: "Add this week to Google Calendar" sends each workout's title, length and time to Google through the viewer's own claude.ai connector, after claude.ai asks for approval. Nothing about health, sleep or food goes into the event. The desk-break reminders send only a title, the times and the break ideas. The page also stores the if-then plan you picked and a daily count of desk breaks.

Food product images from Open Food Facts load directly in the browser (CSP `img-src https:`). That reveals your IP address to their image host.

## Data control

- **Export.** Settings → Your data → Export downloads everything as JSON (`coach-export-v1`). Credentials are excluded.
- **Delete.** Removes data by scope: food, training, health, coach, or everything. You must type `DELETE` to confirm. Deletions are audit-logged, without the deleted content.
- **Audit log.** Records logins, failed logins, safety holds, imports, permission and credential changes, exports and deletions. It never records secrets or health details.

## Dependency advisories

- **CVE-2026-44575 (Next.js).** Prefetch-specific route variants could bypass authorization done in middleware or a proxy, in Next.js 15.2.0 up to 15.5.16 and 16.x before 16.2.5. This app uses a newer, fixed release and also checks the session in `src/proxy.ts` for every matched path, prefetch requests included. Keep Next.js updated.

## Known gaps

These are accepted for a single-user deployment behind Tailscale or HTTPS. Revisit them before exposing the app more widely.

1. **CSP allows `'unsafe-inline'` scripts.** Next.js needs it without per-request nonces. React escaping is the main XSS defence.
2. **Connector refresh tokens are rotated without reuse detection.** An old refresh token stops working, but presenting it doesn't revoke the connection. Reuse detection would disconnect Claude whenever its client retries a refresh after a dropped response; for one person, that cost is higher than the risk. Disconnect in Settings → Claude app at any time.
3. **Most fields are not encrypted.** Private health notes, lab results and connection credentials are encrypted with `APP_ENCRYPTION_KEY`; lab results use an HMAC of the result as their duplicate key, so the key itself reveals nothing. Weight, food logs and workouts are protected by database access only. Use disk encryption on the server. Backups made with `scripts/backup.sh` are encrypted.
4. **Peloton's API is unofficial.** Using it may conflict with Peloton's terms. CSV import is the conservative alternative.
5. **Preview deployments share the production database variables.** They don't have `SESSION_SECRET` or `APP_ENCRYPTION_KEY`, so they can't sign anyone in or read encrypted fields, but a preview build runs migrations. Only `main` is deployed (`vercel.json` turns off `claude/*` previews); don't push migrations to other branches.

## For contributors

- Never log request bodies, tokens, passwords or health fields. Use `audit()` with non-sensitive detail. Log and return errors through `safeErrorMessage()` (`server/errors.ts`): database errors carry every query parameter, and it reduces them to the Postgres error code.
- A `GET` never writes data or calls an AI provider: a cross-site link can trigger a `GET` with your cookie. Generation and changes use `POST`, which the proxy checks for same-origin.
- New external calls go through an adapter in `src/integrations/`, validate responses with zod, and get a permission toggle if they send personal data.
- New secrets go in `src/server/env.ts` and `.env.example` (empty value) and are documented here.
- Test data must be fictional. Real exports, screenshots with real data and real credentials never enter the repository.

# Repository Integration & Licensing Assessment

Prepared 2026-12-14 for a personal fitness and nutrition coaching app. Target stack: Next.js 15+/TypeScript, Tailwind, PostgreSQL with Drizzle, pg-boss, Docker Compose, all-TypeScript backend.

## Method and limits

- **Repo metadata.** Taken from the GitHub REST `search/repositories` and `search/issues` endpoints. Per-repo endpoints (`repos/{o}/{r}`, `/releases`) are blocked for repos not attached to this session, so these come from other sources:
  - "Latest release" is the newest git tag (`git ls-remote --tags`), cross-checked against CHANGELOGs.
  - "Open issues" from search includes PRs. Where I separately counted issues only (`is:issue is:open`), both numbers are given.
- **Clones.** All repos were cloned with `--depth 1` into `/tmp/claude-0/s/743183751183/scratchpad/repos/`. I read them only and executed nothing from them.
- **Live testing was impossible.** Peloton, USDA and Open Food Facts hosts cannot be reached from here. Every statement about how a live API behaves today comes from other people's source code, issues and docs. These are marked **unverified (source-derived)**. Nothing was tested against a live endpoint.
- **Extra repos.** Besides the ones you asked for, I read these because they turned out to be load-bearing:
  - `edwork/homeassistant-peloton-sensor` (Apache-2.0)
  - `justmedude/pylotoncycle` (BSD-2-Clause)
  - `mvanhorn/printing-press-library` Peloton and nutrition CLIs (Apache-2.0), sparse checkout
  - `openfoodfacts/openfoodfacts-js` (Apache-2.0)
  - `cagnulein/qdomyos-zwift` `src/peloton.cpp` (GPL-3.0), via raw download
  - the FDC OpenAPI spec mirrored in `jentic/jentic-public-apis`
  - the Open Food Facts server API docs at `openfoodfacts/openfoodfacts-server/docs/api/index.md`

---

## 0. Summary table

| Repo | License (SPDX) | Stars | Last push / last commit | Latest release/tag | Open (search count) | Lang | Recommendation |
|---|---|---|---|---|---|---|---|
| rlasker3/peloton-mcp | **none** (no LICENSE file, so all rights reserved) | 3 | 2026-03-31 / 2026-03-31 (single "Initial release" commit) | none | 0 | Python | **Reference** (endpoint and GraphQL facts only) |
| philosowaffle/peloton-to-garmin | GPL-3.0 | 360 | 2026-04-10 / 2026-04-09 | v6.1.0 (= HEAD) | 40 (31 issues) | C# | **Reference** (auth protocol facts, fixture shapes); no code copy |
| pelo-tech/peloton-api-spec | **none** | 29 | 2021-05-02 / 2021-05-02 | none | 1 | OpenAPI | **Reference** only; ~5.6 years stale, auth section obsolete |
| jasonmotylinski/peloton-planner | **none** | 1 | 2026-02-02 | none | 0 | Python | **Reference** (Stack GraphQL usage) |
| krishnabhat/fitness-copilot | Proprietary "personal, non-commercial" (GitHub: NOASSERTION) | 2 | 2026-11-13 / 2026-09-29 | none | 0 | Python + prompts | **Reference ideas only** |
| MuscleOtter/rowan-fitness-skill | MIT | 5 | 2026-09-29 / 2026-09-18 | 1.18.0 | 4 | Markdown + Python | **Reference / adapt prompts** (MIT allows copying with notice) |
| jkguidaven/healthos | MIT | 2 | 2026-04-13 | none | 1 | TypeScript (Expo/RN, Drizzle, Gemini) | **Port small pure functions** (MIT) |
| wger-project/wger | AGPL-3.0-or-later (code); exercise/ingredient data per entry: CC-BY-SA 3/4, CC-BY 4, CC0; OFF-derived ingredients ODbL | 7,401 | 2026-12-13 / 2026-12-10 | 2.7 | 240 (190 issues) | Python/Django | **Run unmodified as a container, or consume its data/API with attribution.** No code copy. |
| gymcoach-app/gymcoach | MIT | 209 | 2026-12-10 / 2026-12-10 | v1.0.0 (2026-10-05) | 13 | TypeScript (Next 15, Prisma, Postgres, Anthropic SDK, MCP) | **Port code** (closest stack match; MIT) |
| simonoppowa/OpenNutriTracker | GPL-3.0 | 3,217 | 2026-12-13 / 2026-11-09 | v2.7.0 | 294 (171 issues) | Dart/Flutter | **Reference** (OFF/FDC handling, nutrient IDs) |
| mealie-recipes/mealie | AGPL-3.0 | 14,160 | 2026-12-14 / 2026-12-14 | v3.33.0 | 122 (54 issues) | Python/FastAPI + Vue | **Reference** for schema and labels; optional sidecar container via REST |
| openfoodfacts/openfoodfacts-python | MIT (SDK; some files CC0 under REUSE). Data: ODbL + DbCL, images CC-BY-SA 3.0 | 480 | 2026-12-06 | v5.4.1 | 52 | Python | **Reference** (Python, not usable in TS). Call REST directly or use the official JS SDK |

**Extra repos found (section 13):**

| Repo | License | Stars | Last push | Notes |
|---|---|---|---|---|
| edwork/homeassistant-peloton-sensor | Apache-2.0 | 104 | 2026-12-01 | Best permissive reference for current Peloton auth and fixtures |
| justmedude/pylotoncycle | BSD-2-Clause | 59 | 2026-07-21 (v0.9.5) | Same password grant as above |
| mvanhorn/printing-press-library (peloton) | Apache-2.0 | 2,195 (monorepo) | 2026-12-13 | Browse filter params, live-tested quirks |
| openfoodfacts/openfoodfacts-js | Apache-2.0 | 267 | 2026-12-12 | Official TS SDK, but still `2.0.0-alpha.36` |
| Sec-ant/barcode-detector | MIT | 249 | 2026-12-11 | Barcode scanning that works on iOS Safari |
| yuhonas/free-exercise-db | Unlicense | 2,249 | 2026-12-14 | Public-domain exercise dataset |
| timgit/pg-boss | MIT | 4,209 | 2026-12-14 | Already in the stack |
| jakeboone02/parse-ingredient | MIT | 25 | 2026-12-03 | Ingredient-line parser |
| twistymaze/trendweight | MIT | 44 | 2026-12-13 | Weight trend reference |

---

## 1. Peloton auth flow: detailed findings (most important)

### 1.1 What changed

- **The legacy login is dead.** Around October 2025 Peloton turned off `POST https://api.onepeloton.com/auth/login` (body `{username_or_email, password}`, which set the `peloton_session_id` cookie). It now returns `403 {"status":403,"message":"Access forbidden. Endpoint no longer accepting requests."}`.
  - Evidence: P2G issues #795 (2025-10-29, 113 comments) and #798 (2025-10-31); pylotoncycle issues #24 (2025-12) and #26 (closed 2026-06-05).
- **The replacement is Auth0 at `auth.onepeloton.com`, issuing JWT bearer tokens.** Every maintained client I found now calls `api.onepeloton.com` with `Authorization: Bearer <access_token>`.
- **The spec repo is obsolete on auth.** `pelo-tech/peloton-api-spec` still describes only the cookie login, so its auth section should be ignored.

### 1.2 Three ways in, by maintained client (all unverified live)

**A. Auth0 Resource-Owner Password grant with the "mobile/web app" client. This is the simplest and most widely used.**

Used by:
- `edwork/homeassistant-peloton-sensor`: Apache-2.0, last commit 2026-12-01. Its tests mock exactly this flow.
- `justmedude/pylotoncycle`: BSD-2, v0.9.5, 2026-07-21.
- `rlasker3/peloton-mcp`: no license, 2026-03-31.

Login request:
```
POST https://auth.onepeloton.com/oauth/token
Content-Type: application/json
{
  "grant_type": "password",
  "client_id": "mgsmWCD0A8Qn6uz6mmqI6qeBNHH9IPwS",
  "scope": "openid offline_access",
  "username": "<email or username>",
  "password": "<password>"
}
```

- **Scope and audience vary by client.**
  - HA and pylotoncycle send `scope: "openid offline_access"` (pylotoncycle orders it "offline_access openid") and no audience.
  - peloton-mcp adds `"audience": "https://api.onepeloton.com/"` and `"scope": "openid peloton-api.members:default offline_access"`. Its comment says that audience and scope are "required for Stack write mutations via the GraphQL gateway" (unverified).
- **Response fields:** `access_token` (JWT), `refresh_token`, `id_token`, `expires_in`, `token_type`, `scope`.
- **Token claims (from HA's code):**
  - The access token is valid for about 48 hours (`exp` claim). P2G's default TTL is 172800 s.
  - The JWT claim `http://onepeloton.com/user_id` carries the Peloton user id. If it is absent, fall back to `GET /api/me` and read `id`.

Refresh request:
```
POST https://auth.onepeloton.com/oauth/token
{ "grant_type": "refresh_token", "client_id": "mgsmWCD0A8Qn6uz6mmqI6qeBNHH9IPwS", "refresh_token": "<rt>" }
```
- pylotoncycle and peloton-mcp also send `"redirect_uri": "https://members.onepeloton.com/callback"`.
- Per HA's docs, a refresh does **not** return a new refresh token. The original keeps working, so keep the previous one if none comes back.

Revoke request: `POST https://auth.onepeloton.com/oauth/revoke {"client_id": "...", "token": "<refresh_token>"}`.

Errors, as HA classifies them:
- Bad credentials or refresh token: HTTP 403 with `error: "invalid_grant"` or `"access_denied"`.
- MFA-enabled accounts: `error: "mfa_required"`, which HA does not support.
- `unauthorized_client` / `invalid_client` means Peloton has stopped accepting this client or grant.
- 429 and 5xx: retry, honouring `Retry-After`.

HA's operating rules, worth copying as policy:
- Use the password **once** to get tokens and do not store it.
- Refresh proactively 300 s before `exp`.
- Retry once after a 401.
- Never follow redirects on token requests.
- Revoke the refresh token when the account is removed.

**B. Emulating the Auth0 Universal Login with PKCE, using the "web" client. This is what peloton-to-garmin v6 does.**

The code is GPL-3.0, so implement this only clean-room from the protocol description below. The constants come from `src/Common/Dto/Settings.cs` and are user-overridable:

| Setting | Value |
|---|---|
| ApiUrl | `https://api.onepeloton.com/` |
| AuthDomain | `auth.onepeloton.com` |
| AuthClientId | `WVoJxVDdPoFx4RNewvvg6ch2mZ7bwnsM` |
| AuthAudience | `https://api.onepeloton.com/` |
| AuthScope | `offline_access openid peloton-api.members:default` |
| AuthRedirectUri | `https://members.onepeloton.com/callback` |
| Auth0ClientPayload | base64 of `{"name":"auth0.js-ulp","version":"9.14.3"}` |
| AuthAuthorizePath | `/authorize` |
| AuthTokenPath | `/oauth/token` |
| BearerTokenDefaultTtlSeconds | 172800 |

Flow, from `src/Peloton/Auth/PelotonAuthApiClient.cs`:
1. Generate a PKCE verifier (64 random bytes, base64url, truncated to 64 chars), `code_challenge = base64url(SHA256(verifier))` with method S256, plus random `state` and `nonce`.
2. `GET https://auth.onepeloton.com/authorize` with these query parameters:
   - `client_id`, `audience`, `scope`
   - `response_type=code`, `response_mode=query`
   - `redirect_uri`, `state`, `nonce`
   - `code_challenge`, `code_challenge_method=S256`
   - `auth0Client=<payload>`

   Follow redirects with a cookie jar. Record the first redirect URL as the login URL and take `state` from it if present.
3. Read the `_csrf` cookie, scoped to path `/usernamepassword/login` on `https://auth.onepeloton.com`. If it is missing, P2G throws "Missing CSRF token".
4. `POST https://auth.onepeloton.com/usernamepassword/login`.
   - Body (JSON):
     - `client_id`, `redirect_uri`
     - `tenant: "peloton-prod"`, `response_type: "code"`
     - `scope`, `audience`
     - `_csrf`, `state`, `_intstate: "deprecated"`, `nonce`
     - `username`, `password`
     - `connection: "pelo-user-password"`
     - `code_challenge`, `code_challenge_method`
   - Headers:
     - `Content-Type: application/json`
     - `Accept: */*`
     - `Origin: https://auth.onepeloton.com`
     - `Referer: <login URL>`
     - `Auth0-Client: <payload>`
   - Do not follow redirects.
5. If the response has a `Location`, follow it. Otherwise parse the returned HTML `<form>` (its action, normally Auth0's `/login/callback`, plus hidden inputs `wa`, `wresult`, `wctx`). POST that form url-encoded with a browser User-Agent and follow redirects.
6. Follow redirects until one carries `?code=...&state=...` on the callback.
7. Exchange the code:
   ```
   POST https://auth.onepeloton.com/oauth/token
   Content-Type: application/json
   { grant_type: "authorization_code", client_id, code_verifier, code, redirect_uri }
   ```
8. Refresh: `POST /oauth/token`, **form-urlencoded**, `{grant_type: "refresh_token", client_id, refresh_token}`.
9. Get the user id with `GET https://api.onepeloton.com/api/me` (Bearer token plus `Peloton-Platform: web`), reading `id`.

Fallback: P2G accepts a pasted `BearerToken`, copied from browser DevTools on members.onepeloton.com, which lasts about 48 h.

Known breakage:
- Issue #820 (open since 2026-02-02): "Missing CSRF token". It is intermittent, and the reporter says it later started working again.
- The `/authorize` page may be bot-protected by Cloudflare (`__cf_bm` cookies show up in the logs).

Observation, unverified: `ConstructAndSaveAuth` sets `ExpiresAt = UtcNow.AddHours(token.ExpiresIn)`. `expires_in` is in seconds, so the cached token looks valid for far too long. P2G's Polly retry policy also excludes 401s. Do not copy this pattern.

**C. Auth0 "password-realm" grant (printing-press CLI, Apache-2.0)**

```
POST https://auth.onepeloton.com/oauth/token
(form-urlencoded)
grant_type=http://auth0.com/oauth/grant-type/password-realm
client_id=WVoJxVDdPoFx4RNewvvg6ch2mZ7bwnsM
realm=pelo-user-password
scope=openid offline_access peloton-api.members:default
audience=https://api.onepeloton.com/
username=...
password=...
```

That repo's patch notes (2026-08-13) also claim that `/api/me` and `performance_graph` reject the bearer token with `401 {"error_code":3020,"message":"Not logged in"}` and need a `peloton_session_id` cookie from `/auth/login`. **This contradicts three other maintained clients**, which call `/api/me` and `performance_graph` with the bearer token alone:
- P2G calls `/api/me` with the bearer token as part of its auth.
- HA (Dec 2026) uses bearer-only for `/api/me` and `/api/workout/{id}/performance_graph`.
- peloton-mcp does the same.

It also contradicts the 403 that `/auth/login` returns. Treat it as unverified, possibly an artifact of the token's audience. If it happens, the test to try first is adding `audience=https://api.onepeloton.com/` plus scope `peloton-api.members:default`.

**D. Official third-party ("3P") API. Not available to us.**

`cagnulein/qdomyos-zwift` (GPL-3.0) uses a partner API with its own registered client id and secret, compiled in as `PELOTON_CLIENT_ID_S` and `PELOTON_SECRET_KEY`:
- Base: `https://api-3p.onepeloton.com/api/v1/...` with paths `me`, `user/workouts?sort_by=-created&page=&limit=`, `workout/{id}`, `workout/{id}/summary`, `workout/{id}/performance_graph?every_n=`, `ride/{id}/details?stream_source=multichannel`, `instructor/{id}`.
- Auth: a standard authorization-code flow via `https://auth.onepeloton.com/oauth/authorize` and `/oauth/token`, with scopes `openid offline_access 3p.profile:r 3p.workout:r` and its own redirect URI.

This is the only sanctioned route, but it needs a partner client from Peloton. Worth tracking; not usable now.

### 1.3 Recommended auth design for our app (TypeScript, own code)

1. **Primary: flow A**, implemented from scratch, with HA's Apache-2.0 module as the design reference.
   - Try `scope: "openid offline_access"` first.
   - Add `audience` plus `peloton-api.members:default` if Stack GraphQL writes fail.
   - Store `{access_token, refresh_token, expires_at, user_id}` encrypted in Postgres, and don't keep the password.
   - Have a pg-boss job refresh when `now >= exp - 300s`.
2. **Fallback 1: a "paste bearer token" admin field** (P2G pattern).
3. **Fallback 2: flow B (PKCE + ULP emulation)**, clean-room, behind a feature flag. It is fragile because of CSRF and Cloudflare.
4. **Surface clear errors** for `invalid_grant`, `mfa_required` (unsupported) and `unauthorized_client` (meaning Peloton has blocked this client).
5. **Risk note:** this is reverse-engineered and can break without notice. It also uses Peloton's first-party client id, and Peloton's Terms of Service very likely forbid unauthorised automated access (I could not read the ToS here). This is acceptable for a personal tool, but design the integration to degrade gracefully.

### 1.4 REST endpoints and headers (base `https://api.onepeloton.com`)

**Common request headers:**
- `Authorization: Bearer <jwt>`
- `Peloton-Platform: web`. P2G says it is needed to get GPS points for outdoor workouts. HA says some endpoints such as user overview require it. peloton-mcp says `/api/ride/filters` requires it.
- `Accept: application/json`

**Optional headers seen in peloton-planner:**
- `Peloton-Client-Details: base64({"Device Type":"Web","App Version":"1.0.0"})`
- `Origin: https://members.onepeloton.com`, `Referer: https://members.onepeloton.com/`
- A Firefox User-Agent

I could not tell whether these are needed (unverified).

| Purpose | Request | Source |
|---|---|---|
| Current user | `GET /api/me` → `id`, `username`, `first_name`, `last_name`, `total_workouts`, `workout_counts`, `cycling_ftp`, `estimated_cycling_ftp`, `cycling_ftp_source`, `cycling_workout_ftp`, `default_max_heart_rate`, `customized_max_heart_rate`, `weight`, ... | P2G, HA, mcp |
| User settings | `GET /api/user/{id}/settings` (distance units etc.) | HA |
| Workout list (paged) | `GET /api/user/{id}/workouts?joins=ride,ride.instructor&limit=<n>&page=<0-based>&sort_by=-created` | P2G, HA |
| Workout list (date range) | `GET /api/user/{id}/workouts?from=<ISO8601 UTC>&to=<ISO8601 UTC>&sort_by=-created&joins=ride` | P2G |
| Workout detail | `GET /api/workout/{workoutId}?joins=ride,ride.instructor` | P2G, HA |
| Performance graph | `GET /api/workout/{workoutId}/performance_graph?every_n=<seconds>`. P2G uses 1, HA and mcp use 5. HA notes the last sample is always included. | all |
| Class details | `GET /api/ride/{rideId}/details` (optionally `?stream_source=multichannel`) → `{ ride: {...}, segments: { segment_list: [...] }, ... }`. Note that peloton-mcp does `data.ride or data`. | P2G, mcp, spec |
| Instructors | `GET /api/instructor?limit=100&page=0`. This lists active instructors only. Past instructors appear in `/api/ride/filters` values. | mcp, spec |
| Browse classes | `GET /api/v2/ride/archived?...` (section 3) | spec, mcp, printing-press |
| Filter vocabulary | `GET /api/ride/filters?library_type=on_demand&browse_category=<cat>&include_icon_images=false` → `filters[]` with `{name, display_name, type, values[{value, display_name}]}` and `sorts[]` with `{value:{sort, desc}, display_name, slug}` | mcp, spec, printing-press |
| Text search | `GET /api/search/class?query=<text>` (peloton-planner only; response shape unknown; unverified) | planner |
| Challenges | `GET /api/user/{id}/challenges/current?has_joined=true`, `GET /api/user/{id}/challenge/{challengeId}` | P2G |
| Stack (GraphQL) | `POST https://gql-graphql-gateway.prod.k8s.onepeloton.com/graphql` (section 4) | mcp, planner |

**Paged list envelope** (HA fixture; P2G `PagedPelotonResponse`): `{ data: [...], limit, page, total, count, page_count, show_previous, show_next, sort_by }`.

**Workout object fields** (P2G real fixture `cycling_workout.json`):
- `id`, `user_id`, `status` ("COMPLETE"), `name`, `title`, `workout_type` ("class")
- `fitness_discipline`, `metrics_type`, `device_type` ("home_bike_v1", "home_bike_plus", "home_tread"...), `device_type_display_name`, `platform`
- `created_at`, `start_time`, `end_time` (unix seconds), `timezone`
- `total_work` (joules), `is_total_work_personal_record`
- `has_pedaling_metrics`, `has_leaderboard_metrics`, `leaderboard_rank`, `total_leaderboard_users`
- `ftp_info {ftp, ftp_source, ftp_workout_id}`
- `total_heart_rate_zone_durations`, `average_effort_score`
- `peloton_id`, `strava_id`, `fitbit_id`
- `ride {...}` when joined
- `movement_tracker_data` (strength classes with rep tracking)

Discipline values (P2G enum): `cycling`, `bike_bootcamp`, `running`, `walking`, `cardio`, `circuit`, `strength`, `stretching`, `yoga`, `meditation`, `caesar` (rower), `caesar_bootcamp`.

Quirks found by printing-press in live testing (unverified by me):
- `device_time_created_at` is local wall time, not UTC.
- Workout history includes non-Peloton workouts (`device_type` != peloton).
- `/api/me` `last_workout_at` can be stale by years.
- Workout titles are nested under `ride.title`, so you must pass `joins=ride`.
- HA notes ride id `"00000000000000000000000000000000"` means "no class" (Just Ride).

### 1.5 Performance-graph field names (for fixtures)

Top-level keys (P2G real fixture): `duration`, `is_class_plan_shown`, `segment_list[]`, `seconds_since_pedaling_start[]`, `average_summaries[]`, `summaries[]`, `metrics[]`, `has_apple_watch_metrics`, `location_data`, `is_location_data_accurate`, `splits_data`, `target_metrics_performance_data {target_metrics[], time_in_metric[]}`, `effort_zones`, `muscle_group_score[]`.
- Rower adds `caesar_metrics`, `splits_metrics`.

**`metrics[]` items:** `{display_name, display_unit, max_value, average_value, values[], slug}`.
- Heart rate adds `missing_data_duration` and `zones[]`, each `{display_name:"Zone 1", slug:"zone1", range:"<120 bpm", duration, max_value, min_value}`.
- Tread `pace` has `alternatives[]` (e.g. a `speed` metric).

Metric slugs and units by discipline:

| Discipline | Slugs (unit) |
|---|---|
| Bike | `output` (watts), `cadence` (rpm), `resistance` (%), `speed` (mph), `heart_rate` (bpm) |
| Tread | `output` (watts), `pace` (min/mi), `incline` (%), `heart_rate`, with alternative `speed` (mph) |
| Rower | `output`, `stroke_rate` (spm), `split_pace` (min/500m), `heart_rate` |

**`summaries[]`:** `{display_name, display_unit, value, slug}`.

| Discipline | Summary slugs (unit) |
|---|---|
| Bike | `total_output` (kj), `distance` (mi), `calories` (kcal); HA fixture adds `active_calories` (kcal) |
| Tread | adds `elevation` (ft) |
| Rower | `distance` (m), `stroke_count` |

**`average_summaries[]`:** `avg_output` (watts), `avg_cadence` (rpm), `avg_resistance` (%), `avg_speed` (mph), `avg_pace` (min/mi), `avg_incline` (%), `avg_stroke_rate` (spm), `avg_split_pace` (min/500m).

**Other blocks:**
- `segment_list[]`: `{id, length, start_time_offset, icon_url, intensity_in_mets, metrics_type, icon_name, icon_slug, name, is_drill}`.
- `effort_zones`: `{total_effort_points, heart_rate_zone_durations:{heart_rate_z1_duration..heart_rate_z5_duration}}`.
- `muscle_group_score[]`: `{muscle_group:"glutes", score, percentage, bucket, display_name}`.

**Copied fixtures** (in `/tmp/claude-0/s/743183751183/scratchpad/fixtures/peloton/`):
- `p2g_rower_performance_graph.json`: verbatim copy of P2G `src/UnitTests/Data/peloton_responses/rower_performance_graph.json`. It is a real captured response, distributed in a GPL-3.0 repo, and starts with a UTF-8 BOM.
- `p2g_cycling_workout_detail.json`: the `Workout` object from P2G `src/UnitTests/Data/p2g_workouts/cycling_workout.json`. It is a real 30-minute Power Zone ride with full `ride` and `instructor` objects.
- `p2g_cycling_performance_graph_truncated.json`: the `WorkoutSamples` from the same file, with `values` truncated to 30 points.
- `ha/me.json`, `ha/performance_graph.json`, `ha/settings.json`, `ha/api/{workouts,workout,workout_just_ride,workouts_empty}.json`: from the HA integration's `tests/fixtures/`. Apache-2.0, **synthetic** (ids like `fedcba98...`, `example.invalid` URLs), so they are safe to adapt into our repo with attribution.

**Fixture recommendation:** base committed fixtures on the HA (Apache-2.0) files plus your own synthetic data shaped like the P2G samples. Use the P2G captures only as a shape reference; don't commit GPL-repo data verbatim.

---

## 2. rlasker3/peloton-mcp

| Field | Value |
|---|---|
| License | none (no LICENSE file, so all rights reserved) |
| Stars | 3 |
| Last push / commit | 2026-03-31 (one commit) |
| Release | none |
| Open issues | 0 |
| Language | Python (FastMCP 3, requests, SQLite) |

**Auth.** Uses flow A with client `mgsmWCD0A8Qn6uz6mmqI6qeBNHH9IPwS`:
- Login sends `audience https://api.onepeloton.com/` and scope `openid peloton-api.members:default offline_access`.
- Refresh sends `redirect_uri https://members.onepeloton.com/callback`.
- Tokens are cached in `~/.peloton_session.json`.
- A 401 triggers refresh, then a full re-login. The password is kept in an environment variable.

**Endpoints:**
- `/api/me`
- `/api/user/{id}/workouts?limit&page=0&sort=-created&joins=ride`. Note it sends `sort`, while P2G sends `sort_by`.
- `/api/workout/{id}/performance_graph?every_n=5`
- `/api/v2/ride/archived` with `browse_category`, `duration` (seconds), `difficulty`, `instructor_id`, `sort_by`, `limit`, `page`
- `/api/ride/{id}/details`
- `/api/instructor?limit=100&page=0`
- `/api/ride/filters?include_icon_images=false&library_type=on_demand&browse_category=`, used to recover past instructors

**GraphQL Stack:** `ViewUserStack`, `AddClassToStack`, `ModifyStack`, sent to `gql-graphql-gateway.prod.k8s.onepeloton.com/graphql`. It adds `?query=<op>` or `?mutation=<op>` as a URL parameter. Remove = read the stack, filter, then `ModifyStack` with the rest.

**Tools (13):**
- `search_classes`, `get_class_details`, `list_instructors`
- `get_my_workouts`, `get_my_stack`, `add_to_stack`, `remove_from_stack`
- `sync_workout_history`, `get_workout_history`, `get_progress_summary`, `get_muscle_summary`, `reset_workout_history`
- `suggest_classes` (muscle-group recovery and imbalance heuristics over `muscle_group_score`)

**Constants:**
- Class types: cycling, running, yoga, strength, stretching, meditation, walking, bootcamp, cardio
- Difficulty: beginner, intermediate, advanced
- `sort_by`: original_air_time, top_rated, trending
- Durations: 10, 15, 20, 30, 45, 60, 75, 90 min, sent as seconds

**Recommendation: Reference.** There is no license, so copy nothing. The *idea* of storing per-workout `muscle_group_score` and summing muscle load over N weeks to drive class suggestions is worth reimplementing.

---

## 3. pelo-tech/peloton-api-spec (OpenAPI)

| Field | Value |
|---|---|
| License | none |
| Stars | 29 |
| Last commit | 2021-05-02 ("Added strive score...") |
| Release | none |
| Open issues | 1 |
| Spec | OpenAPI 3.0.1, `info.version 0.3.0`, server `https://api.onepeloton.com` |

**Staleness.**
- It is about 5.6 years old.
- Its security schemes are `sessionCookie` (`peloton_session_id`) plus a `peloton-platform` header. The cookie flow is now dead (section 1.1).
- Several schemas are empty: the `/api/v2/ride/archived` and `/api/ride/metadata_mappings` responses are typed only as `object`.

**Endpoints listed (37).** Useful ones:
- `GET /api/v2/ride/archived` with params `browse_category` (e.g. cycling), `limit` (18), `content_format` ("audio,video"), `page` (0), `sort_by`, `is_favorite_ride`, `desc`, `instructor_id`.
  - `sort_by` options: original_air_time, trending, popularity, top_rated (descending) or difficulty (asc/desc via `desc`).
- `GET /api/ride/{rideId}/details?stream_source=multichannel`
- `GET /api/ride/filters?library_type=on_demand&browse_category=cycling&include_icon_images=true`
- `GET /api/ride/metadata_mappings` (response schema empty)
- `GET /api/browse_categories?library_type=on_demand` → `browse_categories[{id, slug, name, list_order, icon_url, portal_image_url}]`
- `GET /api/instructor?page&limit`, `GET /api/instructor/{id}`
- `GET /api/v3/ride/live` with `exclude_complete`, `content_provider`, `browse_category`, `start`, `end`, `limit`, `exclude_live_in_studio_only`, `ignore_class_language_preferences`
- `GET /api/user/{id}/workouts` with `ride_id`, `joins`, `limit`, `page`, `sort_by`
- `GET /api/workout/{id}` with `joins`; `GET /api/workout/{id}/performance_graph` with `every_n`, `joins`
- `GET /api/me`, `/api/user/{id}/overview?version`, `/api/user/{id}/calendar`, `/api/user/{id}/achievements`, `/api/user/{id}/settings`
- `POST /api/favorites/create`, `POST /api/reservation`, challenges endpoints

**Browse parameters not in the spec but used today** (printing-press Peloton CLI, Apache-2.0, live-tested 2026; peloton-mcp):
- `class_type_id`
- `duration` (seconds, e.g. 1800; allowed values come from `/api/ride/filters`)
- `super_genre_id` (music genre)
- `difficulty` (mcp)
- `has_workout` (tri-state)
- `is_favorite_ride` (tri-state)

**Archived response shape:**
- `data[]` (rides) plus paging fields `page`, `show_next`, and so on.
- "Sidecar" vocabularies that repeat on every call: `ride_types`, `class_types`, `browse_categories`, `fitness_disciplines`, `instructors`.
- These make responses heavy: about 4.5 KB per class, plus about 23 KB fixed overhead per call, per printing-press measurements.

**Ride fields** (spec `RideDetails` plus the P2G real fixture):
- Identity and media: `id`, `title`, `description`, `image_url`, `extra_images`, `thumbnail_title`, `thumbnail_location`
- Instructor: `instructor_id`, `individual_instructor_ids`, `instructor` (when joined)
- Length: `duration` (s, the class length), `length` (s, the video length), `pedaling_start_offset`, `pedaling_end_offset`, `pedaling_duration`
- Difficulty and ratings: `difficulty_estimate`, `overall_estimate`, `difficulty_rating_avg`, `difficulty_rating_count`, `difficulty_level`, `overall_rating_avg`, `overall_rating_count`, `rating`, `total_ratings`, `total_workouts`, `total_in_progress_workouts`
- Discipline and type: `fitness_discipline`, `fitness_discipline_display_name`, `class_type_ids[]`, `ride_type_id`, `ride_type_ids[]`, `series_id`
- Scheduling: `original_air_time` (unix s), `scheduled_start_time`
- Content flags: `is_explicit`, `has_closed_captions`, `is_closed_caption_shown`, `captions[]`, `language`, `origin_locale`, `content_format` ("video"/"audio"), `content_provider`
- Equipment and metrics: `equipment_ids[]`, `equipment_tags[]`, `has_pedaling_metrics`, `has_free_mode`, `is_ftp_test`, `is_fixed_distance`, `distance`, `distance_unit`, `distance_display_value`, `metrics[]`
- Availability: `is_archived`, `availability`, `is_live_in_studio_only`, `excluded_platforms`, `sold_out`, `location`
- Streams: `vod_stream_url`, `vod_stream_id`, `live_stream_id`, `live_stream_url`, `sample_vod_stream_url`, `is_dynamic_video_eligible`, `dynamic_video_recorded_speed_in_mph`
- Peloton ids: `home_peloton_id`, `studio_peloton_id`
- `join_tokens: {on_demand: "<base64>"}`
- `flags`
- `muscle_group_score` on details (per peloton-mcp; unverified)

**Canonical class URL.** Not in the spec. Several independent sources agree:
- `birkholz/lionbot_ts` (TS)
- `cagnulein/qdomyos-zwift` (C++, current)
- `pelo-tech/peloton-google-sheet`

The format is:
```
https://members.onepeloton.com/classes/<category>?modal=classDetailsModal&classId=<rideId>
```

- **Categories seen:** `cycling`, `running`, `rowing`, `strength`, `yoga`, `meditation`, `stretching`, `cardio`, `circuit`. qdomyos maps walking/tread to `running` and falls back to `cycling`. The page probably opens for any category, but this is unverified.
- **Player URL:** yt-dlp's extractor recognises `https://members.onepeloton.com/classes/player/<rideId>`.

**Recommendation: Reference only.** Re-derive our TypeScript types and zod schemas from fixtures rather than generating from this spec. Its paths are still correct; its auth and schemas are stale.

---

## 4. jasonmotylinski/peloton-planner (Stacks)

| Field | Value |
|---|---|
| License | none |
| Stars | 1 |
| Last push | 2026-02-02 |
| Release | none |
| Open issues | 0 |
| Language | Python (Flask, APScheduler, SQLAlchemy, Playwright) |

**How it works.** Users group classes, and a daily cron (06:00) picks one random class per group, clears the stack, then adds the classes in order.

**Auth.**
- Login tries the legacy `/auth/login` first (now dead), then a password grant with the **web** client `WVoJxVDdPoFx4RNewvvg6ch2mZ7bwnsM` and `audience` plus `peloton-api.members:default`.
- In practice the author relies on `app/get_token.py`. It drives headless Firefox with Playwright:
  1. Opens `https://members.onepeloton.com/login`.
  2. Fills `input[name="usernameOrEmail"]` and `input[name="password"]`.
  3. Sniffs the `Authorization: Bearer eyJ...` header from outgoing requests.
  4. Writes `PELOTON_TOKEN` to `.env`, with a refresh script run about every 48 h.

  This suggests the web-client password grant does not work (unverified).

**GraphQL Stack API:**
- **Endpoint:** `POST https://gql-graphql-gateway.prod.k8s.onepeloton.com/graphql`. The hostname `gql-app.onepeloton.com` does **not** appear in any inspected source (unverified).
- **Headers:**
  - `Authorization: Bearer <jwt>`
  - `Content-Type: application/json`
  - `Peloton-Platform: web`
  - The session also sends `Peloton-Client-Details: <base64 {"Device Type":"Web","App Version":"1.0.0"}>`, `Origin: https://members.onepeloton.com`, `Referer: https://members.onepeloton.com/`, and a browser User-Agent.
- **Body:** `{ "operationName": "<Op>", "variables": {...}, "query": "<doc>" }`.

**Operations:**
```graphql
mutation AddClassToStack($input: AddClassToStackInput!) { addClassToStack(input: $input) { numClasses __typename } }
# variables: { "input": { "pelotonClassId": "<join token>" } }

mutation ModifyStack($input: ModifyStackInput!) { modifyStack(input: $input) { numClasses __typename } }
# variables: { "input": { "pelotonClassIdList": [] } }   # [] clears; full list replaces (order = play order)

query ViewUserStack { viewUserStack { numClasses totalTime
  ... on StackResponseSuccess { numClasses totalTime userStack { stackedClassList { playOrder
      pelotonClass { classId title duration
        ... on OnDemandInstructorClass { instructor { name } difficultyLevel { displayName } fitnessDiscipline { displayName } airTime } } } } } } }
```
The `ViewUserStack` document comes from peloton-mcp.

**Join token.** `pelotonClassId` is `base64(JSON)` of:
```
{"home_peloton_id": null, "ride_id": "<rideId>", "studio_peloton_id": null, "type": "on_demand"}
```
- It uses Python `json.dumps` spacing (`", "` and `": "`), confirmed by decoding a real `ride.join_tokens.on_demand` value in the P2G fixture.
- In TypeScript, **prefer `ride.join_tokens.on_demand` from the ride payload**. If you build it yourself, reproduce that exact spacing, because `JSON.stringify` produces a different base64 string. Whether the server cares is unverified.

**Also seen:**
- REST `GET /api/user/{id}/stack` → `stack_classes` (likely legacy; unverified)
- `GET /api/search/class?query=`
- `GET /api/ride/{id}`

**Recommendation: Reference.** Implement Stack writes ourselves as an optional feature, since it needs GraphQL writes and possibly the audience-scoped token. Order of operations: `ModifyStack([])`, then `AddClassToStack` per class, or a single `ModifyStack(list)`.

---

## 5. philosowaffle/peloton-to-garmin (beyond auth)

| Field | Value |
|---|---|
| License | GPL-3.0 |
| Stars | 360 |
| Last push / commit | 2026-04-10 / 2026-04-09 |
| Release | v6.1.0 (AppVersion constant 6.1.0; v6.0.0 introduced the new Peloton auth) |
| Open | 40 (31 issues) |
| Language | C# / .NET 9 |

**Notable open issues:**
- #820: Peloton "Missing CSRF token" (auth flake).
- #831 and #839: Garmin 429s and Playwright headless auth for Garmin.
- #854: investigating Garmin's official developer program.
- #777: "connection forcibly closed".
- #791: activity duplication.

Closed history: #795 (the 2025 Peloton auth change, 113 comments), #798 (403 on `/auth/login`), #805 (401 after the change). Activity slowed after April 2026, with only dependency bumps since.

**Useful beyond auth:**
- DTOs for workouts, samples, segments and FTP (`Common/Dto/Peloton/*.cs`).
- FTP semantics: when `ftp_source` is `ftp_manual_source`, FTP = value × 0.95.
- Exercise mapping for strength `movement_tracker_data` (`P2GWorkoutExerciseMapper.cs`).
- 17 real fixtures across disciplines under `src/UnitTests/Data/p2g_workouts/`: cycling, tread run, walking outdoor (1.3 MB with GPS), rower, row bootcamp, strength with and without guide, meditation, stacked workouts, distance-based rides, and target-metrics rides.

**Recommendation: Reference.** Study the protocol and data shapes, but copy no code. GPL in a private personal repo is not legally risky, but you asked to avoid it, and it is C# anyway.

---

## 6. AI coaching and programming repos

### 6.1 krishnabhat/fitness-copilot

| Field | Value |
|---|---|
| License | custom "Proprietary License", personal non-commercial use only; no redistribution of derivatives |
| Stars | 2 |
| Push / commit | 2026-11-13 / 2026-09-29 |
| Release | none |
| Open issues | 0 |
| Language | Python scripts + Claude Code skill (`SKILL.md`) |

**Coaching logic.**
- One prompt holds three "lenses": strength coach, sports nutritionist, sports-medicine physician.
- Hard safety rules come with an explicit **red-flag stop-and-refer list**: chest pain, neurological signs, cauda equina, and so on. Pain rule: ≤3/10 and not worsening is acceptable; sharp, lingering more than 24 h, or movement-altering pain means stop.
- A fixed per-session pipeline:
  - Step 0: onboarding interview into `profile.md`.
  - Step 1: load profile, history, readiness and injuries.
  - Step 2: reason through the doctor, coach, equipment, time and nutrition lenses.
  - Step 3: render an HTML session with warm-up, sets × reps, load/RPE, rest, cues, a YouTube form link per exercise, fuel and watch-outs.
  - Step 4: log the decision.

**Progression.**
- Compare to the last comparable session (HEVY).
- **Double progression** within a rep range at a target RIR.
- Stall for 2–3 sessions → change a variable.
- **Mesocycles:** date-based, default 4 weeks (3 build + 1 deload), with deload cutting volume 40–50%.
- Weekly hard sets per muscle move from MEV (6–10) toward MRV (~20+).
- Autoregulate: poor sleep, soreness or HRV turns the day into a partial deload.
- Deload triggers: stalls, soreness, poor sleep, mood, achy joints.
- e1RM by Epley.

**Memory and logging.**
- `profile/profile.md` (durable facts) plus `training-log.md` (decisions and rationale).
- An append-only `activity_log.jsonl` tagged by source: HEVY, Telegram, manual, Apple Health, Oura.
- `health_metrics.json` with due-date reminders.

**Recovery.** Oura (HRV, RHR, readiness), Apple Health import, and an injury tracker with a daily 1–10 severity trend.

**Recommendation: Reference ideas only.** The license forbids redistribution, so don't copy text or code. Port the concepts: red-flag list, lens checklist, mesocycle clock, nightly auto-plan gated on completed sessions, and the pain-rule thresholds.

### 6.2 MuscleOtter/rowan-fitness-skill ("Rowan and the Fitness Review Board")

| Field | Value |
|---|---|
| License | MIT (also `skills/.../LICENSE.md`) |
| Stars | 5 |
| Push / commit | 2026-09-29 / 2026-09-18 |
| Release | 1.18.0 (1.18.1 unreleased) |
| Open issues | 4 |
| Language | Markdown skill + Python helpers |

**Coaching logic.**
- A multi-role AI "review board" (coach, science, nutrition, sleep, data and gym specialists).
- Every *new* actionable recommendation goes through independent review.
- A rubric scores 9 quality dimensions plus fitness areas from 1 to 10. A release needs at least 8.8 on every assigned score, and "unknown is not 9".
- Proportionate routing: logging needs no review; pain goes straight to escalation; "show today's approved workout" pastes the exact approved text.

**Progression and recovery stance.**
- Deloads need a stated purpose and evidence: "do not automatically unload every fourth week".
- Never infer readiness from a proprietary device score alone.
- Assess plateaus over comparable exposures.

**Memory.** A single canonical **"Training Record"** (`athlete.md`):
- Rowan is the only writer, and each revision records its parent revision.
- Save statuses: `RECORDED_IN_CHAT`, `REPLACEMENT_READY`, `FILE_SAVED_VERIFIED`, `SAVE_PENDING`, `CONFLICT_NEEDS_INPUT`.
- Plan versions (v1, v2, ...) each carry a "what changed and why".
- Summary capped at about 1,500 words, consolidating above 2,000.
- Logs partitioned by month, plus a learning index of tactics that succeeded or failed.

**Recommendation: Reference / adapt.** MIT lets us copy prompt text with a notice. Directly useful for the AI coach:
- Plan versioning with change notes.
- Keeping "planned vs completed" separate.
- A source-and-lineage discipline for imports.
- A bounded working-memory summary stored as a Postgres row, rather than a file.

### 6.3 jkguidaven/healthos

| Field | Value |
|---|---|
| License | MIT |
| Stars | 2 |
| Push | 2026-04-13 |
| Release | none |
| Open issues | 1 |
| Language | TypeScript (Expo RN 0.81, drizzle-orm 0.45 on expo-sqlite, zod 4, zustand, Gemini 2.5 Flash) |

**Contents:**
- `src/lib/formulas/*`: pure TS functions with tests.
  - `tdee.ts`: Mifflin-St Jeor BMR × activity multiplier.
  - `macros.ts`, `bmi.ts`, `body-fat.ts`.
  - `personal-record.ts`.
  - `recomp-signal.ts`: classifies week-over-week weight, waist and arm deltas into recomp_working, cut_progress, plateau and so on, with 0.3 kg and 0.5 cm thresholds.
  - `plate-coach.ts`, `coach-hint.ts`.
- `src/lib/external/open-food-facts.ts`: a zod-validated OFF v2 barcode client.
  - Uses per-serving values, falling back to per-100 g.
  - Typed errors `BarcodeNotFoundError` and `BarcodeNetworkError`.
  - Notes that OFF returns 200 with `status: 0` for missing products.
  - **It sends no custom User-Agent, which violates OFF's policy.**
- `src/lib/ai/tools/coach-tools.ts`: read-only coach tools over the DB:
  - `getFoodLogsByDate`, `getDailyMacrosRange`, `getWeightHistory`
  - `getBodyMeasurements`, `getRecentWorkouts`, `getWorkoutSessionDetail`
- Drizzle schema tables: profile, food_log, water_log, body_metric, progress_photo, workout_plan, workout_day, plan_exercise, session, session_set, coach_entry, coach_message.

**Recommendation: Port** the small pure functions and the coach-tool design (MIT; keep the notice). The OFF client is a good starting point, but add a User-Agent and `fields=`. Its Drizzle table layout is a reasonable sketch.

### 6.4 wger-project/wger

| Field | Value |
|---|---|
| License | **AGPL-3.0-or-later** code. Data licensed per entry (`core/fixtures/licenses.json`): CC-BY-SA 3, CC-BY-SA 4, CC0, CC-BY 4, ODbL. Documentation CC-BY-SA-4.0. |
| Stars | 7,401 |
| Push | 2026-12-13 |
| Release | tag 2.7 |
| Open | 240 (190 issues; 3 labelled bug) |
| Language | Python/Django + DRF + Celery |

**Exercise data.**
- `wger/exercises/fixtures/exercise-base-data.json` has 872 entries tagged by license id:
  - 719 CC-BY-SA 4
  - 133 CC-BY-SA 3
  - 20 CC0
- So most exercise data is **share-alike**. Reusing it requires attribution, and any adapted database must stay CC-BY-SA.
- Muscles, equipment and categories are separate fixtures.

**REST API.** Routes `/api/v2/`:
- Exercises: `exerciseinfo`, `exercise`, `exercise-translation`, `exercisecategory`, `equipment`, `muscle`, `exerciseimage`, `video`
- Nutrition: `ingredient`, `ingredientinfo`, `ingredient-sync`, `ingredientweightunit`
- Routines and logs: `routine`, `workoutlog`, `weightentry`
- Plans: `nutritionplan`, `meal`, `mealitem`, `nutritiondiary`

**Progression model.** Interesting as an idea. `manager/models/abstract_config.py` defines per-slot-entry config rows:
- Each row is keyed by `iteration` (the week or cycle number) with an `operation` (`+`, `-`, or `r` = replace) and a `step` (`abs`, `percent`, `na`).
- `repeat` applies the rule to subsequent iterations.
- `requirements` is JSON listing which logged metrics must be achieved before the change applies.
- There are separate configs for weight, reps, sets, rest, RiR and max-RiR.
- `one_rep_max.py` uses Brzycki: `w × 36 / (37 − reps)`, valid for 1 ≤ reps < 37, with RiR counted as reps.

**Nutrition imports.** `nutrition/extract_info/usda.py` maps FDC nutrient ids 1008, 1003, 1005, 1004/1085, 1093 and 1079, and **labels USDA data CC0**. It also has OFF import commands and uses openfoodfacts-python with a custom User-Agent.

**Recommendation.**
- Don't copy code (AGPL).
- **Ideas to reimplement:** the iteration-based progression rules (`+/−/replace`, `abs/%`, repeat, requirements gate) map cleanly onto a Drizzle table.
- **Exercise DB:** prefer **yuhonas/free-exercise-db (Unlicense, 800+ exercises, images)** as the bundled seed. Optionally pull wger exercises through its public API, storing per-row license and author fields, if you accept CC-BY-SA on that data.
- Running wger unmodified as a sidecar is possible but probably not worth it.

### 6.5 gymcoach-app/gymcoach

| Field | Value |
|---|---|
| License | MIT |
| Stars | 209 |
| Push | 2026-12-10 |
| Release | v1.0.0 (2026-10-05) |
| Open issues | 13 (e.g. #529 security follow-ups: session revocation, MCP URL tokens, zod 4; #593 test reliability; #407 OIDC) |
| Language | TypeScript (Next 15.5, Prisma 7 + pg, Postgres 16, `@anthropic-ai/sdk`, `@modelcontextprotocol/sdk`, zod 3, recharts, dexie/PWA, fflate) |

**Coaching and progression** (all pure, documented, tested TS):
- `lib/progression.ts`: double progression.
  - If every working set hit the top of the rep range, add 2.5 kg (compound) or 1 kg (isolation). Otherwise keep the load and beat the reps.
  - Readiness auto-regulation:
    - A check-in no older than 36 h counts.
    - Readiness ≤2 of 5 → hold. Readiness 1 → −10%.
    - Primary-muscle soreness ≥4 → hold; 5 → step down.
    - Readiness can never *raise* load.
  - Constrained to available plates and dumbbells (`gym-loads.ts`).
- `lib/muscle-recovery.ts`: each hard set leaves one unit of fatigue, fading linearly over 72 h. Eight units reads as 0 and none as 100. Explicitly a ranking signal, not physiology.
- `lib/deload.ts`: recommends a deload week when 2 or more lifts are stalled, or when the average of the last 5 readiness check-ins (at least 3, no older than 14 days) is ≤2. A one-tap 7-day `deloadUntil`.
- Also: `intra-set-autoregulation.ts`, `return-to-training.ts`, `records.ts` (e1RM PRs), `goals.ts`, `cardio-target.ts`.

**AI coach.**
- `lib/coach.ts` `buildCoachPayload()` assembles a compact JSON context:
  - Profile with a free-text coach note.
  - Current and previous week summaries.
  - Active program and latest readiness.
  - Goals with progress percentage.
  - Fatigue (stalled lifts, deload recommended or active, with reasons).
  - Conditioning (weekly cardio minutes, km and average HR).
  - All-time records and 8-week per-exercise progression.
- The model returns a structured `<adjustments>` block.
- `lib/coach-context.ts` renders a "what your coach sees" card from the *same* payload, so the UI cannot drift from what the model reads.
- `lib/llm/` is a provider interface (Anthropic, OpenRouter, OpenAI-compatible, demo), with eval canaries in `evals/`.

**Imports** (`lib/import/`): a streaming **Apple Health `export.xml` scanner** that:
- Reads `<Workout>` with its `<WorkoutStatistics>` and `HKQuantityTypeIdentifierBodyMass`.
- Never resolves DTDs or entities, caps tag length, and range-checks values.
- Unzips selectively with fflate.

Also FIT, TCX, GPX, Strava archive, Strong and Hevy CSV.

**Exercise data.** Technique photos come from free-exercise-db (Unlicense).

**Recommendation: Port code freely** (MIT; keep the copyright notice in ported files). This is the closest match to our stack. Translate the Prisma models to Drizzle. The highest-value ports are the progression, recovery and deload modules, the coach payload and adjustments pattern, and the Apple Health streaming scanner.

---

## 7. Nutrition repos

### 7.1 simonoppowa/OpenNutriTracker

| Field | Value |
|---|---|
| License | GPL-3.0 |
| Stars | 3,217 |
| Push / commit | 2026-12-13 / 2026-11-09 |
| Release | v2.7.0 |
| Open | 294 (171 issues) |
| Language | Dart/Flutter, Hive |

**OFF usage** (`lib/core/utils/off_const.dart`):
- Barcode: `https://world.openfoodfacts.org/api/v2/product/{code}?fields=...`
- **Text search** moved from the deprecated `/cgi/search.pl` to **Search-a-licious**, `https://search.openfoodfacts.org/search` with `q`, `fields`, `langs`, `page_size`, `page`. The legacy `cgi/search.pl` (`json=true`) is the fallback when Search-a-licious returns 502/503/500.
- Fetches a 100-candidate pool and re-ranks by relevance plus `popularity_key`.
- Search-a-licious lacks the `serving_*` and `product_quantity` fields, so results are hydrated through the v2 product call.
- Fields requested: `code`, `brands`, `product_name`(+`_en/_de/_fr/...`), `url`, `image_url`, `image_front_thumb_url`, `image_front_url`, `product_quantity`, `quantity`, `serving_quantity`, `serving_quantity_unit`, `serving_size`, `nutriments`, `popularity_key`, `countries_tags`.
- User-Agent: `"OpenNutriTracker - <platform> - Version <v> - <source url>"`.

**FDC.**
- The app does not call USDA directly. It goes through the project's own **Supabase** mirror, with source tags `fdc_foundation`, `fdc_sr_legacy`, `fdc_survey`, `fdc_branded`.
- `FDCConst` lists nutrient **ids** with their numbers:
  - Energy: 1008. If 1008 is absent, Atwater general 2047 or specific 2048 (Foundation foods often carry only these).
  - Macros and sugar: protein 1003, fat 1004, carbs 1005, sugars total 1063, saturated fat 1258, fiber 1079.
  - Fats: MUFA 1292, PUFA 1293, trans 1257, cholesterol 1253.
  - Minerals: sodium 1093, potassium 1092, magnesium 1090, calcium 1087, iron 1089, zinc 1095, phosphorus 1091.
  - Vitamins: A 1106 (RAE), C 1162, D 1114 (µg), B6 1175, B12 1178, niacin 1167.
- Also an FDC portion `measureUnit` id map (1000 cup ... 1049 serving ... 9999 undetermined).

**Recipes.** A local recipe builder plus a JSON and CSV recipe importer (ingredients carry per-100 g nutrition). No schema.org import.

**Also:** AI meal parsing (Anthropic, OpenAI-compatible), fasting, trends.

**Recommendation: Reference.** GPL, Dart. The search strategy (Search-a-licious, then legacy fallback, then v2 hydration, then re-rank) and the Atwater fallback are the key ideas.

### 7.2 mealie-recipes/mealie

| Field | Value |
|---|---|
| License | AGPL-3.0 |
| Stars | 14,160 |
| Push | 2026-12-14 |
| Release | v3.33.0 |
| Open | 122 (54 issues; e.g. #9335 "Unit conversion issues", #9268 reasoning-model failures) |
| Language | Python 3 / FastAPI / SQLAlchemy + Vue/Nuxt |

**Recipe import:**
- `services/scraper/scraper_strategies.py` tries the `recipe-scrapers` (hhursev, MIT) `scrape_html(..., supported_only=False)` wild mode on schema.org `Recipe` JSON-LD and microdata, using `extruct`.
- Then it falls back to an OpenAI/LLM HTML-to-recipe strategy, and a video-transcription strategy.
- Special handling keeps `HowToSection` and `HowToStep` structure that recipe-scrapers flattens.
- It accepts pasted LD-JSON (`/api/recipes/create/html-or-json`).

**API routes:**
- Create: `POST /api/recipes/create/url`, `/create/url/bulk`, `/create/html-or-json`, `/create/zip`, `/create/ai`, plus `/stream` SSE variants.
- `POST /api/recipes/test-scrape-url`.
- Shopping lists: `/api/households/shopping/lists` with `POST /{id}/recipe` to add a recipe's ingredients.

**Ingredient schema.** `RecipeIngredient` links to:
- An `IngredientUnit` with `name`, `plural_name`, `abbreviation`, `plural_abbreviation`, `use_abbreviation`, `fraction`, `standard_quantity`, `standard_unit`, and aliases.
- An `IngredientFood` with `name`, `plural_name`, `description`, aliases, substitutions, and `label_id`.

Parsing uses `ingredient-parser-nlp`, plus a brute-force parser and an OpenAI parser. Unit conversion uses `pint`. Shopping-list merging converts between units only when both have a `standard_unit`.

**Nutrition.** Per-recipe *strings* for `calories`, `carbohydrate_content`, `cholesterol_content`, `fat_content`, `fiber_content`, `protein_content`, `saturated_fat_content`, `sodium_content`, `sugar_content`, `trans_fat_content` and `unsaturated_fat_content`, mirroring schema.org `NutritionInformation`.

**Shopping-list departments.** Mealie calls these "Multi-purpose labels". A food carries one `label`, and each list has `label_settings` for ordering.

Seed labels for en-US, with food counts:

| Label | Foods | Label | Foods |
|---|---|---|---|
| Produce | 108 | Condiments | 54 |
| Grains | 52 | Spices | 57 |
| Meat | 38 | Oils | 14 |
| Meat Products | 12 | Baking | 35 |
| Seafood | 22 | Sweets | 16 |
| Dairy Products | 38 | Snacks | 19 |
| Baked Goods | 25 | Beverages | 11 |
| Canned Goods | 47 | Alcohol | 19 |
| Frozen Foods | 0 | Health Foods | 12 |
| Household | 0 | Other | 1 |

30 seed units: teaspoon, tablespoon, cup, fluid-ounce, pint, quart, gallon, milliliter, centiliter, deciliter, liter, pound, ounce, gram, kilogram, milligram, splash, dash, serving, head, clove, can, bunch, pack, pinch, sprig, slice, stalk, sheet, drop.

**Meal plan model.** `GroupMealPlan` with date, entry type, `recipe_scale` and recipe reference. `GroupMealPlanRules` select recipes by tag or category filters.

**Recommendation: Reference** for the data model (food → label → department ordering; unit `standard_quantity`/`standard_unit` for merging; parsed ingredient rows; per-plan recipe scaling). Implement in TS ourselves. Optionally run Mealie **unmodified** as a separate container and call its REST API for URL import. For a personal app, though, a TS JSON-LD extractor (section 13) is lighter.

### 7.3 openfoodfacts/openfoodfacts-python

| Field | Value |
|---|---|
| License | MIT. `pyproject` says `license = "MIT"`; a REUSE layout also has CC0 for some files. |
| Stars | 480 |
| Push | 2026-12-06 |
| Release | v5.4.1 |
| Open | 52 |
| Language | Python |

**Endpoints it hits:**
- Product: `GET https://{country|world}.openfoodfacts.org/api/{v2|v3...}/product/{code}?fields=a,b,c`. Commas must *not* be URL-escaped (OFF server issue #1607). The response is `{status: 0|1, product}`. A 404 or `status: 0` means not found or invalid.
- Search: legacy `GET /cgi/search.pl?search_terms=&page=&page_size=&sort_by=&json=1`, and alpha **Search-a-licious** `GET https://search.openfoodfacts.org/search?q=&page=&page_size=&sort_by=`.
- Also facets, Robotoff, Folksonomy, Nutri-Patrol, Prices, and bulk dataset downloads (CSV/JSONL).
- The staging environment `.net` uses HTTP basic auth `off:off`.

**User-Agent.** Mandatory; the README says `API(user_agent="MyAwesomeApp/1.0")`. The OFF API docs ask for the format `AppName/Version (ContactEmail)`.

**Rate limits** (OFF server docs, `docs/api/index.md`, current):
- **15 req/min/IP for product reads** (`GET /api/v*/product`).
- **10 req/min/IP for search** (`/api/v*/search` and `/cgi/search.pl`). Explicitly "don't use it for search-as-you-type".
- A global 503 applies on overload, and IP bans are possible.
- For more than a few hundred products, download the JSONL or CSV dump instead.
- Reads need no auth beyond the User-Agent. Writes need an account and session cookie.

**Data license:**
- Database: **ODbL 1.0**.
- Individual contents: **DbCL 1.0**.
- Product images: **CC-BY-SA 3.0**.
- OFF asks re-users to fill in a usage form.
- For a private, personal app, caching OFF rows in Postgres is fine. Any *publicly distributed* derived database would be ODbL share-alike, and attribution is required.

**Recommendation: Reference.** It is Python, so use the REST API directly from a small TS client: zod schemas, a custom User-Agent, `fields=`, a client-side token bucket (≤15/min), and a Postgres cache keyed by barcode. The official **openfoodfacts-js** (`@openfoodfacts/openfoodfacts-nodejs`, Apache-2.0, `2.0.0-alpha.36`) ships OpenAPI-generated v2/v3 types worth borrowing. However, it is alpha and appears to hard-code its own User-Agent (`OpenFoodFacts - NodeJS <ver>`) in `consts.ts`, so wrap it or use our own fetch.

---

## 8. USDA FoodData Central (FDC)

Sources: FDC OpenAPI 1.0.1 mirrored in `jentic/jentic-public-apis`; wger `usda.py`; OpenNutriTracker `fdc_const.dart`; printing-press nutrition CLI (Apache-2.0, live-tested 2026-07).

- **Base and auth.** `https://api.nal.usda.gov/fdc` with `?api_key=<key>`. The OpenAPI security scheme is `ApiKeyAuth` in the query string. `DEMO_KEY` works with heavy rate limits.
- **Rate limits.** About 1,000 requests/hour with a real api.data.gov key and about 30/hour with DEMO_KEY. Per printing-press, 429s can come back as **HTTP 200 with an HTML body**. Not stated in the OpenAPI file; treat as unverified.
- **Endpoints:**
  - `GET /v1/foods/search?query=&dataType=&pageSize=&pageNumber=&sortBy=&sortOrder=&brandOwner=`, plus `POST /v1/foods/search` with a JSON body.
  - `GET /v1/food/{fdcId}?format=abridged|full&nutrients=<ids>`
  - `GET /v1/foods?fdcIds=...` and `POST /v1/foods` (batch; printing-press uses at most 20)
  - `GET /v1/foods/list` and `POST /v1/foods/list`
  - `GET /v1/json-spec`
- **Data types:** Foundation, SR Legacy, Survey (FNDDS), Branded. Branded entries carry `gtinUpc` (barcode), `brandOwner`, `brandName`, `servingSize`, `servingSizeUnit`, `householdServingFullText`, and `labelNutrients` (per serving).
- **Three nutrient shapes** (printing-press `nutridata.go`):
  - Full: `{"nutrient":{"id":1003,"number":"203","name":"Protein","unitName":"G"},"amount":21.4}`
  - Abridged list: `{"number":"203","name":"Protein","unitName":"G","amount":21.4}`
  - Search: `{"nutrientId":1003,"nutrientNumber":"203","nutrientName":"Protein","unitName":"G","value":21.4}`
  - Normalise all three. Values are per 100 g, except `labelNutrients`, which are per serving.
- **Nutrient ids**, with the *number* in parentheses:

| Nutrient | id (number) | Source |
|---|---|---|
| Energy | **1008** (208) kcal | wger, ONT |
| Energy, Atwater general | 2047 (957) | ONT |
| Energy, Atwater specific | 2048 (958) | ONT |
| Protein | **1003** (203) | wger, ONT |
| Total fat | **1004** (204) | wger, ONT; wger also accepts 1085 "Total fat (NLEA)" |
| Carbohydrate by difference | **1005** (205) | wger, ONT |
| Fiber, total dietary | **1079** (291) | wger, ONT |
| Sugars, total | **1063** | ONT; `2000` = "Sugars, total including NLEA" per a third-party FDC nutrient table |
| Sugars, added | **1235** | third-party FDC nutrient table (`farichieri/nutrition-plans/data/usda/nutrients.ts`); not in the repos you named, so treat as cross-checked but not first-party |
| Saturated fat | **1258** (606) | ONT, cross-checked |
| Trans fat | 1257 (605) | ONT |
| Cholesterol | 1253 (601) | ONT |
| Sodium | **1093** (307) mg | wger, ONT |
| Potassium | 1092 | ONT |

- **License.** The OpenAPI `info.license` is **"Creative Commons 0 1.0 Universal"**, and wger tags USDA-imported rows `CC0`. FDC data is public domain / CC0. Suggested citation: "U.S. Department of Agriculture, Agricultural Research Service, Beltsville Human Nutrition Research Center. FoodData Central." The `fdc.nal.usda.gov` site itself could not be reached to confirm the wording.
- **Recommendation: Independently implement** a TS client (search, food, batch) with zod normalisation of the three shapes, the energy fallback 1008 → 2048 → 2047, a Postgres cache, and a per-key rate limiter in pg-boss. Consider the bulk Branded/Foundation JSON dumps (`https://fdc.nal.usda.gov/fdc-datasets/...`, as wger does) for an offline barcode index via `gtinUpc`.

---

## 9. Licensing guidance recap (private personal repo; avoid copying AGPL/GPL)

- **Can copy or port with attribution:**
  - MIT: gymcoach, healthos, rowan-fitness-skill, Sec-ant/barcode-detector, parse-ingredient.
  - Apache-2.0: HA Peloton integration, printing-press, openfoodfacts-js.
  - BSD-2-Clause: pylotoncycle.
  - Unlicense: free-exercise-db.
- **Reference only, no copying:**
  - GPL-3.0: P2G, OpenNutriTracker, qdomyos-zwift.
  - AGPL-3.0: wger, mealie.
  - No license: peloton-mcp, peloton-planner, peloton-api-spec.
  - Proprietary: fitness-copilot.

  Protocol facts (endpoints, field names, client ids) are not copyrightable expression, so clean-room reimplementation is fine.
- **AGPL services as sidecars.** Running wger or mealie as unmodified Docker containers and calling their REST APIs triggers no obligation for our code. The AGPL network clause concerns *modified* versions offered to others.
- **Data licenses to track per row** (add `source`, `source_id`, `license`, `attribution` columns):
  - OFF: ODbL/DbCL; images CC-BY-SA.
  - wger exercises: mostly CC-BY-SA.
  - FDC: CC0.
  - free-exercise-db: Unlicense.

---

## 10. Recommendations per capability

| Capability | Decision |
|---|---|
| Peloton auth | Independently implement flow A in TS, using HA (Apache-2.0) as the design reference. Add a bearer-paste fallback, then a feature-flagged clean-room PKCE flow B. Encrypt tokens in Postgres and refresh proactively with pg-boss. |
| Peloton history and metrics | Own TS client: `/api/me`, `/api/user/{id}/workouts?joins=ride,ride.instructor&limit=&page=&sort_by=-created`, `/api/workout/{id}?joins=...`, `/api/workout/{id}/performance_graph?every_n=5`. Store raw JSON (jsonb) plus normalised columns. Use HA fixtures plus synthetic P2G-shaped fixtures in tests. |
| Peloton class browse/search | `/api/v2/ride/archived` with `browse_category`, `content_format`, `duration`, `class_type_id`, `instructor_id`, `super_genre_id`, `difficulty`, `sort_by`, `desc`, `limit`, `page`. Build the vocabulary from `/api/ride/filters` (`Peloton-Platform: web`) and `/api/instructor`. Strip the sidecars before caching. Deep-link with `https://members.onepeloton.com/classes/<category>?modal=classDetailsModal&classId=<id>`. |
| Peloton Stacks (optional) | Own GraphQL calls (`ViewUserStack`, `AddClassToStack`, `ModifyStack`) to `gql-graphql-gateway.prod.k8s.onepeloton.com/graphql`. Use `ride.join_tokens.on_demand` as `pelotonClassId`. Treat as best-effort. |
| Adaptive training engine | Port gymcoach (MIT) progression, recovery and deload modules to TS/Drizzle. Add wger-style iteration rules (`+/−/replace`, abs/%, repeat, requirements) as our own design. Add Peloton `muscle_group_score` and effort zones as extra fatigue inputs. |
| Exercise DB | Seed from yuhonas/free-exercise-db (Unlicense). Optionally import wger exercises (CC-BY-SA, with attribution columns). |
| Nutrition: barcode | Sec-ant `barcode-detector` (ZXing-C++ WASM ponyfill; works on iOS Safari, where native BarcodeDetector is not available). Lookup order: OFF v2 product with `fields`, then FDC Branded by `gtinUpc` (search `query=<gtin>`, unverified matching), then manual entry. |
| Nutrition: food search | FDC search (CC0, generous limits with a key) as primary. OFF Search-a-licious for packaged and brand products, debounced and never search-as-you-type (10 req/min limit). Cache in Postgres. |
| Meal planning, recipes, grocery | Own TS implementation using Mealie's *model ideas*: food → label/department, units with `standard_quantity`/`standard_unit`, recipe references on list items, `recipe_scale`. Import recipes by extracting schema.org `Recipe` JSON-LD (cheerio + own normaliser, or `recipe-scrapers/recipe-scrapers` TS, MIT, young), parse lines with `parse-ingredient` (MIT), and seed departments with Mealie's label list (the department *names* are facts; write our own seed list). |
| AI coach | Port gymcoach's payload, structured-adjustments and "what your coach sees" pattern (MIT). Adopt Rowan's plan versioning and Training Record memory discipline (MIT). Add fitness-copilot's red-flag safety checklist (ideas only). Expose read-only DB tools like healthos's coach-tools. |
| Weight trend / adaptive TDEE | Independently implement: an EMA or Hacker's-Diet trend (α≈0.1) and `TDEE ≈ avg_intake − (Δtrend_weight_kg × 7700 kcal/kg)/days` over 2–4 week windows, blended with a Mifflin-St Jeor prior. healthos has MS-J (MIT); TrendWeight (MIT, C#) is a reference for trend smoothing. I found no mature permissive TS library for adaptive TDEE. |
| Apple Health | Port gymcoach's streaming `export.xml` scanner (MIT, with fflate). It is safer than a general XML parser on 100 MB+ exports. |

---

## 11. Recommended npm dependencies

Licenses verified from repo metadata where marked; versions not pinned.

| Package | Purpose | License | Maintenance (repo push) |
|---|---|---|---|
| `next` | framework | MIT (verified) | active (2026-12-14) |
| `drizzle-orm` / `drizzle-kit` | ORM and migrations | Apache-2.0 (verified, drizzle-team/drizzle-orm) | active (2026-12-12) |
| `pg` | Postgres driver | MIT (not re-checked) | active |
| `pg-boss` | scheduler and queues | MIT (verified) | active (2026-12-14) |
| `zod` | validation of all external payloads | MIT (verified) | active |
| `@anthropic-ai/sdk` | AI coach | Apache-2.0 (verified) | active (2026-12-10) |
| `@modelcontextprotocol/sdk` | optional MCP exposure | GitHub NOASSERTION; README states MIT (not re-checked, so unverified) | active |
| `barcode-detector` | barcode scanning, iOS Safari via ZXing WASM (EAN-13/8, UPC-A/E) | MIT (verified, Sec-ant) | active (2026-12-11) |
| `zxing-wasm` | engine behind the above (transitive) | MIT (verified) | active (2026-12-13) |
| `@zxing/browser` + `@zxing/library` | fallback only | MIT / Apache-2.0 (verified) | **maintenance mode** per README |
| `html5-qrcode` | not recommended | Apache-2.0 | **maintenance mode**, PRs not merged |
| `@openfoodfacts/openfoodfacts-nodejs` | optional OFF types | Apache-2.0 (verified) | active, but `2.0.0-alpha` |
| `cheerio` | HTML parsing for JSON-LD recipe import | MIT (verified) | active |
| `parse-ingredient` | ingredient-line parsing | MIT (verified) | active (2026-12-03) |
| `numeric-quantity` | fractions such as "1 1/2" (dependency of parse-ingredient) | MIT (verified) | active |
| `convert-units` | unit conversion (mass and volume) | MIT per package.json (GitHub shows NOASSERTION) | active, v3 beta |
| `fflate` | unzipping Apple Health `export.zip` | MIT (verified) | active |
| `fast-xml-parser` or `saxes` | XML parsing if not porting gymcoach's scanner | MIT (verified) / saxes ISC per its package (GitHub shows NOASSERTION; unverified) | active / slower |
| `jose` | JWT decoding (Peloton `exp` and `user_id` claims) | MIT (verified) | active |
| `recharts` | charts | MIT (verified) | active |
| `date-fns` | dates | MIT per package (GitHub shows none; unverified) | active |

Avoid (license): any npm build of the GPL/AGPL projects above.

---

## 12. Open questions and unverified items to test live once network access exists

1. Does flow A with `mgsmWCD0...` still return tokens for your account? Is MFA enabled on it?
2. Does `/api/me` or `performance_graph` ever return `401 error_code 3020` with a bearer token, as the printing-press claim says? Compare tokens obtained with and without `audience=https://api.onepeloton.com/`.
3. Do Stack GraphQL mutations work with a flow-A token, or do they require the audience and `peloton-api.members:default` scope? Do they require the `Peloton-Client-Details` header?
4. What is the exact response shape of `/api/ride/metadata_mappings` and `/api/search/class`? Both are undocumented here.
5. Is `difficulty` really accepted by `/api/v2/ride/archived`? Only peloton-mcp uses it.
6. FDC: confirm rate limits and nutrient 1235 for Branded foods. OFF: confirm the 15/10 req/min limits still apply.

---

## 13. Additional projects found (GitHub search)

| Project | License | Stars | Last push | Why |
|---|---|---|---|---|
| edwork/homeassistant-peloton-sensor | Apache-2.0 | 104 | 2026-12-01 | Cleanest current Peloton auth (password grant, refresh, revoke, MFA and error classification) and **synthetic fixtures**. Port its design to TS. |
| justmedude/pylotoncycle | BSD-2-Clause | 59 | 2026-07-21 (v0.9.5) | Same flow A. Open #56: crash when the latest workout has no instructor. |
| mvanhorn/printing-press-library `library/health/peloton` | Apache-2.0 | 2,195 (monorepo) | 2026-12-13 (peloton release 2026-09-22) | Live-tested browse params (`class_type_id`, `duration`, `super_genre_id`, `has_workout`) and documented field quirks. Its auth claims conflict with others (section 1.2 C). |
| pablaber/peloton-client-node | MIT | 7 | 2022-04-06 | The only TS Peloton client found. **Stale, uses dead cookie auth**, so don't use it. |
| Sec-ant/barcode-detector | MIT | 249 | 2026-12-11 | Barcode Detection API ponyfill/polyfill over ZXing-C++ WASM. Use in the browser on iOS Safari. |
| yuhonas/free-exercise-db | Unlicense | 2,249 | 2026-12-14 | 800+ exercises in JSON with images. Public-domain seed for the exercise DB. |
| jakeboone02/parse-ingredient | MIT | 25 | 2026-12-03 | Ingredient-line parser for recipe import. |
| recipe-scrapers/recipe-scrapers (TS) | MIT | 9 | 2026-11-16 | Young TS JSON-LD recipe extractor. Its parent, hhursev/recipe-scrapers (Python, MIT, 2,282★), is what Mealie uses. |
| twistymaze/trendweight | MIT | 44 | 2026-12-13 | Weight-trend smoothing reference (C#). |
| openfoodfacts/openfoodfacts-js | Apache-2.0 | 267 | 2026-12-12 | Official TS SDK, alpha; useful for types. |

I found no maintained permissive TS library for adaptive TDEE. The small repos that turned up (e.g. `bhavishyabondalapati/adaptive-nutrition-coach`, MIT, Python, 0★) are not worth depending on, so implement it ourselves.

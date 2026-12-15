#!/usr/bin/env python3
"""Export Peloton's on-demand class catalog to a CSV, using Peloton's JSON API.

peloton.com is a React app behind a login, so scraping its HTML gets nothing
useful. This script signs in with your own Peloton account and reads the same
JSON API the website uses.

Usage:
    export PELOTON_USERNAME="you@example.com"   # or your Peloton username
    export PELOTON_PASSWORD="..."
    python3 scripts/peloton_catalog.py --category cycling --category strength \
        --max-pages 5 --out exports/peloton-classes.csv

Notes:
  * The API is unofficial and undocumented. Peloton can change or block it at
    any time; that's why the app also accepts the CSV from Peloton's website.
  * Sign-in first tries POST https://api.onepeloton.com/auth/login (the
    session-cookie login). Peloton has been moving accounts to an OAuth login
    at auth.onepeloton.com, so if the old endpoint refuses, the script tries
    that instead (--auth chooses one explicitly).
  * Accounts with two-factor sign-in turned on can't use either login.
  * Credentials come only from the environment and are never printed.
  * The CSV goes to exports/ by default, which Git ignores. Don't commit it.

Requires: requests (pip install requests).
"""
from __future__ import annotations

import argparse
import csv
import datetime as dt
import os
import sys
import time
from pathlib import Path
from typing import Any, Iterator

import requests

API_BASE = os.environ.get("PELOTON_API_BASE", "https://api.onepeloton.com")
OAUTH_TOKEN_URL = os.environ.get("PELOTON_OAUTH_URL", "https://auth.onepeloton.com/oauth/token")
# Peloton's own first-party web client id (the same one the app's TypeScript client uses).
OAUTH_CLIENT_ID = os.environ.get("PELOTON_CLIENT_ID", "mgsmWCD0A8Qn6uz6mmqI6qeBNHH9IPwS")
USER_AGENT = "PersonalCoach-catalog/0.1"
TIMEOUT = 20  # seconds per request

FIELDS = [
    "id",
    "title",
    "instructor_id",
    "instructor_name",
    "duration",
    "difficulty_rating_avg",
    "original_air_time",
    "fitness_discipline",
]

CATEGORIES = [
    "cycling", "strength", "running", "walking", "yoga", "stretching",
    "meditation", "cardio", "bootcamp", "bike_bootcamp", "outdoor", "rowing",
]


class PelotonError(Exception):
    """A failure worth showing to the person running the script."""


class SessionExpired(PelotonError):
    pass


class RateLimited(PelotonError):
    def __init__(self, message: str, retry_after: float | None):
        super().__init__(message)
        self.retry_after = retry_after


def retry_after_seconds(resp: requests.Response) -> float | None:
    """Seconds from a Retry-After header (a number or an HTTP date), if any."""
    value = resp.headers.get("Retry-After")
    if not value:
        return None
    try:
        return max(0.0, float(value))
    except ValueError:
        pass
    try:
        when = dt.datetime.strptime(value, "%a, %d %b %Y %H:%M:%S %Z").replace(tzinfo=dt.timezone.utc)
        return max(0.0, (when - dt.datetime.now(dt.timezone.utc)).total_seconds())
    except ValueError:
        return None


class PelotonClient:
    def __init__(self, username: str, password: str, auth: str = "auto"):
        self._username = username
        self._password = password
        self._auth = auth
        self.session = requests.Session()
        self.session.headers.update({
            "User-Agent": USER_AGENT,
            "Accept": "application/json",
            "Peloton-Platform": "web",
        })

    # -- sign-in ---------------------------------------------------------------
    def login(self) -> None:
        """Sign in; on success the session carries a cookie or a bearer token."""
        self.session.cookies.clear()
        self.session.headers.pop("Authorization", None)
        errors: list[str] = []
        methods = ["legacy", "oauth"] if self._auth == "auto" else [self._auth]
        for method in methods:
            try:
                (self._login_legacy if method == "legacy" else self._login_oauth)()
                return
            except RateLimited:
                raise  # trying another endpoint won't help; wait instead
            except PelotonError as e:
                errors.append(f"{method}: {e}")
        raise PelotonError("Peloton sign-in failed. " + " | ".join(errors))

    def _login_legacy(self) -> None:
        resp = self.session.post(
            f"{API_BASE}/auth/login",
            json={"username_or_email": self._username, "password": self._password},
            timeout=TIMEOUT,
            allow_redirects=False,
        )
        if resp.status_code == 429:
            raise RateLimited("too many sign-in attempts", retry_after_seconds(resp))
        if resp.status_code in (401, 403):
            raise PelotonError(f"refused (HTTP {resp.status_code}): wrong username or password, or this login is no longer allowed")
        if not resp.ok:
            raise PelotonError(f"HTTP {resp.status_code}")
        if "peloton_session_id" not in self.session.cookies:
            # Some responses return the session id in the body instead of a cookie.
            sid = (resp.json() or {}).get("session_id") if resp.content else None
            if not sid:
                raise PelotonError("signed in but no session was returned")
            self.session.cookies.set("peloton_session_id", sid, domain=".onepeloton.com")

    def _login_oauth(self) -> None:
        resp = self.session.post(
            OAUTH_TOKEN_URL,
            json={
                "grant_type": "password",
                "client_id": OAUTH_CLIENT_ID,
                "scope": "openid offline_access",
                "username": self._username,
                "password": self._password,
            },
            timeout=TIMEOUT,
            allow_redirects=False,
        )
        if resp.status_code == 429:
            raise RateLimited("too many sign-in attempts", retry_after_seconds(resp))
        body: dict[str, Any] = {}
        try:
            body = resp.json() or {}
        except ValueError:
            pass
        if not resp.ok:
            code = body.get("error", "")
            if code == "mfa_required":
                raise PelotonError("this account uses two-factor sign-in, which a script can't complete")
            raise PelotonError(f"refused (HTTP {resp.status_code}{', ' + code if code else ''})")
        token = body.get("access_token")
        if not token:
            raise PelotonError("signed in but no access token was returned")
        self.session.headers["Authorization"] = f"Bearer {token}"

    # -- API -------------------------------------------------------------------
    def get(self, path: str, params: dict[str, Any], max_retries: int = 4) -> dict[str, Any]:
        """GET a JSON endpoint. Waits and retries on 429/5xx; signs in again once on 401."""
        reauthed = False
        attempt = 0
        while True:
            try:
                resp = self.session.get(f"{API_BASE}{path}", params=params, timeout=TIMEOUT)
            except requests.RequestException as e:
                if attempt >= max_retries:
                    raise PelotonError(f"network error: {e.__class__.__name__}") from None
                attempt += 1
                time.sleep(min(30, 2 ** attempt))
                continue

            if resp.status_code == 401:
                if reauthed:
                    raise SessionExpired("Peloton rejected the session even after signing in again")
                print("  session expired, signing in again…", file=sys.stderr)
                self.login()
                reauthed = True
                continue
            if resp.status_code == 429 or resp.status_code >= 500:
                if attempt >= max_retries:
                    if resp.status_code == 429:
                        raise RateLimited("Peloton is still rate limiting after several waits; try again later", retry_after_seconds(resp))
                    raise PelotonError(f"Peloton server error (HTTP {resp.status_code})")
                attempt += 1
                wait = retry_after_seconds(resp) or min(60, 2 ** attempt * 2)
                wait = min(wait, 120)
                print(f"  HTTP {resp.status_code}; waiting {wait:.0f}s before retry {attempt}/{max_retries}", file=sys.stderr)
                time.sleep(wait)
                continue
            if not resp.ok:
                raise PelotonError(f"{path} failed (HTTP {resp.status_code})")
            try:
                return resp.json()
            except ValueError:
                raise PelotonError(f"{path} returned something other than JSON") from None

    def archived_classes(self, category: str, limit: int, max_pages: int, delay: float) -> Iterator[dict[str, Any]]:
        """Every class in one browse category, page by page."""
        page = 0
        while page < max_pages:
            data = self.get(
                "/api/v2/ride/archived",
                {
                    "browse_category": category,
                    "content_format": "audio,video",
                    "limit": limit,
                    "page": page,
                    "sort_by": "original_air_time",
                    "desc": "true",
                },
            )
            names = {i.get("id"): i.get("name") for i in data.get("instructors") or [] if isinstance(i, dict)}
            rides = data.get("data") or []
            page_count = data.get("page_count")
            print(f"  {category}: page {page + 1}{f' of {page_count}' if page_count else ''}, {len(rides)} classes", file=sys.stderr)
            for ride in rides:
                if isinstance(ride, dict):
                    yield to_row(ride, names, category)
            page += 1
            if not rides or data.get("show_next") is False or (isinstance(page_count, int) and page >= page_count):
                break
            time.sleep(delay)  # be polite between pages


def to_row(ride: dict[str, Any], instructor_names: dict[str, str], category: str) -> dict[str, Any]:
    """The CSV row for one class. Air time becomes ISO 8601 (UTC); rating is rounded."""
    air = ride.get("original_air_time")
    air_iso = (
        dt.datetime.fromtimestamp(air, tz=dt.timezone.utc).isoformat().replace("+00:00", "Z")
        if isinstance(air, (int, float)) and air > 0 else ""
    )
    rating = ride.get("difficulty_rating_avg")
    iid = ride.get("instructor_id") or (ride.get("instructor") or {}).get("id") or ""
    return {
        "id": ride.get("id", ""),
        "title": " ".join(str(ride.get("title", "")).split()),
        "instructor_id": iid,
        "instructor_name": instructor_names.get(iid) or (ride.get("instructor") or {}).get("name") or "",
        "duration": ride.get("duration", ""),
        "difficulty_rating_avg": round(rating, 2) if isinstance(rating, (int, float)) else "",
        "original_air_time": air_iso,
        "fitness_discipline": ride.get("fitness_discipline") or category,
    }


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Export Peloton's class catalog to CSV.")
    p.add_argument("--category", action="append", choices=CATEGORIES, help="browse category; repeat for several (default: cycling)")
    p.add_argument("--limit", type=int, default=50, help="classes per page (default 50, max 100)")
    p.add_argument("--max-pages", type=int, default=10, help="pages per category (default 10)")
    p.add_argument("--delay", type=float, default=1.5, help="seconds to wait between pages (default 1.5)")
    p.add_argument("--auth", choices=["auto", "legacy", "oauth"], default="auto", help="sign-in method (default: try /auth/login, then OAuth)")
    p.add_argument("--out", type=Path, default=Path("exports/peloton-classes.csv"), help="CSV path (default exports/peloton-classes.csv)")
    args = p.parse_args(argv)

    username = os.environ.get("PELOTON_USERNAME")
    password = os.environ.get("PELOTON_PASSWORD")
    if not username or not password:
        print("Set PELOTON_USERNAME and PELOTON_PASSWORD in the environment first.", file=sys.stderr)
        return 2
    limit = max(1, min(args.limit, 100))
    delay = max(0.5, args.delay)  # never hammer the API

    client = PelotonClient(username, password, args.auth)
    try:
        client.login()
        print("Signed in.", file=sys.stderr)
        args.out.parent.mkdir(parents=True, exist_ok=True)
        seen: set[str] = set()
        count = 0
        with args.out.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=FIELDS)
            writer.writeheader()
            for i, category in enumerate(args.category or ["cycling"]):
                if i:
                    time.sleep(delay)
                for row in client.archived_classes(category, limit, args.max_pages, delay):
                    if not row["id"] or row["id"] in seen:
                        continue
                    seen.add(row["id"])
                    writer.writerow(row)
                    count += 1
    except RateLimited as e:
        hint = f" Peloton asked to wait {e.retry_after:.0f}s." if e.retry_after else ""
        print(f"Stopped: {e}.{hint}", file=sys.stderr)
        return 3
    except PelotonError as e:
        print(f"Stopped: {e}", file=sys.stderr)
        return 1
    print(f"Wrote {count} classes to {args.out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())

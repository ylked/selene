# Selene

A private, self-hosted menstrual cycle tracker: an installable web app (PWA, works on iOS) with a JSON API.
It is an alternative to Flow or Clue that keeps your health data on your own server.

## Features

- **Periods & daily log**: bleeding (logging it updates periods automatically), 17 symptoms, moods, energy,
  cervical mucus, basal body temperature, sleep, weight, sex, ovulation and pregnancy tests, contraceptive pill, notes.
- **Predictions** (rules and sources in `backend/app/predictions.py` and the in-app "How predictions work" page):
  - next period from the mean of the last 6 cycles, with a range from your own variability; cycles that look like a
    missed or extra entry (over 1.6× or under 0.6× the median) are shown but not counted;
  - fertile window = the 6 days ending on ovulation (Wilcox 1995) plus the day after, widened by your cycle
    variability when only the calendar is known; most fertile days = ovulation −2 to ovulation;
  - evidence beats the calendar: a temperature shift (Sensiplan 3-over-6 rule, ignoring readings flagged as unusual)
    confirms ovulation, a positive LH test moves it, fertile-type mucus marks you as fertile; your personal luteal
    phase is learned from confirmed ovulations;
  - "avoid pregnancy" adds the WHO calendar rule (shortest − 18 / longest − 11) once 6 cycles are logged;
  - hormonal contraception hides fertility estimates; a positive pregnancy test pauses predictions.
- **Calendar** with actual and predicted periods, the fertile window and ovulation, and a summary of the selected day.
  **Insights**: FIGO 2018 cycle-health checks (frequency, regularity, duration, absent periods), personal symptom
  and mood patterns ("k of n cycles"), cycle lengths against the normal 24–38 day band, temperature curve with
  cover line, each chart with a table view.
- **Reminders** by Web Push (iOS 16.4+ once added to the Home Screen): period coming, late period, fertile window,
  pill, daily check-in. Optional discreet mode and an e-mail fallback.
- **Your data**: JSON/CSV export, import, and complete account deletion. French and English, light and dark themes.

Predictions are estimates. Selene is not a contraceptive method and not medical advice.

## Stack

| Part | Tech |
| --- | --- |
| API | FastAPI, SQLAlchemy 2, Alembic, PostgreSQL 17 |
| Auth | authentik over OpenID Connect (PKCE, state, nonce); opaque server-side sessions |
| Web | React 19, React Router, TanStack Query, Vite, Workbox service worker |
| Reminders | `worker` container: checks every minute, sends Web Push (VAPID) or e-mail |

## Run

```sh
cp .env.example .env    # fill SECRET_KEY, POSTGRES_PASSWORD, OIDC_*
docker compose up -d --build
```

In authentik, create an OAuth2/OpenID provider (confidential client) with the redirect URI
`https://<your host>/api/auth/callback` and the scopes `openid email profile`. Put its issuer URL in `OIDC_ISSUER`.
Restrict access with authentik policies, or with `OIDC_ALLOWED_GROUPS` / `OIDC_ALLOWED_EMAILS`.

The app listens on `APP_BIND:APP_PORT` (default `127.0.0.1:4817`). Point your reverse proxy at it with HTTPS
(required for OIDC, Web Push and the iOS PWA). The API docs are at `/api/docs`.

Monitoring (no login needed):

- `GET /api/health`: the app and its database (used by Docker's health check).
- `GET /api/health/full`: also checks that the reminder worker ran in the last 3 minutes. It returns 200
  with `{"status": "ok", ...}`, or 503 with the failing part in `checks`. Point an Uptime Kuma HTTP monitor at it.

## Development

```sh
cd backend && uv sync && uv run pytest                  # unit, API and security tests (SQLite)
cd frontend && npm install && npm test && npm run dev   # proxies /api to localhost:4817
```

Set `TEST_DATABASE_URL` to run the backend tests against PostgreSQL, as CI does.

## Security

- CSP without `unsafe-inline` or `unsafe-eval`, with Trusted Types enforced; `frame-ancestors 'none'`, COOP/CORP,
  HSTS, `nosniff`, a strict Referrer-Policy and Permissions-Policy.
- Fetch Metadata checks reject cross-site API requests. Unsafe methods require a same-origin `Origin` header and a
  JSON body, so form-based CSRF is impossible.
- `__Host-` session cookies (HttpOnly, Secure, SameSite=Lax). Only a SHA-256 of the token is stored in the database.
  Logout sends `Clear-Site-Data`.
- Every query is scoped to the current user, and another user's records return 404, so IDs reveal nothing.
  Inputs are validated against fixed vocabularies and size limits. Auth endpoints are rate-limited.
- API responses are `no-store`, and the service worker only caches the app shell, never health data.
- Containers run as non-root with a read-only filesystem, no capabilities, and `no-new-privileges`.
- CI runs the security test suite, Bandit, pip-audit, npm audit, gitleaks and a Trivy image scan.

## License

[MIT](LICENSE)

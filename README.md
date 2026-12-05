# EventLens

A multi-tenant product analytics platform for understanding how users interact with websites and applications. EventLens collects events through a lightweight JavaScript SDK and turns them into usage metrics, conversion funnels, and retention cohorts.

[![CI](https://github.com/Naveen-Sharma92/EventLens/actions/workflows/ci.yml/badge.svg)](https://github.com/Naveen-Sharma92/EventLens/actions/workflows/ci.yml)

## Tech stack

| Layer                       | Technologies                                                   |
| --------------------------- | -------------------------------------------------------------- |
| Dashboard                   | React, TypeScript, Vite                                        |
| API                         | Node.js, Express, TypeScript                                   |
| Accounts and workspaces     | PostgreSQL                                                     |
| Event storage and analytics | ClickHouse                                                     |
| Tracking                    | JavaScript SDK with browser and ES module support              |
| Testing and deployment      | Node.js test runner, Supertest, Docker Compose, GitHub Actions |

## Performance

On a local dataset of **7,462 events from 1,000 synthetic users**, the four analytics endpoints recorded **16.15–26.45 ms p95 HTTP latency**. Each report was measured with 20 sequential requests after one warm-up, including session lookup, project authorization, and ClickHouse queries.

These results describe a small, warm-cache dataset at concurrency 1. See [benchmark methodology and raw results](docs/verification.md) for the environment, per-endpoint measurements, and reproduction steps.

## Run locally

Requires **Node.js 22** (20.19+ also works for the local tools), npm, Docker with a running Linux engine, and approximately 4 GB of available memory.

```powershell
Copy-Item .env.example .env
npm ci
docker compose up -d --build --wait
npm run seed
```

Open **http://localhost:8080**. Sign in with the demo account printed by the seeder (defaults: `demo@eventlens.local` / `EventLens-demo-2026!`). Or create a personal account and project from the UI. Demo data lives in a separate project; every seed run creates a new one. Do not use the demo account on a public deployment.

The API is available at `http://localhost:3001`. PostgreSQL and ClickHouse ports bind only to loopback. Data persists in Docker named volumes. `docker compose down` stops the app without deleting data. Schema files in `db/` run when fresh database volumes initialize; integration tests also apply the idempotent PostgreSQL schema.

For hot reload, run only the databases and start the local apps:

```powershell
docker compose up -d postgres clickhouse --wait
npm run dev
```

Open **http://localhost:5173**. If the Compose API/web containers were already running, stop them with `docker compose stop api web` first to free port 3001. The `.env.example` defaults match hot reload. Compose uses `COMPOSE_WEB_ORIGIN` (default `http://localhost:8080`) for its frontend separately.

## Features

- Registration, login/logout, seven-day server-side sessions, salted scrypt passwords, HttpOnly SameSite cookies.
- Multiple workspaces and projects per user. Project selection, origin allowlists, hashed ingestion keys and key rotation. Keys are shown once, at creation/rotation.
- Lightweight browser/ES module SDK: explicit consent, pseudonymous or supplied user IDs, 30-minute inactivity sessions, page views, opt-in marked clicks, custom events, batching, bounded queue, retry on network/server errors, and best-effort page-hide beacon.
- Overview: event counts, distinct active users, distinct user/session pairs, purchase conversion, daily series and top events.
- Event explorer: paginated recent events, exact event-name filtering and expandable properties.
- Ordered conversion funnels: 2–8 steps, strictly increasing timestamps, configurable 1-second to 30-day conversion window, unique-user counts, conversion and drop-off.
- Activity cohorts: exact-day D1/D7/D14/D28 retention, with incomplete observation days masked in the UI.
- UTC date ranges, country/device filters and equality filters on scalar event properties.
- Compose, health checks, synthetic seeding, real HTTP smoke/benchmark scripts, API/SDK tests, and CI with real PostgreSQL/ClickHouse integration tests.

## Connect a website

Create a project in **Setup**, adding the exact website origin (for example `http://localhost:5173` or `https://your-app.example`, without a trailing slash). Copy its installation snippet. The API serves `/sdk.js` directly:

```html
<script src="http://localhost:3001/sdk.js"></script>
<script>
  const analytics = EventLens.init({
    endpoint: "http://localhost:3001/api/collect",
    key: "YOUR_PROJECT_KEY",
    consent: true, // Set only after your application obtains consent.
    autoPageview: true,
    captureClicks: true,
  });
  analytics.identify("pseudonymous-user-id");
  analytics.track("signup", { plan: "starter" });
  // SPA navigation: call analytics.page() after a route change.
  // Consent revocation: analytics.setConsent(false)
</script>
<button data-eventlens-event="pricing_clicked">Pricing</button>
```

Or `import { init } from '@eventlens/sdk'` from this npm workspace. The package is included locally; it has not been published to npm. Use HTTPS for both your site and the collector on a public deployment. Country is application supplied, not IP geolocation. The SDK captures the path, not URL query strings, page text or form values. Use pseudonymous identifiers and avoid sensitive properties.

Collection is `POST /api/collect` with `{key, events:[...]}`. Each event contains `eventId` (UUID), `name`, `userId`, `sessionId`, ISO `timestamp`, optional `country`, `device` (`desktop/mobile/tablet/unknown`) and scalar `properties`. Maximum 500 events per request, 512 KiB body, 30 properties per event, timestamps within the past 366 days and no more than five minutes ahead. The server normalizes time zones to UTC and awaits the ClickHouse write before acknowledging 202.

The SDK key is intentionally public: it grants **write-only** collection into one project. Origins prevent accidental browser misuse but cannot authenticate a non-browser client; a determined sender who knows a public key can send forged telemetry. Rotate a compromised key. For trusted server events, call the same endpoint without an Origin header and keep the key private in that application.

## Metric definitions

- All reports use a UTC half-open date range: `from <= timestamp < to`. The UI's **Until** date is excluded.
- Active users = distinct `userId` in the filtered range. Sessions = distinct `(userId, sessionId)`.
- Purchase conversion = users with an event named exactly `purchase` / all active users. An event-name filter changes this denominator, so clear it for an overall product rate.
- Funnels apply date/country/device/property filters to every step and ignore the single-event filter. A user counts once at each reached step. Equal timestamps do not advance a funnel. The conversion window runs from the first step, inside the selected date range.
- Retention cohorts use first activity **within the selected range after segmentation**, not lifetime acquisition. A returning user must perform any event exactly N UTC calendar days later. Country/device/property filters apply to both initial and returning events. Cohort size is the denominator; open/future observation days show a dash. No persisted custom cohort definitions or saved funnels are included.
- SDK delivery is best effort and may be at least once after ambiguous network failures. `eventId` is stored for inspection but ingestion does not deduplicate retries. Event totals can include duplicates; distinct-user metrics are less affected. The SDK queue is memory-only, bounded to 1,000 events and can be lost on page close. This MVP does not promise exactly-once delivery.
- ClickHouse keeps up to 366 days of telemetry using an asynchronous TTL. This is a storage policy, not a precise deletion SLA.

## Tests and benchmarks

```powershell
npm run typecheck
npm test
npm run build
docker compose config --quiet
# Requires running PostgreSQL and ClickHouse:
npm run test:integration
npm run smoke
npm run smoke:sdk
npm run seed
npm run benchmark
```

`npm test` uses isolated in-memory test doubles for persistence; it checks HTTP authentication/tenant boundaries, validation and SQL parameter binding, plus browser SDK behavior. `test:integration` exercises **real PostgreSQL and ClickHouse**, ingestion counts, filters, ordered funnels, retention and cross-tenant rejection. `smoke:sdk` sends events with the actual JavaScript SDK and checks consent, identity and persisted properties through the authenticated API. Run integration/smoke/seed on a disposable local database: they create fixtures, users and projects. Integration tests fail when databases are unavailable; they do not silently skip.

The benchmark queries the newest accessible project, after one excluded warm-up per report, and records 20 sequential HTTP samples per report. It measures authentication/membership lookup plus actual ClickHouse work and HTTP overhead. Raw samples, p50/p95, row count, concurrency, machine details and time are saved to `reports/benchmark.json`. Override `PROJECT_ID`, `RUNS` (5–100), `API_URL`, `DEMO_EMAIL`, or `DEMO_PASSWORD` through your shell or `.env`. `USERS` (default 1,000) and `SEED` control the synthetic seeder. These are tools for measurement, not performance guarantees. A large seed can hit the deliberate collection limit; increase dataset size in stages.

See [test coverage and measured results](docs/verification.md) for the verification record and benchmark methodology.

## Architecture and tenant boundary

```mermaid
flowchart LR
  SDK[Website SDK] -->|public write-only project key| API[Express API]
  UI[React dashboard] -->|HttpOnly session cookie| API
  API -->|users / memberships / projects / sessions| PG[(PostgreSQL)]
  API -->|project-scoped events and queries| CH[(ClickHouse)]
```

The API checks PostgreSQL workspace membership before every project read/rotation, and applies an immutable project UUID parameter to every ClickHouse report. Ingestion derives the project from a key hash, never from an event's supplied tenant ID. SQL values and property keys are bound parameters. PostgreSQL project creation uses a membership-constrained insert. Unauthorized project IDs return 404.

This is application-level tenant isolation using one database service account; it is not database-enforced row-level security. Do not expose either database to untrusted clients. Authentication endpoints have stricter rate limits; cookies require matching origins on browser writes, with SameSite protection. The API does not trust arbitrary forwarding headers. Its in-memory rate limiter is for a single API process. A multi-instance deployment needs shared rate limiting and an explicit trusted-proxy configuration.

## Deployment notes

Compose is a reproducible local MVP deployment. Before public use: replace database passwords, configure HTTPS and `COOKIE_SECURE=true`, set `COMPOSE_WEB_ORIGIN` to the exact public origin, restrict database networking and add backups. The sample passwords are local development defaults. Browser cookies work best with a same-origin frontend/reverse proxy as supplied. Password recovery, email verification, workspace invitations/roles, billing, export/deletion workflows and operational monitoring are outside this MVP.

## Repository layout

```text
apps/api/       Express API, PostgreSQL store, ClickHouse analytics, tests
apps/web/       React dashboard, Vite, Nginx image
packages/sdk/   Browser and ES module tracker, SDK tests
db/            Idempotent initial schemas
scripts/       Synthetic seeder, smoke test, measured analytics benchmark
.github/       Build/test/integration/benchmark workflow
```

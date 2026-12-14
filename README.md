# OutreachOS

## Local development and deployment

The original database has migrations 0001-0006, Redis uses AOF with appendfsync=always, and search uses outreachos-emails-v2. See [deployment report and provider setup](docs/deployment-guide.md) and [security audit](docs/dependency-security-audit.md). Provider credentials belong only in ignored local configuration. See the Google OAuth and Ethereal verification reports for the last recorded live results; Slack verification remains separate.


## Scheduling, rate limiting and SMTP

Distributed sender/global/campaign quotas, durable SMTP spacing gates and encrypted independent Ethereal accounts are implemented. See [rate-limiting policy](docs/rate-limiting-and-concurrency.md) for exact accounting, cooldown, retention and account setup.

Scheduling commits durable queue intent with each email. API/worker processes continuously repair queue handoff, and workers use fenced delivery leases and explicit uncertain outcomes. See [delivery reliability](docs/scheduling-and-delivery-reliability.md) for state transitions, recovery, tests, and deployment.

Deployment preparation applied reviewed migrations after approval and a verified backup; Redis recreation retained its volume. Subsequent live verification confirmed Google login and two Ethereal-captured messages through one independent sender. These are dated verification results, not a claim about currently running processes.

OutreachOS is a full-stack email scheduling and delivery platform. It uses PostgreSQL as the source of truth, Redis and BullMQ for durable delayed jobs, Ethereal SMTP for test delivery, Google OAuth for authentication, Slack for rate-limit notifications, Elasticsearch for search, and React/Vite for the dashboard.

## Architecture

```text
apps/backend/src/
├── routes/          Express API, OAuth, search, and sender routes
├── services/        scheduling, SMTP, Slack, encryption, and Elasticsearch
├── queues/          BullMQ and Redis connections
├── workers/         delayed email processing and indexing recovery
├── middleware/      sessions, authorization, and origin checks
├── app.ts           Express application
├── server.ts        API process
└── worker.ts        background worker process

apps/frontend/src/
├── components/      layout, tables, compose modal, and UI states
├── context/         authenticated session state
├── pages/           login and dashboard
├── services/        typed Axios API client
└── utils/           recipient parsing
```

PostgreSQL stores users, sessions, senders, schedules, emails, Slack connections, and Elasticsearch outbox records. Redis stores BullMQ jobs, sender rate-limit state, and Slack notification deduplication. Elasticsearch is a non-authoritative search index.

## Prerequisites

- Node.js 22.11 or newer
- npm
- PostgreSQL 16
- Redis 7
- Elasticsearch 8.x for search
- Google OAuth credentials for login
- Slack OAuth credentials for Slack integration
- Ethereal SMTP credentials for actual test delivery

Docker Desktop (Linux containers) runs PostgreSQL, Redis, and Elasticsearch; no native Windows database installations are needed. See [local infrastructure setup](docs/infrastructure.md) for verification, volume preservation, memory settings, and isolated test resources.

```powershell
docker compose up -d --wait postgres redis elasticsearch
npm run prisma:migrate
npm run check:infra
```

All published ports bind to localhost. The original PostgreSQL/Redis named volumes are retained; Elasticsearch has its own named volume. Never use `down -v` to stop this environment. Keep the original delivery worker stopped until providers are ready and delivery is explicitly authorized. Use docker compose stop to retain containers and volumes.

## Configuration

Copy the environment template:

```powershell
if (-not (Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
```

Important variables include:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_HOST`, `REDIS_PORT` | Redis connection |
| `WORKER_CONCURRENCY` | BullMQ worker concurrency |
| `MIN_DELAY_BETWEEN_EMAILS_MS` | Sender-level minimum send spacing |
| `MAX_EMAILS_PER_HOUR_PER_SENDER` | Effective sender hourly limit |
| `ETHEREAL_*` | SMTP delivery configuration |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google OAuth credentials |
| `GOOGLE_REDIRECT_URI` | Google callback URL |
| `SESSION_SECRET` | Session configuration secret, at least 32 characters |
| `FRONTEND_ORIGIN` | Credentialed frontend origin |
| `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET` | Slack OAuth credentials |
| `SLACK_REDIRECT_URI` | Slack callback URL |
| `SLACK_NOTIFICATION_CHANNEL` | Legacy compatibility setting; current channels are saved per workspace connection |
| `TOKEN_ENCRYPTION_KEY` | Encryption key for stored Slack tokens |
| `ELASTICSEARCH_URL` | Elasticsearch endpoint |
| `BULL_BOARD_ADMIN_EMAILS` | Comma-separated Bull Board administrators |
| `VITE_API_URL` | Frontend API origin |

Never commit `.env`, OAuth secrets, SMTP credentials, Slack tokens, or encryption keys.

## Installation and database setup

```powershell
npm install
npm run prisma:generate
npm run prisma:migrate
```

The migrations are:

- `prisma/migrations/0001_init`: initial scheduling schema
- `prisma/migrations/0002_phase2`: users, sessions, OAuth state, Slack connections, ownership, and Elasticsearch outbox

Existing initial-schema records are assigned to a `legacy-owner` account during the ownership migration when necessary.

## Running the application

After approved migration deployment, setup/legacy review, and explicit authorization for live processing, run the API, worker, and frontend in separate terminals. API/frontend and sender setup can be checked without starting the worker:

```powershell
npm run dev:api
npm run dev:worker
npm run dev:frontend
```

Default addresses:

- API: `http://localhost:4000`
- Frontend: `http://localhost:5173`
- Health: `GET http://localhost:4000/api/health`

## Authentication

Google login starts at:

```text
GET /api/auth/google
```

The callback is:

```text
GET /api/auth/google/callback
```

Configure the exact callback URL in Google Cloud Console. Sessions are opaque, stored as hashes in PostgreSQL, and sent in HTTP-only cookies. The frontend uses credentialed requests and does not store session tokens in local storage.

Authentication endpoints:

- `GET /api/auth/me`
- `POST /api/auth/logout`

All email, sender, search, and Slack management routes require authentication. Queries are scoped by the authenticated user's ownership ID.

## Email scheduling API

Schedule emails with:

```http
POST /api/emails/schedule
Content-Type: application/json
```

```json
{
  "senderId": "sender-id",
  "recipients": ["person@example.com"],
  "subject": "OutreachOS test email",
  "body": "This is a test email.",
  "startTime": "2026-12-20T10:00:00.000Z",
  "delayBetweenEmailsMs": 2000,
  "maxEmailsPerHour": 100,
  "idempotencyKey": "unique-request-key"
}
```

Other endpoints:

- `GET /api/senders`
- `POST /api/senders` — create an owned logical sender with `{ name, email }`; duplicate active owned addresses return the existing sender
- `GET /api/emails/scheduled?page=1&limit=25`
- `GET /api/emails/sent?page=1&limit=25`
- `GET /api/emails/:id`

Recipients are normalized, deduplicated and sorted before scheduling. Idempotency keys are scoped to the authenticated owner and bind to a canonical SHA-256 request fingerprint. New schedules return HTTP 202 with `queueStatus: pending`; they are persisted even if Redis is unavailable. Identical replays return HTTP 200 and remain valid after start time; conflicting payloads return HTTP 409. Queue handoff does not require client resubmission.

New records use the shared `email-<encoded-email-id>` helper. Noncanonical identities and undocumented historical attempts are preserved and blocked for manual review. PostgreSQL transactionally stores scheduling, queue intent, and indexing intent. Continuous bounded reconciliation runs in the API and worker entry points; BullMQ delayed jobs alone trigger delivery.

Exactly-once SMTP delivery is not guaranteed. A worker records SMTP start before submission and commits accepted delivery separately from external indexing. Abandoned attempts that may have reached SMTP become `uncertain`; they are never automatically resent. A database failure following SMTP acceptance also leads to uncertainty rather than a blind retry. See the reliability guide for leases, heartbeats, and failure boundaries.

## Slack integration

Slack connection endpoints:

- `GET /api/auth/slack`
- `GET /api/auth/slack/callback`
- `GET /api/auth/slack/connection`
- `DELETE /api/auth/slack/:id`

The application requests the `chat:write` bot scope. Connect the workspace and save its channel ID through Workspace settings; channels are stored per owner connection. `SLACK_NOTIFICATION_CHANNEL` is a legacy compatibility setting and is not used by the current notification flow. PostgreSQL exhaustion-episode outboxes, Redis reservation snapshots and connection revisions provide durable capture, retry and deduplication. Slack failures never roll back email scheduling or SMTP delivery. See [live OAuth and notification verification](docs/slack-oauth-and-notifications.md) for actual provider evidence, disconnect/reconnect results and delivery limitations.

## Search and indexing

Search emails through Elasticsearch:

```text
GET /api/search/emails?q=example.com&status=sent&page=1&limit=25
```

Search covers recipient and subject fields and is scoped to the authenticated user. Elasticsearch outages return a service-unavailable response while PostgreSQL records remain intact.

Reindex the current user's records with:

```text
POST /api/search/emails/reindex
```

New records create PostgreSQL outbox rows. The worker retries pending outbox entries on startup. `POST /api/search/emails/reindex` is available for recovery and consistency repair.

## Bull Board

Bull Board is available at:

```text
http://localhost:4000/admin/queues
```

Access requires an authenticated user whose email appears in `BULL_BOARD_ADMIN_EMAILS`. The dashboard exposes the real BullMQ queue, including waiting, delayed, active, completed, and failed jobs. Keep the allowlist empty unless queue monitoring is intentionally enabled.

## Frontend

The React dashboard provides:

- Google sign-in and session restoration
- Scheduled and sent email tabs
- Server-backed search and pagination
- Responsive email tables with loading and empty states
- CSV/text recipient upload and validation
- Sender selection and authenticated Add sender, including an actionable empty state
- Independent Ethereal accounts can be configured per sender with encrypted credentials; legacy identities retain an explicit environment-account mode
- Scheduling controls for start time, delay, and hourly limits
- Slack connection status and disconnect controls
- Protected Bull Board access

The compose form accepts whitespace-, comma-, and semicolon-separated addresses. CSV files should include a column containing recipient email addresses. The browser never sends email directly; it submits schedules to the backend.

## Testing and verification

Backend checks:

```powershell
npm run check:config
npm run check:infra # read-only service connectivity; requires running infrastructure
npm run lint
npm run typecheck
npm run build
npm test
```

Frontend checks:

```powershell
npm run typecheck:frontend
npm run build:frontend
```

Prisma checks:

```powershell
npx prisma validate
npm run prisma:generate
```

Service-backed integration tests are opt-in and guarded to use only dedicated test infrastructure:

```powershell
npm run test:integration
```

The deterministic test suite covers configuration, scheduling validation, recipient normalization, actual BullMQ ID validation, conservative SMTP failure classification, isolation guards, sender ownership, encryption helpers, authentication middleware, and frontend rendering/parsing. The guarded service suite covers durable handoff, 1,000 records, idempotency, delivery outcomes, ownership, and real isolated process/service restarts. PostgreSQL, Redis, Elasticsearch, OAuth, Slack, and SMTP tests require the corresponding services and valid credentials.

## Known limitations

- Infrastructure connectivity is checked independently with `npm run check:infra`. See the dated Google OAuth and Ethereal reports for completed live verification and outstanding multi-account coverage; live Slack OAuth and a genuine sender-limit alert are recorded in [Slack verification](docs/slack-oauth-and-notifications.md), including remaining limitations. See [the deployment guide](docs/deployment-guide.md), [Google OAuth](docs/google-oauth.md) and [Ethereal SMTP](docs/ethereal-smtp.md) for callbacks, credentials and dated live verification.
- Boolean settings accept only literal `true` / `false`. Local SMTP 587 uses `false` with required STARTTLS; production requires secure cookies and HTTPS.
- Root `.env` is shared by backend/worker and Vite (only `VITE_*` is exposed). Run Prisma/Compose commands from the repository root.
- Legacy queue identities and undocumented attempts remain blocked for manual review. Distributed quotas and SMTP spacing use the rate-limiting policy; uncertain sender gates require review. Slack notification delivery and continuous indexing use durable notification and search outboxes.
- The supplied Figma URL was inaccessible through the available inspection tool, so the frontend is a polished approximation rather than a pixel-verified reproduction.
- Bull Board requires the administrator email allowlist to be configured explicitly.
- Elasticsearch indexing is eventually consistent; API and worker consumers continuously drain durable indexing intent.
- The frontend uses pagination and does not attempt to render thousands of email rows at once. Actual delivery of 1,000 emails through Ethereal is not required.

Slack lifecycle, durable notification delivery, continuous search indexing, and safe deployment: [policy and operations](docs/slack-and-elasticsearch.md).

Frontend, authentication, screenshot references, production bundle analysis and guarded browser tests: [frontend validation guide](docs/frontend-implementation.md).

Documentation organization, compatibility exceptions and cleanup verification: [repository organization](docs/repository-organization.md).

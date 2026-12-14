# Initial application setup and compatibility history

> Historical initial-setup checkpoint: the limitations and worker warnings below describe the implementation at that time. Use [the deployment guide](deployment-guide.md) and [delivery reliability](scheduling-and-delivery-reliability.md) for current setup and recovery behavior.

This is the historical initial application setup guide. For current state-machine/recovery behavior and the staged migration, see [delivery reliability](scheduling-and-delivery-reliability.md). Do not start current code against the original database before approved delivery reliability migration deployment.

Initial application setup corrects configuration, queue identity generation, and sender provisioning. It does **not** make delivery recovery, multi-worker operation, rate limiting, Slack alert behavior, or Elasticsearch indexing production-ready. No live integration is implied by passing unit tests.

## 1. Preserve existing state

- Keep the existing root `.env`; edit only the settings you intend to change. Create it from `.env.example` only if it does not exist.
- Keep the Compose project name and both named volumes unchanged. Do not use `docker compose down -v`, `docker volume rm`, database resets, or Redis flush commands.
- Keep workers stopped during setup and legacy review. Starting the current worker can process existing scheduled records and still marks all `processing` records failed at startup. That recovery defect belongs to the subsequent reliability work.
- No migration is required for the initial application setup code/schema changes. The two existing migrations still apply to a fresh database. Before applying them to an existing deployment, back up and check its migration history and ownership mapping.

Run commands from PowerShell in the repository root:

```powershell
Set-Location C:\Users\anish\OutreachOS
if (-not (Test-Path -LiteralPath .env)) { Copy-Item .env.example .env }
```

Node 22.11+ and the existing npm dependencies are required. On a fresh checkout, use `npm ci`, then `npm run prisma:generate`. Neither command was needed to add dependencies in initial application setup.

## 2. Root environment loading

| Consumer | Configuration behavior |
|---|---|
| Express and worker | Find repository root from module location, load root `.env`; existing shell variables win. Works for source and `dist` while package/schema files remain present. |
| Prisma CLI | Run the package scripts from this root; the CLI discovers root `.env` and `prisma/schema.prisma`. |
| Vite | Absolute frontend root and repository-root `envDir`; standard mode files such as `.env.local` / `.env.production` can override defaults. Shell variables have highest precedence. |
| Docker Compose | Root `.env` is used for Compose substitution; it is **not** automatically injected into containers. Existing database settings remain explicit in Compose. |

Use the same host consistently (`localhost`, not a mixture of `localhost` and `127.0.0.1`) for browser frontend, API URLs, and OAuth redirects. Browser origin checks and cookies depend on it.

Only `VITE_*` variables are public browser configuration. Set `VITE_API_URL=http://localhost:4000`. Never put database passwords, OAuth secrets, SMTP credentials, session secrets, or Slack tokens under that prefix. Restart Vite or rebuild after changing it.

Booleans accept **only** lowercase `true` or `false`. Missing `COOKIE_SECURE` and `ETHEREAL_SECURE` default to `false`; empty strings, `0`, `1`, and other spellings are errors.

- Local HTTP: `NODE_ENV=development`, `COOKIE_SECURE=false`. Existing cookie code uses HttpOnly, SameSite=Lax, without Secure.
- Production: `NODE_ENV=production`, `COOKIE_SECURE=true`, HTTPS frontend, and HTTPS callbacks for configured OAuth providers. Existing cookie code uses HttpOnly, Secure, SameSite=None. Set strong secrets. Broader CSRF/session hardening remains outside this verification.
- Ethereal default: `ETHEREAL_PORT=587`, `ETHEREAL_SECURE=false`; SMTP upgrades with required STARTTLS.
- An SMTP endpoint explicitly using implicit TLS: port 465 with `ETHEREAL_SECURE=true`. Confirm that the chosen provider supports that endpoint; no provider connection was tested.
- Known incompatible 587/true and 465/false combinations fail configuration validation.

Check configuration without opening database, queue, SMTP, Slack, or Elasticsearch connections:

```powershell
npm run check:config
```

This checks syntax and reports configuration presence, never secret values. A pass does not establish credential validity or service connectivity. Development placeholders are reported for replacement; production placeholders are rejected.

## 3. PostgreSQL, Redis, and Elasticsearch

Start Docker Desktop manually and wait for its Linux engine to be ready. Then inspect existing state before applying configuration:

```powershell
docker info
docker compose config --quiet
docker compose ps -a
docker volume ls
```

Use the same Compose directory/project as the existing deployment. After confirming the existing services and named volumes:

```powershell
docker compose up -d --wait postgres redis elasticsearch
docker compose ps
docker compose exec -T postgres pg_isready -U postgres -d outreachos
docker compose exec -T redis redis-cli ping
docker compose exec -T redis redis-cli CONFIG GET appendonly
```

`up` may recreate containers to apply the localhost port binding but retains existing named volumes. It must not be used with a different project name that silently creates another set of volumes. No services were started/stopped by initial application setup implementation.

Expected host configuration for the supplied local-development Compose defaults:

```dotenv
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/outreachos
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
```

These are development defaults, not production credentials. An existing PostgreSQL volume retains its initialized credentials; changing Compose environment values does not change that database password. Use the actual existing credentials if different. Compose Redis has no password; setting `REDIS_PASSWORD` only in the application does not configure Redis authentication.

PostgreSQL and Redis bind to host loopback only. Redis keeps `--appendonly yes`, the original `/data` named volume, and its PING health check. PostgreSQL retains its original data volume and `pg_isready` health check. AOF/volume configuration is not a demonstrated restart-recovery guarantee.

For a **fresh database only**, after configuring its connection:

```powershell
npm run prisma:generate
npm run prisma:migrate
```

For an existing database, first inspect migration state with `npx --no-install prisma migrate status`; review/back up before applying pending migrations. Do not run reset or `db push --force-reset`.

## 4. Required credentials for provider configuration verification

Configure these privately in the root `.env`; do not paste their values into reports or browser variables:

| Setting | Required action |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Create/configure a Google Web application OAuth client and consent screen/test users as applicable. |
| `GOOGLE_REDIRECT_URI` | Register exactly `http://localhost:4000/api/auth/google/callback` for local development. |
| `FRONTEND_ORIGIN`, `VITE_API_URL` | Use `http://localhost:5173` and `http://localhost:4000`. |
| `SESSION_SECRET` | Replace the example with a generated random value of at least 32 characters. |
| `ETHEREAL_USER`, `ETHEREAL_PASSWORD` | Obtain valid Ethereal test-account credentials manually. |
| `ETHEREAL_HOST`, `ETHEREAL_PORT`, `ETHEREAL_SECURE` | Normally `smtp.ethereal.email`, `587`, `false`. |
| `DATABASE_URL`, Redis settings | Configure and verify the intended local services without resetting them. |
| Sender identity | Start API/frontend, log in with Google, open Compose, and use Add sender. |

Generate independent secrets in Windows PowerShell using Node's cryptographic RNG:

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))" | Set-Clipboard
# Paste into SESSION_SECRET in your local editor.
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))" | Set-Clipboard
# Paste the independently generated value into TOKEN_ENCRYPTION_KEY.
```

These commands put values on the clipboard rather than printing them into command output. Protect clipboard history and clear the clipboard after saving. Never rotate an existing encryption key without a plan for already-encrypted Slack tokens; changing it prevents their decryption.

API/frontend setup (does not require starting a worker):

```powershell
npm run check:config
npm run dev:api
# In another terminal at the same root:
npm run dev:frontend
```

Open `http://localhost:5173`, sign in with Google, open Compose, add a sender, and verify it is selected. The UI refreshes the owned sender list after creation. Scheduling submits real records/jobs; do this only as part of the explicitly planned provider configuration live verification. **Do not start `dev:worker` against existing data merely to check startup.**

## 5. Configuration for later integration verification

| Integration | Configuration and manual setup |
|---|---|
| Slack | Set `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, strong `TOKEN_ENCRYPTION_KEY`, and a channel ID in `SLACK_NOTIFICATION_CHANNEL`. Register exactly `http://localhost:4000/api/auth/slack/callback`. The app requests bot scope `chat:write`; install through Connect Slack and ensure the bot can access the configured channel. Channel configuration is currently shared across connections, not per workspace. |
| Bull Board | Put the Google account email(s) in comma-separated `BULL_BOARD_ADMIN_EMAILS`. Log in first, then open `http://localhost:4000/admin/queues`. An empty allowlist denies all access. |
| Elasticsearch | Compose now supplies Elasticsearch at `http://localhost:9200`, with a named volume and local-only security-disabled configuration. Set `ELASTICSEARCH_INDEX`; leave credentials empty for this local service. Existing scheduled-email indexing is startup-dependent; infrastructure setup does not redesign it. |

Elasticsearch is managed by the main Compose project; do not start a competing standalone container on port 9200. See [the infrastructure guide](infrastructure.md) for startup, health checks, and isolated integration resources. Local infrastructure readiness does not verify the application's indexing consistency.

## 6. Multiple sender identities

`POST /api/senders` accepts only `{ "name": "Example", "email": "person@example.com" }`. Ownership comes from the authenticated session; caller-supplied ownership/configuration fields are rejected. `GET /api/senders` returns only the user's active senders.

Names are trimmed, single-line, and bounded to 100 characters. Emails are trimmed, lowercased, bounded, and validated. Existing global sender-email uniqueness is retained; a case-insensitive lookup also protects historical mixed-case records without rewriting them. Repeated creation by the same owner returns the active existing record (HTTP 200); an unavailable address returns a generic HTTP 409 without exposing another user's data or reactivating an inactive record. Scheduling still requires an active sender owned by the current user.

All sender identities share **one environment-configured Ethereal SMTP transport**. These are test From identities, not independently authenticated SMTP accounts or verified sender-domain ownership. No SMTP credentials are accepted from the frontend. The unused `smtpConfigurationRef` field remains unchanged for compatibility. Independent encrypted SMTP accounts, identity verification, and transport selection are deferred.

## 7. Legacy BullMQ identities: preserve and review

New records persist the deterministic `email-<encoded-email-id>` generated by `queues/jobIds.ts`. Queue creation and startup reconciliation use the same helper/path. Completed/failed records are not re-enqueued by schedule replay. No IDs, records, or queue jobs were migrated automatically.

Legacy `email:<id>` or other noncanonical stored identities:

- Are preserved in the database.
- Are skipped with an operator-review warning during startup reconciliation.
- Cause scheduling replay enqueue to return a review-required error, without creating a replacement job for that record.
- Must not be renamed/re-enqueued simply because the installed version rejects their format; older jobs or ambiguous SMTP outcomes may exist.

The conservative choice is to leave historical/ambiguous records untouched. If an operator decides to recover a demonstrably never-attempted record, use this **manual procedure**, not an automatic bulk migration:

1. Back up the database/queue state. Arrange a controlled maintenance window with all schedulers and workers quiesced; resolve in-flight delivery outcomes before making decisions.
2. Read the email's status, attempt count, stored ID, sent time/message ID, associated sender ownership, and delivery/error history. Separately inspect both the stored legacy job and the canonical candidate with read-only BullMQ `getJob()`/`getState()` calls. Preserve existing jobs.
3. If either identity exists in Redis, or there is any delivery attempt/uncertainty, **do not** change/re-enqueue it through this procedure. Resolve it manually using delivery evidence. Completed, failed, and processing records are excluded.
4. Only when there is no queue job under either identity and the record is proven never attempted, update **that one row's** `bullmqJobId` to `stableJobId(email.id)` in a transaction, using an optimistic condition on its old ID, `status='scheduled'`, `attemptCount=0`, and null sent/message fields. Do not change status, recipient, payload, or timestamps. If the condition matches no row, stop and review again.
5. Read back and record the mapping. Perform any enqueue later in a controlled verification/recovery task, after the worker recovery risks have been addressed. Do not delete or rename existing queue jobs.

This procedure is deliberately not executed by initial application setup. No schema migration is necessary; safe record-by-record review takes precedence over bulk SQL.

## 8. Safe automated validation

```powershell
npm run typecheck
npm run typecheck:frontend
$env:RUN_INTEGRATION_TESTS='false'
npm test
npm run build:frontend
npm run check:config
docker compose config --quiet
```

Unit tests stub database/queue access and never start a worker or send SMTP/Slack messages. Sender HTTP tests use a loopback ephemeral server and a stubbed database; frontend tests render markup without a browser. BullMQ ID tests exercise the installed library's actual validator without Redis.

The existing three service-backed integration cases are skipped by default. Do not enable them against application data. Isolated PostgreSQL/Redis and a reviewed test-only configuration are required before a future integration run. OAuth, SMTP, Slack, browser interaction, restart recovery, and actual queue execution remain separate live verification tasks.

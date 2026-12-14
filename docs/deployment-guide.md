# Local deployment guide and preparation record

> Preparation record dated 13–14 December 2026: provider credentials were unconfigured and workers stopped at that checkpoint. Subsequent [Google OAuth](google-oauth.md) and [Ethereal SMTP](ethereal-smtp.md) reports supersede those specific historical limitations. Commands use current descriptive file names/selectors; original legacy selector aliases still work.

Validation dates: 13–14 December 2026 (Asia/Calcutta). Provider configuration and real delivery remain deferred. This report describes the original application environment, separate from test infrastructure.

## A. Executive summary

Approved migrations 0003–0006 are deployed to the original database after a readable backup. The original Redis container was recreated with explicit approval, retaining its exact named volume and enabling `appendfsync=always`. The versioned application search index is initialized. Missing local application secrets were generated without displaying values. API and production frontend startup and unauthenticated login feedback were verified. No external provider accounts were configured.

## B. Infrastructure

| Container | Version | Host binding | Volume | Status |
|---|---|---|---|---|
| outreachos-postgres-1 | PostgreSQL 16.15 | 127.0.0.1:5432 | outreachos_outreachos-postgres → /var/lib/postgresql/data | healthy |
| outreachos-redis-1 | Redis 7.4.11 | 127.0.0.1:6379 | outreachos_outreachos-redis → /data | healthy |
| outreachos-elasticsearch-1 | Elasticsearch 8.19.26 | 127.0.0.1:9200 | outreachos_outreachos-elasticsearch → /usr/share/elasticsearch/data | healthy |
| outreachos-integration-postgres-1 | PostgreSQL 16 | 127.0.0.1:5433 | isolated integration volume | healthy |
| outreachos-integration-redis-1 | Redis 7 | 127.0.0.1:6380 | isolated integration volume | healthy |

Original PostgreSQL accepted SELECT 1; all eight original application tables had zero records before migration. Redis initially had zero keys and AOF everysec. Elasticsearch initially had no indexes. Docker Engine 29.8.2 and Compose 5.6.0 were operational. Existing images, networks, mounts and test isolation were inspected. No initial listener conflicted with API 4000 or frontend 5173.

Final check after all tests and restored startup: all five containers healthy; all 11 current original application tables still zero records; application search zero documents/green. Redis has exactly one key, `bull:outreachos-emails:meta`, created by API queue initialization. No application email jobs exist. Final approximate container memory: original PostgreSQL 36 MiB, Redis 7 MiB, Elasticsearch 1.11 GiB; isolated PostgreSQL 26 MiB and Redis 6 MiB.

Observed Docker memory snapshot: original PostgreSQL ~29 MiB, Redis ~6 MiB, Elasticsearch ~1.11 GiB; isolated PostgreSQL ~27 MiB, Redis ~9 MiB. Usage varies. Elasticsearch has a 512 MiB fixed heap and 1536 MiB container limit, with ML disabled. The 8 GiB Windows host dropped to ~172 MiB free memory during the four-process test, making timing sensitive; avoid simultaneous builds, API and heavy suites. This is local development sizing, not production capacity planning.

## C. Database backup and migration

Backup: `artifacts/local-deployment/backups/outreachos-2026-12-13T17-57-27-335Z-e841367b.dump` (22,250 bytes).

SHA256: `bc18f04d848ce8c2ad2465281292f97a030a9e5838b6094e1e25687e47a39c09`.

`pg_restore --list` and full archive decoding to `/dev/null` succeeded. An actual database restore was not performed. The ignored manifest records target, counts, migration SQL hashes and checksum. Preserve this archive securely; do not restore over the application database without a separately reviewed recovery plan.

Reviewed SQL: 0003 adds durable delivery/outbox state and replaces the global idempotency index with an owner-scoped index; 0004 adds encrypted SMTP accounts/limits; 0005 adds Slack/search outboxes, leases and search-version trigger; 0006 adds notification observation. No row/table deletion was found. The index replacement is the only reviewed DROP. No additional frontend and authentication migration exists.

After user approval, `node scripts/application-prisma.mjs deploy --approved` ran Prisma migrate deploy against **localhost:5432/outreachos**, not test port 5433. All six migrations are applied; Prisma status is current and database-to-datamodel diff is empty. Prisma client 6.19.3 was generated. The script's deployment path intentionally requires an empty original application, matching this initial preparation; it is not a general future migration tool for populated databases.

## D. Redis durability

Effective configuration: `appendonly=yes`, `appendfsync=always`, PING=PONG. Approved recreation reused `outreachos_outreachos-redis`; no flush or volume removal occurred. Always-fsync trades disk latency and throughput for stronger acknowledgement durability than every-second fsync. Filesystem, Docker VM and hardware durability still matter; AOF is not a backup. API/BullMQ startup can create queue metadata keys even with no emails; a later nonzero key count does not alone imply application jobs.

## E. Elasticsearch

`ELASTICSEARCH_INDEX=outreachos-emails-v2`, strict mapping with 13 verified fields: keyword IDs/status, searchable recipient/subject/body/sender name/email, and scheduled/retry/effective/sent dates. Single-node replicas=0 gives green health; no redundancy is provided. Initialization preserves existing indexes. Original index contained zero documents at initialization. The installed 8.19.2 JavaScript client successfully connected to server 8.19.26. Tests use randomized integration-prefixed indexes, never the application index.

## F. Environment

Ignored root `.env` uses original PostgreSQL 5432, Redis 6379 and Elasticsearch 9200; frontend origin and public VITE_API_URL target localhost 5173/4000. Missing/placeholder SESSION_SECRET, SMTP_ENCRYPTION_KEY and TOKEN_ENCRYPTION_KEY were replaced with independent cryptographic random values. Valid existing secrets and unrelated configuration were preserved; no secret values are printed. Keep encryption keys with secure database backups: changing them prevents decrypting saved SMTP credentials/Slack tokens.

Worker settings: concurrency 5, sender hourly cap 100, global cap 1000, minimum spacing 2000 ms, namespace `outreachos:limits:v3`. Bull Board allowlist remains empty (access denied until explicitly configured). Local HTTP uses COOKIE_SECURE=false and NODE_ENV=development. A public deployment requires separately reviewed HTTPS, secure cookies, origins, secrets and infrastructure authentication.

Google, Slack and Ethereal credentials are empty. Config validation reports them clearly. `.env`, pre-change environment copy, database backup, screenshots and deployment evidence are Git-ignored. Edit `.env` directly in a local editor for later credentials; never place them in chat, source code, VITE variables or tracked examples. Restart API after environment changes; rebuild frontend only if public VITE configuration changes.

## G. Dependency audit

See [complete per-package and per-advisory assessment](dependency-security-audit.md). Audit reduced from 16 affected package entries (4 moderate/10 high/2 critical) to 4 high entries, representing two underlying Prisma configuration advisories. Both full and omit-dev audits report these four; Prisma is included via the runtime client's optional peer. No clean-audit claim is made. Safe compatible updates plus explicitly approved Nodemailer 10.6.7 and Vitest 4.1.12 were applied. No forced fixes or Prisma overrides were made.

## H. Startup and future commands

Original API: <http://localhost:4000/api/health>; frontend/login: <http://localhost:5173/login>. The unauthenticated Google button returns clear “not configured yet” feedback. A local Chromium smoke check blocks every external request; no authentication bypass or account/session fixture was created in the original database.

Run from the repository root in separate terminals:

```powershell
docker compose up -d --wait postgres redis elasticsearch
npm ci
npm run check:config
npm run check:infra
node scripts/application-prisma.mjs status
# Terminal 1: API only, not dev:worker
node --import tsx apps/backend/src/server.ts
# Terminal 2: build for the original .env and serve static production assets
npm run build:frontend
node node_modules/vite/bin/vite.js preview --config apps/frontend/vite.config.ts --host 127.0.0.1 --port 5173 --strictPort
```

Stop API/frontend using Ctrl+C in their respective terminals. For agent-started sessions, identify the exact application command/PID before stopping it; do not terminate every Node process. Stop infrastructure with `docker compose stop` (retains containers/volumes); restart with `docker compose start --wait`. Do not run `down -v`, database resets, Redis flushes or destructive index cleanup. The API currently listens on the host's default interfaces; do not expose port 4000 through a firewall/router. Frontend and Docker service bindings are explicitly loopback.

The API starts queue reconciliation, indexing and Slack outbox polling. With empty original records and no provider credentials, there is nothing to deliver or notify. **The original email delivery worker was not started and must remain stopped.**

## I. Google OAuth (instructions only)

1. In Google Cloud create/select a project, configure Google Auth Platform consent, and create an OAuth client of type **Web application**. Use External/Testing for personal accounts and add intended Google accounts as test users; Internal is only for eligible Workspace organizations.
2. Authorized JavaScript origin: `http://localhost:5173`. Exact authorized redirect URI: `http://localhost:4000/api/auth/google/callback`. This application uses a server OAuth code flow; it does not embed Google's JavaScript sign-in SDK.
3. Enter GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET directly in ignored `.env`; GOOGLE_REDIRECT_URI must equal the callback above. Restart API.
4. Later, use Login with Google, which starts `/api/auth/google` and requests `openid email profile`. The backend verifies returned identity and verified email before creating a session. Do not bypass this flow.

Google permits localhost HTTP redirect URIs for development; exact callback matching still applies. See [Google web-server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server) and [OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect). Live consent/token exchange remains unverified.

## J. Ethereal SMTP (instructions only)

1. Later create **at least two separate accounts** using [Ethereal account creation](https://ethereal.email/create), retaining each account's independent username/password privately. No account has been created in local deployment preparation.
2. Supported host `smtp.ethereal.email`, port **587**, secure **false**, mandatory STARTTLS (`requireTLS=true` in mailer). No implicit TLS/465 account configuration is supported by the application sender schema. [Ethereal help](https://ethereal.email/help) documents the transport.
3. After Google login, open Workspace settings → Add sender, choose **Use an independent Ethereal SMTP account**, and enter the first account's username/password. Repeat for a second sender/account. Saved credentials are encrypted with SMTP_ENCRYPTION_KEY and never displayed again. Sender SMTP host/port/TLS are fixed by server validation.
4. Optional legacy single-account fallback environment names are ETHEREAL_HOST, ETHEREAL_PORT, ETHEREAL_SECURE, ETHEREAL_USER, ETHEREAL_PASSWORD. Keep these blank for credentials until authorized; two independent account-mode senders use the application form rather than sharing one environment password. Preserve SMTP_ENCRYPTION_KEY.

Do not start the original worker or test delivery until the external integration task explicitly authorizes it. Simulated test transport success is not proof of real delivery.

## K. Slack OAuth (instructions only)

1. Later create a Slack app in the intended workspace. In OAuth & Permissions configure exact redirect `http://localhost:4000/api/auth/slack/callback` and **bot scope `chat:write` only**. No user scopes, app-level tokens or incoming webhook are required by this code.
2. Put SLACK_CLIENT_ID and SLACK_CLIENT_SECRET directly in ignored `.env`; SLACK_REDIRECT_URI must match above. Keep the generated TOKEN_ENCRYPTION_KEY. Restart API.
3. This is a confidential server OAuth flow. Keep PKCE disabled for this local setup: Slack treats localhost as a desktop redirect when PKCE is enabled and disallows bot scopes there. Keep token rotation disabled because refresh-token handling is not implemented. See [Slack PKCE rules](https://docs.slack.dev/authentication/using-pkce/) and [OAuth installation](https://docs.slack.dev/authentication/installing-with-oauth/). If workspace/app policy refuses HTTP localhost, use a separately approved HTTPS development callback and update both sides; no tunnel is configured here.
4. While Google-authenticated, open Workspace settings → Connect Slack and install/authorize in the intended workspace. Workspace administrator approval may be required. Reinstall if permission settings change. One active workspace connection per owner is supported.
5. Enter the channel ID (C/G followed by at least eight uppercase letters/digits) in the connection's channel field and save. Invite the bot to that channel (`/invite @AppName`), including private channels. No channel-list scope is requested; use Slack's channel details to obtain the ID. `chat:write.public` is unnecessary when the bot is invited. See [Slack app settings](https://docs.slack.dev/app-management/quickstart-app-settings/).
6. SLACK_NOTIFICATION_CHANNEL is a legacy compatibility setting, unused by current owner-scoped notifications; leave blank. Do not send a notification during preparation. Live OAuth, encrypted token storage, membership and delivery require later verification.

## L. Validation and commands

Validation results:

| Check | Result |
|---|---|
| Backend/frontend TypeScript | passed, including updated test fixture |
| Unit tests | 132 passed; 74 integration tests intentionally skipped in unit mode |
| Guarded integration | All 74 cases passed across runs: initial full run 72 passed/2 failed; separate delivery reliability rerun 24/24 passed; strengthened affected recovery tests 2/2 passed. The unchanged other 50 cases passed in the full run. No claim that the first full run was green. |
| Production browser | 14/14 passed against isolated production assets and real test APIs; 220 baseline cases verified across suites/reruns |
| Prisma | valid schema, both databases current at six migrations, both schema diffs empty; client generated |
| Backend/frontend builds | passed; frontend entry 324.79 kB / 106.44 kB gzip after router update; CSS 21.68 kB |
| Original smoke | API health, login availability, missing-provider feedback passed with external browser traffic blocked |
| Infrastructure/config | connectivity passed; Compose configuration valid; all original volume mounts retained; provider groups intentionally unconfigured |
| Security | full and omit-dev audits: 4 high Prisma-related entries, nonzero expected audit exit |
| Whitespace/secret artifacts | git diff --check passed; .env and deployment backup/evidence ignored |

The initial recovery failures were timing-sensitive: the 20-second outage wait was shorter than the reconciler's possible 30-second backoff, and an active first worker could deliver the seven-second-future email during slow process startup. Validation now uses a bounded wait covering that backoff, an explicitly paused first worker, and an IPC-observation wait while retaining the one-job/one-send assertions. No delivery implementation changed. A repeated client generation while the API/tests held the Windows engine DLL failed with EPERM; after stopping those processes generation succeeded.

Relevant commands:

```powershell
npm run typecheck
npm run typecheck:frontend
npm test
npm run test:integration
npm run test:browser
npm run build
npm run build:frontend
npx prisma validate
node scripts/application-prisma.mjs status
node scripts/application-prisma.mjs diff
npm run check:config
npm run check:infra
node scripts/check-local-login.mjs
npm audit --json
npm audit --omit=dev --json
git diff --check
```

Integration/browser runs are sequential and use the guarded test database/Redis and randomized resources. They clean up only their own fixtures and may restart isolated containers. Browser tests rebuild assets with a test API URL, so **rebuild frontend with the original environment afterward** before using the original preview.

Deployment commands also executed: Docker inventory/health/mount/stats queries; read-only SQL counts; `node scripts/backup-application.mjs`; `node scripts/application-prisma.mjs deploy --approved`; Prisma client generation; `docker compose up -d --no-deps --wait redis`; `node scripts/prepare-local-env.mjs`; `node --import tsx scripts/initialize-local-search.mjs`; compatible npm updates; approved npm install nodemailer@10.6.7, removal of @types/nodemailer, and npm install --save-dev vitest@4.1.12. No provider credentials were supplied to commands or printed.

Dependency commands and equivalent descriptive recovery commands (the original recovery invocations used the retained legacy selectors):

```powershell
npm update react-router-dom vite body-parser qs follow-redirects undici postcss-selector-parser
npm install nodemailer@10.6.7
npm uninstall --save-dev @types/nodemailer
npm install --save-dev vitest@4.1.12
node --import tsx scripts/run-integration.mjs delivery
node --import tsx scripts/run-integration.mjs delivery -t 'recovers a real Redis outage|keeps future jobs'
```

## M. Modified files

Tracked: `.gitignore`, `.env.example`, `README.md`, `package.json`, `package-lock.json`; new `scripts/application-target.mjs`, `application-prisma.mjs`, `backup-application.mjs`, `prepare-local-env.mjs`, `initialize-local-search.mjs`, `check-local-login.mjs`; this report and `docs/dependency-security-audit.md`. Validation-only changes: `scripts/run-integration.mjs` forwards focused test filters, `apps/backend/tests/fixtures/process.ts` supports an explicitly paused worker, and `apps/backend/tests/delivery.integration.test.ts` uses that fixture, waits for IPC evidence, and allows recovery beyond the existing 30-second retry backoff cap. Ignored: `.env` and `artifacts/local-deployment/` evidence. Compose already contained the intended always-fsync command; no Compose file edit was needed in this verification. No application UI redesign or delivery implementation change occurred.

## N. Remaining blockers

Actual Google login, two independent Ethereal accounts and Slack workspace/channel delivery await explicit external-integration authorization and credentials entered locally. Four high Prisma-related audit entries remain outside approved upgrade scope. Bull Board administration requires an explicit allowlist. Backup readability is verified, but recovery by actual restore remains untested. This local HTTP environment is not a public production deployment.

## O. Completion boundaries

The deployment preparation established local operation with the documented limitations. Existing application records, volumes and indexes were preserved. No original delivery worker, external email or Slack notification was run; no external account was configured; no commits, pushes or Git history changes occurred. Stop here before external integration configuration.

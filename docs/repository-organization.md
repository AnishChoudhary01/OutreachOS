# Repository organization and naming

Validation date: 14 December 2026 (Asia/Calcutta).

The repository now uses feature names for documentation, test suites, fixture modes and diagnostic artifacts. This is a naming/reference cleanup; database migrations, persistent identifiers, API routes, environment variable names and provider configuration are unchanged. Slack integration was not started.

## Renamed paths

| Original path | Descriptive path |
|---|---|
| `docs/phase1a-setup.md` | `docs/application-setup-history.md` |
| `docs/phase2-reliability.md` | `docs/scheduling-and-delivery-reliability.md` |
| `docs/phase3-policy.md` | `docs/rate-limiting-and-concurrency.md` |
| `docs/phase4-integrations.md` | `docs/slack-and-elasticsearch.md` |
| `docs/phase5-frontend.md` | `docs/frontend-implementation.md` |
| `docs/phase6a-deployment.md` | `docs/deployment-guide.md` |
| `docs/phase6a-security-audit.md` | `docs/dependency-security-audit.md` |
| `docs/phase6b-google-oauth.md` | `docs/google-oauth.md` |
| `docs/phase6c-ethereal-smtp.md` | `docs/ethereal-smtp.md` |
| `apps/backend/tests/phase4.test.ts` | `apps/backend/tests/slack-search-policy.test.ts` |
| `apps/frontend/tests/phase5.test.tsx` | `apps/frontend/tests/mailbox-behavior.test.tsx` |
| `apps/backend/tests/integration.test.ts` | `apps/backend/tests/delivery.integration.test.ts` |
| `apps/backend/tests/rate.integration.test.ts` | `apps/backend/tests/rate-limiting.integration.test.ts` |
| `apps/backend/tests/integrations.integration.test.ts` | `apps/backend/tests/slack-search.integration.test.ts` |
| `apps/backend/tests/auth.integration.test.ts` | `apps/backend/tests/authentication.integration.test.ts` |
| `artifacts/phase5` | `artifacts/browser-verification` |
| `artifacts/local-deployment/phase2-rerun.log` | `artifacts/local-deployment/delivery-recovery-rerun.log` |
| `artifacts/local-deployment/phase6b-api.mjs` | `artifacts/local-deployment/observe-google-oauth-api.mjs` |
| `artifacts/local-deployment/phase6b-api.log` | `artifacts/local-deployment/google-oauth-api.log` |
| `artifacts/local-deployment/phase6b-monitor.mjs` | `artifacts/local-deployment/monitor-google-oauth-sessions.mjs` |
| `artifacts/local-deployment/phase6b-database.jsonl` | `artifacts/local-deployment/google-oauth-session-history.jsonl` |
| `artifacts/local-deployment/phase6b-env-fingerprints.json` | `artifacts/local-deployment/google-oauth-environment-fingerprints.json` |
| `artifacts/local-deployment/phase6b-final.json` | `artifacts/local-deployment/google-oauth-verification.json` |
| `artifacts/local-deployment/phase6c-preflight.mjs` | `artifacts/local-deployment/verify-independent-smtp-accounts.mjs` |
| `artifacts/local-deployment/phase6c-diagnose.mjs` | `artifacts/local-deployment/smtp-delivery-diagnostics.mjs` |
| `artifacts/local-deployment/phase6c-verify-existing.mjs` | `artifacts/local-deployment/verify-pending-smtp-accounts.mjs` |
| `artifacts/local-deployment/phase6c-verify-delivery.mjs` | `artifacts/local-deployment/verify-smtp-delivery.mjs` |
| `artifacts/local-deployment/phase6c-watch.mjs` | `artifacts/local-deployment/monitor-email-delivery.mjs` |
| `artifacts/local-deployment/phase6c-before.json` | `artifacts/local-deployment/smtp-infrastructure-baseline.json` |
| `artifacts/local-deployment/phase6c-configuration-blocker.json` | `artifacts/local-deployment/smtp-configuration-blocker.json` |
| `artifacts/local-deployment/phase6c-delivery-evidence.json` | `artifacts/local-deployment/smtp-delivery-verification.json` |
| `artifacts/local-deployment/phase6c-diagnosis-before.json` | `artifacts/local-deployment/smtp-delivery-diagnostics-before.json` |
| `artifacts/local-deployment/phase6c-env-fingerprints.json` | `artifacts/local-deployment/smtp-environment-fingerprints.json` |
| `artifacts/local-deployment/phase6c-existing-preflight.json` | `artifacts/local-deployment/pending-smtp-account-verification.json` |
| `artifacts/local-deployment/phase6c-final-safety.json` | `artifacts/local-deployment/smtp-configuration-preservation.json` |
| `artifacts/local-deployment/phase6c-report-before-resolution.md` | `artifacts/local-deployment/smtp-delivery-report-before-resolution.md` |
| `artifacts/local-deployment/phase6c-resume-baseline.json` | `artifacts/local-deployment/smtp-configuration-baseline.json` |
| `artifacts/local-deployment/phase6c-transitions.jsonl` | `artifacts/local-deployment/email-delivery-transitions.jsonl` |
| `artifacts/local-deployment/phase6c-worker.log` | `artifacts/local-deployment/email-delivery-worker.log` |

## References and historical records

README links, documentation headings/cross-references, test fixture commands, static script paths, browser screenshot output paths and private diagnostic references were updated. The existing package scripts remain valid. Integration selectors are `delivery`, `rate-limiting`, `integrations` and `authentication`; `all` remains the default. Original phase-number selectors remain compatibility aliases.

Test names and synthetic fixture labels describe delivery reliability, rate limiting, Slack/search policy and authentication. Fixture worker modes are `rate-limited-worker`, `rate-limited-crash` and `rate-limited-load`; test publishers and child consumers were changed together. Evidence console labels now describe delivery bulk reconciliation, rate-limit load and search indexing.

Historical document measurements, test counts, dates and limitations were retained. Older implementation checkpoints are labeled explicitly; later Google/SMTP verification is linked separately. Old raw logs, JSON snapshots, environment snapshots, archives and screenshots were not rewritten. Renamed evidence paths refer to the same bytes. Old generated backend/frontend bundles and browser-run output were moved intact under ignored `artifacts/build-history/` before rebuilding, avoiding stale compiled test filenames and preserving the prior output. Newly generated browser screenshots go under `artifacts/browser-verification/current/`, preserving the earlier screenshots linked from the historical frontend report.

The README was normalized to UTF-8 while retaining its content; a preexisting mixed-encoding character was decoded explicitly rather than leaving replacement characters or corrupting the architecture tree.

## Compatibility exceptions

- `prisma/migrations/0002_phase2` is an already-applied migration name and must not change. All migration SQL, schema and migration directories remain intact.
- `outreachos-integration-phase3-…` is the existing random test-queue prefix. It remains unchanged under the instruction to preserve queue names; it is not a suite label.
- `controlled-phase2-test` is the existing controlled-transport namespace and is retained under the key/namespace compatibility restriction.
- CLI aliases `phase2`, `phase3`, `phase4`, `phase5` map to the descriptive selectors for existing automation. New instructions use feature names.
- This rename table and the ignored rename/preservation manifests retain old names as an audit trail. Archived raw logs and historical evidence retain their original test labels and text.

Legacy synthetic fixture domains were renamed only for newly created test fixtures; existing database records were not renamed. No production queue/job IDs, database record identifiers, Redis keys, Elasticsearch index names, public API endpoints, environment names, migration content or credentials were renamed. The source/configuration scan has no other numbered-phase terminology outside these documented exceptions.

## Sensitive artifacts

All of `artifacts/` is ignored, including private diagnostic helpers, credential fingerprints, historical environment copies, database backups, monitoring logs and browser traces/screenshots. Root `.env` and `.env.integration` remain ignored; their bytes were preserved. Raw private evidence was checked by checksum after the moves. These checks report status/counts only, never secret values. Diagnostic scripts remain private operational artifacts rather than being promoted into tracked application code.

Local Markdown-link verification covers the current workspace. Historical screenshot/diagnostic links point to intentionally ignored local evidence and are not expected in a clean checkout; new screenshots can be regenerated with the browser suite. Third-party node_modules, Git metadata and archived generated output are excluded from source renaming.

The one-time cleanup script and full rename/preservation manifests are ignored local artifacts. The public [reference checker](../scripts/check-repository-links.mjs) validates local Markdown links, relative source imports and literal script/fixture references. TypeScript additionally validates imported modules and types.

## Validation

All requested checks passed:

| Check | Result |
|---|---|
| Backend TypeScript | passed |
| Frontend TypeScript | passed |
| Unit suite | 132 passed; 74 guarded service cases intentionally skipped in unit mode |
| Full guarded integration suite | 74 passed, zero failures/skips; 297.64 seconds |
| Legacy CLI alias | phase5 selected authentication: 6 passed |
| Production Chromium browser suite | 14 passed, zero failures/skips; 1.1 minutes |
| Backend build | passed; generated test filenames are descriptive |
| Normal frontend production build | passed; restored localhost API configuration after the browser build |
| Prisma schema | valid |
| Application and isolated migration status | all six current; no deployment performed |
| Application and isolated schema diffs | empty |
| Relative-reference checker | 48 Markdown links, 302 relative imports, 18 script/fixture paths passed |
| Private diagnostic syntax | 7 scripts passed node --check |
| Protected bytes | 55 original configuration, schema, migration and raw-artifact files unchanged |
| Original database integrity | read-only digests matched across 12 tables during validation |
| Secret scan | 123 tracked/candidate files checked; zero matches for current secret values |
| Git whitespace | git diff --check passed |
| Remaining numbered-phase scan | only the documented compatibility identifiers and historical/audit records |

The 220 baseline test cases remain intact; the extra six alias executions repeat existing coverage. The generated frontend entry is 325.27 kB (106.56 kB gzip) and CSS is 22.31 kB. Historical bundle measurements in older reports are retained rather than replaced. Guarded integration and browser checks run sequentially against the dedicated test database/Redis and random queue/index resources; external SMTP/Slack responses in those suites are controlled tests, not new live-provider verification. No original application worker was started for this task. Docker Desktop and the existing test infrastructure were started for validation; application API/frontend/worker processes were already stopped on inspection and were not started. No provider configuration was performed.

## Changes and limits

Changed files comprise the renamed documents/tests, README, `.gitignore`, descriptive references in the integration/browser launchers and frontend browser specification, test labels/fixture modes, backend diagnostic/comment locations and the new link checker. Existing PascalCase React component names and camelCase service modules were retained; no unrelated style-wide renaming was attempted. Package/dependency definitions, applied migrations, schemas, provider credentials and application business logic are not changed. Local private artifacts were renamed in place and remain excluded from Git.

The dated Google OAuth and Ethereal reports retain their earlier live verification and limitations. This cleanup does not perform Slack OAuth or send live emails/notifications. No commits, pushes or Git history changes are created.

Additional modified files beyond the rename table:

- .gitignore and README.md.
- docs/infrastructure.md and this report.
- apps/backend/src/config/check.ts, services/rateLimiter.ts, services/slack.ts and workers/emailWorker.ts (labels/comments only).
- apps/backend/tests/fixtures/process.ts and the renamed feature test files.
- apps/frontend/browser/workspace.spec.ts (current-run screenshot directory).
- scripts/run-integration.mjs, scripts/run-browser.mjs and new scripts/check-repository-links.mjs.

Validation commands: npm run typecheck; npm run typecheck:frontend; npm test; npm run test:integration; node --import tsx scripts/run-integration.mjs phase5; npm run test:browser; npm run build; npm run build:frontend; npx prisma validate; node scripts/application-prisma.mjs status/diff; node scripts/integration-prisma.mjs status/diff; node scripts/check-repository-links.mjs; git diff --check. Private checksum/row-digest and secret scans emitted only status/counts.

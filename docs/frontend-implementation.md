# Frontend implementation and authentication

> Historical frontend verification record. Original counts, measurements and limitations are retained. Later security remediation, real Google login and SMTP verification are documented in [the audit](dependency-security-audit.md), [Google OAuth](google-oauth.md) and [Ethereal SMTP](ethereal-smtp.md). The current login also includes disabled visual-only email/password fields; Google remains the only functioning sign-in method.

## Reference and scope

The official [Figma assignment](https://www.figma.com/design/kOTwGlESjijCYnMgtHfvfU/Outbox-Labs-Assignment?node-id=59-4050) was opened in the available browser. Its assignment title loaded, but navigation/canvas inspection timed out. Direct Figma frame, font and component-token verification is therefore blocked. The seven screenshots supplied in this conversation are the inspected visual reference; no inaccessible Figma observations or pixel-perfect claim is made.

The reference screenshots show a white workspace, compact left navigation/profile, green compose controls, pale search field, slim message rows and a spacious white compose surface. Those patterns replace the previous dark gradient dashboard. The existing React, TypeScript, Tailwind, API routes, sender management and Slack configuration are retained and refined.

Intentional functional differences from the screenshots:

- Login remains real Google OAuth. Password-login fields are omitted because the backend has no password-authentication capability.
- Message bodies remain plain text. Unsupported rich-text tools, image attachments, stars, archive and deletion actions are omitted rather than presented as working controls.
- OutreachOS branding is retained; no unavailable logo/font asset is invented.
- Actual scheduling/rate metadata, sender configuration, status labels, pagination and workspace settings remain available. Failed and uncertain outcomes are explicit, not presented as successful sends.
- Compose is a native full-viewport dialog with a visible submit action and chosen-time summary. A native local date/time field, tomorrow presets, recipient validation and sender settings support the actual scheduling contract.

## Authentication and access

Google authorization/code exchange remain real provider operations. State is random, hashed, browser-cookie bound, expires after ten minutes and is consumed through one atomic conditional deletion. Replay/expired/mismatched state fails. Provider requests have five-second timeouts; userinfo requires a verified email and nonempty Google subject. Conflicting ownership is rejected. Returning subjects preserve the application owner ID and update verified profile information through a conditional ownership check. No production test-login/bypass endpoint exists.

Sessions remain opaque, hashed in PostgreSQL, expiring and HttpOnly. Existing secure-cookie/HTTPS production validation is preserved. Cross-origin mutations are rejected, including browser cross-site mutations with no Origin header. Logout is idempotent. `/api/auth/me` returns only public profile fields plus a server-computed administrator flag. Initial connectivity failures have a retry screen; subsequent unauthorized requests clear the client session. Provider cancellation, expired/replayed state and unavailable configuration have useful UI feedback.

Bull Board remains bound to the actual configured BullMQ queue and guarded by server-side administrator checks. Ordinary users see no queue-monitor navigation and receive HTTP 403 at its endpoint. Administrators are selected by the existing `BULL_BOARD_ADMIN_EMAILS` allowlist; the frontend flag controls discoverability, never authorization. After a later approved deployment, administrators can open `<API origin>/admin/queues`. Queue controls can mutate job state, so access belongs only to reviewed administrators.

## Dashboard and refresh

Scheduled includes scheduled/processing/retry_wait; Sent includes sent/failed/uncertain. The same groups are passed to Elasticsearch search. Rows show stable email IDs, recipient, subject/body preview, sender, effective execution time and distinct textual status. Original scheduling time and delivery details remain available in an owner-authenticated detail dialog. Bodies render as text, not untrusted HTML.

Dates use the browser's local timezone, which is displayed. Datetime-local values convert to UTC when submitted. Deferred execution times remain separate from original requested times. Uncertain delivery is labelled as requiring review.

Refresh uses a self-scheduling five-second delay after each settled batch, with no overlapping poll batches. Background polling pauses while the page is hidden. Search is debounced, uses the actual Elasticsearch endpoint and stays inside the selected status group. Effect cleanup aborts requests/timers and stale responses cannot update the current list. Manual refresh, clear search, pagination, empty/loading/error states and eventual-consistency guidance are provided. There is no database-search fallback. Table pages contain at most twenty records; body previews are bounded.

## Compose and accounts

Recipient parsing supports UTF-8 comma CSV, BOM, quoted commas, escaped quotes, embedded newlines in quoted fields, common email header names and whitespace. Text lists accept comma, semicolon and whitespace separators. Valid addresses normalize/deduplicate; invalid addresses, missing email cells and unclosed quotes are reported. Unsupported files and files above 2 MB are rejected. Invalid records prevent submission until corrected. Campaigns are limited to 10,000 unique recipients, with backend-compatible scheduling/rate bounds.

The first submission freezes a complete payload and UUID idempotency key. A missing response retains both for retry; changing form values cannot accidentally change a retry. The parent workspace retains this request across closing/reopening compose. Accepted requests close compose, show the actual queue-handoff message and refresh Scheduled. HTTP 409 requires explicit review before starting a new request. HTTP 400/404 permits correcting rejected input. No retry causes a new key automatically.

The retained draft is in current-workspace memory. Reloading the page or ending the session discards it; after an ambiguous response and reload, inspect Scheduled before creating another campaign. No recipient lists, message bodies or SMTP passwords are persisted to browser storage.

Sender creation, selection, independent Ethereal credentials and per-sender limits use existing owner-scoped APIs. Credential inputs are never populated from stored values; password fields clear after requests. Environment compatibility and independently configured accounts are distinguished. Actual credential validity remains a later live-provider check. Slack configuration uses owner-scoped workspace/channel/status APIs, including disconnect, reconnect, revoked-credential feedback and automatic opening of settings after an OAuth callback. Slack alerts describe sender hourly exhaustion.

## Accessibility and visuals

Native modal dialogs provide focus containment, restore focus on close and support Escape; scheduling cannot be dismissed during an in-flight submission. Inputs have associated labels and icon-only actions have accessible names. Status meaning is textual as well as colored. Visible focus indicators, darker readable text/control colors, reduced-motion support and responsive layouts are included. Desktop/laptop use is prioritized; narrow viewports retain horizontal table scrolling within the list, without page overflow. This is not a claim of a full independent WCAG audit.

Screenshots are generated in ignored `artifacts/browser-verification/` by the browser suite. Coverage includes login/errors, Scheduled, Sent, compose, sender configuration, Slack settings, search/loading/empty/error states, details, empty folders, queue monitoring and a narrow viewport. Representative viewports are 1440×900, 1280×800 and 390×844. Screenshots are inspected as rendered artifacts, not inferred from a successful build.

## Production bundle

The prior production output was approximately 573.75 kB minified / 172.00 kB gzip in one entry chunk. Inspection of module contributions found React's development runtime in that output: the root development environment was influencing the frontend release build. `scripts/build-frontend.mjs` sets production mode before loading Vite, without changing the backend environment file. `scripts/analyze-frontend.mjs` does the same and reports actual chunk/module contributions. Dashboard, compose, sender settings and Slack settings use lazy boundaries; no runtime feature is removed to hide a warning. The final validation snapshot records the exact new sizes.

## Reproducible verification

```powershell
npm ci
# On a fresh machine, install the browser used by the dev-only test runner:
npx playwright install chromium
npm run typecheck
npm run typecheck:frontend
npm test
npm run test:integration
npm run test:browser
npm run analyze:frontend
node node_modules/prisma/build/index.js validate
node scripts/integration-prisma.mjs status
npm run check:infra
git diff --check
```

Use the established Docker integration services and `.env.integration`. Do not run the two mutating suites concurrently: regression tests intentionally restart isolated PostgreSQL/Redis. The full guarded integration launcher now includes the authentication suite; `-- authentication` selects it alone.

The browser launcher refuses application database/Redis targets, generates a random test queue/search index, creates disposable owners and hashed sessions, and builds/serves the actual production frontend on 5174 with the real test API on 4100. Tests use real API routing, sessions, PostgreSQL 5433, Redis 6380 and guarded Elasticsearch indexes on 9200. OAuth provider replies are controlled functions; SMTP account values are fake fixtures. Browser fault cases deliberately inject selected transport/status failures. The actual email worker and Slack delivery consumer are not started. Queue-state verification uses a controlled non-SMTP processor on the owned test queue to exhibit waiting, active, delayed, completed and failed states.

The launcher shuts down owned processes and cleans up its own rows, queue and exact guarded index. It never deletes application indexes, flushes Redis or removes Docker volumes. Browser screenshot/trace artifacts are ignored by Git. Run the normal `npm run build:frontend` afterward to produce the standard application API URL rather than the browser fixture's isolated API URL.

## Remaining verification

Live Google/Slack OAuth, actual SMTP authentication/delivery and Slack acceptance remain live provider verification work. Direct Figma canvas verification remains blocked; screenshot-based comparison is available. Existing deployment prerequisites from rate-limiting and integration work still apply before starting against original data. The frontend/authentication implementation added no migration, configures no external credentials and does not apply any pending migration to the original database. Key rotation, provider delivery ambiguity and search retention limitations documented in earlier implementation checkpoints remain applicable.

The read-only npm audit reports 16 advisories (4 moderate, 10 high, 2 critical) in preexisting packages, including development tooling. None names the three added Playwright packages. The lockfile preserves previous dependency versions; broad upgrades/security remediation were not performed during this frontend verification. Review those advisories before live-provider/production use.

## Recorded validation — 2026-12-13

Status: **COMPLETE WITH DOCUMENTED LIMITATIONS**. Direct Figma-canvas and live-provider verification remain outstanding; the supplied screenshot references were inspected and compared to actual captured application screens.

| Check | Result |
|---|---|
| Full unit suite | 132 passed: 121 backend and 11 frontend |
| Guarded integration suite | 74 passed: delivery reliability 24, distributed rate limiting 18, Slack and search integration 26, authentication 6 |
| Production Chromium browser suite | 14 passed, zero skipped; final run 43.8 seconds |
| Backend and frontend TypeScript | Passed |
| Prisma schema validation | Passed |
| Isolated migration status and schema diff | Six migrations current; no differences |
| Infrastructure connectivity | PostgreSQL SELECT 1, Redis PING/AOF, Elasticsearch green |
| Production build and module analysis | Passed; no chunk-size warning |
| Git whitespace check | Passed |

The ordinary unit command deliberately skips 74 service-backed cases because it lacks guarded integration authorization. All 74 passed separately with the dedicated launcher; no integration or browser test was skipped. The full integration run took 298.57 seconds. Initial frontend assertions/encoding issues were corrected and the final runs have zero failures.

| Bundle measurement | Before | After |
|---|---:|---:|
| Entry JavaScript, minified | 573.75 kB | 324.36 kB |
| Entry JavaScript, gzip | 172.00 kB | 106.25 kB |
| All application JavaScript chunks, minified | 573.75 kB | 354.16 kB |
| Stylesheet | 19.41 kB | 21.68 kB |

Lazy chunks are Dashboard 12.33 kB, Compose 9.35 kB, SenderPicker 5.35 kB and SlackSettings 2.77 kB. Module analysis confirms the production React runtime in the final output. The normal application build was restored after the browser fixture build.

Screenshots were inspected for alignment, clipping, overflow, readable text, focus indicators and modal controls. The links below are ignored historical local evidence, not assets distributed in a clean checkout. Regenerate current screenshots with the browser suite under artifacts/browser-verification/current/. Historical entry points:

- [Login](../artifacts/browser-verification/login-desktop.png)
- [Scheduled desktop](../artifacts/browser-verification/scheduled-desktop.png) and [laptop](../artifacts/browser-verification/scheduled-laptop.png)
- [Sent](../artifacts/browser-verification/sent-desktop.png) and [email details](../artifacts/browser-verification/email-detail.png)
- [Compose desktop](../artifacts/browser-verification/compose-desktop.png) and [laptop](../artifacts/browser-verification/compose-laptop.png)
- [Sender configuration](../artifacts/browser-verification/sender-settings.png) and [Slack settings](../artifacts/browser-verification/slack-settings.png)
- [Search](../artifacts/browser-verification/search-results.png), [loading](../artifacts/browser-verification/search-loading.png), [empty](../artifacts/browser-verification/search-empty.png) and [error](../artifacts/browser-verification/search-error.png)
- [Empty folder](../artifacts/browser-verification/empty-folder.png), [backend error](../artifacts/browser-verification/backend-error.png), [queue monitoring](../artifacts/browser-verification/queue-monitor.png) and [narrow viewport](../artifacts/browser-verification/scheduled-mobile.png)

The repeated backend load regressions account for 1,000 scheduled emails (20 controlled acceptances, 980 durable deferrals, zero duplicates/quota violations) and 1,000 searchable documents (zero missing/duplicate identities/status mismatches). No all-1,000-delivered claim is made.

Original infrastructure was checked read-only after cleanup: PostgreSQL still has only 0001/0002 and zero emails/senders, Redis has zero keys, and the shared search index inventory is empty. All five containers are healthy. No original migrations or workers, original-data/index deletion, volume removal, external email/Slack notification, commit, push or history change occurred. No live provider verification implementation was started.

## Changed files

- Backend: `src/middleware/auth.ts`, `src/routes/auth.ts`, new `src/services/googleAuth.ts`; new `tests/googleAuth.test.ts`, `tests/authentication.integration.test.ts` and `tests/fixtures/browserServer.ts` (paths relative to `apps/backend`).
- Frontend: `src/App.tsx`, `src/context/AuthContext.tsx`, `src/pages/Login.tsx`, `src/pages/Dashboard.tsx`, `src/components/{ComposeModal,EmailTable,Layout,SenderPicker,SlackSettings,ui}.tsx`, new `src/components/{Dialog,Icon}.tsx`, `src/services/api.ts`, `src/types.ts`, `src/utils/recipients.ts`, `src/index.css`, `tailwind.config.js`, updated `tests/recipients.test.ts`, new `tests/mailbox-behavior.test.tsx` and `browser/workspace.spec.ts` (paths relative to `apps/frontend`).
- Root/support: `.gitignore`, `README.md`, `package.json`, `package-lock.json`, `tailwind.config.js`, `vitest.config.ts`, new `playwright.config.ts`, updated `scripts/run-integration.mjs`, new `scripts/{run-browser,build-frontend,analyze-frontend}.mjs`, and this document.

# Live Slack OAuth and hourly-limit notification verification

Verified 14 December 2026 (Asia/Calcutta). **The requested live workflow is complete with the limitations below.** Google login, real Slack OAuth, encrypted connection storage, channel association, one genuine hourly-limit alert, automatic email deferral, deduplication, disconnect suppression and real reconnect were verified. No application implementation change or simulated Slack success was used.

## Configuration and required permissions

| Setting | Verified requirement |
|---|---|
| Application frontend | http://localhost:5173 |
| Backend | http://localhost:4000 |
| Environment variables | SLACK_CLIENT_ID, SLACK_CLIENT_SECRET, SLACK_REDIRECT_URI, TOKEN_ENCRYPTION_KEY |
| Exact callback | http://localhost:4000/api/auth/slack/callback |
| Requested bot scopes | chat:write |
| Requested user scopes | none |
| Workspace | OutreachOs, T0C8Q8BEHT9 |
| Notification channel | #email-alerts, C0CSD4DTTRQ |

The root ignored configuration contains the required credentials and encryption key. No secret, access token, encryption key, ciphertext, authorization code or session cookie was printed. All environment fingerprints matched the initial baseline; .env.integration also remained byte-for-byte unchanged.

### Redirect mismatch and correction

Slack initially rejected the authorization with `redirect_uri did not match any configured URIs`. The user added and saved the exact callback above in the OutreachOS Slack app's OAuth & Permissions → Redirect URLs. Subsequent real authorizations succeeded without changing .env, Google configuration, application source or installing an HTTPS workaround.

[Slack's general OAuth guide](https://docs.slack.dev/authentication/installing-with-oauth/) describes redirect matching and HTTPS requirements. [Its PKCE documentation](https://docs.slack.dev/authentication/using-pkce/) specifically treats localhost as a server redirect when the app has never enabled PKCE. The exact HTTP localhost callback was accepted in this actual confidential-server flow. This is local development evidence, not approval for public HTTP deployment. PKCE/public-client and rotating-refresh-token support were not implemented or enabled by this task.

### Actual installed scopes and least privilege

The application requested only `chat:write`. Slack returned the existing additive grant:

- `chat:write`: required to send the alert as the bot.
- `channels:read`: not needed by the normal manual-channel-ID flow; its existing grant was used to verify the channel name and bot membership.
- `channels:history`: not needed by normal notification delivery; its existing grant was used to read only the recent target-channel interval and verify the real posted message.
- `commands`: unused by this implementation.

No additional scope was requested. The normal runtime can use `chat:write` alone when the bot is invited to the selected channel. The three extra permissions are candidates for later coordinated cleanup. Slack documents that installation grants are additive and reducing an existing token's scopes requires revocation; no token was silently revoked or permissions changed during this verification. A separately coordinated least-privilege reauthorization should preserve bot membership and reverify delivery afterward.

## Service restoration and preserved integrations

Infrastructure connectivity passed: PostgreSQL 16.15, Redis 7.4.11 and Elasticsearch 8.19.26. API/frontend/worker processes were stopped initially and were restored. Before starting the worker, inspection found two previously sent emails, no pending emails, no notification rows, an unpaused queue and zero current sender/global quota usage or pending reservations.

The existing independent sender **Tod Kreiger** passed real Nodemailer transport.verify() against smtp.ethereal.email:587 with mandatory STARTTLS. Verification itself sent no message. The later test used that same account's actual SMTP transport.

The user performed a fresh Google login. Its real callback redirected to the dashboard at 20:21:07 IST, and subsequent authenticated requests passed, confirming Google functionality after restart. Session persistence was also observed on later dashboard refreshes.

Temporary private observers recorded only sanitized HTTP/provider status, scope names, connection revisions and delivery metadata. They never substituted provider responses. At completion those observers and the SQL poller were stopped, and the normal API/worker entry points were restored. Frontend remained running.

## Real OAuth, storage and ownership evidence

Actual Slack code exchanges returned HTTP 200 / ok=true. Successful callbacks used the existing logged-in Google owner, passed state validation and redirected to /dashboard?slack=connected. One-time state counts were consumed on each completed authorization.

- Real auth.test matched the saved workspace and bot user.
- The token decrypted internally using the existing application encryption key.
- Its database envelope is encrypted with the existing AES-256-GCM helper and includes owner/workspace binding.
- Public connection projections contained only public fields, excluding the token and ciphertext.
- The connection owner matched the authenticated Google owner.
- Unauthenticated connection reads and channel updates returned 401.
- Expired/cookie-mismatched/replayed state and cross-owner binding have focused isolated automated evidence below; no second real Google account or forged session was introduced.

User interactions also included extra reauthorizations while setting up the channel. They replaced the encrypted credential envelope/revision on the same owner/workspace record rather than creating extra active workspaces. No claim is made that Slack issued a different raw token on every grant.

## Channel and frontend verification

Using the already-granted metadata permission, conversations.list/info identified C0CSD4DTTRQ as email-alerts and confirmed bot membership. The user saved the ID through Workspace settings → Slack alerts and confirmed its persistence after refresh. Channel identifiers remain connection data, not application source constants.

The user temporarily entered `#email-alerts` where an ID was required. The save returned HTTP 400 and the UI displayed the expected error; the stored association was retained. Restoring the valid ID succeeded. This verifies actual validation/error recovery without corrupting channel configuration.

Connected, Channel required, Disconnected and reconnected states were exercised through the real workflow. The user observed Sent/deferred mailbox states and persistence across refreshes. The frontend's five-second polling implementation remained unchanged. Loading animation timing and intentionally induced frontend network failures were not independently measured during this live task; prior browser-test coverage is separate evidence.

## Genuine hourly-limit test

Read-only inspection found zero current completed sender permits, zero pending reservations and no retained sender ceiling. The original sender configuration was 100/hour with minimum delay 0 ms; deployment spacing is 2000 ms.

The user used the authenticated sender settings to temporarily set the sender cap to **1/hour**, then scheduled two fictional recipients in one campaign with campaign cap 1 and 2000 ms delay. The normal schedule API returned HTTP 202 at 20:48:19 IST and persisted both rows and delayed BullMQ jobs. No counters, timestamps, events or statuses were artificially changed.

| Recipient | Original due IST | Observed result | Effective retry IST |
|---|---|---|---|
| slack-limit-1@example.com | 20:51:00 | Sent at 20:51:05.327; one real SMTP attempt/acceptance | not applicable |
| slack-limit-2@example.com | 20:51:02 | Scheduled/deferred; zero SMTP attempts | 21:51:03.438 |

The sent email is `ab1b870b-ebfa-453a-a2e0-bf8cdbded196`, provider message ID `<86aa7fdd-617b-efe5-78af-3d6af457a1ff@ethereal.email>`. Its real Ethereal preview returned HTTP 200 and matched subject and recipient. The deferred email is `c0cca0c1-3f34-4b62-a206-69f3616481ae`. Both original scheduled times were preserved; the deferred effective time is persisted in PostgreSQL, its delayed BullMQ job and Elasticsearch.

Quota reservation generated a real sender exhaustion episode at **1/1**, and the remaining email was denied capacity through normal rate limiting. Usage is conservative charged reservation usage, so the alert can precede the final SMTP sent commit. The message explicitly describes the retry time as an estimate; an in-flight SMTP operation can move actual capacity release slightly later.

## Actual Slack acceptance and message evidence

| Evidence | Actual result |
|---|---|
| Notification outbox | 9af50d0c-a2fd-4f85-b553-cb14c765ec78 |
| Connection revision captured | 8 |
| Provider endpoint | Slack chat.postMessage |
| Provider result | HTTP 200, ok=true |
| Outbox result | delivered, attempts=1, no error |
| Delivered UTC / IST | 15:21:01.498Z / 20:51:01.498 IST |
| Target | C0CSD4DTTRQ / #email-alerts |
| Stable client_msg_id | same as outbox ID |
| Slack message timestamp | 1797261663.297879 |
| Matching channel-history messages | 1 |

Recent channel history independently matched the stable message identity. Its normalized text matched the stored sender, limit/usage **1/1**, event timestamp, retry estimate and “deferred, not dropped” explanation. Slack normalizes email links/HTML escaping, so raw string equality was not used as a semantic failure. The user pasted the actual visible message into the conversation.

Repeated real reservation/denial observations and concurrent API/worker consumers left one episode row, one provider send and one actual message. After disconnect/reconnect, the same delivered revision-8 row still had one attempt and was not replayed. No duplicate notification was observed during this bounded verification.

This does **not** establish exactly-once Slack delivery under ambiguous provider acceptance or lost commit/response conditions. The existing implementation retries with stable identity but duplicates remain possible in such cases. No ambiguous acceptance was observed here.

## Real disconnect, suppression and reconnect

The user clicked Disconnect through the authenticated UI:

- HTTP 204 at 20:55:04.536 IST.
- Connection became inactive and revision advanced from 8 to 9.
- The user refreshed and observed the disconnected state.

To exercise genuine hourly-limit behavior while disconnected, one additional fictional email was scheduled through the app, rather than injecting an event. This was the minimum additional eligible job needed for the live negative check:

| Recipient | Due IST | Actual result |
|---|---|---|
| slack-disconnected@example.com | 20:57:00 | Automatically deferred to 21:51:06.828 IST, zero SMTP attempts |

Its ID is `b4d2c991-3cdc-4977-9203-a8bce681ce1f`. During the inactive interval, there were **zero new notification rows and zero Slack provider calls**. The user confirmed the email displayed as deferred.

The user then completed real OAuth to the same workspace again. At 20:58:52.621 IST the callback succeeded, the same connection became active at **revision 10**, and #email-alerts was retained. A new auth.test verified its encrypted credential, workspace and bot identity; conversations.info again confirmed channel/membership. Refresh preserved the connected state.

The original delivered revision-8 notification remained terminal and was not resent under revision 10. Cancellation of pending obsolete-revision rows and in-flight disconnect serialization were not artificially staged against the live workspace; the focused guarded tests cover the relevant safety paths separately.

## Restored settings and intentional remaining jobs

The user restored the sender's configured cap to **100/hour** at 20:59:04 IST. The minimum delay and independent SMTP mode remained unchanged. The retained Redis ceiling from the test is still 1, with one completed permit and zero pending reservations.

**Restoring a configured limit does not erase retained conservative quota state or persisted next-attempt times.** The two test records remain legitimately deferred. Current earliest retry checks are approximately 21:51 IST; checks may defer again until all applicable sender/campaign/retained-window limits allow delivery. Capacity is an estimate, not a promise.

The normal worker remains running and will re-evaluate these intentional Ethereal test jobs automatically. Subsequent genuine exhaustion episodes can create new alerts; those are distinct from a duplicate of the already verified episode. No deferred record or job was deleted or manually marked sent.

Final queue state at verification: completed 3 (the two preexisting emails plus the new accepted test), delayed 2, waiting/active/failed 0. Both deferred records remain searchable with their current effective times.

## Automated and operational validation

No application source, dependency, schema or migration change was required. The full source-change regression requirement was therefore not triggered.

Fresh focused guarded integration checks passed **6 cases**, with the other 20 cases intentionally excluded by the name filter:

- Owner-bound state expiry/cookie/replay handling.
- Token encryption, owner binding, redaction and replacement.
- No notification for disconnected owners or non-sender exhaustion.
- Obsolete notification cancellation after disconnect, reconnect and channel change (three cases).

These used isolated PostgreSQL/Redis resources and controlled test fixtures; no successful provider delivery from those tests is presented as live evidence. The obsolete-row cases assert that their provider is not called. Actual OAuth, SMTP and Slack acceptance described above came from real providers.

Commands included the infrastructure checker, real SMTP verification, auth.test, conversations.info/list/history scoped to the intended channel, read-only PostgreSQL/Redis/BullMQ/Elasticsearch inspection and:

```powershell
node --import tsx scripts/run-integration.mjs integrations -t 'consumes owner-bound|encrypts tokens|produces no notification for disconnected|cancels obsolete notifications'
node scripts/check-repository-links.mjs
git diff --check
```

Final infrastructure checks passed; Elasticsearch was green. API and frontend returned HTTP 200, and unauthenticated Slack reads returned 401. The reference checker passed 51 local Markdown links, 302 relative imports and 18 script paths; Git whitespace checks passed. Ignored environment/evidence paths remained excluded. The prior full 132-unit/74-integration/14-browser baseline remains documented in [repository organization](repository-organization.md); it was not misrepresented as a new full run or substituted for real provider verification.

## Modified files and protected information

- New `docs/slack-oauth-and-notifications.md`.
- Updated README Slack setup/deduplication description and verification link, correcting obsolete global-channel/SET-NX wording.
- Ignored scripts, sanitized metadata logs and evidence under `artifacts/slack-verification/`.

Preexisting uncommitted repository-organization changes were preserved; their source/test rename entries in Git status are not new Slack implementation changes.

Temporary observers were stopped after checking active jobs=0; normal API/worker entry points were restored. No observer or database poller is needed for normal operation. Current entry points:

```powershell
node --import tsx apps/backend/src/server.ts
node --import tsx apps/backend/src/worker.ts
node node_modules/vite/bin/vite.js preview --config apps/frontend/vite.config.ts --host 127.0.0.1 --port 5173 --strictPort
```

API, frontend and worker remain running. No extra instance should be launched while those processes are active.

No secrets were exposed; .env and .env.integration were preserved. Existing records and credentials were not reset or deleted. No Redis flush, quota-counter manipulation, index/volume deletion, fake notification success, manual sent-status update, commits, pushes or Git history changes occurred.

## Completion and limitations

**Live Slack OAuth, real sender hourly-limit notification, real SMTP continuity, automatic deferral, deduplication and disconnect/reconnect verification are complete.** The callback registration mismatch was fixed manually in Slack app settings. No application implementation bug was found.

Remaining limits: extra installed scopes were identified but not revoked; token rotation/refresh is unsupported; no public HTTPS deployment was tested; cross-owner behavior beyond the single real owner and obsolete-pending/in-flight failure races rely on the clearly separated guarded tests. A fresh full regression suite was not required for documentation/private-observer-only changes. Two intentional emails remain deferred under real quota state. No exactly-once Slack guarantee is claimed. Stop after this verification; no unrelated feature work was begun.

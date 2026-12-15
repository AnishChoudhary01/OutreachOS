# Persistent email attachments

Compose supports file uploads, raster-image previews, removal before scheduling and scheduled SMTP delivery through the selected sender. Attachments are stored once in PostgreSQL and linked to a schedule, so every recipient and retry uses the same immutable bytes. API and worker restarts do not depend on a temporary directory or a shared filesystem. Database backups now include attachment content.

## Use

Open Compose and choose the paperclip or Attach files. Supported files are PNG, JPEG, GIF, PDF, UTF-8 TXT and CSV. The limits are five files, 5 MB per file and 10 MB combined. Images show a preview; all cards show the filename, size and a download link. Remove a card before scheduling to exclude it. While uploads are running, scheduling and closing Compose are blocked. Existing sender selection, validation and frozen request/retry behavior are preserved.

Attachment IDs are included in the scheduling fingerprint only when files are present. Existing requests without attachments retain their original fingerprints. A replay cannot replace the files under the same idempotency key. Scheduled attachments cannot be deleted through the upload API; removing a file from a new draft never removes bytes from an accepted schedule. Email details provide download links for scheduled/sent attachments.

## Storage, ownership and limits

Migration `0007_email_attachments` adds Attachment and ScheduleAttachment tables without changing existing rows. Each upload belongs to the signed-in user. Metadata APIs return public file information without bytes or hashes; the binary download endpoint checks ownership, uses attachment disposition and sets nosniff, no-store and a restrictive content policy. File type is derived from extension and signatures/UTF-8 validation, rather than trusting the browser MIME type. SVG, HTML, executables, path names, control characters, empty and oversized files are rejected. This is not antivirus scanning or complete document-format validation.

Unused uploads expire after 24 hours and are removed on the owner's next upload, excluding all files linked to schedules. The unused-upload quota is 25 MB / 50 files per owner. Scheduled files are retained; no automatic deletion of scheduled or delivered attachments is performed. Foreign-key protection prevents a deletion race from stripping files from a schedule.

The worker reads file bytes and checks owner, size and SHA-256 before acquiring an SMTP attempt. An integrity failure becomes a failure before SMTP; a transient database lookup error retains the existing recovery behavior. Nodemailer receives Buffer content with file/URL access disabled. The original claims, sender gate, rate limiter, deterministic BullMQ identity, SMTP uncertainty handling and post-acceptance no-resend boundary remain in place.

## API

- POST /api/attachments: authenticated application/octet-stream body and an encodeURIComponent-encoded X-Filename header.
- GET /api/attachments/:id/metadata: owned public metadata.
- GET /api/attachments/:id: owned binary download.
- DELETE /api/attachments/:id: removes an owned upload only if no schedule references it.
- POST /api/emails/schedule: optional attachmentIds array; all existing fields remain unchanged.
- GET /api/emails/:id: includes owned attachment metadata for download links.

## Deployment and checks

Run `npm run prisma:generate` and `npm run prisma:migrate`, then restart the API and worker to load the new Prisma client. On Windows the API/worker must be stopped during client generation if the query-engine DLL is locked. No extra environment secrets or filesystem service are required. The local database was backed up under ignored artifacts/attachment-verification/ before applying the additive migration. The migration was also deployed to the guarded integration database.

Checks are `npm run typecheck`, `npm run typecheck:frontend`, `npm test`, `npm run test:integration -- attachments`, `npm run test:integration` and `npm run test:browser`. The attachment integration suite uses dedicated PostgreSQL/Redis, fictional users and a controlled transport; it tests ownership, metadata, limits, fingerprints, deletion protection, worker restart/retry and corruption before SMTP. Browser coverage exercises file selection, previews, removal, oversize rejection and schedule persistence. These controlled tests do not establish real Ethereal acceptance.

## Initial implementation verification (historical)

- Backend and frontend TypeScript passed during implementation.
- Unit suite: 135 passed (including attachment validation); guarded integration cases are skipped in the unit command as intended.
- Attachment integration suite: five passed initially and five passed again after the expiry/quota refinements (latest run 18.69 seconds).
- Full browser verification is incomplete. The first run had session/list HTTP 500s and timeouts; a subsequent run recorded Prisma P2024/P1001 errors and was stopped through the owned test process so the guarded launcher could clean up. At this time Windows reported less than 100 MB free RAM on an 8 GB machine, falling to approximately 12 MB with the browser tests stopped. The integration PostgreSQL container remained running and did not report OOMKilled.
- Browser database pools are now capped at four connections, and only sanitized API error codes are forwarded by the harness. No credentials or request bodies are logged by this diagnostic change. The new file-picker test now handles the native filechooser event explicitly.
- Production frontend build and repository reference/whitespace checks passed.
- Real Ethereal verification is described below. Final browser capture and the complete browser regression rerun remain pending sufficient memory headroom.

Do not describe provider verification as complete until the controlled real-worker Ethereal test and message evidence have succeeded. Private verification scripts and provider evidence belong under ignored artifacts/attachment-verification/; credentials and private preview URLs must not appear in public reports.

## Initial real Ethereal result (historical)

The existing independently configured Ethereal sender passed real STARTTLS authentication. Preflight found no unrelated scheduled/retry/processing emails, no waiting/active/delayed queue jobs, an unpaused queue and adequate quota headroom. One controlled schedule was created through the existing scheduling service, with fictional recipient attachment-verification@example.com and two persistent uploads. This was backend-driven verification; it does not establish manual Google-browser upload verification.

The original worker performed one SMTP attempt. SMTP returned acceptance and a message ID, but the database success commit was not confirmed. The existing reliability boundary recorded `SMTP_ACCEPTED_DATABASE_COMMIT_UNKNOWN`, left the record **uncertain**, and prevented automatic resending. Its BullMQ job is failed and its database `sentTime` is null. No manual sent-state update or retry was performed. The controlled worker was stopped after this terminal outcome. The reason for the individual commit failure was not captured; the concurrent verification environment recorded database P2024/P1001 errors under severe memory pressure.

To independently establish provider acceptance without another send, the same Ethereal account was authenticated over TLS IMAP and opened with EXAMINE (read only). Searching the exact message ID found **one** matching message. Its raw MIME content was fetched without setting Seen. Both decoded attachment payloads matched the stored originals:

| Captured file | Bytes | SHA-256 matches upload |
|---|---:|---|
| outreachos-attachment-notes.txt | 96 | yes |
| outreachos-attachment-proof.png | 68 | yes |

The controlled message ID in PostgreSQL is `402cf5c3-3a94-4856-a405-e61350dc2f24`. Its scheduled time was 15 December 2026, 02:58:25.351 IST; the SMTP attempt began at 02:58:52.711 IST. No reliable database sent timestamp is claimed. The five pre-existing application email rows were compared by digest and remained unchanged. The provider capture contains one matching message, and the application recorded one SMTP-started attempt.

Sanitized evidence is in ignored artifacts/attachment-verification/live-evidence.json and live-mailbox-evidence.json. The raw provider message, backup and local scripts remain ignored. No password, encryption key, ciphertext or private message URL is included here. Ethereal's documented [SMTP/IMAP settings](https://ethereal.email/help) were used; no production provider was contacted.

Attachment persistence, authentication, ownership, retry/restart behavior and provider attachment bytes have been verified. **Full application verification is incomplete**: the browser upload/preview test must pass under adequate resources, and a clean scheduled-to-sent controlled run is still needed. Preserve the existing uncertain record and do not resend it. Free memory before continuing; do not mark the feature fully verified based solely on the provider acceptance evidence.

At handoff, the API and the freshly built frontend were restored at localhost:4000 and localhost:5173 with bounded Node heap sizes for this machine. Both returned HTTP 200; an anonymous attachment upload returned HTTP 401. The delivery worker remains stopped. Backend and frontend TypeScript checks were repeated successfully after the final source edits. No Git commit/push or credential change was performed.

## Delivery reliability verification — 15 December 2026

The subsequent controlled verification passed: real Ethereal delivery, PostgreSQL Sent persistence, BullMQ completion, Elasticsearch updates and automatic dashboard refresh were confirmed. The earlier implementation notes above are historical; their pending browser verification and stopped-worker statements no longer describe the current application.

### Investigation and limits of the historical evidence

The original email `402cf5c3-3a94-4856-a405-e61350dc2f24` remains Uncertain with one SMTP-started attempt and no sent timestamp. Its complete email/attempt/queue-intent snapshot and the original provider evidence were compared by SHA-256 before and after this investigation and remained unchanged. It was neither resent nor manually marked Sent.

The original attempt was claimed at 21:28:52.421 UTC on 14 December and its Uncertain fallback finished at 21:28:59.518 UTC, approximately seven seconds later. The configured delivery lease is 60 seconds. Ordinary elapsed lease expiry is therefore not supported by those timestamps. The fallback transaction successfully persisted the message ID and Uncertain state, so this was not a continuously unavailable database.

The success-commit catch discarded its original exception. Consequently, the historical record cannot distinguish a Prisma connection/pool timeout, transaction failure, validation error or a failed ownership predicate. The previously observed P2024/P1001 browser errors establish database access failures in that verification environment; they do not prove the error raised by this particular success commit. Historical Windows free-memory readings below 100 MB establish severe resource pressure, but memory pressure is **not established as the sole cause**. Available PostgreSQL logs did not expose a corresponding transaction error. Neither PostgreSQL container currently reports OOMKilled or restarts; this observation does not reconstruct earlier host conditions.

Current preflight found all three original Docker services healthy. Ten sequential database probes took 3–249 ms. Windows initially had approximately 554 MB free out of 7,971 MB, rising to 847 MB before the browser run and about 719 MB during final checks. Elasticsearch used about 1.01 GiB within its 1.5 GiB limit; original PostgreSQL used about 65 MiB and Redis about 13 MiB. Resource-intensive suites were run sequentially. No Docker limits, database timeouts, credentials or application environment files were changed.

No deterministic attachment-related delivery regression was reproduced. Attachment retrieval and integrity validation happen before SMTP; the success transaction persists delivery metadata and does not rewrite attachment bytes. Two subsequent real attachment emails successfully committed Sent, including a fresh composition submitted manually through the existing application. This demonstrates current operation, rather than identifying the lost historical exception.

### Changes

- `apps/backend/src/workers/emailWorker.ts`: log only a bounded diagnostic category after acceptance-persistence failure: a Prisma P-code, `PRISMA_VALIDATION`, `DELIVERY_CLAIM_LOST` or `UNKNOWN_COMMIT_FAILURE`, together with the email ID. Raw error messages, queries, credentials and provider URLs are excluded. Retain the provider preview URL internally in the existing fenced Uncertain fallback, alongside the message ID. Do not retry SMTP after acceptance or relax ownership checks.
- `apps/backend/tests/attachments.integration.test.ts`: add three cases for post-acceptance database/validation/unknown failures with persistent attachments. Verify Uncertain persistence, retained provider evidence, one SMTP invocation, rejection of a repeated job and sanitized logs.
- `scripts/run-browser.mjs`: build/serve the isolated browser frontend under ignored `artifacts/browser-verification/current/frontend/`. The test API URL cannot overwrite the normal running frontend bundle. Existing database/queue/index guards and cleanup remain in place.
- This documentation file records the investigation and actual results. Private verification scripts, snapshots, MIME captures and logs remain under ignored `artifacts/attachment-reliability/`. No frontend design source was changed for this investigation.

### Real provider and persistence evidence

Preflight found one intentional, unattempted Ethereal test already scheduled by the user: “Attachment testing” to `attachmenttesting@example.com`. There was no unrelated pending work. Its independent sender passed real authenticated STARTTLS verification at `smtp.ethereal.email:587`; the queue was unpaused and quota headroom was sufficient. The original worker was then started without changing its fencing, concurrency, minimum-delay or retry policies.

The user subsequently composed and scheduled one fresh “Attachment reliability verification” email to `attachment-reliability@example.com` through the normal authenticated application. Although the manual instructions suggested two files, the user confirmed selecting only the JPEG. No additional email was created just to increase the attachment count.

| Evidence | Existing intentional test | Fresh manual application test |
|---|---|---|
| Email ID | `82de97e6-f37f-4e77-ac47-e85be75dfe23` | `79077a04-eed7-482b-92b6-d9d31da12eb6` |
| Requested time (UTC, 15 December) | 01:15:00.000 | 01:37:00.000 |
| SMTP started (attempt record, UTC) | 01:33:30.572 | 01:37:00.283 |
| Persisted sent time (UTC) | 01:33:36.042 | 01:37:31.801 |
| Persisted sent time (IST) | 07:03:36.042 | 07:07:31.801 |
| Database outcome | Sent, accepted attempt, no error | Sent, accepted attempt, no error |
| SMTP attempt count | 1 | 1 |
| BullMQ state | Completed | Completed |
| Elasticsearch document | Sent | Sent |
| Exact-message-ID Ethereal captures | 1 | 1 |
| Attachment | Apple-oranges.jpg | Apple-oranges.jpg |
| MIME type / decoded length | image/jpeg / 188,016 bytes | image/jpeg / 188,016 bytes |
| Decoded SHA-256 matches stored upload | Yes | Yes |

The first email was overdue because the worker had been kept stopped. The fresh email began SMTP approximately 283 ms after its scheduled time; SMTP settled before the 60-second lease expired. Database sent timestamps describe application persistence after provider acceptance, rather than a recipient inbox read or final Internet delivery.

Real mailbox evidence was obtained using authenticated TLS IMAP, EXAMINE and BODY.PEEK, without modifying message flags. Each exact message ID matched once; MIME filename, declared content type, decoded size and SHA-256 matched the persisted upload. Both records have a provider message ID and private preview URL stored internally. The private URLs, SMTP passwords and raw MIME contents are excluded from this report. No simulated SMTP transport was used for these live deliveries.

The user manually confirmed the fresh email changed from Scheduled to Sent automatically without refreshing. Backend evidence independently verifies Sent persistence, one accepted attempt, completed jobs and matching indexed status. These observations, and one provider capture per message, support no duplicate deliveries for the controlled messages; they are not a universal exactly-once claim.

### Final regression results

| Supported command | Result |
|---|---|
| `npm run typecheck` | Passed |
| `npm run typecheck:frontend` | Passed |
| `npm test -- --maxWorkers=1 --no-file-parallelism` | 135 passed; 82 guarded integration cases intentionally excluded from unit mode |
| `npm run test:integration -- attachments` | 8 passed, including the three new post-acceptance failure cases |
| `npm run test:integration -- delivery` | 24 passed, including retries, recovery, fencing and post-acceptance uncertainty |
| `npm run test:browser` | All 16 production-browser tests passed; upload/preview/removal/scheduling, Compose, authentication, polling, search, Slack settings and Bull Board access included |
| `npm run build:frontend` | Passed; normal application bundle retained separately from the isolated test build |
| `git diff --check` | Passed |

The guarded tests used dedicated PostgreSQL/Redis and run-specific queue/index resources. Test SMTP behavior was controlled and distinct from the real Ethereal checks above. Browser screenshots and private evidence are generated under ignored artifacts; no production data was reset or flushed.

### Current operation and remaining limitations

The API, normal frontend and original delivery worker remain running. Docker services are healthy. Open <http://localhost:5173> for the application and <http://localhost:4000/admin/queues> for the existing administrator-protected queue monitor. The existing Uncertain email is still excluded from automatic sending.

Attachment delivery reliability verification is complete for the exercised workflows. The exact historical success-commit exception is irretrievable from the saved logs; the diagnostic change makes a future recurrence distinguishable without exposing secrets. The fresh successful live email had one JPEG. The original two-file PNG/TXT MIME capture and the passing isolated multi-file browser scheduling test remain separate evidence; this report does not claim a new two-file live Sent run. Memory headroom remains limited, so intensive suites should continue running sequentially. No manual Sent updates, data resets, credential edits, commits or pushes were performed.

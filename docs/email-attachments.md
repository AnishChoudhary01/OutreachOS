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

## Current verification status

- Backend and frontend TypeScript passed during implementation.
- Unit suite: 135 passed (including attachment validation); guarded integration cases are skipped in the unit command as intended.
- Attachment integration suite: five passed initially and five passed again after the expiry/quota refinements (latest run 18.69 seconds).
- Full browser verification is incomplete. The first run had session/list HTTP 500s and timeouts; a subsequent run recorded Prisma P2024/P1001 errors and was stopped through the owned test process so the guarded launcher could clean up. At this time Windows reported less than 100 MB free RAM on an 8 GB machine, falling to approximately 12 MB with the browser tests stopped. The integration PostgreSQL container remained running and did not report OOMKilled.
- Browser database pools are now capped at four connections, and only sanitized API error codes are forwarded by the harness. No credentials or request bodies are logged by this diagnostic change. The new file-picker test now handles the native filechooser event explicitly.
- Production frontend build and repository reference/whitespace checks passed.
- Real Ethereal verification is described below. Final browser capture and the complete browser regression rerun remain pending sufficient memory headroom.

Do not describe provider verification as complete until the controlled real-worker Ethereal test and message evidence have succeeded. Private verification scripts and provider evidence belong under ignored artifacts/attachment-verification/; credentials and private preview URLs must not appear in public reports.

## Real Ethereal result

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

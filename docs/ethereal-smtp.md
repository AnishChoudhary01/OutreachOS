# Live Ethereal SMTP verification and delivery recovery

> This is a dated real-provider verification record, not a current process-health assertion. Artifact references use descriptive names after repository organization; raw evidence bytes and measured results were preserved.

Updated 14 December 2026 (Asia/Calcutta).

**Overdue-delivery incident: resolved and verified with real Ethereal delivery.** Both existing emails were processed automatically after starting the missing worker. No replacement emails were created.

**Broader live Ethereal SMTP verification status: partially complete.** One independent account and two existing emails are verified. A second saved independent sender, the original two-sender/four-email matrix and graphical Bull Board inspection remain unverified.

## Actual root cause and resolution

The API and frontend were running, but the BullMQ delivery worker was stopped. The original worker had intentionally remained stopped through earlier implementation checkpoints and the previous incomplete SMTP preflight. API queue reconciliation persisted and refreshed dispatch intent; it did not execute SMTP jobs. With no worker, overdue jobs remained delayed.

Before changing anything, the investigation found:

- Docker PostgreSQL, Redis and Elasticsearch healthy; API/frontend processes present.
- No worker process and zero workers registered for `outreachos-emails`.
- Queue not paused. Two delayed jobs, zero waiting/active/completed/failed jobs.
- Both emails `scheduled`, no delivery attempts, no SMTP start, no error or retry reason.
- Canonical `email-<emailId>` job identities; matching durable dispatch intents, successful enqueue acknowledgements, no blocked reasons/failures.
- No Redis job locks (TTL -2), no processing claims and no held PostgreSQL sender gates.
- Global/sender/campaign completed and pending quota counts zero before startup.
- Correct timezone conversion: 2:00 PM IST = 08:30 UTC. Both original and effective due times had passed.
- Configured ceilings: global 1000/hour, sender 100/hour, campaign 100/hour, effective minimum spacing 2000 ms, worker concurrency 5. These were not blocking the overdue emails.

The root cause was explained before startup. A real authenticated SMTP preflight succeeded, and the user's explicit approval covered starting the normal worker for the intentional existing Ethereal tests. The normal `apps/backend/src/worker.ts` entry point was started. It promoted overdue jobs and completed normal claim, SMTP, database commit, queue completion and indexing paths. No implementation defect was found and no delivery code, manual status changes, queue promotion command, fake SMTP transport or authentication bypass was used.

## A. Configuration summary

| Setting | Verified value |
|---|---|
| PostgreSQL | Original localhost:5432/outreachos |
| Redis | localhost:6379 |
| Queue | outreachos-emails |
| SMTP host/port | smtp.ethereal.email:587 |
| TLS | secure=false, requireTLS=true; mandatory STARTTLS |
| Transport mode | Independent account |
| Default environment SMTP credentials | Not required for account-mode sender |
| Effective minimum sending interval | 2000 ms |
| API/frontend | localhost:4000 / localhost:5173 |

API and worker load the same repository-root environment configuration. Successful consumption of the API-created jobs and updates to their original database records corroborate the shared PostgreSQL/Redis/queue target. No Google credentials, application secrets, .env or .env.integration were changed. Environment fingerprints and the integration-file checksum matched the saved baseline. No credentials, encryption keys, ciphertext or private preview tokens are printed in this report.

## B. Independent sender account verification

Only one active sender exists: **Tod Kreiger**, sender ID `cmxmzjdal0003iflw457alehb`. It now uses independent `account` mode, unlike the earlier environment-mode configuration.

- Owner association and active status verified for both pending emails.
- Stored credential envelope uses AES-256-GCM with authenticated owner/sender binding.
- Actual decryption succeeded internally and authenticated successfully to Ethereal.
- Encrypted envelope was present; neither cleartext username nor password appeared in the stored envelope.
- The API sender routes use `publicSenderFields`; runtime `listSenders` results contained only those public fields. Passwords, usernames used for SMTP authentication and ciphertext are excluded from that projection. This was source/service verification, not a browser network-response capture.
- The normal worker resolved this sender's own account rather than an environment fallback.

A second independent sender is not stored, so distinct credentials and real authentication for two accounts cannot be claimed. No credentials were invented or copied from another account.

## C. Real SMTP connectivity/authentication

The preflight used the existing `createMailer(resolveSenderSmtp(sender))` and Nodemailer `transport.verify()` against smtp.ethereal.email:587 with mandatory STARTTLS and real authentication. It returned true. The transport was closed afterward; verification did not itself send a message.

Subsequent delivery used the application's real `sendEmail` SMTP transport, not streamTransport or a simulated acceptor. The provider produced message IDs and private message-preview URLs. Both previews returned HTTP 200 and contained the matching stored subject and recipient. The user separately confirmed mailbox visibility.

## D. Existing email and BullMQ evidence

All times below are on 14 December 2026.

| Email ID | Original UTC / IST | Before | Actual sent UTC / IST | Final job |
|---|---|---|---|---|
| `751dccd8-9991-4761-b84b-87616a865401` | 08:05:00Z / 13:35:00 IST | scheduled, 0 attempts, delayed | 09:15:39.170Z / 14:45:39.170 IST | completed |
| `c6506b7f-1583-4bc1-901f-213bfdbf8c61` | 08:30:00Z / 14:00:00 IST | scheduled, 0 attempts, delayed | 09:15:43.998Z / 14:45:43.998 IST | completed |

Both jobs retained their original canonical identities:

- `email-751dccd8-9991-4761-b84b-87616a865401`
- `email-c6506b7f-1583-4bc1-901f-213bfdbf8c61`

A read-only observer captured delayed → active → completed job transitions and scheduled → processing → sent database transitions. The second email was temporarily deferred during concurrent processing of the same sender, then resumed normally; its final effective retry time was 09:15:41.407Z / 14:45:41.407 IST. This did not consume an SMTP retry or cause a duplicate send.

Final queue counts: completed 2; waiting, delayed, active, failed and paused 0. Queue unpaused, one registered worker. Both durable dispatch intents have finished. No stale locks remain.

## E. Actual Ethereal acceptance and preview evidence

| Email ID prefix | Provider message ID | Real SMTP attempts / accepted outcomes | Preview |
|---|---|---|---|
| 751dccd8 | `<9dfa832f-18fb-d748-36bb-498f9db9374e@ethereal.email>` | 1 / 1 | HTTP 200, subject and recipient matched |
| c6506b7f | `<32262d3e-1655-d0e9-c05f-1f7d2f2582ae@ethereal.email>` | 1 / 1 | HTTP 200, subject and recipient matched |

Private preview URLs were fetched internally from stored provider results but were not printed. The user answered “yes” to the request to confirm automatic dashboard movement and that both existing messages appeared once each in the Ethereal mailbox. Real provider preview retrieval independently corroborates that manual confirmation.

Ethereal capture was the only SMTP destination. Fictional example.com recipients are valid for this capture workflow. The first existing recipient was not in the example-domain allowlist used by the diagnostic classifier, but all messages still went only through the authenticated Ethereal capture transport; no production SMTP provider was used.

## F. Timestamps and minimum interval

From PostgreSQL delivery-attempt records:

| Event | UTC timestamp |
|---|---|
| First SMTP start | 09:15:36.683Z |
| First SMTP finish | 09:15:39.209Z |
| Second SMTP start | 09:15:41.544Z |
| Second SMTP finish | 09:15:44.057Z |

First finish → second start = **2335 ms**, exceeding the configured **2000 ms** minimum. The original scheduled timestamps were preserved. The lateness reflects the absent worker until approximately 14:45 IST, not a UTC/IST conversion error.

Both emails have attemptCount=1 and one SMTP-started/accepted attempt. The second email also has a non-SMTP “deferred” claim record; this is not another SMTP delivery.

After processing, global and sender quota ledgers show two completed permits and zero pending permits. The sender gate is released. nextSmtpAt is 09:15:46.057Z, exactly 2000 ms after the last SMTP finish.

## G. Dashboard, Elasticsearch and queue visibility

- User manually confirmed automatic Scheduled/Sent count and status refresh without a page reload.
- The frontend's existing polling runs on a five-second interval while visible.
- Elasticsearch `outreachos-emails-v2` contains both original IDs, with status=sent, matching sentTime and correct owner.
- Owner-scoped search by each stored subject returned the corresponding email.
- Exact indexed-ID count is 2, with no duplicate indexed identities.
- BullMQ's actual queue API verified both jobs completed and retained; job attemptsMade=1 each.
- Graphical Bull Board inspection was not performed because the admin allowlist remains empty. No administrator role was granted or authorization bypass introduced. Queue evidence comes from the real BullMQ API.

## H. Duplicate-delivery checks

Observed: two original email records, two unique provider message IDs, exactly one SMTP-started and one accepted attempt per email, two completed jobs, two indexed IDs, and user-confirmed one mailbox occurrence each. No new emails were created and no duplicate delivery was observed during this run.

This is a bounded real-provider verification, not a guarantee of SMTP exactly-once semantics under every crash/acceptance ambiguity. Existing conservative uncertainty handling was unchanged.

## I. Worker status and future operation

The normal original delivery worker is **running**, explicitly approved by the user. API and frontend are also running. The worker has no remaining pending test jobs.

The API alone does not send scheduled email. On a future approved local restart, run the API and delivery worker as separate processes from the repository root:

```powershell
node --import tsx apps/backend/src/server.ts
# Separate terminal, only when real Ethereal delivery is authorized:
node --import tsx apps/backend/src/worker.ts
```

Do not launch another copy unnecessarily while the current worker is running. Use Ctrl+C in the worker's terminal to drain and shut it down when operating interactively. No automatic combined startup or production service was added in this verification.

## J. Changes, evidence and limitations

Changes: started the already-implemented worker and updated this report. No application implementation, migrations, dependencies, rate-limiting policy or authentication logic changed; therefore no implementation regression test was added and no large/unit/integration load suite was run as a substitute for live verification.

Ignored evidence under `artifacts/local-deployment/`:

- `smtp-delivery-diagnostics-before.json`: pre-start database, UTC/IST, dispatch, job, lock, gate and quota state.
- `pending-smtp-account-verification.json`: real authenticated SMTP verification and credential-safe projection checks.
- `email-delivery-transitions.jsonl`: observed real database/job transitions.
- `email-delivery-worker.log`: normal worker startup output (“Email worker started”); no runtime failure was observed.
- `smtp-delivery-verification.json`: sent records, accepted attempts, previews, completed jobs, search and spacing.
- `smtp-configuration-preservation.json`: released gates, settled quotas and unchanged configuration.
- Local read-only/preflight observers and verification scripts. These are not production authentication or delivery bypasses.

The earlier blocked report was preserved as an ignored local copy before updating this document. Existing business records, schedules, jobs and indexes were preserved. No database reset, Redis flush, index/volume deletion, manual “sent” update, Slack change, notification, Git operation, commit or push occurred. Slack connection and notification counts remain zero.

Remaining limitations: only one independent sender is stored; two-account independence and four-email/two-sender coverage remain outstanding. Bull Board UI remains unverified without authorized administration. Worker startup persistence across reboot/service supervision was not configured. Browser observations were manual; provider preview, SMTP, database, queue and search evidence were checked programmatically against the real original environment.

## K. Completion status

**Requested overdue-email investigation and actual delivery recovery: complete.** Both existing overdue test emails were genuinely accepted by Ethereal and verified through previews, stored transitions, timing, search and queue completion, with no observed duplicates.

**Full original two-account/four-email verification matrix: not complete.** A second independent sender must actually be saved and authenticated before claiming that broader coverage. No unnecessary new emails were created to diagnose this incident. Stop here before Slack configuration.

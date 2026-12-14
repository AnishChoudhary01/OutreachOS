# Scheduling and delivery reliability

> This document preserves the delivery-reliability implementation checkpoint. Later rate, integration and live-provider verification is documented separately; historical deferred-work statements below are not current implementation claims.

Distributed rate limiting builds on these guarantees; see [the current rate/account policy](rate-limiting-and-concurrency.md) for distributed quotas, SMTP gates and encrypted independent accounts.

## Authority and lifecycle

PostgreSQL is authoritative. A scheduling transaction commits the schedule, emails, one `EmailQueueOutbox` row per email, and indexing intents. No Redis call occurs in the scheduling request transaction. A new request returns HTTP 202 with persisted IDs and a pending queue-handoff message. The client must retry the same logical request/key if its response is lost, rather than inventing another key.

Both the API and worker entry points run a continuous repair loop. It handles bounded batches; it does not send email or implement email timing. BullMQ delayed jobs remain the sole delivery trigger. Overdue, never-attempted records become immediately eligible, preserving original `scheduledTime`; `nextAttemptAt` records backoff/deferral time separately.

## State machine

| From | To | Condition |
|---|---|---|
| scheduled / retry_wait | processing | Atomic due-time check and claim token acquisition |
| processing | sent | SMTP returned acceptance; current, unexpired claim commits outcome |
| processing | retry_wait | Explicit safe pre-acceptance failure, remaining attempt budget |
| processing | failed | Definitive rejection, inactive sender, or exhausted safe attempts |
| processing | uncertain | Unknown SMTP outcome or acceptance followed by commit failure |
| expired processing, SMTP not started | retry_wait | Token-owned abandoned claim can safely recover |
| expired processing, SMTP started or ownership history missing | uncertain | Manual review required; no automatic resend |

`sent`, `failed`, and `uncertain` are terminal for automatic scheduling. There is deliberately no automatic transition from uncertain back to scheduled. Manual review/retry workflows are outside delivery reliability. API email lists minimally include retrying/processing records in scheduled and failed/uncertain records in the delivery-results list. The existing Sent label is retained; badges distinguish outcomes.

All worker outcome updates compare email ID, processing state, claim token, and unexpired lease. Outcome, attempt metadata, terminal queue-intent bookkeeping, and indexing intent commit together. Delivery metadata includes attempt owner, claim/start/finish timestamps, sanitized error codes, and accepted message IDs. Recipients, message bodies, credentials, and raw SMTP errors are not logged by the reliability pipeline.

## Claims, heartbeats, and SMTP ambiguity

Claims have a random fencing token, worker identity, and expiry. A heartbeat renews only a currently owned unexpired claim. Before invoking SMTP, the worker durably records SMTP start and increments the SMTP attempt count. Recovery considers only expired claims; startup never fails all processing rows. A stale worker cannot renew or finish a newer claim.

BullMQ locks control queue ownership; PostgreSQL leases independently fence the actual delivery. If a stalled job is picked up while its database claim is still live, it is delayed until the claim can be resolved. If the prior attempt may have entered SMTP, recovery marks it uncertain and subsequent processors refuse to send. A missing BullMQ lock is never proof that SMTP did not accept a message.

SMTP and PostgreSQL cannot commit atomically. A crash between marking SMTP start and invoking SMTP may conservatively produce uncertainty even when nothing was sent. A crash after acceptance but before database commit also produces uncertainty. This deliberately favors avoiding automatic duplicates over claiming exactly-once delivery. `sent` means accepted by SMTP, not recipient inbox delivery.

Nodemailer response codes 4xx/5xx on known pre-acceptance or DATA rejection commands establish explicit rejection and permit bounded retry/permanent failure respectively. Known pre-acceptance connection commands permit retry; generic errors and DATA-stage connection loss are uncertain. Message-string regexes are not used to infer safe acceptance outcomes. Actual Ethereal remains configured through the existing transport; tests inject an in-memory Nodemailer stream transport.

Retries use `DELIVERY_MAX_ATTEMPTS` and exponential `DELIVERY_BACKOFF_MS`, persisted as `retry_wait` plus `nextAttemptAt`. Safe retries and rate deferrals use BullMQ delayed transitions without spending infrastructure-failure retry attempts. Unexpected queue/database errors retain authoritative DB state; expired-claim recovery resolves unfinished attempts conservatively. Terminal failed/uncertain deliveries fail their queue jobs; accepted deliveries complete them. Durable queue identity retention allows reconciliation even after acknowledgement loss.

## Durable handoff and reconciliation

Each email has one queue-outbox row. Consumers conditionally lease due rows, perform Redis operations outside database transactions, then acknowledge only the matching lease token. A bounded operation deadline and retry backoff handle Redis unavailability. No new Redis connection is opened per outbox record.

The outbox remains present after enqueue acknowledgement and checks periodically for lost jobs. It treats waiting/delayed/active/prioritized jobs as already present, retries failed jobs only while the DB state remains eligible, and blocks unexplained completed/unknown states for review. It never recreates sent, failed, or uncertain deliveries. Terminal queue jobs are retained; cleanup/archival needs a coordinated future retention policy.

Crashing after queue insertion but before acknowledgement is safe: all consumers use the same deterministic job ID, and terminal job identities are not automatically removed. Stale outbox acknowledgements cannot overwrite a newer lease. Missing outbox rows on eligible historical emails are backfilled in bounded batches; their new relation removes them from the backfill cursor. Due-date ordering plus next-check updates provide progress past a fixed batch without a total record limit.

Legacy colon IDs are never renamed automatically. Noncanonical IDs and historical attempted records without new attempt metadata get a durable manual-review block. Existing processing rows without ownership history become uncertain when recovery examines them. See the earlier manual compatibility procedure; no historical identities or payloads are erased by migration.

Operational logs report batch counts, email IDs for deferred handoff/manual review, and connection availability without printing secrets/content. The lease timestamps assume clocks on worker/reconciler hosts remain synchronized.

## Idempotency

The database unique key is `(ownerId, idempotencyKey)`. A SHA-256 fingerprint binds sender, sorted normalized recipients, trimmed subject, exact body, UTC start time, delay, and requested hourly limit. Sorting recipients defines deterministic address order in newly created schedules. Different users may reuse a key; identical normalized payloads replay the original schedule; conflicting payloads receive 409. Concurrent unique-key races read and verify the winning transaction.

Replay lookup occurs before future-time/sender-activity validation, so an accepted request remains replayable after start time or sender deactivation. New requests still require future time and an active owned sender. Existing schedules without stored fingerprints are compared conservatively against recoverable stored payload fields; an original requested hourly limit above a previously applied cap cannot be reconstructed and may require review.

The compose modal retains one key through network failures and prevents overlapping submissions synchronously. Successful acceptance locks further submission while closing. A conflict offers an explicit new-request action; merely retrying never silently changes the key. Identity is retained for the open compose operation, not across browser reloads.

## Configuration and shutdown

Defaults: reconciliation batches 500, loop interval 1000 ms, queue recheck 30000 ms, delivery lease 60000 ms, four SMTP attempts, and 5000 ms initial backoff. `.env.example` lists these variables. Heartbeats run approximately every lease/3; BullMQ renews its own lock independently.

API shutdown drains HTTP requests before closing reconciliation, queues, Redis, Elasticsearch, and Prisma. Worker shutdown drains active jobs (including durable outcomes), then stops reconciliation and closes shared clients. Hard kills rely on leases and conservative uncertainty recovery.

## Migration/deployment procedure

`0003_delivery_reliability` adds two enum values, nullable claim/fingerprint fields, queue-outbox/attempt tables, and supporting indexes. It replaces the global idempotency-key unique index with an owner-scoped unique index. It removes no application rows or payload/history columns. No automatic legacy queue-ID rewrite occurs.

The migration is applied to the isolated integration database first. **Do not apply it to the original database without explicit approval.** Before deployment: inspect migration SQL, back up the database, quiesce old API/worker writers, inspect active delivery outcomes, and then run the existing `migrate deploy` command against the approved target. Verify status/schema diff, deploy matching code, start reconciliation, review blocked legacy records, and only then authorize real workers. Do not run old workers alongside the new state machine. Do not roll back enum/table additions by dropping data.

Commands for the isolated target:

```powershell
node scripts/integration-prisma.mjs deploy
npm run prisma:generate
npm run test:integration
node scripts/integration-prisma.mjs status
node scripts/integration-prisma.mjs diff
```

The original database intentionally remains at the preceding migration until approved; running new API/worker code against it before deployment is unsupported.

## Verification and historical limitations

The guarded launcher validates test database host/port/name/user, Redis host/port, test queue prefix, explicit authorization flag and absence of external delivery credentials before imports/connections. Tests use only PostgreSQL 5433 and Redis 6380, random test queue identities, scoped record cleanup, and an in-memory SMTP transport. They never flush application Redis, start application workers, or send external messages. Controlled child API/worker processes and isolated Compose service restarts verify actual persistence/recovery; specific database/indexing failures are injected at defined boundaries.

At this checkpoint, distributed quota accounting, SMTP spacing, campaign fairness and independent SMTP accounts were deferred. The initial reservations did not guarantee transport intervals. Continuous indexing, version consistency, Slack deduplication/channel selection and retries were also deferred. These historical boundaries explain the scope of the recorded tests; see [rate limiting](rate-limiting-and-concurrency.md), [Slack/search](slack-and-elasticsearch.md), [Google OAuth](google-oauth.md) and [Ethereal SMTP](ethereal-smtp.md) for later implementation and verification.

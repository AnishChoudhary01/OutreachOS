# Rate limiting, concurrency and SMTP policy

> Policy and recorded test evidence from the rate-limiting implementation checkpoint. Later [Slack/search implementation](slack-and-elasticsearch.md) and [real SMTP verification](ethereal-smtp.md) are separate records.

Production windows are rolling 3,600,000 ms using Redis TIME. One deployment namespace shares a global ceiling across workers/users. Each sender also has a shared ceiling and each campaign its compose limit. Effective sender capacity is min(saved sender limit, environment sender ceiling). Campaigns cannot bypass sender/global limits.

Quota counts granted SMTP-attempt permits, including conservative unused grants. In-flight permits never expire while a worker may still use them. Settled permits count for a complete rolling window from settlement, conservatively bounding actual submission starts. Retries need new permits; grants are not refunded. Proven abandoned pre-SMTP grants settle conservatively. Unknown in-flight grants remain charged until proof/manual review. Redis outages deny permission.

A durable non-expiring PostgreSQL gate serializes each sender through SMTP completion. Cooldown starts after the SMTP promise settles and uses max(environment minimum, sender minimum, compose delay). A subsequent campaign respects both the previous cooldown and its own interval since previous completion. This bounds actual invocation starts even under process stalls and slow SMTP, without holding DB transactions across network calls. Abandoned gates repair only with proof of completion or abandonment before SMTP. Uncertain gates block that sender for review rather than expire unsafely; other senders remain independent.

Oldest eligible original scheduled time, then email ID, determines per-sender precedence. Retries/campaign quotas can make older work ineligible; there is no strict global FIFO. Deterministic dispersion avoids synchronized deferral wakeups. Effective next times remain separate from original schedule times. Deferrals consume no SMTP attempts or normal retry budget and retain indexing intent.

Independent accounts accept only smtp.ethereal.email:587 with required STARTTLS. Full credentials are authenticated-encrypted using explicit SMTP_ENCRYPTION_KEY and owner/sender associated data. APIs return neither credentials nor ciphertext. Existing logical records retain an explicit environment-account compatibility mode restricted to the same endpoint. Real accounts/delivery remain unverified until external integration.


## Redis retention and policy changes

Lua atomically checks global, sender and campaign counts and registers the lowest ceiling observed by workers for each scope. This prevents an inconsistent worker configuration from raising a shared ceiling. Decreases take effect immediately for new grants; increases require the old scope to become idle/expire or a reviewed quiescent policy migration. Existing grants cannot be retroactively revoked. Scope ceiling keys, completed sorted sets and settled token markers expire after the window plus 60 seconds; empty pending sets disappear. Active permit hashes/sets and their ceilings do not expire, and their cardinality is bounded by granted capacity. Do not change RATE_LIMIT_NAMESPACE while workers are active.

Compose now specifies appendfsync=always as well as AOF. This stages stronger quota durability for the original Redis deployment without restarting it. Apply the Redis configuration only during an approved deployment window, preserving its volume. Catastrophic loss/restoration of Redis data requires quiescing sends and reconciling the durable attempt ledger; it is not equivalent to a normal persistent Redis restart.

## Deployment and credentials

Migration 0004 is additive and is applied only to the isolated database. Original deployment still requires both 0003 and 0004, matching code, a reviewed Redis persistence update, and operator approval. No original migration or worker startup is performed here.

Set SMTP_ENCRYPTION_KEY to an independently generated random secret before configuring real accounts. Do not reuse a placeholder or rotate an existing key without decrypt/re-encrypt planning. Example Windows command (copies rather than prints):

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))" | Set-Clipboard
```

Authenticated endpoints: POST /api/senders creates an identity, PUT /api/senders/:id/smtp accepts username/password with optional approved host/port/TLS defaults, PATCH /api/senders/:id/limits updates maxEmailsPerHour/minDelayMs, and GET /api/senders returns only public fields. Email list/detail APIs also select a public sender projection. Existing smtpConfigurationRef is preserved but unused. Environment compatibility mode is explicit; independent-account mode never silently falls back to environment credentials if decryption/authentication fails.

## Later work

At this checkpoint, continuous indexing, notification outboxes/retry/deduplication and Slack channel handling were deferred to the integration work. The rate limiter emits structured hourly-limit events and never maps ordinary spacing denials to hourly notifications. Browser interaction, real Ethereal account validation, key rotation tooling, and operator resolution UI remain unverified/deferred. No exactly-once SMTP guarantee is claimed.


## Conservative repair and operational boundaries

Do not clear uncertain gates or permit keys to force throughput. First quiesce the affected worker processes and prove they cannot resume or retain SMTP connections, inspect delivery evidence, and retain the email's uncertain state unless separately reviewed. A reviewed repair can then record operation closure, settle its charged permit for a full window, and apply a fresh sender cooldown. No automatic uncertain-send retry or unsafe unlock endpoint is provided.

Limits are scoped to Sender records, with a shared global ceiling. Legacy environment-mode identities are explicitly logical identities sharing one transport; configuring an account on a record makes transport authentication independent. Use distinct accounts for independent sender records; provider-account-wide quotas across deliberately duplicated credentials are not inferred. All workers in one deployment must share the namespace and policy configuration.

Reconciliation is cancellation-aware between records so shutdown does not scan an entire backlog before closing. SMTP acceptance and fenced DB commits still drain first. New deferrals make queue intent immediately eligible for repair; delayed jobs can have their delay repaired from persisted nextAttemptAt without incrementing SMTP attempts. Original scheduledTime is never replaced.

The load test uses four processes with concurrency four, four sender records, an actual rolling one-hour window, global limit 20, sender/campaign limits 8, and minimum sender interval 30 ms. It deliberately validates initial admissions plus deferrals rather than sending all 1,000. Clock advancement is confined to separate long-window/long-spacing tests, never production configuration. Run `npm run test:integration` for all suites; optional `-- delivery` / `-- rate-limiting` selects focused suites with the same isolation guards.


For a deployment upgrading from delivery reliability, do not treat an empty v3 namespace as inherited quota history. Quiesce all old workers and either wait a full quota window and the maximum relevant spacing interval from the last possible SMTP completion, or perform a reviewed conservative seeding from durable delivery history. Resolve/contain old in-flight processes before enabling gates. Preserve historical Redis keys and delivery records. This repository's original database has no deliveries, but this upgrade rule matters for populated deployments.


The shared producer Redis connection has a 5-second command timeout; blocking BullMQ worker connections retain their separate blocking semantics. An unknown/timed-out quota response never authorizes SMTP. Automated test mode additionally blocks the external sendEmail entry point itself; controlled delivery functions must be injected.

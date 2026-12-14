# Slack notifications and continuous Elasticsearch indexing

> Implementation and recorded automated verification checkpoint. Controlled Slack/SMTP test responses below are not live provider acceptance; live Slack verification remains separate.

PostgreSQL remains authoritative. API and worker entry points continuously consume both integration outboxes using non-overlapping, bounded batches. Shutdown stops new batches and drains current operations before closing database/search connections. Email scheduling and SMTP delivery never depend on Slack provider acceptance or Elasticsearch availability.

## Slack connection lifecycle

Authorization uses Slack's real `/oauth/v2/authorize` URL with `chat:write`; code exchange uses `/api/oauth.v2.access`, a five-second timeout, and validates the returned scope. OAuth state is cryptographically random, hashed in PostgreSQL, browser-cookie bound, owner bound, and valid for ten minutes. An atomic conditional deletion permits exactly one callback consumption. Denied/failed callbacks expose only a generic reconnect message.

Tokens require a strong explicit `TOKEN_ENCRYPTION_KEY`, independent of session credentials. AES-256-GCM encrypts an envelope containing token, owner and workspace. Decryption validates the binding. Existing encrypted legacy `xoxb-`/`xoxp-` tokens can be read with the same explicit key; records previously encrypted with a session-secret fallback need reviewed migration/reconnection, never silent key substitution. New tokens never use that fallback. Public APIs return connection identity/status/channel and sanitized error codes, never tokens or ciphertext.

One active workspace per owner is selected by successful authorization; reconnecting increments its revision and deactivates other workspaces. Channel selection accepts a Slack C/G channel ID. Use a channel in the selected workspace and invite the bot; no channel-discovery scopes or global fallback channel are required. Existing `SLACK_NOTIFICATION_CHANNEL` remains unused compatibility configuration. Channel updates and disconnects increment connection revision. Connections are read at processing time, with no backend restart/cache invalidation needed.

An in-flight notification locks its connection row through the bounded provider operation. Disconnect/reconnect/channel updates wait for that operation, then invalidate pending work. Therefore disconnect cannot retract an already accepted message, but no old connection request begins after disconnect returns. Token revocation disables the connection and exposes authorization-required status; channel permission errors expose channel-configuration-required status. Actual Slack authorization, workspace/channel membership and token validity remain unverified until external integration.

## Exhaustion episodes and durable capture

Production retains distributed rate limiting rolling one-hour quota semantics: conservative grants count, pending operations never expire, settled operations count for a full hour. Atomic Redis reservation assigns an episode ID when sender usage reaches its effective ceiling, including the final allowed reservation; an overflow email is unnecessary. The episode ends when an observation finds usage below the ceiling. A subsequent crossing produces a new ID. Campaign-only/global-only exhaustion and ordinary spacing do not create sender alerts when sender capacity remains available.

The unique namespace/sender/episode key deduplicates PostgreSQL notification intent with conflict-safe insertion. A quota-filling permit also retains a Redis notification snapshot until PostgreSQL capture is acknowledged. The existing durable DeliveryAttempt ledger and new observation cursor recover crashes between reservation and intent insertion. Completed permit snapshots awaiting capture do not expire; after acknowledgment their normal TTL resumes. Recovery uses keyset pages, cycles across all remaining observations, and does not stop at a fixed lifetime record count. Normal Redis restart persistence applies; catastrophic Redis loss still requires distributed rate limiting quiescence/reconciliation.

Each intent binds owner, sender, connection ID, connection revision and channel. Disconnected or unconfigured users create no intent. Pending work for a replaced/disconnected connection is cancelled, never rerouted to a new workspace. Reconnecting during an existing exhaustion episode does not resurrect cancelled notifications. Messages include sender identity, effective quota, observed usage/exhaustion time and a conservative next-check estimate; unsettled operations can extend that estimate. Recipient lists and email contents are excluded.

## Notification delivery

Consumers claim bounded batches with conditional leases, then lock/check the intent and current connection before submitting. Attempts are recorded before network requests. Slack calls time out after five seconds. HTTP 429 honors Retry-After; network/5xx failures use exponential backoff capped at five minutes. Twelve attempts bound automatic retries. Revoked authentication and configuration failures are terminal; a fresh exhaustion episode can alert after configuration repair. Delivered status is written only after Slack acceptance.

The stable outbox UUID is sent as `client_msg_id`. A lost response or failed database commit after Slack acceptance can still produce duplicate messages on retry; exactly-once delivery is not promised. Notification failure never changes Email state, retry budgets or rate quota. Test mode blocks the default external Slack exchange/post path; tests must inject controlled provider functions.

## Continuous Elasticsearch indexing

Each bounded consumer batch conditionally claims pending EmailIndexOutbox rows, reads current PostgreSQL snapshots and submits bulk upserts. Each Email row has a PostgreSQL-triggered integer `searchVersion`, incremented on every update, including raw SQL. Stable email document IDs plus strict external versions reject older/equal snapshots as harmless conflicts. This follows [Elasticsearch external versioning](https://www.elastic.co/guide/en/elasticsearch/reference/8.19/docs-index_.html). A retry/reindex always reads fresh state. The snapshot is an explicit public search projection; sender secrets, OAuth material and delivery claim metadata cannot enter the index.

Scheduling creates durable index intent atomically. Claiming now also creates processing-state intent; existing completion, recovery and deferral transactions retain their intents. Bulk results are handled per item: successful/superseded entries complete, failed items remain pending with backoff. A rejected document backs off for five minutes with a sanitized error; temporary failures use exponential backoff up to five minutes. Requests time out after five seconds, leases expire after thirty seconds, and late acknowledgments are fenced by token. A slow/expired consumer can repeat an upsert but cannot overwrite a newer revision. No indexing path queues SMTP or changes delivery status.

Consistency is eventual: outbox polling, retry backoff, backlog and Elasticsearch refresh determine search visibility. One-second polling does not imply immediate consistency. There is no fixed total-record processing cap. PostgreSQL/search history deletion synchronization and outbox retention/archiving are outside this verification; operator/account deletion requires separate reviewed search retention handling.

## Mapping, search and reindex

The new physical index uses a strict mapping with owner/sender/email IDs, recipient, subject, body, sender name/email, status, original schedule, effective execution time, retry time and sent time. Text uses `multi_match`, not query-string parsing. Every query requires an owner filter; source projection excludes owner/internal metadata from responses. Sorting uses effective execution time and stable email ID. Exact statuses are supported, with `scheduled_group` and `sent_group` for the existing dashboard tabs. Empty queries list owner documents. Offset pagination supports the first 10,000 hits and rejects deeper requests clearly; reindex itself has no 10,000-row cap. Unavailable Elasticsearch returns HTTP 503; no database-search fallback is claimed.

Authenticated `POST /api/search/emails/reindex` queues fresh intents in owner-scoped keyset pages and returns HTTP 202. It never deletes an index and cannot request a global rebuild. Missing and stale documents recover through fresh snapshots. A site-wide rebuild must be an explicitly authorized operator process invoking the owner-scoped routine for reviewed owners; no unauthenticated/admin-bypass endpoint exists.

## Safe deployment and index initialization

Original application migrations remain unapplied. Before a later authorized deployment:

1. Back up PostgreSQL and preserve existing Elasticsearch indexes/Redis data. Quiesce older workers and follow the distributed rate limiting quota-history upgrade policy.
2. Review/deploy pending migrations 0003 through 0006 against the intended database with `prisma migrate deploy`; never reset.
3. Configure a strong explicit token key before connecting Slack. Preserve the original key for existing encrypted tokens; plan any rotation/reconnection separately. Do not configure real credentials during automated tests.
4. Set `ELASTICSEARCH_INDEX=outreachos-emails-v2` (or another **new** reviewed physical index name). The root `.env` was deliberately not edited, so an existing old value must be changed during deployment. Do not point new strict-version writes at an old/internal-version index. The new index initializes on the first indexing/search operation. The previous index stays intact for rollback.
5. Start matching API/worker code only after migration/configuration review. Owner-authenticated reindex queues all owned records; wait for outbox drain and refresh, then verify counts/statuses/search. No destructive alias/index deletion is required. Keep old indexes until retention/rollback decisions are approved.

For isolated development only:

```powershell
node scripts/integration-prisma.mjs status
node scripts/integration-prisma.mjs deploy
node scripts/integration-prisma.mjs diff
npm run test:integration
# Optional focused suite with identical isolation safeguards:
npm run test:integration -- integrations
```

The guarded runner uses PostgreSQL 5433, Redis 6380, ephemeral encryption keys and random `outreachos-integration-*` Elasticsearch indexes on local port 9200. Test deletion validates the exact owned index name; application indexes are never rebuilt/deleted. Outages are controlled client failures, not shared Elasticsearch restarts. Do not run integration suites concurrently against the shared isolated PG/Redis containers. No external email/Slack credentials or notifications are used.

Slack retry behavior follows the provider's [HTTP 429 / Retry-After contract](https://docs.slack.dev/apis/web-api/rate-limits). Live OAuth, actual Slack acceptance, UI browser interaction and key rotation remain external/future verification. frontend and authentication design work is not included.

## Recorded validation — 2026-12-13

The full guarded integration run passed all 68 tests (delivery reliability: 24; distributed rate limiting: 18; Slack and search integration: 26), with zero failures/skips, in 363.36 seconds. Unit coverage passes 112 tests; its 68 service tests are deliberately skipped and executed separately by the guarded launcher. Backend/frontend TypeScript checks, Prisma validation, isolated migration status/schema diff, frontend build, configuration/infrastructure checks and Git whitespace checks passed. The frontend build retains a 500 kB chunk warning (approximately 574 kB minified).

The final real-Elasticsearch load run created 1,000 PostgreSQL emails and 1,000 index intents. All 1,000 exact email identities became searchable, with zero missing/duplicate documents, zero status mismatches and zero remaining failed intents. One controlled initial client failure affected 100 operations, then all recovered. Total indexing/refresh validation took 18,351 ms; recovery took 16,457 ms. The load harness makes pending test intents eligible immediately; a separate continuous-consumer test verifies automatic recovery with normal retry backoff. A separate genuine strict-mapping rejection verifies per-item handling in a partially successful Elasticsearch bulk response.

The distributed rate limiting regression load accounted for 1,000 emails: 20 simulated acceptances and 980 durable deferrals under actual one-hour limits, with zero duplicates/quota violations. It observed 16 active BullMQ jobs, two simultaneous simulated SMTP calls, four submitting worker processes and a minimum same-sender interval of 771 ms. It did not deliver all 1,000 emails. Slack responses and SMTP were controlled test functions; no live provider delivery is claimed.

The injected post-SMTP commit-failure regression uses a ten-second test claim to isolate that failure from incidental host stalls; dedicated lease-expiry/crash tests retain their own short leases and fencing assertions. Original PostgreSQL still has only migrations 0001/0002 and zero emails/senders; original Redis has zero keys. No original database migration, application index rebuild/deletion, volume removal, external notification, commit, push or history change was performed.

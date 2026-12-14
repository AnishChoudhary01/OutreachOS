# Local Docker infrastructure

Use Docker Desktop's Linux engine and run commands from `C:\Users\anish\OutreachOS`. The main Compose project is `outreachos`; keep its directory/project name stable so it reuses the existing volumes. No PostgreSQL, Redis, or Elasticsearch installation on Windows is needed.

## Application services

| Compose service | Image | Host endpoint | Container endpoint |
|---|---|---|---|
| postgres | postgres:16-alpine | localhost:5432 | postgres:5432 |
| redis | redis:7-alpine | localhost:6379 | redis:6379 |
| elasticsearch | docker.elastic.co/elasticsearch/elasticsearch:8.19.26 | http://localhost:9200 | http://elasticsearch:9200 |

Elasticsearch 8.19 matches the installed 8.19 JavaScript client family. The server patch is pinned; PostgreSQL/Redis retain the existing major-version image references. Compose automatically pulls missing images. Elasticsearch runs one node, disables security and machine learning for local use, fixes the heap at 512 MiB, and limits container memory to 1536 MiB. Docker currently has about 3.7 GiB available; allocate more through Docker Desktop/WSL if running larger workloads. This security-disabled, loopback-only setup is not a production deployment.

Health checks use PostgreSQL `pg_isready`, Redis PING, and the Elasticsearch cluster-health endpoint waiting for at least yellow. A single node can remain yellow if application indexes request replicas; green or yellow with no timeout is ready, red is not. Port 9300 is not published.

Named volumes are mounted as follows:

- `outreachos_outreachos-postgres` → `/var/lib/postgresql/data` (original volume).
- `outreachos_outreachos-redis` → `/data` (original volume, Redis AOF enabled; appendfsync=always staged for deployment).
- `outreachos_outreachos-elasticsearch` → `/usr/share/elasticsearch/data`.

## Start, inspect, and stop

```powershell
Set-Location C:\Users\anish\OutreachOS
docker info
docker compose config --quiet
docker compose ps -a
docker volume ls
docker compose up -d --wait postgres redis elasticsearch
docker compose ps
npm run check:config
npm run check:infra
```

`up` may replace containers when configuration changes, preserving named volumes. Review existing state first; obtain approval before replacement if your working instructions prohibit deleting containers. Use `docker compose start postgres redis elasticsearch` when only restarting stopped, already-configured containers.

Stop without deleting containers, networks, or volumes:

```powershell
docker compose stop postgres redis elasticsearch
```

Do not use `docker compose down -v`, volume removal, database resets, or Redis flushes. This Compose project starts infrastructure only; it contains no API, email worker, or notification process.

Additional read-only checks:

```powershell
docker compose exec -T postgres pg_isready -U postgres -d outreachos
docker compose exec -T postgres psql -U postgres -d outreachos -c 'SELECT 1;'
docker compose exec -T redis redis-cli ping
docker compose exec -T redis redis-cli CONFIG GET appendonly
docker compose exec -T redis redis-cli INFO persistence
Invoke-RestMethod 'http://localhost:9200/_cluster/health?wait_for_status=yellow&timeout=10s'
docker stats --no-stream
```

The PostgreSQL examples use the supplied local-development database/user names. Use the existing deployment's actual connection details if it differs; never replace secrets merely to match an example. Root `.env` application connection settings must target the host endpoints above. Default Compose Redis and Elasticsearch do not use authentication; application password fields should be empty for these local services. Do not change unrelated OAuth, SMTP, session, or token-encryption settings.

## Prisma setup and schema verification

Run these from the root. They load the existing root `.env`; no database reset is needed:

```powershell
node node_modules/prisma/build/index.js migrate status --schema prisma/schema.prisma
# Only if existing migrations are pending, after reviewing the target database:
npm run prisma:migrate
node node_modules/prisma/build/index.js migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code
```

The migration history contains `0001_init`, `0002_phase2` and migrations 0003–0006. Applied migration names are immutable; use migrate status for the actual target. The second migration maps preexisting sender records to a legacy owner; inspect/back up nonempty deployments before deployment. A diff exit code of 0 indicates no schema difference; 2 indicates differences requiring review. Never substitute `migrate reset` or a force-reset command.

## Isolated integration resources

`docker-compose.integration.yml` is a **separate Compose project**, `outreachos-integration`, not an override merged into the application project. It has its own network, containers, credentials and volumes:

| Resource | Host endpoint | Volume |
|---|---|---|
| Test PostgreSQL | 127.0.0.1:5433, database outreachos_integration | outreachos-integration_postgres-data |
| Test Redis | 127.0.0.1:6380 | outreachos-integration_redis-data |

The test PostgreSQL container is limited to 256 MiB. Test Redis is limited to 128 MiB, has a 64 MiB no-eviction dataset limit, and enables AOF. Application ports 5432/6379 and application volumes are never reused by these resources.

Prepare and start:

```powershell
node scripts/prepare-integration-env.mjs
docker compose --env-file .env.integration -f docker-compose.integration.yml config --quiet
docker compose --env-file .env.integration -f docker-compose.integration.yml up -d --wait
node scripts/integration-prisma.mjs status
node scripts/integration-prisma.mjs deploy
```

The preparation script generates independent test-only secrets into ignored `.env.integration` and never overwrites an existing file. The Prisma wrapper loads that file over inherited environment values and refuses any target other than the dedicated local test database/ports. It allows only migration status/deploy and read-only schema diff, not reset. Do not pass `-p outreachos` or merge this file with the main Compose file.

Stop test services without deleting their data:

```powershell
docker compose --env-file .env.integration -f docker-compose.integration.yml stop
```

Delivery reliability replaces the old unsafe integration invocation with a guarded launcher. `npm run test:integration` explicitly loads `.env.integration`, rejects application ports/database/queue names and external credentials, creates a random test-only queue name, and runs only the service-backed suite. This includes controlled restarts of only the integration Compose services and the distributed rate limiting SMTP/quota tests. Integration Redis uses appendfsync=always. Do not enable `RUN_INTEGRATION_TESTS=true` manually or run parallel integration suites against these shared test services. Queue names and Elasticsearch test indexes have an integration-specific prefix. Slack and search integration uses guarded `outreachos-integration-*` indexes on the existing engine; tests create/delete only their own exact index names. The full launcher runs delivery, rate-limiting, Slack/search and authentication suites.

Safe unit checks remain:

```powershell
npm run typecheck
npm run typecheck:frontend
$env:RUN_INTEGRATION_TESTS='false'
npm test
```

Infrastructure readiness does not resolve SMTP ambiguity, unsafe worker recovery, queue reconciliation, rate limiting, Slack notification behavior, or Elasticsearch indexing consistency. Keep the email worker stopped; do not configure provider credentials or send notifications as part of this setup.

Slack and search integration adds continuous indexing and Slack outbox consumers to API/worker lifecycles. See [Slack and search integration operations](slack-and-elasticsearch.md) before deployment. The original application migration deployment is recorded in [the deployment guide](deployment-guide.md); inspect status before any future deployment.

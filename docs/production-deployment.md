# Production deployment

### Frontend styling correction — 17 December 2026

The owner observed that the hosted interface looked different from the local one. Source and dependency hashes matched, but the hosted CSS was 34,618 bytes while the local production CSS was 36,655 bytes. The Docker build log exposed the cause: Tailwind reported an empty `content` configuration because PostCSS ran from the repository root and did not load the frontend's Tailwind configuration. The hosted CSS therefore omitted generated utility classes. `apps/frontend/postcss.config.js` now points explicitly to its Tailwind config, whose content paths are resolved from that config file. No React component, API, worker, database or authentication logic changed.

The corrected Docker image was built as release `ec2-20261217-frontend-1`. The API, worker and migration image IDs were preserved from the prior release; the guarded update created an encrypted pre-update backup and restarted the application services with the reviewed frontend image. All six containers returned healthy. The public CSS asset `index-D2m79IYg.css` is 36,655 bytes and its downloaded SHA-256 exactly matches the current local production build. Public API health returned 200 with valid TLS. PostgreSQL still showed five Sent emails, and BullMQ showed five completed jobs with zero waiting, active, delayed, failed or paused. Local frontend TypeScript and production build passed; `git diff --check` passed. A fresh visual comparison in the owner's browser remains useful because automated browser access to that authenticated session is unavailable. The previously copied encrypted image archive contains the prior release; the new frontend image is currently retained on the EC2 host and can be rebuilt from the updated source if recovery needs it.

**Current deployment — 17 December 2026:** the approved existing Mumbai EC2 stack is publicly healthy over trusted HTTPS with a fresh database. Real Google login, independent Ethereal SMTP/attachments, persistence/restart recovery, concurrency, search, administrator Bull Board access, and the controlled hourly-limit/Slack provider notification have been verified. A fresh encrypted production-data backup is off-host. The owner confirmed the final browser checks, and the server recorded a new Google session and Slack connection revision. The hosted workflow is verified, subject to the operational limitations below.

### Final infrastructure and recovery check — 17 December 2026

The owner updated the restricted SSH rule to the current public IPv4. Read-only server checks at 04:17 UTC found all six Compose containers healthy: frontend/Caddy, API, worker, PostgreSQL, Redis and Elasticsearch. Each had restart count zero and `OOMKilled=false`. The instance reported 7,776 MiB RAM, approximately 5,372 MiB available, and 28 GiB free on the 38 GiB root filesystem. The backup timer was active; its 03:06 UTC run exited successfully. The public API returned HTTP 200 with certificate validation successful.

The fifth controlled quota email became **Sent at 2026-12-16T14:51:59.736Z (20:21:59 IST)** after its previously documented deferral. PostgreSQL recorded one attempt; its BullMQ job completed. The four original emails remain Sent with one attempt each. Current queue counts: five completed, zero waiting, active, delayed, failed or paused. This later send is the expected result of the restored capacity and retained rolling-window state; it was not manually resubmitted.

The verified daily encrypted PostgreSQL/Redis/configuration backup was copied off-host to the ignored `artifacts/ec2-deployment/production-2026-12-17.enc`, with its integrity metadata. The local ciphertext is 71,680 bytes and its SHA-256 matches the server metadata. The separately protected recovery key remains in the approved Windows CurrentUser DPAPI file; no plaintext backup or key was transferred or printed. The four application Docker images were separately exported, encrypted with AES-256-GCM, authenticated by decryption on EC2, then copied off-host as `ec2-20261215-2.images.enc` (401,834,033 bytes); its local ciphertext SHA-256 also matches. These backups preserve data and exact image layers, while the current Redis entrypoint fix remains in the local deployment source. A full restore of this *latest* production snapshot has not been run; an earlier isolated encrypted restore passed before live user data existed.

The owner confirmed that the final browser checks passed: automatic dashboard updates, visibility of the real alert in `#email-alerts`, Google logout and second login, and Slack disconnect and reconnect. This is **manual browser confirmation**, distinct from the automated/provider evidence above. A read-only backend query at 04:22 UTC found a new unexpired Google session created at 04:21:14 UTC, replacing the earlier session in the active-session set, and an active Slack connection at revision 4 with channel `C0CSD4DTTRQ`, up from revision 2. The application service and daily backup timer remained active; all six containers remained healthy. No full EC2 reboot or in-flight SMTP fault injection was performed, and the latest live-data backup has not been restored in a separate host.

### Live verification results — 16 December 2026

**Completed real hosted checks:** two Google-linked profiles, one active persisted session, real login round trip/session rotation, user-confirmed External / In production audience and Search Console ownership, and user-confirmed Bull Board access. The owner explicitly approved adding the original production account to the preserved administrator list. That production-only change is active in API/worker; existing administrators and all local environment files were preserved.

Both independently configured Ethereal accounts passed real Nodemailer SMTP authentication using STARTTLS on port 587. Their usernames and passwords are distinct; sender identities match the accounts, ownership matches the active user, stored credentials are encrypted, and actual public sender/Slack service payload selectors exclude secrets. Slack OAuth produced an encrypted owner-bound workspace token; real Slack auth.test succeeded with chat:write and the selected channel. These are real provider checks, not mocks. The quota alert was subsequently delivered to Slack as documented below; manual channel visibility confirmation is pending.

#### Four controlled emails and attachment integrity

The owner submitted two authenticated Compose batches with two fictional recipients each. Each email has the PNG and TXT fixtures, 70 bytes apiece. Two Schedule records, four Email records, persistent attachment bytes, four corresponding BullMQ delayed jobs and four scheduled search documents were observed before delivery. No fixture users or artificial sessions were created.

| Email | Requested UTC | Actual Sent UTC | Final status / BullMQ | SMTP attempts |
|---|---|---|---|---:|
| A1: hosted-a1@example.com | 13:35:00 | 13:51:56.571 | Sent / completed | 1 |
| A2: hosted-a2@example.com | 13:35:02 | 13:52:02.085 | Sent / completed | 1 |
| B1: hosted-b1@example.com | 13:36:00 | 13:51:56.570 | Sent / completed | 1 |
| B2: hosted-b2@example.com | 13:36:02 | 13:52:01.110 | Sent / completed | 1 |

All timestamps above are **16 December 2026**. IST is UTC+05:30, so these actual sends occurred at approximately **19:21:56–19:22:02 IST**. Delivery was intentionally held for the restart/persistence exercise, which also exposed the Redis startup defect below. This maintenance delay is not evidence of on-time uninterrupted delivery and must not be described as such. The original schedule times were preserved; the normal worker processed the overdue jobs after recovery. No emails were manually marked Sent or resubmitted.

Each email has one accepted DeliveryAttempt, a saved SMTP Message-ID/preview, a finished dispatch intent, a completed BullMQ job and a matching owner-scoped Sent Elasticsearch document. Two active jobs were observed concurrently (43 queue samples), and delivery-attempt intervals also overlapped at a peak of two. Per-sender SMTP-start gaps were **5,795 ms** and **4,602 ms**, both exceeding the required **2,000 ms**.

Real provider mailbox verification used **read-only IMAP with verified TLS 1.3 on port 993** plus the actual Ethereal HTTPS previews and raw message downloads. Both mailboxes contained two messages. Every expected Message-ID and subject/recipient combination matched exactly once; From headers matched the selected sender. All four previews and raw messages returned HTTP 200. Each MIME message contained exactly the expected two attachments, with matching filename, MIME, length and SHA-256 against the PostgreSQL bytes and original uploaded fixtures. No duplicate captures were observed. A subsequent API/worker restart preserved four Sent records with one SMTP attempt each.

| Fixture | MIME | Bytes | SHA-256 |
|---|---|---:|---|
| production-verification.png | image/png | 70 | 69fb38698b4e9671b99ed18b7b829e932f11c184d8fb5b383d7f6badd1aca205 |
| production-verification.txt | text/plain | 70 | c3426182b34c7a469bafdd3057f723cf5f732c4386ed469f36ed1ea4e7b07c10 |

POP3 port 995 timed out from this host; it is not an application dependency. IMAP 993, HTTPS 443 and required SMTP 587 were actually verified. No TLS validation was disabled. A diagnostic briefly displayed an opaque test-attachment identifier; message/attachment identifiers and linked addresses are now suppressed in preview diagnostics and excluded from this report. No SMTP password, OAuth secret, encryption key or stored credential ciphertext was printed.

#### Redis restart defect found and fixed

The controlled whole-data-service restart exposed a production packaging defect: Redis exited with code 1 because its entrypoint could not recreate /tmp/outreachos-redis.conf. On its first boot, the generated file was changed to Redis ownership; that file remained through a same-container restart. This Ubuntu host has fs.protected_regular=2, and the root startup shell's overwrite of the Redis-owned file in sticky /tmp was denied. Logs identified the exact file/permission error; OOMKilled was false. PostgreSQL and Elasticsearch recovered. This was not an attachment, SMTP, timezone or database success-commit regression.

The fix is in deployment/redis-entrypoint.sh: generate /run/outreachos-redis/redis.conf in a private root:redis directory (0750), with root:redis config ownership and 0640 permissions. Redis can read it but cannot replace it. Kernel protection remains enabled. The Redis password, AOF volume, appendfsync=always, noeviction policy and queue data were preserved. No database reset, Redis flush, volume/container deletion or manual delivery status change was performed.

The new guarded regression command node deployment/test-redis-restart.mjs --execute created a fresh no-network 128 MiB Redis test container/volume and a new test-only secret. It passed **two restarts of that same container**, persistent-key retrieval, real authenticated PING, AOF/always/noeviction checks and root:redis:640 configuration permissions. The test container was stopped and its volume/evidence retained. All **nine deployment guard tests** and whitespace checks also passed. Existing application logic and schema were unchanged; previous complete application suites remain separately reported below.

After the fix, the actual production restart exercise was repeated successfully: an encrypted pre-restart backup was verified; PostgreSQL rows and attachment-byte fingerprint were unchanged; all four Redis job hashes survived before the API restarted; API/worker returned healthy; and the normal worker completed the four original overdue jobs. The failed attempt's evidence was preserved separately as controlled-recovery-failed-redis-startup.json. Successful evidence is controlled-recovery-result.json in the private operations directory. All six containers subsequently reported healthy with no OOM events and no new automatic restart count in the latest observation.

#### Real hourly-limit / Slack provider verification

After the four accepted messages, the existing configuration service temporarily set **batch A (Ezekiel Batz)** to two emails/hour, preserving minimum delay and credentials. The owner submitted one additional authenticated Compose email to hosted-quota@example.com. Its actual requested time was **14:21:00 UTC / 19:51 IST**. The worker evaluated the sender quota at 14:21:00.112Z and persisted the deferral at **14:21:00.119Z**, approximately **119 ms after the requested time**, during uninterrupted normal operation. The email retained scheduled status with **attemptCount=0 and smtpStartedAt=null**, and nextAttemptAt became **14:51:57.908 UTC / 20:21:57.908 IST**. Redis showed two retained accepted permits and zero pending reservations. BullMQ showed **four completed jobs and one delayed job**.

The real Slack notification outbox recorded **one delivered notification, one attempt, no error, used=2 and limit=2**, with deliveredAt **14:21:01.113Z**. The production consumer records this only after actual Slack chat.postMessage returns successful HTTP and ok=true. Manual observation in #email-alerts and disconnect/reconnect are the remaining browser checks. No notification success was simulated or manually recorded.

The original **100/hour** setting was restored through the existing owned sender-configuration service; minimum delay and encrypted credentials were unchanged. Redis quota/reservations were not cleared, and the deferred job was not forced or resubmitted. Its future eligibility remains subject to the retained rolling-window policy. This intentionally deferred test record is expected behavior, not an unresolved stopped-worker failure.

### Continuation update — 16 December 2026

The owner supplied the dedicated production Google web-client JSON and Search Console HTML proof, and reported saving the production Slack callback. The client JSON was validated without printing its contents: its client and project number differ from local development, and its registered origin/callback exactly match the production hostname. After an encrypted pre-change backup and empty pending-email review, the production client ID and file-mounted client secret were installed over SSH. API and worker were recreated and returned healthy; other secrets and local configuration were preserved. No image/source rebuild was required.

Search Console proof **[googlecd72dde80080e24a.html](https://outreachos-anish.duckdns.org/googlecd72dde80080e24a.html)** is persisted in Caddy's data volume and publicly returns 200 over trusted HTTPS with the exact uploaded bytes. Keep this proof in place after verification. Google Search Console's actual Verify result remains a manual confirmation; public file availability alone is not proof that Google ownership verification completed.

Current public checks on 16 December: API health 200; anonymous session and Slack authorization endpoints 401; anonymous Bull Board 403. Google sign-in starts with 302, the **new production client ID**, the exact production callback, only `openid email profile`, and a Secure/HttpOnly state cookie. `.env` and `.env.integration` hashes remain unchanged. The owner reported a successful hosted browser login and explicitly confirmed Search Console ownership verification and External / In production status. These are manual confirmations. After SSH was restored, backend inspection confirmed one Google-linked user with name/avatar and one unexpired production session. Logout/second-login and direct authenticated browser/API verification remain outstanding.

**Recruiter access configuration:** the owner confirmed the production Google project's Audience is **External**, publishing status **In production**. Google's documented Published/External state has no test-user allowlist requirement. The existing Google authentication implementation accepts verified Google identities without an invitation, email-domain or dashboard administrator allowlist; `BULL_BOARD_ADMIN_EMAILS` restricts only Bull Board. A separate login by an account absent from the project's test-user list has not yet been confirmed. Google brand/domain verification and an employer's Workspace administrator restrictions are separate: do not claim all corporate accounts are guaranteed access. [Google publishing/access behavior](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview).

**Historical SSH access incident (resolved below):** SSH to the existing EC2 IP is intermittent while public HTTPS and API health work. After another owner rule update, one minimal SSH command actually connected and returned `SSH_CONNECTED`; subsequent operator and persistent-session attempts timed out. Detected Windows HTTPS egress changed again during these checks. A mismatched SSH security-group source is suspected, not confirmed; the exact saved /32 source was requested for comparison. The next successful SSH session should be kept open for the remaining checks. The existing AWS CLI profile has no authenticated session, so no security-group mutation was attempted. Keep port 22 restricted to the current **My IP /32**, preserving public 80/443 and avoiding broad SSH access. Worker/session/database evidence cannot be freshly inspected until a usable SSH session is established. No server outage or data loss is inferred from this SSH timeout. An automatic permission-review timeout delayed one operator attempt; the permitted retry executed, and separate minimal SSH checks confirmed the network behavior.

The latest owner-confirmed /32 update did not establish the requested persistent SSH session. This time the detected HTTPS egress still matched the source supplied by the owner; a separate raw TCP connection to port 22 timed out while public API health remained 200. Local SSH configuration targets the correct instance IP and port without a proxy override. The failure occurs before SSH authentication and is not evidence of an invalid private key. Repeated IP updates alone are insufficient to diagnose it. A comparison from the owner's regular PowerShell and confirmation of the **actually attached** security-group rule were requested to distinguish the tool's connection path, network filtering and instance access rules. No broader SSH range, key-permission change or alternative access bypass was applied.

Only ignored credential-installation/verification helpers and this documentation were changed during this continuation. No application logic, local credentials, authentication safeguards, existing data or Git history was changed. Actual hosted Google/Slack authorization, fresh SMTP account configuration and controlled delivery verification remain outstanding.

## Existing EC2 deployment: current evidence

### Host, network and storage

- Existing instance: `OutreachOS-Production`, `m7i-flex.large`, Mumbai `ap-south-1`, Ubuntu 24.04.5 LTS, x86-64, two vCPUs and 7,776 MiB reported RAM. SSH uses `ubuntu` and the owner's existing protected key; its Windows permissions were not changed. AWS CLI access was not needed.
- Public IPv4: `13.206.107.143`. No new EC2 instance, disk, Elastic IP, hosted zone, domain purchase or billing change was made.
- The existing 40 GiB gp3 root disk has about 38 GiB usable capacity. `/srv/outreachos` uses this persistent root filesystem, rather than allocating the previously proposed separate disk. Docker's data root is `/srv/outreachos/docker`. The bootstrap script requires explicit `--root-disk` selection and at least 25 GiB free; it does not format a disk. EBS encryption and DeleteOnTermination settings remain console/account checks, not host-verified claims.
- Docker Engine/Compose and checksum-verified Node 22 were installed. `vm.max_map_count=1048576`. Password SSH authentication is disabled; public-key authentication and automatic security updates were already enabled. The owner's security-group restrictions remain in place.
- Only Caddy publishes container ports, TCP 80/443. PostgreSQL 5432, Redis 6379, Elasticsearch 9200/9300, API 4000 and worker remain unpublished. PostgreSQL/Redis/Elasticsearch use an internal data network; the API/worker have a separate outbound network.
- Measured after startup/restart: 8.2 GiB disk used, roughly 30 GiB available; Elasticsearch approximately 1.41 GiB of its 2 GiB container limit, API about 58 MiB, worker 56 MiB, PostgreSQL 43 MiB, Redis 4 MiB and Caddy 13 MiB. API, worker and Elasticsearch report no OOM kills and zero automatic crash restarts. These are idle measurements, not a load/capacity guarantee. No swap or extra storage was allocated.

### Free hostname decision

The owner registered **`outreachos-anish.duckdns.org`**. Initial public DNS incorrectly pointed to the owner's connection; the owner corrected it to the EC2 IPv4. Google and Cloudflare public resolvers were checked. There is no AAAA record sending IPv6 clients to another host.

| Requirement | Finding |
|---|---|
| Free, reusable name | DuckDNS provides a free account-controlled hostname; no subscription or domain purchase. This is a third-party dynamic DNS service without an established uptime SLA. |
| Caddy / public HTTPS | **Actually verified:** trusted Let's Encrypt certificate for the exact hostname, TLS 1.3, expiry 15 March 2027; Caddy persists certificate state and renews automatically. HTTP returns 301 to HTTPS. Verified both on EC2 and from Windows without ignoring certificate validation. |
| Google redirect URI syntax | HTTPS DNS name meets Google's documented URI format; raw public IP does not. Actual Cloud Console acceptance and callback remain pending. |
| Google authorized domain / ownership | `duckdns.org` is on the Public Suffix List, so this allocated hostname is the top private domain to enter, rather than claiming ownership of `duckdns.org`. DuckDNS supports TXT records; Search Console HTML-file ownership verification is also accommodated on this server. Actual Google ownership/brand verification is not yet complete. |
| Slack OAuth | Exact same-origin HTTPS callback is supported by Slack's documented flow. Actual production authorization remains pending. |
| Cookies | Existing application emits Secure, HttpOnly, host-only session/state cookies (`SameSite=None` in production). No cross-site frontend/API split is introduced. State-cookie flags were actually inspected without printing cookie values. A real signed-in session still needs browser verification. |
| Recruiter access | Login and public information pages respond over trusted HTTPS without an account. Dashboard requires Google login. Use External Google audience; basic `openid email profile` scopes do not require sensitive-scope review. Public login, branding and organization policy behavior still require actual provider/browser verification. |
| DNS stability | The hostname can be repointed if EC2's public IP changes, preserving the OAuth origin. No automated DNS updater has been configured because the DuckDNS token was intentionally not collected. EC2 stop/start may change the non-Elastic public IP; update DuckDNS before reopening the application. Ordinary application/container restarts do not change it. |

IP-derived sslip.io/nip.io names were not selected because they do not provide this user's domain ownership/TXT control for Google brand verification. The default EC2 hostname was not relied on for public certificate issuance. Do not claim that a public wildcard-DNS name alone establishes Google domain ownership.

Sources: [DuckDNS service](https://www.duckdns.org/), [TXT/update specification](https://www.duckdns.org/spec.jsp), [Public Suffix List](https://publicsuffix.org/list/public_suffix_list.dat), [Caddy HTTPS requirements](https://caddyserver.com/docs/automatic-https), [Google redirect URI validation](https://developers.google.com/identity/protocols/oauth2/web-server#uri-validation), [Google domain/brand verification](https://developers.google.com/identity/verification/authentication-verification), [Google public app states and basic-scope exception](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview), [Slack OAuth](https://docs.slack.dev/authentication/installing-with-oauth/).

### Fresh database and secrets

Production project: `outreachos-production`; code directory `/opt/outreachos`; immutable reviewed release `ec2-20261215-2`. The first release was built before adding public OAuth information pages; the second release was built with those pages and has its own image/schema manifest.

Private configuration is `/etc/outreachos/production.env` (0600). File-mounted secrets are in `/etc/outreachos/secrets` with restrictive directory/file permissions. New random PostgreSQL admin/runtime passwords, Redis and Elasticsearch passwords, session/signing/encryption keys and backup key were generated on EC2. Only existing Google/Slack **application client settings**, certificate contact and administrator allowlist were securely transferred; no local database dump, user account, sender SMTP password, session, scheduled email, Slack access token or Google user token was transferred. Existing local `.env`, `.env.integration`, containers, data and credentials were preserved.

All seven existing Prisma migrations, including attachment storage, applied successfully to a **new** PostgreSQL volume. The historical migration `0002_phase2` retains its existing name for compatibility. Post-migration and post-restart queries confirmed zero users/emails; initial checks also confirmed zero sessions, senders, attachments, Slack connections and delivery attempts. Seven migration rows are finished. No seed users, synthetic authenticated sessions or authentication bypasses were created.

PostgreSQL uses a separate restricted runtime account. Redis reported `PONG`, AOF enabled, `appendfsync=always`, `maxmemory-policy=noeviction`; it initially had zero keys before application queue metadata was initialized. Elasticsearch 8.19.26 has authenticated application access, a green single-node cluster and the persistent `outreachos-emails-v2` index with zero documents. Single-node replicas are zero. Attachment bytes remain in PostgreSQL and are shared by the API/worker through the existing schema; no temporary container filesystem is used as attachment storage.

### Initial infrastructure verification on the actual host

| Check | Result |
|---|---|
| PostgreSQL / Redis / Elasticsearch | Healthy with persistent named volumes |
| All six production containers | API, worker, frontend/Caddy, PostgreSQL, Redis, Elasticsearch healthy |
| Production image builds | API, worker, migration operator and frontend built on EC2; backend compilation and frontend production build passed |
| Public HTTPS / HTTP redirect | Trusted certificate; HTTPS 200; HTTP 301 to the correct HTTPS origin |
| `/login`, `/about`, `/privacy`, `/terms` | 200 over public HTTPS; production JavaScript asset also 200, without a localhost API URL; CSP/nosniff/frame-denial headers present |
| `/api/health` | 200 |
| Anonymous `/api/auth/me`, `/api/senders`, `/api/emails` | 401 |
| Anonymous `/admin/queues` | 403; administrator allowlist preserved |
| Google sign-in entry point | 302 to Google, only basic identity scopes, Secure/HttpOnly state cookie; this is **not** completed Google OAuth |
| Search Console proof path | Dedicated static route; missing proof returns 404, rather than the SPA or an auth bypass |
| Ethereal outbound network | Port 587, advertised STARTTLS and trusted TLS 1.3 handshake passed; no SMTP AUTH or send claimed yet |
| Pending-work review | Zero database emails, senders and attempts; waiting/active/delayed/completed/failed email queue counts all zero; queue not paused |
| Worker startup | Explicitly approved worker enabled after empty-work review; concurrency remains 2 |
| API and worker restart | Gracefully restarted and returned healthy; zero users/emails and all seven migrations preserved. This does not yet establish in-flight SMTP recovery. |
| Boot recovery | `outreachos.service` enabled and active; Docker/container restart policies configured; no full host reboot performed |
| Backup | Encrypted PostgreSQL/Redis/configuration backup authenticated/decrypted and archive-checked on EC2; daily timer enabled for approximately 03:00 UTC with jitter |
| Deployment guard tests | 9/9 passed this deployment; Caddy configuration validation and Git whitespace checks passed |

The table above records the initial infrastructure checkpoint, before the live provider verification described earlier. The previous isolated regression evidence remains applicable to unchanged application logic: 135 unit tests, 82 guarded integration tests, 16 supported production-browser tests, TypeScript checks, frontend build and encrypted recovery smoke passed before EC2 deployment. These are **local automated results**, not a substitute for hosted OAuth/SMTP/Slack verification. The production smoke fixture refuses real production targets and was not bypassed.

The owner explicitly approved an encrypted off-host backup in ignored `artifacts/ec2-deployment`. The 61,440-byte encrypted archive and metadata were downloaded; the local ciphertext SHA-256 matches the backup metadata. Its recovery key is stored separately as `backup-key.dpapi`, protected with Windows CurrentUser DPAPI and entropy label `OutreachOS EC2 backup key v1`; DPAPI recovery was validated without disclosing or writing the plaintext key. No plaintext backup was written locally. Recovery of that protected key depends on this Windows user/profile; it is not a portable plain-text recovery key. An initial automatic approval rejection was respected, and transfer occurred only after the destination/payload were explicitly approved. Daily backups remain on EC2; off-host synchronization is not automated. Monitor retention and disk growth; backups on this same root disk alone do not survive disk/instance loss.

### Restored operator session and live preflight — 16 December 2026

The owner demonstrated successful normal PowerShell SSH access after changing connection networks. A persistent operator SSH session was then established and retained for subsequent checks. All six containers were freshly confirmed running/healthy; only Caddy publishes 80/443. PostgreSQL, Redis AOF always/noeviction, authenticated green Elasticsearch and the boot/backup units passed. Queue waiting/active/paused/delayed/completed/failed counts were all zero. Current idle memory was approximately API 66 MiB, worker 59 MiB, PostgreSQL 44 MiB, Redis 4 MiB, Caddy 16 MiB and Elasticsearch 1.44 GiB.

Read-only backend evidence confirmed one Google-linked user with name/avatar, one unexpired session, zero senders, zero emails/attempts and no Slack connection. The current Google account is outside the copied Bull Board administrator allowlist. A production-only allowlist addition was proposed for explicit approval; no administrator access was granted automatically. The owner was asked to complete normal hosted Slack OAuth/channel selection and enter two independent Ethereal accounts through Sender settings. A real-session metadata baseline (no cookies or token hashes) was recorded privately for subsequent logout verification. Newly generated small PNG/TXT attachment fixtures remain ignored locally; no production test email has been scheduled yet.

### Public URLs and remaining manual provider configuration

Base origin: **`https://outreachos-anish.duckdns.org`**. User-facing login: `/login`; protected dashboard: `/dashboard`; administrator Bull Board: `/admin/queues`.

Complete the provider steps together in a normal browser. Do not remove existing localhost settings, rotate existing secrets or paste secrets/codes into chat. No native-browser security restriction is bypassed.

1. **Google production project/client:** [Google Auth Platform clients](https://console.cloud.google.com/auth/clients), [Branding](https://console.cloud.google.com/auth/branding), [Audience](https://console.cloud.google.com/auth/audience). Google's policies call for separate development and production projects; the owner supplied a dedicated production project/client, which is now installed without replacing local credentials. Web application origin: `https://outreachos-anish.duckdns.org`; redirect URI: `https://outreachos-anish.duckdns.org/api/auth/google/callback`. Basic scopes only: `openid`, `email`, `profile`. Confirm External audience and the production publishing state for recruiter access, subject to Google's review requirements. The client JSON remains ignored at `artifacts/ec2-deployment/google-production-client.json`; do not share its contents. The initial provisional app settings on EC2 have been replaced by this production client. [Google environment separation policy](https://developers.google.com/identity/protocols/oauth2/production-readiness/policy-compliance).
2. **Google app/domain details:** authorized domain `outreachos-anish.duckdns.org`; home page `https://outreachos-anish.duckdns.org/about`; privacy `https://outreachos-anish.duckdns.org/privacy`; terms `https://outreachos-anish.duckdns.org/terms`. Use the owner's real support/developer contact address. [Search Console](https://search.google.com/search-console): add URL-prefix property `https://outreachos-anish.duckdns.org/`, download its HTML verification file to ignored `artifacts/ec2-deployment/`. The operator can place that public proof in Caddy's persistent `/data/site-verification`, after which the owner clicks Verify. Do not paste OAuth codes or credentials. If Google requires DNS verification instead, DuckDNS supports TXT; complete that account-authorized step rather than claiming ownership of the parent domain. Brand verification is separate from sensitive-scope review and may remain pending.
3. **Slack:** [Slack app management](https://api.slack.com/apps) → existing OutreachOS app → OAuth & Permissions → add and save `https://outreachos-anish.duckdns.org/api/auth/slack/callback`. Keep the localhost redirect. Existing `chat:write` is requested by this implementation; `channels:read` may remain configured but the application takes the channel ID manually. Keep the bot in `#email-alerts`. Do not enable PKCE or change Google configuration to work around Slack errors.
4. **Actual hosted workflow:** once provider settings and server-only client installation are complete, sign in through the hosted login page, verify refresh/profile/logout/second login, then connect Slack in hosted Workspace settings and select `C0CSD4DTTRQ` for `#email-alerts` (confirm it is still the intended channel). Fresh production has no imported workspace tokens or SMTP accounts. Enter the independent Ethereal accounts through hosted Sender settings: `smtp.ethereal.email`, 587, STARTTLS. No default SMTP `.env` account is required.

The initial hosted checklist covered real Google sessions, both SMTP logins, attachment acceptance/integrity, status commits, BullMQ, search, limits/concurrency, Slack, dashboard refresh, Bull Board and restart/duplicate checks. Completed evidence is recorded in the live-results section above; final manual observations remain pending. No local Uncertain email was migrated or resubmitted. The initial infrastructure-only checkpoint sent no messages; the subsequent live run captured four controlled test emails and retained one expected quota deferral.

### Operations and costs

Run these on EC2 from `/opt/outreachos` (configuration/secrets remain outside source):

```bash
sudo systemctl status outreachos.service outreachos-backup.timer
sudo docker compose --env-file /etc/outreachos/production.env -f /opt/outreachos/docker-compose.production.yml --profile delivery ps
sudo node deployment/manage.mjs validate --env /etc/outreachos/production.env
sudo node deployment/manage.mjs backup --env /etc/outreachos/production.env --execute --approved
sudo systemctl restart outreachos.service
# Stops application producers/worker/frontend, preserving all data volumes:
sudo systemctl stop outreachos.service
sudo systemctl start outreachos.service
```

For updates, build a **new immutable release ID**, validate, then use the guarded `update` action, which backs up first. Never rebuild an existing release tag or use `down -v`, database reset, Redis flush or index deletion. Rollback requires compatible schema and exact recorded image IDs. The daily backup briefly quiesces API/worker producers; schedule it outside demonstrations. Source bundles must include `scripts/build-frontend.mjs` as well as application, Prisma and deployment files.

The 8 GiB Compose allocation remains API 512 MiB, worker 768 MiB, PostgreSQL 768 MiB, Redis 256 MiB (192 MiB maxmemory), Elasticsearch 2 GiB (1 GiB heap), Caddy 128 MiB, plus temporary 512 MiB migration operator and host overhead. Only the existing 40 GiB disk is billed; the earlier 80 GiB model is historical. Using the earlier **unverified planning** Mumbai compute rate $0.1008/hour, gp3 $0.0912/GiB-month and public IPv4 $0.005/hour yields approximately $80.88 per 730-hour month before tax, excess transfer or other account usage, or about 37.6 days from an untouched $100 balance. This is not a new authenticated AWS quote or credit-balance check. No additional paid infrastructure was provisioned. [AWS pricing](https://aws.amazon.com/ec2/pricing/on-demand/), [EBS](https://aws.amazon.com/ebs/pricing/), [Public IPv4](https://aws.amazon.com/vpc/pricing/).

Modified for this EC2 continuation (including the verified restart fix): `deployment/bootstrap-ubuntu.sh` (explicit existing-root-disk option), `deployment/redis-entrypoint.sh`, `deployment/test-redis-restart.mjs`, `deployment/Caddyfile`, `deployment/Dockerfile.frontend`, `deployment/public/about.html`, `deployment/public/privacy.html`, `deployment/public/terms.html`, and this report. Private transfer/backup artifacts are ignored. Existing application source, schemas/migrations, API contracts, authentication/delivery safeguards and Git history were not changed.

**Status:** server infrastructure and real Google/SMTP/attachment/queue/search/restart checks have passed. Actual Slack provider acceptance and quota deferral also passed; final browser observations and final backup/health handover are still being completed. Preserve the distinction between provider/backend evidence and manual browser confirmation.

## Historical assessments (superseded by approved existing EC2 deployment)

The following sections preserve the earlier provider and authentication assessments. Their old recommendations, regions, proposed disk sizes and statements that nothing was deployed are historical, not current deployment instructions.

## Historical AWS assessment

Assessment date: 15 December 2026. Target: one Linux EC2 instance running OutreachOS with Docker Compose. This document records the initial read-only assessment and subsequent production packaging preparation. No AWS infrastructure has been deployed.

**Historical AWS proposal:** one 8 GiB `m7i-flex.large` with Ubuntu 24.04 and Docker Compose. The account is a Builder ID project assigned to **Sydney (`ap-southeast-2`)**; the earlier Mumbai preference is superseded as an assumption. Sydney eligibility, quota and permissions require authenticated checks. Estimated low-traffic Sydney cost is **$100.71/month, approximately $3.31/day**, or roughly **30 days** from $100. A single host is a single failure domain, not a highly available platform.

The user reports a Free plan, $100 remaining credits and trial expiration on **15 June 2027**. The balance and expiration were user-reported and await API verification. AWS CLI is now installed and a named browser-login flow has been started. No AWS resources, IAM identities, access keys, plan upgrades or chargeable workloads were created. The initial assessment changed only this document; production packaging files added afterward are described below.

## Current AWS Builder ID project authentication

The account owner clarified that this account uses the **new AWS Builder ID / Projects experience**, not classic root/IAM console access. It has an active Free plan, $100 credits and one project named **New Project**. Project Settings shows **Sydney (`ap-southeast-2`)** and manages the automatically configured organization/Identity Center. This supersedes the initial root-login assumption. **Do not follow the earlier IAM-user/Identity Center setup recommendation.** No IAM user, access key, identity-source change, organization change, advanced-feature activation or plan upgrade was performed.

AWS assigns a home Region to each project. Its documentation says regional resources are hosted there; changing contact details does not change that Region. Therefore Mumbai is not an approved or assumed-available target for this project. Sydney is the provisional deployment Region, pending authenticated read-only checks and later deployment approval. An API listing a Region as enabled is not proof that project policies permit deployment there. [Project Regions](https://docs.aws.amazon.com/accounts/latest/reference/project-regions.html).

### Installation and temporary sign-in

The initial assessment found no CLI or default local profile/cache. Two automated official-installer attempts were blocked on Windows administrator authorization. The user then completed installation manually; **AWS CLI v2.44.0** was verified locally. The downloaded official MSI's Amazon signature was validated. No access keys were created.

The selected profile is **`outreachos`**. Its nonsecret Region setting is `ap-southeast-2`. Browser authorization was initiated with:

```powershell
& 'C:\Program Files\Amazon\AWSCLIV2\aws.exe' login --profile outreachos --region ap-southeast-2 --no-cli-pager
```

Complete sign-in using the existing Builder ID identity, select **New Project**, complete the identity provider's MFA/confirmation and approve CLI access. Use the existing project rather than signing up again, adding an IAM/root session, creating another project or changing advanced settings. Keep authorization URLs, codes, cached tokens and passwords private. The CLI stores and refreshes temporary credentials; profile names alone do not prove the connected account. [Official project connection workflow](https://docs.aws.amazon.com/accounts/latest/reference/connect-ai-coding-tool.html), [CLI sign-in](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html).

If the browser does not show the project, use AWS Settings → New Project → Create and manage cloud infrastructure → Use your AWS credentials with AI coding tools. Share only nonsensitive setup instructions, not credential output. No AWS MCP/Agent Toolkit installation is necessary for the read-only CLI checks in this repository. Do not activate advanced features to work around a login error.

**Authentication status: the user confirmed browser authorization and registered Builder ID MFA, but the CLI authorization expired before a session was cached.** A subsequent profile check found no `login_session`; no successful STS identity check has been recorded. A fresh, coordinated browser authorization is required. MFA registration is user-confirmed, rather than inferred from an STS ARN. Account permissions, credits, EC2 eligibility and quotas remain unverified.

### Read-only project checks

After authorization, run the prepared checker (PowerShell 7.2+):

```powershell
./deployment/aws-readiness.ps1 -Profile outreachos -Region ap-southeast-2
```

It runs only Get/Describe/List API operations. It rejects an unexpected root identity, records an account fingerprint rather than publishing the account ID/ARN, and retains errors privately with sanitized status codes. It checks the account name where permitted, Free plan state/remaining credits/expiration, `m7i-flex.large`/`c7i-flex.large` specifications and eligibility, AZ offerings, standard On-Demand vCPU quotas, Canonical Ubuntu 24.04 x86-64 AMIs, and read-only EC2 access in Sydney and Mumbai. Free Tier billing uses its global endpoint separately from the deployment Region.

Successful Describe calls establish only those read permissions, not permission to provision. Even a successful Mumbai Describe does not override the project's documented home-Region restriction. No RunInstances, provisioning dry run, policy simulation requiring altered permissions, quota increase, plan upgrade or resource mutation is attempted. Effective write permissions and launch capacity remain unverified until an approved deployment preflight. [EC2 quotas](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-resource-limits.html).

Results are saved in ignored `artifacts/aws-readiness/results.json`. Private browser-login output and caches must not be committed or pasted into reports. Existing Windows application credentials and `.env.integration` remain untouched.

## Instance eligibility, Regions and costs

AWS's current EC2 Free Tier documentation lists `c7i-flex.large` and `m7i-flex.large` as eligible. The first has 2 vCPUs/4 GiB; the second has 2 vCPUs/8 GiB. Both use x86-64, avoiding a new ARM/Prisma image compatibility task. Eligibility is not a zero-price allowance: usage consumes credits. `t3.medium`, `t3.large`, `t4g.medium` and `t4g.large` must not be assumed eligible merely because they are often recommended as inexpensive EC2 sizes. [Current eligible types](https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-free-tier-usage.html), [C7i family](https://aws.amazon.com/ec2/instance-types/c7i/), [M7i family](https://aws.amazon.com/ec2/instance-types/m7i/).

AWS publicly lists both Flex families in Mumbai, Singapore and N. Virginia. Actual account permissions, available size/AZ, AMI eligibility and launch capacity are pending authenticated checks. For a project-based account, its assigned Region can further restrict this choice. [Regional availability](https://aws.amazon.com/about-aws/whats-new/2025/03/amazon-ec2-c7i-flex-m7i-flex-instances-additional-regions/).

### Estimate assumptions

- USD, Linux shared-tenancy On-Demand, 24 hours/day; 730 hours/month. No Windows/RHEL license, commitments, Savings Plans or Spot interruption risk.
- 80 GB total gp3 allocation: proposed 20 GB OS + 60 GB persistent data in the same AZ. Baseline IOPS/throughput only. This is an initial capacity estimate, not a measured retention requirement.
- One public IPv4/EIP at $0.005/hour: **$3.65/month**. A retained idle EIP is still charged. [IPv4 pricing](https://aws.amazon.com/vpc/pricing/).
- gp3 regional planning rates: Virginia $0.08, Mumbai $0.0912, Singapore $0.096 per GB-month. Storage alone is $6.40/$7.30/$7.68 monthly. Storage is billed for allocated capacity, not just application bytes. [EBS pricing](https://aws.amazon.com/ebs/pricing/), [regional gp3 rate comparison](https://clowdey.ai/aws-bill/ec2/ebs-volumeusage-gp3/), [Singapore gp3 rate](https://beamreach.ai/docs/aws-usage-types/ec2/ebs-volumeusage-gp3.html).
- **$2/month planning allowance** for a small retained backup footprint, limited requests and logging. This is a budget estimate, not an AWS fixed-price bundle; retention/attachment growth can exceed it.
- Assume low traffic within AWS's shared 100 GB/month outbound Internet allowance, subject to account applicability and other services' usage. Inbound traffic is not charged by EC2. Overage, cross-Region traffic and restores are excluded. [EC2 transfer pricing](https://aws.amazon.com/ec2/pricing/on-demand/).
- Use an existing domain and external DNS at no incremental cost. New domain registration, optional Route 53 zone/query fees, taxes/GST, support plans, additional monitoring, registry storage and substantial data growth are excluded and would need additions to the estimate. TLS certificate issuance via Let's Encrypt has no AWS certificate-service charge.

Published instance rates were checked against current comparison tables; these are **estimates rather than an authenticated AWS quote**. Mumbai's 8 GiB rate is rounded to $0.1008/hour. Reprice in the AWS calculator/console before approval. [C7i-flex regional rates](https://comparecloudservices.com/providers/aws/services/amazon-ec2/pricing/c7i-flex-large), [Singapore C7i-flex cross-check](https://aws-pricing.com/ap-southeast-1.html), [M7i-flex regional rates](https://comparecloudservices.com/providers/aws/services/amazon-ec2/pricing/m7i-flex-large), [AWS-published N. Virginia M7i-flex example](https://builder.aws.com/content/3BlPcDGddaB6WkPvUf1LIy1rzIm).

| Region | Instance | RAM | Compute/hour | Compute/month | Estimated total/day | Estimated total/month | $100 duration |
|---|---|---:|---:|---:|---:|---:|---:|
| N. Virginia `us-east-1` | c7i-flex.large | 4 GiB | $0.08479 | $61.90 | $2.43 | $73.95 | 41.1 days |
| N. Virginia `us-east-1` | m7i-flex.large | 8 GiB | $0.09576 | $69.90 | $2.69 | $81.95 | 37.1 days |
| Mumbai `ap-south-1` | c7i-flex.large | 4 GiB | $0.08479 | $61.90 | $2.46 | $74.84 | 40.6 days |
| Mumbai `ap-south-1` | m7i-flex.large | 8 GiB | $0.10080 | $73.58 | $2.84 | $86.53 | 35.2 days |
| Singapore `ap-southeast-1` | c7i-flex.large | 4 GiB | $0.09780 | $71.39 | $2.79 | $84.72 | 35.9 days |
| Singapore `ap-southeast-1` | m7i-flex.large | 8 GiB | $0.11970 | $87.38 | $3.31 | $100.71 | 30.2 days |

Formula: total/month = hourly compute × 730 + gp3 GB × regional rate + $3.65 IPv4 + $2 allowance. Total/day = total/month × 24/730. Credit days = 100 ÷ total/day; displayed daily values are rounded after calculation.

The Mumbai/US/Singapore comparisons are historical pricing comparisons, not permitted Region claims for the current project. Mumbai would offer lower expected latency for an India-based user if separately permitted. The 8 GiB Mumbai choice costs approximately $11.69/month more than 4 GiB, buying important memory headroom. Flex instances have baseline CPU behavior and should still be monitored; their advertised peak CPU capacity is not a continuous-performance promise. [Flex characteristics](https://aws.amazon.com/ec2/instance-types/m7i/).

### Credit lifetime and shutdown costs

The reported June 2027 expiration is an upper bound, not six months of this stack for $100. Continuous operation exhausts the modeled balance in about 30–41 days. Do not count the possible additional $100 until actually earned; this assessment performs no earning activities. Free plans end when credits run out or their time limit is reached; export data/backups before that point. A Free plan is appropriate for this demonstration, not a continuity commitment. [Free Tier rules](https://docs.aws.amazon.com/en_en/awsaccountbilling/latest/aboutv2/free-tier.html).

For Mumbai 8 GiB, running eight hours daily while retaining EBS/EIP gives roughly $37.47/month and 81 days from $100; four hours daily gives about $25.21/month and 121 days. These estimates still retain the full storage, IPv4 and allowance costs. Stopping the instance stops compute charges but not persistent volumes, snapshots or a retained EIP. Stopping also makes the application unavailable and postpones scheduled deliveries. Shutdown must drain SMTP attempts gracefully; it is not a way to cancel delivery uncertainty. No shutdown schedule was configured.

## Original repository readiness audit (before production packaging)

Source inspection included current Compose, package/lock files, TypeScript/build configuration, Prisma schema/migrations, authentication middleware/routes, SMTP transport/credential storage, Redis clients, delivery worker, search outbox and attachment storage. Historical documents were read with their dates in mind; current source and the subsequent live verification supersede old statements that OAuth/SMTP were unconfigured.

| Area | Current finding | Required before deployment |
|---|---|---|
| Container packaging | Compose defines only PostgreSQL, Redis and Elasticsearch. No application Dockerfile or `.dockerignore` found. | Separate production Compose, application image, static frontend/proxy image/config and secret-safe build context. Do not replace local Compose. |
| Node runtime/build | `npm run build` emits backend and tests under `dist/`; frontend uses Vite. Local Node is 22.11.0. No production start scripts. | Patched supported Node 22 base; reproducible Linux build with lockfile; run compiled `dist/apps/backend/src/server.js` and `worker.js` separately, without watch/tsx or test runners. Verify paths in the image. |
| Prisma | Seven migrations, including durable attachments. Native client generated locally for Windows. | Generate client inside the matching Linux image; retain schema/migrations/package.json for runtime root resolution; migration tooling in a separate one-shot image/stage. |
| Frontend | `VITE_API_URL` falls back to localhost:4000. Vite preview is the local production-asset viewer. | Build with the public HTTPS origin; use a real static server with SPA fallback. Never put secrets in VITE variables or use Vite dev/preview as the public server. |
| Runtime configuration | Production validation requires HTTPS/secure cookies. Compose service credentials are development defaults. | Independent ignored/server-side production environment and strong infrastructure passwords; container DNS addresses. Preserve cryptographic keys if importing encrypted data. |
| Database/attachments | PostgreSQL stores users, sessions, schedules, attempts/outboxes and attachment BYTEA data. | Persistent encrypted volume, retention/disk monitoring, verified database backup/restore and migration procedure. No attachment temp-directory/S3 rewrite required. |
| Redis/BullMQ | Existing AOF always-fsync, named volume, deterministic job identity and safety mechanisms. | Password/ACL, no-eviction, persistent volume, bounded memory and recovery checks. Keep queue/prefix/key identities compatible with any copied data. |
| Elasticsearch | 8.19.26 image, 512 MiB heap/1.5 GiB limit, single-node, security disabled locally. | Internal-only authenticated deployment, host kernel tuning, explicit heap/limit and replicas=0 for one node. Preserve the versioned index/mapping. |
| HTTPS/network | No public proxy/TLS/host bootstrap or production security groups. | Public DNS/TLS, only 80/443 exposed, administrative access via SSM, internal data/application ports. |
| Health | `/api/health` returns a simple process liveness response. | Distinct dependency readiness checks and operational worker/queue/outbox monitoring. An HTTP 200 here alone is not a delivery-health test. |
| Dependency security | Fresh `npm audit --omit=dev --json`: 4 high entries: prisma, @prisma/config, deepmerge-ts, effect; no moderate/critical entries. | Review before public exposure; follow-up remediation needs its own approved change/testing. Existing report discusses reachability limits; do not call the dependency tree vulnerability-free. |
| Reliability | Subsequent live JPEG emails committed Sent; 16-browser/135-unit/8-attachment/24-delivery checks passed in the earlier verification. Original two-file email remains Uncertain. | Preserve post-acceptance no-resend, leases, sender gates and idempotency. These are prior local results, not EC2/Linux validation performed in this audit. |
| Operations | No production image rollout, monitoring/retention automation, off-host backups or tested production restore. | Reproducible deployment/rollback and boot ordering; test a restore in an isolated target before relying on it. |

The four dependency entries are advisory package entries, not four independent exploitable application endpoints. No package upgrade, build, migration or test suite was run as part of this read-only audit; only the audit registry request was made. It creates no AWS workload or credit consumption.

## Proposed architecture

```mermaid
flowchart TD
  Browser[Browser / Google and Slack OAuth redirects] -->|HTTPS 443| Proxy[Caddy: TLS + static React assets]
  subgraph EC2[One EC2 Linux instance]
    Proxy -->|/api/* and /admin/queues*| API[Compiled Node API]
    API --> PG[(PostgreSQL 16 + attachment bytes)]
    API --> Redis[(Redis 7 AOF + BullMQ)]
    API --> ES[(Elasticsearch 8)]
    Worker[Compiled Node delivery worker] --> PG
    Worker --> Redis
    Worker --> ES
  end
  Worker -->|STARTTLS 587| Ethereal[Ethereal capture accounts]
  API -->|HTTPS| Providers[Google / Slack]
  Worker -->|HTTPS| Providers
  PG -. encrypted backups .-> Backup[Off-host backup storage]
```

All application hosting, data services and scheduling remain on the single EC2 instance. Off-host backup storage is a durability accessory, not a second application host; an encrypted S3 bucket is the proposed AWS option, subject to later approval. Keeping the only backup on the same EC2/EBS failure domain is insufficient.

Use a supported x86-64 Linux LTS AMI and Docker Engine/Compose v2, pinned application/image versions, restart policies and a systemd-managed Compose project. No ALB, NAT Gateway, managed databases, OpenSearch service or Kubernetes is needed for this scope. A public subnet plus one stable public IP keeps costs low; the application/database ports remain internal.

Proposed initial 8 GiB container limits: Elasticsearch 2 GiB (1 GiB JVM heap), PostgreSQL 768 MiB, Redis 256 MiB, API 512 MiB, worker 768 MiB, proxy 128 MiB. Leave the remainder for Linux, filesystem cache, Docker and peaks. Begin with worker concurrency 2 and the existing minimum intervals/hourly caps, then measure before raising concurrency. These are initial budgets, not capacity guarantees. Build/test off the instance rather than combining compilers, browsers and deliveries on this host.

A 4 GiB host may support a very small demo with tighter limits and the existing 512 MiB ES heap, but leaves little room for indexing, attachments and PostgreSQL under load. Swap is not a substitute for delivery headroom; avoid aggressive swapping of Elasticsearch. The 8 GiB recommendation is based on combined service requirements and observed local resource sensitivity, not a claim that memory caused the historical commit incident.

## Production configuration requirements and implementation rationale

### Docker, host, secrets and HTTPS

- Add a production-only Compose file after approval: proxy/frontend, API, worker, PostgreSQL, Redis and Elasticsearch. Use explicit production project/volume names, health dependencies, logging size/retention limits and persistent proxy certificate state. Do not expose 4000/5173/5432/6379/9200 publicly.
- Add `.dockerignore` before any build/upload: exclude `.env`, `.env.*` except the example, `.git`, `.aws`, `artifacts`, backups, logs, local node_modules and test outputs. `.gitignore` alone does not protect Docker build contexts. Avoid baking secrets into layers/build arguments or publishing private diagnostic evidence.
- Build Node/Prisma on Linux with matching glibc/OpenSSL, `npm ci` and client generation. Preserve runtime package.json and `prisma/schema.prisma`: `repositoryRoot()` explicitly searches for both. Migration CLI is a dev dependency, so an omit-dev runtime alone cannot be assumed to contain it. Runtime should contain only required application dependencies and the generated Linux client; scan the actual images.
- Non-root app/proxy processes where supported, minimal capabilities, no privileged app containers or mounted Docker socket. Protect secret files with host permissions; restrict Docker-group access. Application schemas currently read environment variables, not `_FILE` secrets, so do not invent unsupported names. Inject environment securely or design a reviewed entrypoint; no source change is being made here.
- Encrypt EBS using an AWS-managed key, retain the data volume on termination, mount it before Docker starts and keep data volumes on that filesystem. A missing mount must fail startup rather than create fresh empty databases on the root disk. Proposed 20/60 GB split is included in the cost table.
- Security group: 80/443 Internet ingress only; no public SSH by default. Use SSM with a narrowly scoped instance role/managed SSM permissions, IMDSv2, and outbound HTTPS/DNS/time access. Host backup permissions should be limited to the backup destination. No static AWS keys belong in application containers. Provisioning those roles is deferred.
- Caddy should serve the compiled SPA, proxy `/api/*` and `/admin/queues*` without stripping paths, retain cookies/Origin and sanitize forwarded headers. Supply valid HTTPS DNS before enabling secure cookies. Add suitable headers and test CSP with Google avatar URLs and blob image previews. HSTS follows successful TLS validation.
- Configure adequate request limits for 5 MiB binary uploads plus overhead and reasonable timeouts; the attachment API accepts individual files, not one 10 MiB multipart body. Disable response caching on authentication and private attachment paths. Keep application CORS/origin enforcement and Bull Board authentication.
- `stop_grace_period` must allow accepted SMTP work to settle and commit; use graceful SIGTERM and process draining. Do not use force-kill during SMTP or restart the worker as a health probe. Set host time synchronization and disk-space alerts.

### Environment mapping (proposed values, no secrets)

Replace `app.example.com` with the approved hostname. These are future server settings; the local `.env` and `.env.integration` remain unchanged.

| Variable | Production requirement |
|---|---|
| NODE_ENV / PORT | `production` / `4000`, internal API listener |
| FRONTEND_ORIGIN | `https://app.example.com`, exact origin without extra path |
| VITE_API_URL | `/` at frontend build time in the production image, producing same-origin relative API paths; no localhost dependency |
| COOKIE_SECURE | `true`; current code explicitly sets Secure and SameSite=None in this mode |
| DATABASE_URL | PostgreSQL URL using service hostname `postgres:5432`, production account/password, appropriately bounded connection_limit per API/worker |
| REDIS_HOST / REDIS_PORT / REDIS_PASSWORD | `redis` / `6379` / secret matching server configuration |
| ELASTICSEARCH_URL | Internal `http://elasticsearch:9200` on a private Docker network, or HTTPS with validated CA if configured |
| ELASTICSEARCH_USERNAME / PASSWORD | Dedicated authenticated cluster credentials; never expose ES publicly |
| ELASTICSEARCH_INDEX | Preserve `outreachos-emails-v2` if migrating existing index/data |
| QUEUE_NAME / RATE_LIMIT_NAMESPACE | Preserve `outreachos-emails` / `outreachos:limits:v3` for copied queue state; no compatibility renaming |
| WORKER_CONCURRENCY | Proposed initial 2, with current delay/hourly caps and fencing logic preserved |
| GOOGLE_REDIRECT_URI | `https://app.example.com/api/auth/google/callback` |
| SLACK_REDIRECT_URI | `https://app.example.com/api/auth/slack/callback` |
| GOOGLE_CLIENT_ID / SECRET; SLACK_CLIENT_ID / SECRET | Existing approved clients with additional production redirects, or separately approved production clients; server-only |
| SESSION_SECRET / SMTP_ENCRYPTION_KEY / TOKEN_ENCRYPTION_KEY | Strong protected secrets. Existing encryption keys must accompany any imported encrypted sender/Slack data; do not silently regenerate them. |
| BULL_BOARD_ADMIN_EMAILS | Explicit intended Google administrators; no authentication bypass/public queue dashboard |
| ETHEREAL_* | Retain Ethereal-only host/587/STARTTLS. Optional environment account may remain unset when independent saved sender accounts are used. |
| SLACK_NOTIFICATION_CHANNEL | Legacy unused fallback; use the saved owner-scoped channel connection, not a new environment-wide destination |

### PostgreSQL and attachments

Keep PostgreSQL 16 with a named persistent volume, unique database password, readiness checks and a bounded total connection budget. Keep 5432 on the internal data network; no public binding. Back up with a compatible PostgreSQL client and test restore into a separate target. Migration execution must be a one-shot, reviewed `prisma migrate deploy`; never use reset or db push as deployment initialization over existing data.

Do not run `scripts/application-prisma.mjs deploy` against EC2: its guard intentionally targets the original localhost database and requires an empty application. A reviewed production-targeted migration mechanism is needed. Retain already-applied migrations unchanged, including historical `0002_phase2`.

Attachments already live in PostgreSQL as bytes with owner/hash/size/type metadata and schedule relations. API and worker share them through the database; no shared upload directory, S3 attachment migration or extra filesystem mount is needed. Backups include attachment content and must preserve encryption keys separately and securely. Monitor database growth: scheduled attachments have no automatic deletion policy. File signatures are checked, but antivirus scanning is not implemented.

### Redis and delivery safety

Maintain AOF persistence with `appendfsync=always` and a durable named volume. Configure a secret password/ACL and `maxmemory-policy noeviction`; allow sufficient memory below the container limit for AOF rewrite/copy-on-write. Never use eviction or flush/reset as queue maintenance. All API and worker containers must resolve the same Redis/database, queue name, rate namespace and PostgreSQL source of truth.

Retain deterministic job IDs, queue intents, attempt fencing, claim heartbeats, sender gates and the post-SMTP Uncertain boundary. Existing Uncertain rows are not to be resent or relabeled Sent. Monitor delayed/waiting/failed work and durable queue/index/Slack outbox lag. Bull Board remains at `/admin/queues` behind its existing administrator check and HTTPS proxy.

### Elasticsearch

Pin the compatible 8.19.26 image initially, single-node discovery, explicit memory budget and authenticated internal access. Review updates separately. Configure `vm.max_map_count=1048576` on the Linux host for the deployed version; do not depend on Windows Docker's current host setting. Set the single-node index replica count to zero after reviewed initialization so green health is meaningful; automatic mapping creation alone does not establish this setting. Preserve the current index and mappings. [Elastic host requirements](https://www.elastic.co/docs/deploy-manage/deploy/self-managed/vm-max-map-count).

PostgreSQL/outboxes remain the authoritative source for delivery outcomes. A search rebuild can use the existing owner-scoped reindex workflow; index failure must not trigger SMTP replay. Use an appropriate backup/rebuild plan rather than deleting indexes during deployment.

### Google OAuth, Slack OAuth and SMTP

- Google: add the exact HTTPS JavaScript origin and callback shown above to the Web application client, retaining localhost entries for local use. Update allowed application domains/consent configuration as needed. Testing-mode users and any publication/verification requirement still apply; configure them in the provider console manually. Validate real consent, callback, secure-cookie session, refresh/logout and protected access on the new origin. Do not change scopes from `openid email profile`. [Google web-server OAuth](https://developers.google.com/identity/protocols/oauth2/web-server).
- Slack: add the exact production callback while keeping the local callback. Current authorization requests `chat:write`; the current channel-ID workflow does not require a channel-list scope. Preserve existing approved bot membership and saved channel ID. Reconnect in production as needed and verify encrypted token access, real notification, disconnect/reconnect and deduplication. Keep token rotation off unless refresh handling is separately implemented. [Slack OAuth](https://docs.slack.dev/authentication/installing-with-oauth/).
- Ethereal: preserve independent encrypted accounts and real `smtp.ethereal.email:587` STARTTLS transport. Permit outbound 587; no inbound SMTP or port 25 exception is needed. IMAP 993 is optional for controlled mailbox verification. Ethereal captures messages and does not deliver to real recipients, so this is production hosting of an assignment sandbox, not a production email-provider rollout. [Ethereal behavior](https://ethereal.email/).

Provider-console changes, DNS ownership and browser MFA/consent are the main unavoidable manual steps. They are not authorized configuration changes in this assessment and have not been performed.

## Deployment and cutover work after approval

Most infrastructure/build/bootstrap work can be automated after a concrete plan is approved: provision one eligible instance/EBS/IP/security group and instance role; install Docker; configure mounts/kernel settings; build/publish immutable images; place protected production configuration; run health checks/migrations; set proxy TLS; start API, then worker after pending-work review; and configure limited monitoring/backups. Choose an existing permitted image registry or securely transfer built image archives; any registry storage cost must be budgeted before provisioning it. No CI credentials or Git history change is required for this assessment.

Before copying local application data, explicitly choose a fresh production database versus a controlled migration. A fresh environment can keep the entire local environment/data intact, but requires normal Google login and sender/Slack configuration in the new database. It will not magically contain existing local schedules or encrypted accounts.

For a data migration, prepare verified PostgreSQL and Redis backups together, retain encryption keys and all delivery evidence, preserve compatibility identifiers, and review every nonterminal email. **Do not run local and cloud workers against independently copied pending deliveries.** Quiesce and drain the relevant local delivery/background processes for the approved cutover, then start only the intended dispatcher after verifying restored state. Preserve the local snapshots/data; no reset or volume deletion is needed. Rollback must account for SMTP already accepted on the new host: restoring a stale database/queue cannot safely replay those emails.

## Assessment status and next gate

The initial readiness assessment is complete. The production preparation record below supersedes gaps that have since been implemented; AWS provisioning remains blocked on the remaining account/domain/authorization checks. Blockers are CLI installation/authentication, authenticated Free plan/Region/quota confirmation, hostname choice, production packaging/TLS/secrets, dependency remediation review, backup/restore verification and the fresh-versus-migrated data decision. No Linux/EC2 behavior or production callback has yet been verified.

Read-only commands actually used: Windows command/path/environment-presence and installed-program checks; repository reads/searches; public AWS/provider documentation/pricing reads; `npm audit --omit=dev --json`; cost arithmetic; and Git whitespace verification. Prior local test results are reported as historical evidence, not newly executed checks in this assessment. No CLI login, root/IAM access key creation, cloud provisioning, instance start/stop, plan upgrade, credential edit, local application restart, database/Redis/index mutation, commit or push was performed.

Stop before cloud provisioning. Continue the current local packaging/validation and read-only project authentication work. Provisioning requires a separate explicit approval of the actual permitted Region, instance, revised cost ceiling, public hostname and data-cutover plan.

## Production packaging implementation

The following files implement a separate deployment path; they do not replace the development Compose project or change application source/API contracts:

| Files | Purpose |
|---|---|
| `docker-compose.production.yml` | Dedicated project, private data network, health checks, restart policies and persistent storage |
| `deployment/Dockerfile.backend`, `deployment/tsconfig.backend.json` | Pinned Linux Node build; separate API, worker and operator/migration targets |
| `deployment/Dockerfile.frontend`, `deployment/Caddyfile` | Static frontend, same-origin `/api`, authenticated Bull Board proxy and HTTPS |
| `.dockerignore`, `.gitattributes` | Exclude secrets/generated artifacts from builds; Linux script line endings |
| `deployment/production.env.example`, `deployment/runtime.mjs` | Nonsecret template and file-secret loading before existing application configuration |
| `deployment/manage.mjs`, `deployment/manage.test.mjs` | Guarded prepare/build/start/update/rollback/worker controls, immutable release records and operation lock |
| `deployment/setup.mjs`, `deployment/setup-database.mjs` | Separate restricted PostgreSQL runtime login, authenticated Elasticsearch app account and index setup |
| `deployment/redis-entrypoint.sh`, `deployment/elasticsearch-entrypoint.sh`, `deployment/health.mjs` | Persistent authenticated services, secret-file permissions and readiness checks |
| `deployment/backup.mjs`, `deployment/redis-restore.sh` | Quiesced encrypted backups and fresh-project-only recovery |
| `deployment/smoke.mjs`, `deployment/validate.mjs` | Namespaced Linux-container HTTPS, access-control, scheduling, attachment and recovery verification |
| `deployment/regression.mjs`, `scripts/run-integration.mjs`, `apps/backend/tests/delivery.integration.test.ts` | Fresh dedicated test volumes with preserved old test data; guarded project selection for real outage tests |
| `deployment/bootstrap-ubuntu.sh`, `deployment/outreachos.service`, `deployment/outreachos-backup.service`, `deployment/outreachos-backup.timer` | Future Ubuntu host preparation and systemd operation; not executed on AWS |
| `deployment/upload-backup.sh`, `deployment/aws-readiness.ps1` | Explicitly approved future encrypted backup upload; read-only AWS checks |

API and worker run as nonroot with read-only filesystems, dropped capabilities and separate restricted database credentials. The migration operator alone receives the database administrator secret. Runtime roles cannot create roles/databases or act as superuser and cannot access `_prisma_migrations`. Elasticsearch uses an index-scoped application account. Redis uses authentication, AOF with `appendfsync always`, `maxmemory 192mb` and `noeviction`.

Only Caddy publishes ports 80/443. PostgreSQL, Redis, Elasticsearch and API ports are not published. Container memory ceilings are PostgreSQL 768 MiB, Redis 256 MiB, Elasticsearch 2 GiB (1 GiB heap), API 512 MiB, worker 768 MiB and Caddy 128 MiB; migration operator 512 MiB runs temporarily. These limits leave capacity for Linux/Docker on an 8 GiB host but are not load-test evidence. Concurrency defaults to two. Named data volumes persist across container replacement. Attachments remain stored in PostgreSQL by the existing implementation, shared by API/worker through that database; adding a second filesystem copy would create a conflicting source of truth.

Production uses `VITE_API_URL=/`, exact HTTPS frontend origins and secure cookies through the existing proxy-aware backend. Retain Bull Board's administrator allowlist; proxying it does not grant access. Configure provider production callbacks only after choosing the public hostname. Existing local Google/Slack registrations and all local credentials remain unchanged. SMTP stays per-sender; no environment default SMTP account or production provider was added.

Secrets are mounted files outside the repository: separate database admin/runtime passwords, Redis password, Elasticsearch administrator/application passwords, session secret, SMTP/token encryption keys, Google/Slack client secrets and backup encryption key. Preparation creates missing files only. Existing encrypted sender/Slack data requires its original encryption keys during an approved migration; generating replacements would make that data unreadable. File mounts are not a cloud secret manager; protect the host and encrypted disk. Keep the backup decryption key separately off-host.

### Future host commands — not authorization to deploy

Use a new approved immutable release ID and real hostname in a private `/etc/outreachos/production.env`, based on the tracked template. The bootstrap script requires an already mounted data disk, Ubuntu 24.04 amd64 and explicit `--approved`; it does not create or format cloud disks. No EC2 bootstrap has been executed.

```bash
node deployment/manage.mjs prepare --env /etc/outreachos/production.env --execute --approved
# Enter provider secrets directly into the private secret files; never paste them into logs.
node deployment/manage.mjs validate --env /etc/outreachos/production.env
node deployment/manage.mjs build --env /etc/outreachos/production.env --execute --approved
node deployment/manage.mjs up --env /etc/outreachos/production.env --execute --approved
# Only after reviewing pending emails and notification outboxes:
node deployment/manage.mjs enable-worker --env /etc/outreachos/production.env --execute --approved --pending-reviewed
node deployment/manage.mjs backup --env /etc/outreachos/production.env --execute --approved
node deployment/manage.mjs stop --env /etc/outreachos/production.env --execute --approved
```

Updates build a new immutable release first, then use `update` instead of `up`; update quiesces the API/worker, backs up, applies existing Prisma migrations and starts the new release. `rollback --release <previous-id>` accepts only the same schema digest and recorded image IDs; it does not reverse database migrations or restore stale delivery state. Exclusive per-target locks prevent overlapping backup/deployment operations; inspect a stale lock and its process before any manual removal.

Backups freeze API/worker producers, archive PostgreSQL (including attachment bytes), save Redis state, include required private configuration/keys and encrypt with AES-256-GCM. Archive decoding, authenticated decryption and checksums are verified. Recovery accepts only a completely new `outreachos-recovery-*` project with empty state/secrets and no existing containers/volumes. It restores PostgreSQL/Redis, prepares Elasticsearch and queues search rebuild intents, leaving API/worker stopped. Starting recovered background consumers requires pending-email **and notification-outbox** review. Off-host upload is provided but unexecuted; local encrypted files alone do not protect against host/disk loss.

### Local validation record — work in progress

All tests use isolated resources, not development records or provider delivery. The Linux production build, HTTPS with a trusted test CA, same-origin routing, authenticated/unauthenticated access, restricted PostgreSQL runtime role, attachment byte persistence, schedule creation/replay/conflict, BullMQ delayed job, Elasticsearch search and logout passed. Quiesced encrypted backup and update/same-schema rollback orchestration passed; update/rollback used identical binaries under separate release tags, rather than demonstrating a cross-version migration.

Fresh recovery is **not yet verified**: the run reached operator setup after PostgreSQL/Redis restore and Elasticsearch health, then failed with a sanitized operator error. A Redis restore startup race was corrected by waiting for PING before enabling AOF, but this does not establish the cause of the later operator failure. Do not treat the recovery script as validated yet. Diagnostic retries encountered severe Windows memory pressure; an extra test Elasticsearch instance was stopped, preserving its volumes and all development services.

Backend and frontend TypeScript checks passed. All 135 unit tests and nine deployment safety tests passed. An initial guarded integration run hit `P2028` during host memory exhaustion and was stopped. A retry also encountered hundreds of retained fixtures in the original dedicated test database. Fresh test volumes avoid modifying that retained data. The first fresh retry exposed a hardcoded Compose project in outage injection: it targeted the old test containers rather than the new project. The runner and test helper now accept only a guarded `outreachos-integration-*` project, retaining the original default and all existing database/Redis/credential guards. No application delivery logic or test assertion was changed. The temporary infrastructure harness restores the old test services in `finally`, now explicitly using `--no-recreate`. During the first restoration, Compose recreated the old test Redis container using its existing named volume; no volume/data was deleted. Full browser/regression results and the final recovery outcome must be recorded before readiness is declared. Detailed evidence stays under ignored `artifacts/production-validation`; private login output and backups must remain excluded from Git.

Dependency review found four high audit entries in the full Prisma operator dependency tree. `npm audit --omit=dev --omit=optional` reported zero; production API/worker images omit Prisma CLI and the affected optional dependency chain. The trusted migration/operator image retains the outstanding findings. This is runtime exposure reduction, not a claim that every image or OS dependency has been vulnerability scanned or all findings are fixed. No unapproved Prisma major upgrade was performed.

**Current gate:** production preparation is incomplete until recovery/regression verification and authenticated AWS read checks succeed. Public domain, ACME HTTPS, live provider callbacks at the new origin, actual Ubuntu/systemd behavior, off-host backup destination and fresh-versus-migrated data cutover remain deployment-stage blockers. No AWS infrastructure, plan upgrade, access keys, provider credential changes, commits or pushes were created.

## Browser authentication loop and manual deployment alternative

The user reached AWS sign-ins, selected New Project and opened its Console Home. This proves browser access to that project, not EC2 launch authorization. Multiple CLI attempts did not cache credentials; the CLI loopback callback listener was present, but no successful callback/session was observed before expiration. The exact cause of the redirect to Console Home is unresolved. Do not describe it as a proven MFA, Free plan, account permission or firewall failure. Repeating identical login instructions has not resolved it. A remote login was attempted manually; no successful verification-code exchange has been confirmed. Local CLI authentication is not a prerequisite for deploying through the EC2 console and SSH.

An alternative, after explicit provisioning approval, is:

1. Open the EC2 console within New Project in Sydney. Inspect the launch wizard without launching: Ubuntu 24.04 LTS, Canonical x86-64 image, `m7i-flex.large` if this project's eligible choices permit it. Record any eligibility/permission/quota error; do not activate advanced features or upgrade as a workaround.
2. Review the actual compute/storage/public-IPv4 price before launch. Use a small encrypted gp3 root disk plus a separate encrypted gp3 data disk; include both in the agreed storage budget. Require IMDSv2. Use an SSH key pair kept privately on the user's computer; it is not an AWS API access key. Permit SSH only from the user's current public IP, and HTTP/HTTPS on 80/443. Do not expose database/cache/search/API ports.
3. After an approved launch, connect using SSH or browser EC2 Instance Connect where supported. Upload a source bundle excluding `.env*`, `.aws`, artifacts, node_modules, database backups and `.git`. No repository push is necessary. Stage it at `/opt/outreachos`.
4. Identify the NEW, empty data disk by its volume identity before formatting it, then mount it persistently at `/srv/outreachos`. Never format an unidentified or existing disk. Run the reviewed `deployment/bootstrap-ubuntu.sh --approved` as root only on that new Ubuntu host. It requires the mount and does not format disks itself.
5. Set the real public hostname/DNS, private production environment and mounted secret files. Use the guarded prepare/validate/build/up commands documented above, initially leaving the delivery worker disabled. Preserve localhost OAuth registrations when adding HTTPS callbacks for the new hostname.
6. Verify public HTTPS, real Google/Slack authorization, owned sender settings, access controls and backup recovery. Review pending mail and notification outboxes before separately enabling the worker. Fresh production data and a migration require different cutover plans; do not copy pending work and run two dispatchers.

This is an alternative access path, not a claim that production packaging passed all gates. The last regression harness restored the original dedicated test services and confirmed `.env.integration` unchanged; the suite did not pass. Recovery and complete regression verification remain outstanding. No cloud instance has been created.

## Render + Vercel feasibility assessment

Assessed on 15 December 2026 against the current repository and official platform documentation. **Decision: NO-GO for provisioning/deployment under the requested feasibility gate.** This is not a finding that paid Render cannot run OutreachOS. The paid candidate below avoids known incompatibilities, but critical runtime/recovery questions have not been resolved. No Render/Vercel account authorization, service creation, image publication or provider test was attempted; nothing was purchased. AWS CLI authentication is not needed for this candidate.

### Repository inspection and evidence scope

Reviewed the repository file inventory, root package scripts/lockfile, TypeScript/Vite configuration, Prisma schema and migration inventory, backend/frontend entry points, authentication/CORS/cookie middleware, sender SMTP selection/encryption, attachment upload/storage/delivery, queue connections/outbox reconciliation, rate-limit Lua and PostgreSQL sender gates, worker fencing/commit uncertainty, search and Slack consumers, Compose/Docker packaging, backup tooling and prior validation records. UI components do not introduce another persistent storage dependency. Local secret values were not printed, copied or changed.

The actual dependency graph is React/Vite static assets → Express API → PostgreSQL, Redis and Elasticsearch, with a separate continuous BullMQ worker connecting to those same stores and to Ethereal SMTP. API and worker both run durable queue/search/Slack consumers. PostgreSQL contains sessions, OAuth state, encrypted sender/Slack credentials, schedules, attempts, outboxes and attachment bytes. Redis contains BullMQ state and conservative quota history. Elasticsearch is a rebuildable search projection, not delivery authority.

The installed client is Elasticsearch JavaScript 8.x, with existing 8.19.26 server packaging. BullMQ uses persistent TCP ioredis clients and Lua, not an HTTP cache API. `queues/redis.ts` currently accepts host/port/password, without TLS/ACL-username options. External TLS-only Redis is therefore not a drop-in configuration; keep the Redis service private in the same Render region or separately approve and test client changes. No source changes were made in this assessment.

### Compatibility matrix

Statuses describe documented platform compatibility; the final column states the configuration or unresolved hosted evidence. “Fully supported” does not mean a live deployment was tested.

| Component / approach | Classification | Findings and concrete solution |
|---|---|---|
| React 19 + Vite static frontend on Vercel | Supported with configuration changes | Repository-root build `npm ci` then `npm run build:frontend`; output `apps/frontend/dist`. Supply only public `VITE_API_URL`. Add SPA fallback for `/dashboard` and other client routes. [Vercel Vite guide](https://vercel.com/docs/frameworks/frontend/vite) |
| Express/TypeScript API on paid Render web service | Supported with configuration changes | Build/generate Prisma on Linux with Node 22. Run compiled `server.js`, bind the Render `PORT` on all interfaces; current `app.listen` supports this. Use `/api/health` plus separate dependency probes, since this endpoint alone does not check stores. [Render web services](https://render.com/docs/web-services) |
| Continuous BullMQ worker on paid Render background worker | Fully supported | Render explicitly documents continuous workers and BullMQ. Run compiled `worker.js`, one instance initially, concurrency two; no HTTP request lifecycle or keep-alive ping workaround. Worker service has a separate paid compute bill. [Background workers](https://render.com/docs/background-workers) |
| Persistent PostgreSQL / Prisma | Supported with configuration changes | Paid Render Postgres 16; use internal database URLs, bounded connection pools and a separate migration role. Apply existing migrations once through an operator/pre-deploy step; never `migrate reset`/`db push`. [Prisma deployment](https://render.com/docs/deploy-prisma-orm), [Postgres connections](https://render.com/docs/postgresql-creating-connecting) |
| Managed Render Key Value as an exact durability replacement | Unsupported | Unsupported **for this repository's current stronger persistence policy**, not for BullMQ generally. New instances use Valkey 8; documented Journal + Snapshot uses `appendfsync everysec`, allowing the last second of writes to be lost. Do not silently substitute it for `always`. [Key Value persistence](https://render.com/docs/key-value#data-persistence) |
| Redis 7 private Docker service with its own disk | Supported with configuration changes | Candidate replacement for managed Key Value: retain exact Redis version, password, Lua, `appendonly yes`, `appendfsync always`, `noeviction`, private TCP and persistent `/data`. Confirm effective configuration, Lua behavior, AOF recovery and quota preservation on the actual host before release. [Docker support](https://render.com/docs/docker), [BullMQ production guidance](https://docs.bullmq.io/guide/going-to-production) |
| Elasticsearch 8.19.26 private service | Unverified | Render documents a generic Elasticsearch private service, not proof of this exact image/bootstrap/security/resource configuration. Candidate: 4 GB RAM, 2 GB heap, 10 GB disk, authenticated index-scoped app account. Check host limits; if necessary, test Elastic's documented `node.store.allow_mmap=false` alternative. Do not run privileged `sysctl` in a managed container or assume access. [Render Elasticsearch](https://render.com/docs/deploy-elasticsearch), [Elastic Docker requirements](https://www.elastic.co/docs/deploy-manage/deploy/self-managed/install-elasticsearch-docker-prod), [8.19 mmap setting](https://www.elastic.co/guide/en/elasticsearch/reference/8.19/index-modules-store.html) |
| Shared attachment access through existing PostgreSQL storage | Fully supported | `Attachment.data Bytes` stores uploaded bytes, metadata and SHA-256. API and worker use the same database; no shared disk or new object store is needed. Preserve 5 MiB/file, five-file and 10 MiB combined limits and byte-integrity checks. Hosted size/latency/memory validation remains required. |
| Mount one Render disk into API and worker | Unsupported | Render disks attach to one service instance; they cannot be shared across these processes. Not required by the current implementation. Moving attachments to filesystem storage would require architectural changes; it is not proposed. [Disk limitations](https://render.com/docs/disks#disk-limitations-and-considerations) |
| Ethereal SMTP STARTTLS on port 587 from paid worker | Unverified | Render's published policy allows paid-service outbound 587. Actual DNS/TCP/STARTTLS and both accounts' `transport.verify()`/SMTP acceptance have not been tested from a Render worker. Preserve per-sender transport selection and encryption keys. A simulated transport is insufficient. [SMTP policy](https://render.com/articles/can-i-send-email-over-smtp-from-render) |
| Google and Slack OAuth | Supported with configuration changes | Register exact HTTPS callbacks on the API hostname and frontend origin; keep existing localhost registrations. Google scopes remain `openid email profile`. Code requests Slack `chat:write` and accepts a manually entered channel ID; it does not currently request `channels:read` or provide a channel-listing workflow. Preserve existing granted scopes/bot membership. Actual consent/refresh/reconnect requires live verification. [Google](https://developers.google.com/identity/protocols/oauth2/web-server), [Slack](https://docs.slack.dev/authentication/installing-with-oauth/) |
| Default `vercel.app` frontend + `onrender.com` API sessions | Unverified | Cross-site cookies may be blocked even with `SameSite=None; Secure`; CORS credentials do not override browser privacy settings. This pairing cannot establish reliable browser authentication. [Browser cookie restrictions](https://developer.mozilla.org/en-US/docs/Web/Privacy/Guides/Third-party_cookies) |
| HTTPS sibling custom domains with existing cookie/CORS logic | Supported with configuration changes | Proposed `app.<owned-domain>` on Vercel and `api.<same-domain>` on Render are same-site but cross-origin. Keep host-only API cookies, `COOKIE_SECURE=true`, exact `FRONTEND_ORIGIN`, credentialed Axios and origin rejection. Preserve CORS preflight for binary uploads and `X-Filename`. Requires domain control and Safari/Firefox/Chromium tests; no domain has been purchased. |
| Bull Board | Supported with configuration changes | Access `https://api.<owned-domain>/admin/queues` after Google login; its host-only API session accompanies top-level navigation. Preserve `BULL_BOARD_ADMIN_EMAILS` and `requireAdmin`. Anonymous and signed-in nonadmin requests must remain denied. Never expose a separate unauthenticated board. |
| Restart recovery, retries and duplicate prevention | Unverified | Existing SQL claim fencing, deterministic BullMQ IDs, durable outboxes and terminal `uncertain` handling fit long-running services, but deployment overlap, SIGKILL, Redis persistence and PostgreSQL commit-loss cases are not proven on this platform. Configure API/worker shutdown delay, retain the same stores/keys and perform controlled restart tests. [Render shutdown behavior](https://render.com/docs/deploys#graceful-shutdown) |
| Complete application using free tiers only | Unsupported | Free worker/private-service compute is unavailable; free API services sleep, lack disks and block SMTP; free Postgres expires; free Key Value loses state on restart. Vercel Hobby is restricted to personal/noncommercial use. [Render free restrictions](https://render.com/docs/free), [Vercel Hobby](https://vercel.com/docs/plans/hobby) |

### Exact paid candidate architecture — proposed, not provisioned

Use **Singapore** for all Render services/datastores; Vercel serves static files globally. Same-region private networking avoids public Redis/search/database exposure and cross-region data traffic. [Render regions](https://render.com/docs/regions), [Private networking](https://render.com/docs/private-network).

```mermaid
flowchart LR
  Browser -->|HTTPS| Frontend[Vercel: app owned domain]
  Browser -->|HTTPS cookies and CORS| API[Render: API owned domain]
  API --> PG[(Render Postgres 16)]
  API --> Redis[(Private Redis 7 + disk)]
  API --> Search[(Private Elasticsearch 8 + disk)]
  Worker[Render continuous worker] --> PG
  Worker --> Redis
  Worker --> Search
  Worker -->|STARTTLS 587| Ethereal
  API -->|HTTPS| OAuth[Google / Slack OAuth]
  API -->|HTTPS| Slack[Slack notifications]
  Worker -->|HTTPS| Slack
```

Run one API, one worker, one private Redis and one private Elasticsearch instance. Neither API nor worker needs a disk. Redis/search disks make those stateful services single-instance with redeploy interruptions; this is not a highly available architecture. Database authority and fail-closed delivery must remain effective during interruptions. Use managed Postgres backups plus coordinated encrypted exports of DB/Redis/keys. Do not restore custom database disks from arbitrary filesystem snapshots: Render explicitly advises logical database backups. Elasticsearch can rebuild from the SQL outbox without replaying SMTP. [Disk backup caveats](https://render.com/docs/disks#restoring-a-custom-database).

Chosen service budgets: API 1 CPU/2 GB; worker 1 CPU/2 GB; Redis less than 1 CPU/512 MB with `maxmemory` around 192 MB to leave persistence overhead; Elasticsearch 2 CPU/4 GB with a 2 GB heap and remaining filesystem/native memory; Postgres less than 1 CPU/1 GB. Start at worker concurrency two. Validate peak attachment copies/MIME encoding, queue history growth, Lua latency, attachment/database disk growth, event-loop delay, database connection saturation, search lag and OOM/restart counts. Limits are starting capacity estimates for a small assignment workload, not a load-test result.

Outbound dependencies: paid SMTP 587, HTTPS 443 to Google/Slack/registries and DNS. Keep PostgreSQL/Redis/search internal and deny their public endpoints. No NAT gateway or public Elasticsearch endpoint is proposed. Provider internal networking is not a substitute for datastore credentials or least-privilege accounts. External TLS-only Redis would require an approved client adaptation rather than disabling TLS.

#### Monthly cost estimate

USD list-price estimate, continuously running, one Vercel developer, 10 GB Postgres storage, 10 GB Elasticsearch disk and 1 GB Redis disk. No HA replicas, extra regions, paid backup destination or domain purchase is included. Prices were checked against [Render pricing](https://render.com/pricing) and [Vercel pricing](https://vercel.com/pricing); dashboard quotes must be reconfirmed before any purchase.

| Item | Proposed plan | Monthly USD |
|---|---|---:|
| API | Render `1c-2g` | 25.00 |
| Continuous worker | Render `1c-2g` | 25.00 |
| PostgreSQL compute | Render `0.5c-1g` | 19.00 |
| PostgreSQL storage | 10 GB × $0.30 | 3.00 |
| Exact Redis service | Render private `0.5c-512mb` | 7.00 |
| Redis disk | 1 GB × $0.25 | 0.25 |
| Elasticsearch service | Render private `2c-4g` | 85.00 |
| Elasticsearch disk | 10 GB × $0.25 | 2.50 |
| Render workspace | Pro | 25.00 |
| Vercel frontend | Pro, one developer | 20.00 |
| **Pro-workspace candidate subtotal** | | **211.75** |

The single-owner Render Hobby workspace supports paid compute; using it reduces this estimate to **$186.75/month** without changing service sizes. Pro workspace is a production/team feature choice, not needed merely to avoid sleeping on already-paid services. If Vercel confirms this assignment qualifies for personal/noncommercial Hobby usage, that could save another $20; do not assume eligibility. A 2 GB Elasticsearch service would save $60, but is not selected without resource measurements. These are alternatives, not approved downgrades.

This is an exact subtotal for the listed fixed resources, **not a guaranteed final bill**. Add tax, domain registration/renewal, off-platform encrypted backup storage/egress, registry costs if applicable, build/pre-deploy usage and outbound traffic above allowances. Budget alerts must be configured; no exact all-inclusive usage bill can be known without traffic/retention assumptions. AWS credits are not funding for Render/Vercel. No financial approval has been given for this candidate.

### Packaging/configuration blockers and concrete resolutions

1. **Existing Compose package cannot be deployed unchanged.** Render runs separate services, not the project's Docker Compose orchestration. The existing `runtime.mjs` constructs a `postgres:5432` URL and expects `/run/secrets`; Render provides a different database hostname and environment/secret-file locations. Do not point it at Render as-is. Build a platform adapter that respects the supplied internal database URL and Render secret files, or run the unchanged compiled application entry points with platform-injected environment variables. Explicitly select API versus worker images/commands: the existing multi-stage backend Dockerfile ends in the worker stage. Health scripts with localhost API checks also require adaptation for the provider's actual port and worker probes. These are packaging changes, not delivery-logic rewrites.
2. **No commit/push permission.** Render Git deploys cannot include uncommitted packaging. An approved private image-registry publication can ship the local source snapshot without Git history changes. Render supports image-backed API/worker/private services. Use immutable image digests and a separate trusted migration operator; do not publish images during this assessment. Vercel CLI can upload the frontend independently. Registry authentication/publication and image availability must be resolved before deployment. [Image-backed services](https://render.com/docs/deploying-an-image).
3. **Redis durability mismatch.** Reject managed every-second persistence as an equivalent replacement. The proposed exact Redis service preserves `always` and `noeviction`, but must prove both through configuration checks and a restart/recovery test. Lost quota reservations can weaken hourly caps even if SQL prevents a second SMTP send. PostgreSQL sender gates alone do not reconstruct every global/campaign quota record. A catastrophic restore requires quiescence and conservative ledger reconciliation, not a flush or empty namespace.
4. **Elasticsearch bootstrap/resource uncertainty.** Obtain confirmation of the actual host map-count/limits or test the documented no-mmap configuration with 8.19.26. Verify disk permissions, authenticated readiness, mappings, zero replicas for one node, index persistence, indexing after API/worker restarts and representative search latency. Generic support for Docker or an old Elasticsearch sample is insufficient. If this fails, use a separately priced managed Elastic 8.x deployment or reject this layout; do not replace Elasticsearch with another search engine.
5. **Cookies/domain prerequisite.** Use HTTPS sibling subdomains under a domain the user controls, preserving exact CORS origin and CSRF checks. `SameSite=None` alone cannot repair third-party cookie blocking on unrelated default domains. Alternatively evaluate same-origin Vercel external rewrites, but first prove host-only OAuth state/session cookies, redirects, admin assets and full 5 MiB uploads; do not assume function payload limits apply to every proxy path or that a rewrite fixes callbacks automatically. The proposed architecture avoids this proxy by sending API uploads directly to the sibling API domain. [Vercel rewrites](https://vercel.com/docs/rewrites).
6. **Production providers/secrets.** Add Google callback `https://api.<owned-domain>/api/auth/google/callback` and Slack callback `https://api.<owned-domain>/api/auth/slack/callback`; set `VITE_API_URL=https://api.<owned-domain>`, `FRONTEND_ORIGIN=https://app.<owned-domain>` and `COOKIE_SECURE=true`. Keep plaintext credentials out of frontend/public build variables and logs. Both services need matching session/token/SMTP encryption keys. Preserve original keys if moving existing encrypted records. Independent senders need no default SMTP environment account. Keep existing local callbacks/secrets intact.
7. **Deployment overlap and drain.** API and worker background consumers may coexist during rollouts. Preserve common queue/rate identifiers, outbox leases and SQL claims. Configure up to 300 seconds of shutdown grace for diskless API/worker where appropriate; do not rely on that setting for disk-backed services, where Render does not permit customization. Platform forced termination can still produce `uncertain` after SMTP begins. That must remain a terminal manual-review outcome. There is no claim of transactional exactly-once SMTP across crashes.
8. **Backups and prior release gates.** Previous isolated production validation passed HTTPS/session/scheduling/attachment smoke checks, encrypted backup and same-schema orchestration, but **failed fresh restore**. The latest broad regression evidence also reports failure/incomplete execution, not a clean pass. Those results cannot be relabeled as hosted evidence. Existing Compose backup commands assume Docker access and are not usable unchanged inside Render; add datastore-native/provider backups and a tested coordinated restore runbook. No Prisma major/dependency upgrade is approved here; the earlier operator-image security findings remain documented.

### Controlled acceptance required before deployment can be declared successful

No hosted tests below have run. Cost approval is needed even for a short-lived paid validation environment; this assessment does not authorize it. Under the user's instruction to stop if a critical dependency remains unverified, no such environment has been created.

| Required evidence | Actual status | Acceptance criteria |
|---|---|---|
| API/frontend and authenticated browser sessions | Not run on hosted infrastructure | Public TLS, exact CORS, login, correct profile, refresh persistence, logout/relogin and protected API rejection in Chromium/Firefox/Safari |
| Google and Slack OAuth | Not run on hosted infrastructure | Real provider consent/callbacks; persistent Google session and Slack workspace connection, channel selection, disconnect/reconnect |
| SMTP connectivity and delivery | Not run on hosted infrastructure | Two independent Ethereal `verify()` calls from the paid runtime, controlled intentional deliveries, accepted provider message IDs/previews, no production provider |
| Attachments | Not run on hosted infrastructure | Upload and preview permitted file types and boundary-size files; compare stored and Ethereal MIME bytes, filenames and types; preserve owner checks |
| Queue/rate limits/search/admin | Not run on hosted infrastructure | Actual delayed/completed jobs, Lua global/sender/campaign caps and spacing, real Slack limit alert, owner-scoped search and admin-only Bull Board |
| Restart and persistence | Not run on hosted infrastructure | Controlled API/worker/Redis restarts; SQL/AOF/attachments/index survive; overdue jobs reconcile; no duplicate SMTP acceptance; uncertainty stays protected |
| Resource stability | Not run on hosted infrastructure | Representative controlled workload with memory/CPU/latency/store metrics, no OOM or recurring crashes; ongoing monitoring after rollout |
| Local regression/recovery gate | Not clean | Resolve previous infrastructure/test-isolation issues; rerun supported full browser suite, guarded integration/unit/TypeScript/build checks and fresh backup restore sequentially |

Deployment URLs: **none**. Proposed hostnames above are placeholders, not live endpoints. Documentation research and repository inspection establish configuration feasibility only, not real SMTP delivery or hosted authentication. Previous local manual Google/Slack/Ethereal confirmations remain local evidence.

### Recommendation and stopping point

**Do not choose free Render + Vercel for the complete application. Do not deploy the paid candidate yet.** There is no demonstrated feature-removing workaround that should be accepted. The fixed-cost candidate is materially more expensive and operationally more complex than the single Linux server approach, while it still needs two self-managed stateful services.

If an alternative provider is preferred, assess **Hetzner Cloud with an available x86-64 Ubuntu 24.04 server, at least 8 GiB RAM (16 GiB if needed by measured workload), Docker Compose, private datastore networking, Caddy and coordinated encrypted backups**. Root access allows the actual Elasticsearch host settings and exact Redis durability policy without managed-platform adapters. Hetzner explicitly permits outbound SMTP port 587 without an unblock request. [Hetzner SMTP policy](https://docs.hetzner.com/cloud/servers/faq/#why-can-i-not-send-any-mails-from-my-server). This recommendation does not prove account eligibility, capacity, billing approval or live Ethereal connectivity there.

Do not promise the cheapest advertised SKU: the public CX33 page currently marks that product unavailable, and price fields are dynamically rendered. Obtain an actual available x86-64 8–16 GiB quote in the intended location, including IPv4, required data disk and off-host backups, before financial approval. Do not silently substitute ARM images. [Current catalogue](https://www.hetzner.com/cloud/cost-optimized/). Existing Linux packaging is reusable, but its unresolved recovery/regression issues must still be fixed. A single VPS remains a single failure domain.

Only this document was modified for the Render/Vercel assessment. No application source, secrets, `.env.integration`, local services or data were changed. No commits, pushes, paid subscriptions, cloud resources or live provider messages were created. **Feasibility assessment complete; conditional deployment stopped at the unresolved-dependency/cost gate.**

## Final hosting provider selection

Assessment date: 15 December 2026. Render + Vercel is rejected for this deployment; AWS is paused. The user confirms full-time university enrollment, age over 18, an active institutional email, and no prior Azure for Students subscription or Google Cloud free trial. This supports apparent eligibility, not guaranteed provider approval. No academic documents, payment details or credentials were requested or stored. No alternative-provider account or resource was created.

### Recommendation

**Choose Azure for Students as the first option**, provided its read-only account preflight confirms `Standard_B2as_v2` in Central India (or an equally suitable permitted region). This is an AMD x86-64 VM with two vCPUs and 8 GiB RAM. Microsoft lists a $100 student credit valid for 12 months with no credit card required. Authenticated outbound SMTP on port 587 is permitted regardless of subscription type. The user appears to meet the published student requirements. [Student offer and eligibility](https://azure.microsoft.com/en-us/pricing/offers/ms-azr-0170p/), [Basv2 specifications](https://learn.microsoft.com/en-us/azure/virtual-machines/sizes/general-purpose/basv2-series), [SMTP policy](https://learn.microsoft.com/en-us/azure/virtual-network/troubleshoot-outbound-smtp-connectivity).

This recommendation favors the user's priority order and avoids payment-method verification. **It does not guarantee 60 days of uninterrupted hosting for $100.** The 30-day base estimate is about $46.84; the 60-day base estimate is about $93.67 before backup storage, disk transactions, excess transfer and tax. A modest $3-per-30-day allowance brings that close to $99.67 for 60 days, leaving almost no margin. A 30-day demonstration is the safer commitment. If uninterrupted 60-day operation is mandatory or the required Azure size/region is restricted, choose the **Google Cloud $300/90-day trial** instead, subject to payment verification and quota. Do not repeatedly retry an unavailable SKU or remove a spending limit to work around it.

The student grant is **$100 total**, not $100 per month; the advertised free VM hours do not make the selected 8 GiB VM free indefinitely. Keep the credit spending limit and set early warnings. The student subscription is disabled when credits run out unless upgraded; no upgrade is approved. [Spending limits](https://learn.microsoft.com/en-us/azure/billing/billing-spending-limit), [Student subscription exhaustion](https://learn.microsoft.com/en-us/azure/cost-management-billing/manage/azurestudents-subscription-disabled).

### Provider comparison in requested priority order

| Requirement | Azure for Students | Google Cloud Free Trial | Oracle Cloud Always Free | Hetzner Cloud |
|---|---|---|---|---|
| Introductory/student benefit | $100 total / 12 months; academic verification; no card | $300 / 90 days for eligible new customers; payment/identity verification | $300 / 30-day trial plus restricted Always Free resources | No general student/free entitlement verified; paid service |
| India eligibility | India student offer exists; user appears eligible; Microsoft must verify institution/status | Indian billing methods supported; no student status required; prior paid-customer/trial eligibility must be verified | Registration subject to identity/card checks and home-region capacity; no student advantage | India registration subject to provider fraud/payment verification; no guaranteed instant approval |
| 8 GiB x86-64 Linux | `Standard_B2as_v2`, 2 vCPU/8 GiB; paid from credit, subject to allowed regions/family quota/capacity | `e2-standard-2`, 2 vCPU/8 GiB; paid from trial credit, subject to E2 CPU/IP quota | **Unavailable under Always Free**: AMD micro instances have only 1 GB each. Paid E4 Flex can provide 8 GiB during trial | CPX32 is an 8 GB x86-64 family candidate; exact catalogue/location/price must be quoted before purchase |
| Docker Compose | Yes, on standard Ubuntu 24.04 x86-64 VM | Yes, on standard Ubuntu 24.04 x86-64 VM | Yes on paid x86 VM; free large A1 is ARM and does not meet the requested architecture | Yes, on Ubuntu x86-64 VPS |
| Persistent storage | Managed OS/data disks; proposed 32 + 64 GiB Standard SSD LRS | Persistent boot/data disks; proposed 32 + 64 GiB | Always Free allowance totals 200 GB boot/block storage; it does not make paid x86 compute Always Free | Persistent server disk and optional attached block Volume; server backups exclude separate Volumes |
| Ethereal SMTP 587 | Explicitly allowed by Azure's authenticated SMTP policy | Explicitly not restricted by GCP | Default security-list egress permits traffic; documented platform SMTP restriction concerns port 25. Actual external 587 remains a preflight test, not proven connectivity | Explicitly unblocked without an exception request |
| Public IP / HTTPS | Standard static IPv4, NSG permits 80/443; Caddy; optional Azure DNS label | External IPv4 billed hourly; firewall permits 80/443; Caddy with valid hostname | Public IP/internet gateway and NSG/security-list rules; Caddy | Paid Primary IPv4 or IPv6; Cloud Firewall; Caddy |
| Registration/authentication | Microsoft account, institutional verification, MFA; `az login` or device flow | Google account, billing identity/payment checks, MFA; `gcloud auth login` | Oracle account, phone/card verification, MFA; OCI session authentication or API signing configuration | Account/payment checks, possible ID verification, MFA; scoped project API token for hcloud |
| CLI / SSH automation | Azure CLI plus SSH; temporary interactive tokens, no service-principal secret required for initial deployment | gcloud plus SSH/OS Login; no downloaded service-account private key needed | OCI CLI plus SSH, but no usable Always Free x86 shape for this application | hcloud API plus SSH; token must be stored privately and revoked when no longer needed |
| Important restrictions | Student region/SKU quotas; burst CPU credits; $100 depletion; optional services can consume budget | Trial cannot request quota increases; no automatic paid upgrade; payment validation may need a prepayment; trial ends after 90 days | ARM-only larger free capacity, idle-instance reclamation, constrained home-region availability; paid x86 reclaimed after trial unless upgraded | Paid from first usage; account/capacity checks; no continuing free plan or current referral credit program |
| Selection | **First choice, conditional account/VM preflight** | **Fallback; more comfortable 60-day credit budget** | **Reject for Always Free + required x86-64/8 GiB combination** | **Last, paid fallback only** |

Official sources: [Azure India student offer](https://azure.microsoft.com/en-in/free/students/), [Google trial and restrictions](https://docs.cloud.google.com/free/docs/free-cloud-features), [Google India payment methods and possible validation prepayment](https://docs.cloud.google.com/billing/docs/how-to/payment-methods), [Oracle free shapes/storage/reclamation](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm), [Oracle trial duration and registration](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm), [Oracle egress rules](https://docs.oracle.com/en-us/iaas/Content/Network/Concepts/securitylists.htm), [Oracle port-25 restriction](https://docs.oracle.com/en-us/iaas/releasenotes/changes/f7e95770-9844-43db-916c-6ccbaf2cfe24/), [Google SMTP policy](https://docs.cloud.google.com/compute/docs/tutorials/sending-mail), [Hetzner SMTP policy](https://docs.hetzner.com/cloud/servers/faq/), [Hetzner account verification](https://docs.hetzner.com/general/security-and-identify/fraud-prevention-faq/).

All four providers can host ordinary Linux containers on appropriately sized supported VMs. This is a VM assessment, not a proposal for Azure App Service, Cloud Run, Functions, Kubernetes or a managed replacement for Elasticsearch/Redis. Host root access permits the existing Elasticsearch sysctl and exact Redis AOF configuration. SMTP policy compatibility is not an actual Ethereal authentication test; that still requires the selected running host after approval.

### Cost model: 30 and 60 days

Estimates assume 24-hour operation, 720/1,440 hours, Linux without a paid OS licence, one public IPv4, one VM, persistent OS/data disks, small assignment traffic and modest encrypted backup retention. They exclude a new domain purchase, optional managed services, paid support and unbounded bandwidth/logging. Domain control or an OAuth-acceptable provider hostname is still required for public HTTPS. No domain was purchased. Credits and bank verification holds/prepayments are distinct: a refundable verification amount can still require cash up front.

| Provider / exact scenario | 30-day gross resource estimate | 60-day gross resource estimate | Expected personal payment |
|---|---:|---:|---|
| Azure Central India, B2as_v2, 32 + 64 GiB Standard SSD LRS, Standard IPv4 | $46.84 base; approximately $49.84 with $3 allowance | $93.67 base; approximately $99.67 with $6 allowance | $0 while eligible usage remains within $100 credit and spending limit. **60-day margin is too small to guarantee uninterrupted uptime** |
| Google Iowa, e2-standard-2, 32 GiB standard boot + 64 GiB balanced data, IPv4 | Approximately $63 including a small backup/transfer allowance | Approximately $126 | $0 eligible resource usage within the $300/90-day trial; verification may require a card hold or country/payment-dependent prepayment |
| Oracle Always Free, required 8 GiB x86-64 | **Not available** | **Not available** | No free qualifying system. Optional paid E4 Flex trial estimate is about $30–35 for 30 days; continuing to day 60 requires a separately approved paid upgrade, roughly $60–70 gross total |
| Hetzner, available 8 GB x86 CPX-class VM, IPv4, backups and a small persistent data Volume | **Budget roughly €40–50**, pending actual location/available-plan quote | **Budget roughly €80–100**, pending quote | Paid; no assumed student, signup or referral subsidy |

**Azure calculation, verified against Microsoft's public Retail Prices API:** `Standard_B2as_v2` on-demand Linux in `centralindia` is $0.0492/hour; exclude the different Cloud Services meter and Spot prices. E4 LRS 32 GiB disk is $2.64/month; E6 LRS 64 GiB disk is $5.28/month; disk operations are $0.002/10,000. Standard IPv4 is $0.005/hour. Using a 730-hour monthly convention for disk proration gives `720 × (0.0492 + 0.005) + (2.64 + 5.28) × 720/730 = $46.8355`. The separate “Disk Mount” meters are shared-disk additional-mount charges, not added to an ordinary single-VM disk. Actual billing dates, transactions and regional taxes can differ. No unverified free disk allowance is subtracted. [Official Retail Prices API](https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices), [Managed disk pricing](https://azure.microsoft.com/en-us/pricing/details/managed-disks/).

Azure $3/month miscellaneous allowance is a planning estimate, not a provider quote or spending cap. Redis `appendfsync always`, PostgreSQL and Elasticsearch generate disk operations even at small email volume. Measure operations, CPU-credit balance, I/O wait, free disk and remaining credit; warn well before the balance reaches zero. If the portal quote, tax or expected operation rate exceeds the budget, shorten the demonstration or use the Google fallback. Do not weaken persistence to meet the credit target.

**Google calculation:** the current official E2 table defaults to Iowa and lists e2-standard-2 at $0.06701142/hour. This is not asserted to be a Mumbai quote. Compute is about $48.25/30 days, IPv4 about $3.60, and the proposed persistent disks roughly $7.68/month before a small backup/transfer allowance. A Mumbai deployment may cost more; obtain the regional quote and quota after authorization. The $300 trial has adequate planning headroom for this 60-day example, but ends after 90 days even if credits remain. Ordinary free e2-micro is not an 8 GiB alternative. [Official E2 pricing](https://cloud.google.com/products/compute/pricing/general-purpose?hl=en), [Disk pricing](https://cloud.google.com/compute/disks-image-pricing), [IPv4 pricing](https://cloud.google.com/vpc/network-pricing#ipaddress), [Trial terms](https://docs.cloud.google.com/free/docs/free-cloud-features).

**Oracle/Hetzner precision limits:** the published Oracle E4 baseline is $0.025/OCPU-hour plus $0.0015/GB-hour; one OCPU/two x86 vCPUs plus 8 GB is $0.037/hour, or $26.64 compute for 30 days. The higher estimate allows for ancillary costs; it is not an account-specific quote. An 8 GiB A1 instance may fit Oracle's current free **2 OCPU / 12 GB aggregate ARM allowance**, but would require an ARM build/bootstrap review and does not meet the x86 requirement. Do not repeat outdated 4 OCPU/24 GB free-tier claims. [Oracle E4 pricing announcement](https://blogs.oracle.com/cloud-infrastructure/announcing-oracle-cloud-compute-e4-platform-on-third-gen-amd-epyc-processors), [Current shapes](https://docs.oracle.com/en-us/iaas/Content/Compute/References/computeshapes.htm).

Read-only requests to Oracle's public price catalogue also confirmed the current USD rates for [E4 OCPU, B93113](https://apexapps.oracle.com/pls/apex/cetools/api/v1/products/?currencyCode=USD&partNumber=B93113) and [E4 memory, B93114](https://apexapps.oracle.com/pls/apex/cetools/api/v1/products/?currencyCode=USD&partNumber=B93114); these checks required no OCI account or chargeable workload.

Hetzner catalogue prices/stock are location-dependent and dynamically rendered; the old CX33 offer is not a reliable purchasable quote. The €40–50 range is a conservative **budget allowance**, not a verified checkout price. Primary IPv4 is €0.50/month before tax; server backups cost 20% of the VM price, and a separate data Volume/off-host export must be budgeted separately. No official ongoing student grant was found. The old referral program is explicitly discontinued. [Primary IP charges](https://docs.hetzner.com/cloud/servers/primary-ips/overview/), [Backup billing](https://docs.hetzner.com/cloud/billing/faq/), [Backup exclusion of Volumes](https://docs.hetzner.com/cloud/servers/backups-snapshots/overview/), [Discontinued referral credits](https://docs.hetzner.com/cloud/general/faq/), [Current catalogue](https://www.hetzner.com/cloud/general-purpose/).

### Approved architecture retained; no cloud execution yet

Keep `docker-compose.production.yml`, the existing API/worker images, PostgreSQL 16, Redis 7 with `appendfsync always` and `noeviction`, Elasticsearch 8.19.26, PostgreSQL attachment storage and Caddy. Single origin for frontend/API avoids the Render/Vercel third-party cookie issue. Keep all delivery fencing, owner scoping, outboxes, uncertain outcomes, queue identifiers, encryption keys and Bull Board administrator checks.

For the proposed Azure VM: Ubuntu 24.04 x86-64, B2as_v2, encrypted 32 GiB OS disk plus encrypted 64 GiB data disk mounted persistently at `/srv/outreachos`. No ephemeral storage for database/queue/attachments. Use Standard static public IPv4 with NSG inbound 80/443 and SSH restricted to the user's IP. The NIC public IP supplies explicit outbound connectivity; don't rely on legacy implicit outbound access or add an unnecessary paid NAT gateway. Public datastore ports stay closed. [Azure explicit outbound access](https://learn.microsoft.com/en-us/azure/virtual-network/ip-services/default-outbound-access).

Basv2 is burstable: the B2as_v2 base CPU performance is 40% of its VM allocation. A sustained indexing workload can exhaust CPU credits. This is appropriate only if representative small-workload verification remains stable; a need for a larger/nonburstable VM changes the budget and requires review. It is not an availability/throughput guarantee. Compose already budgets Elasticsearch at a 1 GiB heap/2 GiB container limit; do not copy the temporary reduced diagnostic heap into production.

HTTPS can use an existing controlled domain. Azure can assign a DNS label under its provider domain, potentially avoiding a purchase, but public ACME issuance and Google/Slack acceptance of the exact hostname must be verified before using it. Do not count an untested dynamic hostname as completed OAuth configuration. Existing localhost callbacks stay unchanged. Cloud account registration and application OAuth are separate identities/configurations. [Azure public IP/DNS capabilities](https://learn.microsoft.com/en-us/azure/virtual-network/ip-services/public-ip-addresses).

After approval, the necessary manual steps should be student verification and Microsoft MFA/CLI authorization. Technical steps can then be automated using Azure CLI and SSH. First perform read-only subscription/credit checks, provider registration status, allowed-region/SKU restrictions and both regional/family vCPU quotas (`az account show`, `az vm list-skus`, `az vm list-usage`, policy reads). A catalogue listing or public price is not proof that this subscription can launch the VM. If the offer is unavailable or quota is zero, stop and report the exact nonsensitive restriction; do not upgrade or create an alternate subscription automatically. Use interactive `az login` or the supported device flow; no new persistent client secret is needed. [Azure CLI authentication](https://learn.microsoft.com/en-us/cli/azure/authenticate-azure-cli-interactively), [VM quotas](https://learn.microsoft.com/en-us/azure/virtual-machines/quotas).

For the fallback, Google account verification plus `gcloud auth login` and SSH enable the same server packaging. Free Trial quota increases are unavailable; choose an existing permitted E2 allocation rather than upgrading automatically. Oracle CLI session/SSH and Hetzner hcloud/SSH are automatable after their separate account/payment authorization, but are not the selected next step. No CLI was installed or authenticated for these providers during this assessment.

### Local recovery and regression blockers — current update

The earlier failed runs are retained as historical evidence. The source-isolation fixes made during production preparation now passed a complete supported run: **82 integration tests across five suites, 16 production-browser tests, Prisma migrations on fresh isolated resources, and production frontend build**. The fresh project was `outreachos-integration-production-check-bff65840`; original dedicated test containers were restored without recreation, their volumes were preserved, and `.env.integration` SHA-256 remained unchanged. Evidence: ignored `artifacts/production-validation/regression-evidence.json` and `provider-selection-regression.log`.

Root causes addressed: shared old integration fixtures polluted reconciliation in previous retries; real outage helpers also hardcoded the original Compose project. `deployment/regression.mjs` now temporarily uses fresh namespaced test volumes at the strictly guarded test ports, restores original test services in `finally`, and passes a validated integration-project name to both delivery and rate-limit outage helpers. No assertions, authentication checks or application delivery logic were weakened. The successful run took about five minutes for integration plus about one minute for browser tests; earlier interrupted attempts were not evidence that the final suite could never complete.

Recovery was narrowed further without starting any delivery worker/API: after restoring the isolated backup, the restricted runtime PostgreSQL role grants passed; the smoke check confirmed the original pending record, **exact attachment bytes and Redis marker**, zero attempts and preserved scheduled status. This verifies PostgreSQL/Redis recovery, not yet the whole Elasticsearch reinitialization path. The prior Redis daemonization readiness race was fixed by waiting for PING before enabling AOF. A corrected diagnostic confirmed the later failure is not a missing runtime database grant.

Current additional diagnostics expose only bounded HTTP status codes and source call sites for search setup failures, never response bodies, passwords or connection URLs. Production `runtime.mjs` and `setup.mjs` received this diagnostic improvement; application source is unchanged. The isolated search recovery probe passed. A subsequent **complete fresh encrypted-archive restore** into `outreachos-recovery-selection-05c2c76e` also passed without manual role repair: PostgreSQL restore/grants, Redis RDB-to-AOF conversion, authenticated Elasticsearch account/index setup and restored pending-state checks completed automatically. The current recovery smoke additionally processed the recovered indexing outbox and checked the rebuilt Elasticsearch document's owner and status, alongside exact attachment bytes and Redis data. API/worker stayed off and the fixture retained zero SMTP attempts. Evidence: ignored `artifacts/production-validation/provider-selection-recovery.json` (`passed: true`) and `provider-selection-recovery.log`.

The fresh recovery test used **256 MiB Elasticsearch heap only in its isolated Windows test configuration**; the existing production 1 GiB heap/2 GiB container defaults are unchanged. The original full-heap production stack previously passed startup/HTTPS/application smoke, but a full-heap fresh restore on the eventual Linux VM remains a live deployment check. The fresh restore used the exact backed-up image IDs; its final indexing assertions ran the current smoke source via a read-only mount. The original generic operator setup error did not reproduce. Memory pressure was observed earlier, but is not proven to be its sole cause. Do not invent a definitive cause or claim a delivery-logic bug was fixed. The reproducible Redis startup-readiness race is fixed; current sequential fresh-recovery and regression gates are green.

Final local verification for this assessment:

| Check | Result |
|---|---|
| Backend TypeScript | Passed |
| Frontend TypeScript | Passed |
| Unit tests | 135 passed; integration cases remain gated in this command and were run separately |
| Deployment safety tests | 9 passed |
| Guarded integration suites | All 82 passed, five suites |
| Complete supported production-browser suite | All 16 passed |
| Production frontend build | Passed |
| Fresh isolated encrypted backup recovery | Passed, including PostgreSQL, attachments, Redis and rebuilt search document |
| Repository references | 69 local Markdown links, 344 relative imports and 19 script/fixture references passed |
| Git whitespace | Passed |
| Original development services after tests | API health returned `ok`; frontend returned HTTP 200; original PostgreSQL/Redis/Elasticsearch and dedicated test datastores healthy |

Modified during this provider-selection task: `docs/production-deployment.md`, `deployment/runtime.mjs`, `deployment/setup.mjs` (safe operator diagnostics), and `deployment/smoke.mjs` (meaningful search-rebuild recovery assertions). Temporary diagnostics/evidence remain ignored under `artifacts/production-validation`; test containers were stopped with volumes/backups retained. No application architecture, delivery policy, API contract, frontend design or provider-independent Compose service/resource configuration changed. SSH and Docker are already available locally; Azure CLI, gcloud, OCI CLI and hcloud were not found on PATH and were not installed. Install only the selected provider's official CLI after approval.

Provider selection is an assessment decision, not a successful live deployment. No cloud OAuth, SMTP, Slack, attachment or restart verification is claimed. No infrastructure, paid subscription, credentials, Git commits or pushes were created. Wait for explicit approval before student account setup/authorization or cloud provisioning.

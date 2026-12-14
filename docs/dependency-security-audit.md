# Dependency security audit

Audit performed 2026-12-13 after npm registry verification. Initial: **16 affected package entries (4 moderate, 10 high, 2 critical)**. Final: **4 high entries, 0 moderate, 0 critical**, representing two underlying advisories propagated through Prisma/config. `npm audit` and `npm audit --omit=dev` both exit 1 with these same four findings. They are not four independent vulnerabilities and are not absent from a production dependency installation: `@prisma/client` has an optional Prisma peer that npm includes. No claim of a clean production audit is made.

Compatible updates were applied first (16 → 8), then the user explicitly approved Nodemailer 7.0.13 → 10.6.7 and Vitest 3.2.7 → 4.1.12 (8 → 4). No force fixes, Prisma upgrades or transitive overrides were applied. The tracked lockfile is updated for reproducible installation with `npm ci`; no Git commit was created during this verification.

| Package | Severity before | Relationship | Use, remediation and compatibility |
|---|---|---|---|
| @prisma/config | high | transitive; CLI/config; also included via client peer | Configuration loader used by Prisma CLI; no custom prisma.config.ts or request-controlled config. Exact upstream pins prevent a routine compatible fix. Retained. |
| @vitest/mocker | moderate | transitive; development | Test tooling only, no exposed mock API. Approved Vitest 4.1.12 resolves both advisories. |
| body-parser | high | transitive; production | Express JSON parsing occurs before authentication; compressed-body issue is reachable. Compatible 2.4.0 installed. |
| deepmerge-ts | high | transitive; CLI/config; also included via client peer | Recursive configuration merge, not used directly by application request handlers. Fix >=8 changes merge/Map behavior and metadata APIs; Prisma 6.19.3 pins 7.1.5. Retained outside approved scope. |
| effect | high | transitive; CLI/config; also included via client peer | TemplateLiteral regex feature not used by application. Fix >3.22.0 exists, but Prisma config pins 3.21.0 exactly; forcing an override needs separate compatibility review. Retained. |
| follow-redirects | high | transitive; production | Axios is used in browser; vulnerable Node cross-realm sensitiveHeaders option not used. Compatible 1.16.3 installed. |
| nodemailer | high | direct; production | SMTP and address parsing are used when delivery is enabled; fixed Ethereal host, bounded single recipients reduce exposure. Raw content, file/URL loading, List headers, DKIM, JSON transport, OAuth2 token fetch, custom EHLO and envelope.size are not exposed. SMTP reply parsing remains relevant. Approved 10.6.7 resolves all listed findings; bundled types replace @types/nodemailer. |
| postcss-selector-parser | moderate | transitive; development | Build-time trusted repository CSS only. Compatible 6.1.6 installed. |
| prisma | high | direct; CLI/config; also included via client peer | CLI uses trusted local schema/config; runtime client is used for DB access. npm proposes 6.12.0 downgrade outside declared range. Prisma major migration is outside approval. Retained. |
| qs | moderate | transitive; production | Application does not use comma-format stringify; Express depends on qs. Compatible 6.17.2 installed. |
| react-router | high | transitive; production | BrowserRouter SPA; no SSR route-manifest rendering or turbo-stream server payloads. Compatible 7.18.7 installed. |
| react-router-dom | high | direct; production | Direct SPA router; inherits react-router advisories. Compatible 7.18.7 installed. |
| tinypool | critical | transitive; development | Trusted test worker options only. Removed by approved Vitest 4 upgrade; neither critical finding remains. |
| undici | high | transitive; production | Elasticsearch HTTP response parsing is used. No EventSource, WebSocket or custom TLS Agent usage; ES is loopback HTTP. Compatible 6.29.2 installed. |
| vite | moderate | direct; development | Local development/build tool; fs.deny bypass concerns dev server, not compiled static output. Compatible 6.4.6 installed. |
| vitest | critical | direct; development | Local test runner, no network-exposed Vitest API. Approved 4.1.12 removes tinypool and updates mocker; requires Vite >=6 and Node >=20, satisfied by installed Vite6/Node22.11. Full suites verify compatibility. |

## Individual advisory catalog

Each entry below inherits the usage and fix assessment in its package row above. Ranges are vulnerable ranges from the original registry audit, not installed final versions. String-only parent entries (`prisma`, `@prisma/config`, `react-router-dom`) inherit their child findings.

### @vitest/mocker

- **moderate**, affected `>=2.1.0 <4.1.11`: [Vitest: Path Traversal / Arbitrary File Read via @vitest/mocker Redirect Mock](https://github.com/advisories/GHSA-82fw-gwwq-j7x9).
- **moderate**, affected `>=2.1.0-beta.7 <4.1.12`: [Vitest: Code injection via unauthenticated manual mock registration](https://github.com/advisories/GHSA-qxg6-89mg-rqv8).

### body-parser

- **high**, affected `>=2.0.0 <2.4.0`: [body-parser vulnerable to Denial of Service via trailing bytes after a compressed request body](https://github.com/advisories/GHSA-27r3-jxmh-p828).

### deepmerge-ts

- **high**, affected `<8.0.0`: [DeepmergeTS has stack exhaustion when merging recursive object graphs](https://github.com/advisories/GHSA-ggr8-5vv4-36mx).

### effect

- **high**, affected `<=3.22.0`: [Effect: ReDoS in Schema.TemplateLiteral compiled regex](https://github.com/advisories/GHSA-7589-6fvf-x4pw).

### follow-redirects

- **high**, affected `>=1.16.0 <=1.16.1`: [follow-redirects: Cross-realm sensitiveHeaders arrays are discarded and custom credentials can follow redirects](https://github.com/advisories/GHSA-mrwp-f3q8-3g9p).

### nodemailer

- **low**, affected `<8.0.4`: [Nodemailer has SMTP command injection due to unsanitized `envelope.size` parameter](https://github.com/advisories/GHSA-c7w3-x93f-qmm8).
- **moderate**, affected `<=8.0.4`: [Nodemailer Vulnerable to SMTP Command Injection via CRLF in Transport name Option (EHLO/HELO) ](https://github.com/advisories/GHSA-vvjj-xcjg-gr5g).
- **moderate**, affected `<=8.0.8`: [Nodemailer: CRLF injection in Nodemailer List-* header comments allows arbitrary message header injection](https://github.com/advisories/GHSA-268h-hp4c-crq3).
- **moderate**, affected `<=8.0.8`: [Nodemailer jsonTransport bypasses disableFileAccess and disableUrlAccess during message normalization](https://github.com/advisories/GHSA-wqvq-jvpq-h66f).
- **high**, affected `<=9.0.0`: [Nodemailer: Message-level raw option bypasses disableFileAccess/disableUrlAccess, enabling arbitrary file read and full-response SSRF in the delivered message](https://github.com/advisories/GHSA-p6gq-j5cr-w38f).
- **moderate**, affected `<=9.1.0`: [Nodemailer: resolveContent() on a MailMessage bypasses disableFileAccess/disableUrlAccess when called with the legacy signature](https://github.com/advisories/GHSA-8m3c-c648-2xjj).
- **moderate**, affected `<9.1.0`: [Nodemailer: IDN/Punycode domain allow-list bypass leads to email delivery to an attacker-controlled domain](https://github.com/advisories/GHSA-wmmp-3585-3rmp).
- **high**, affected `<9.1.0`: [Nodemailer: Quadratic (O(n²)) time complexity in addressparser allows remote denial of service via a crafted address list](https://github.com/advisories/GHSA-2x7j-588g-ccc2).
- **moderate**, affected `>=6.9.16 <9.1.0`: [Nodemailer: Recipient-domain validation bypass via RFC 5322 comment mis-parsing leads to email delivery to an attacker-controlled domain](https://github.com/advisories/GHSA-cc9r-2j5m-2m83).
- **moderate**, affected `>=5.0.0 <10.0.2`: [Nodemailer: Process-global DNS cache reuses TLS `servername` across transports, enabling cross-tenant SMTP credential disclosure](https://github.com/advisories/GHSA-6vj9-mwq6-2f5v).
- **moderate**, affected `<10.0.2`: [Nodemailer: Nested structured recipient arrays bypass the parser depth limit and cause stack exhaustion DoS](https://github.com/advisories/GHSA-8vvx-rff5-p5rq).
- **high**, affected `<=10.0.5`: [Nodemailer: Quadratic backtracking in the addressparser free-text fallback allows remote denial of service](https://github.com/advisories/GHSA-v53p-9fqp-m79j).
- **high**, affected `<=8.0.7`: [Nodemailer: Improper TLS Certificate Validation in OAuth2 Token Fetch Enables Credential Interception](https://github.com/advisories/GHSA-r7g4-qg5f-qqm2).
- **moderate**, affected `>=3.0.0 <=10.0.9`: [Nodemailer: Quadratic (O(n^2)) DKIM header unfolding lets a large folded header cause remote denial of service during signing](https://github.com/advisories/GHSA-39m8-27wv-hr27).
- **moderate**, affected `>=3.0.0 <10.1.4`: [Nodemailer: A nested comment ends early in addressparser, releasing the rest of the comment as a recipient](https://github.com/advisories/GHSA-8c8m-p3m8-cjg8).
- **moderate**, affected `>=3.0.0 <10.1.4`: [Nodemailer: A ";" inside a quoted string or comment ends an address group early in addressparser, turning display text into a recipient](https://github.com/advisories/GHSA-m943-m63m-w62w).
- **moderate**, affected `>=3.0.0 <10.1.4`: [Nodemailer: A ">" inside a quoted local part ends an angle-addr early in addressparser, delivering to a domain the header does not name](https://github.com/advisories/GHSA-85x2-q946-cp5h).
- **moderate**, affected `>=3.0.0 <=10.0.12`: [Nodemailer: Quadratic backtracking in SMTP AUTH mechanism detection regexes allows pre-auth remote denial of service](https://github.com/advisories/GHSA-4ffr-jq9g-5ffx).
- **moderate**, affected `>=3.0.0 <=10.0.12`: [Nodemailer: RFC 5322 comment inside an angle-bracket address is never stripped](https://github.com/advisories/GHSA-g73g-hqqh-jr95).
- **moderate**, affected `>=3.0.0 <=10.0.9`: [Nodemailer: Quadratic (O(n^2)) SMTP client reply parsing lets a malicious server or MITM cause a pre-auth remote denial of service](https://github.com/advisories/GHSA-4g23-2xm8-66gc).

### postcss-selector-parser

- **moderate**, affected `<6.1.5`: [PostCSS: Quadratic complexity in flat selector parsing allows CPU exhaustion](https://github.com/advisories/GHSA-rj75-hqrm-r3gf).

### qs

- **moderate**, affected `>=6.7.0 <=6.16.0`: [qs : qs.stringify with arrayFormat 'comma' throws an uncaught TypeError on array elements carrying a non-callable own toString (DoS)](https://github.com/advisories/GHSA-6pq8-jhm2-2vcw).

### react-router

- **high**, affected `>=7.0.0 <7.18.5`: [React Router: Unauthenticated denial of service via unbounded route-manifest path expansion during SSR document rendering](https://github.com/advisories/GHSA-2rq8-3rm6-2w8f).
- **high**, affected `>=7.0.0 <7.18.5`: [React Router: Prototype Pollution via Vendored turbo-stream Deserializer](https://github.com/advisories/GHSA-qhgm-jj2j-75wj).

### tinypool

- **critical**, affected `<=2.1.0`: [Tinypool: Prototype Pollution gadget in worker options leads to Remote Code Execution](https://github.com/advisories/GHSA-5gmw-xhrv-c9v3).
- **critical**, affected `<2.1.2`: [Tinypool: Prototype Pollution Gadget to RCE in run() options](https://github.com/advisories/GHSA-85c8-ppgw-ccpr).

### undici

- **moderate**, affected `>=6.5.0 <6.29.1`: [undici vulnerable to Denial of Service via unbounded memory in the EventSource parser](https://github.com/advisories/GHSA-4qv8-2p9j-2685).
- **high**, affected `>=6.23.0 <6.29.1`: [undici vulnerable to Denial of Service via unhandled error on excessive content-encodings](https://github.com/advisories/GHSA-xjj6-f33q-929c).
- **high**, affected `>=4.0.0 <6.29.1`: [undici vulnerable to TLS certificate validation bypass via dropped tls options in Agent](https://github.com/advisories/GHSA-2m5v-pch6-74hx).
- **high**, affected `>=4.2.1 <6.29.1`: [undici vulnerable to Denial of Service via TLS 1.2 certificate-changing renegotiation](https://github.com/advisories/GHSA-qrxm-fqhp-jwvm).
- **moderate**, affected `>=5.15.0 <6.29.1`: [undici WebSocket client vulnerable to Denial of Service via unbounded automatic PONG buffering](https://github.com/advisories/GHSA-9fm3-97px-rjf6).

### vite

- **moderate**, affected `=6.4.4`: [Vite: `server.fs.deny` bypassed with queries](https://github.com/advisories/GHSA-8g5g-mxqh-grgj).

### vitest

- **moderate**, affected `>=2.1.0 <4.1.11`: [Vitest: Path Traversal / Arbitrary File Read via @vitest/mocker Redirect Mock](https://github.com/advisories/GHSA-82fw-gwwq-j7x9).

## Remaining risk and next decision

Prisma 6.19.3 / @prisma/config 6.19.3 pin deepmerge-ts 7.1.5 and effect 3.21.0. Deepmerge's recursive graph exhaustion and Effect's TemplateLiteral regex denial of service remain. The application does not expose either facility to request input; this limits observed reachability but does not remove the vulnerable packages. Keep CLI inputs trusted and do not expose development tooling. A separately reviewed Prisma/config upgrade or tested override is required to close these findings. The user excluded that work from the approved upgrades.

[Deepmerge 8 release notes](https://github.com/RebeccaStevens/deepmerge-ts/releases/tag/v8.0.0) describe breaking behavior. [Vitest 4 migration guidance](https://v4.vitest.dev/guide/migration) supports the approved runner transition. [Nodemailer releases](https://github.com/nodemailer/nodemailer/releases) cover the approved SMTP update. Native Nodemailer types compile without application changes. No SMTP provider was contacted.

Nodemailer 10 requires Node >=20, satisfied by the local Node 22.11.0. Its bundled declarations replace the removed DefinitelyTyped package; this is a reviewed major transition rather than a promise of universal drop-in compatibility. The repository's type checks, stream-transport delivery tests, integration suites and browser checks passed across the documented reruns. Vitest 4 similarly changes runner internals and APIs; no application test assertions were removed.

Raw before/after registry reports are ignored local evidence at `artifacts/local-deployment/audit-before.json` and `audit-after.json`. Audit results reflect the registry at validation time and can change.

# Live Google OAuth verification

> This is a dated verification record, not a current process-health assertion. Paths below use their descriptive names after repository organization; the original local evidence bytes were preserved.

Completed 14 December 2026 (Asia/Calcutta) using manual browser interaction and backend/database observation. Google responses were real; no provider mocks, fabricated sessions or authentication bypasses were used.

## Configuration and startup

Reviewed `docs/deployment-guide.md`, Google OAuth routes, Google user-info/token exchange, session middleware and frontend configuration. The ignored root `.env` already contained the Client ID and Client Secret. Neither was printed, copied into tracked content or changed by the agent. All non-Google environment fingerprints matched the baseline after verification, preserving existing application secrets and unrelated settings.

| Setting | Value |
|---|---|
| Client type | Web application |
| Environment names | GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REDIRECT_URI |
| Frontend/JavaScript origin | http://localhost:5173 |
| Callback URI | http://localhost:4000/api/auth/google/callback |
| Sign-in entry | http://localhost:4000/api/auth/google |
| Requested scopes | openid email profile |
| Session configuration | Database-backed, seven-day expiry; HttpOnly, SameSite=Lax for local HTTP |

Google Cloud configuration guidance remains in the local deployment preparation report: Branding, Audience and Data Access; Web application client with the exact callback; External/Testing users added under Test users (Internal only for eligible Workspace organizations). [Google's web-server OAuth guidance](https://developers.google.com/identity/protocols/oauth2/web-server) documents localhost callbacks, and [consent configuration guidance](https://developers.google.com/workspace/guides/configure-oauth-consent) describes these Console settings.

Only the original API and frontend preview were restarted initially. The existing production frontend build already targeted localhost:4000, so no frontend rebuild was required for the server-only Client ID/Secret. At completion the normal API entry point was restored; frontend remained running. No infrastructure container restart was needed.

## Actual verification

Times below are local IST; ignored evidence logs use UTC.

| Check | Actual evidence/result |
|---|---|
| First Google sign-in/authorization | User confirmed success. `/api/auth/google` returned 302; the real Google callback returned 302 to `/dashboard` at 00:38:20. |
| Identity and session creation | Database changed from zero users/sessions to one Google-linked user and one active session. `/api/auth/me` returned 200 with authentication established. |
| Profile | Authenticated profile contained nonempty name, email and avatar URL. User confirmed the displayed profile/browser checks were working. Personal values were not recorded in the report. |
| Protected API access | Authenticated sender request returned 200. Independent requests without a session returned 401 for auth/me, emails, senders and search. An invalid session cookie also returned 401. |
| Logout | POST `/api/auth/logout` returned 204 at 00:41:15; active sessions changed from one to zero, while the Google-linked user remained. |
| Protected dashboard after logout | User confirmed the requested logout/direct-dashboard/login checks were working. The client-side route behavior was manually observed by the user, not browser automation. |
| Subsequent real login | Second callback returned 302 to `/dashboard` at 00:43:05. The database still had one user and gained one fresh active session. |
| Refresh persistence | After the user performed the requested refresh and replied “done”, auth/me and sender requests at 00:43:09 were authenticated. They returned 304 for unchanged cached representations. Authentication middleware had accepted the new session before conditional-response handling. |
| Final normal startup | API health and frontend login returned 200 after the normal API entry point was restored. Independent protected API requests still returned 401. |

The user performed Google account selection, authentication/consent and all browser actions manually. The automated Windows browser interface was blocked by URL-policy support limitations. Google Cloud Console settings and the exact consent-screen wording were not independently inspected; successful live callbacks confirm that Google accepted the configured client/callback for this account. No claim is made that a fresh consent dialog must appear when scopes were previously granted.

## Monitoring and preservation

Temporary ignored observers logged only request method/path (without query strings), status, authenticated boolean, callback destination category, profile-field presence and aggregate database counts. No OAuth codes/state values, access tokens, cookies, Client Secret or profile values were logged. A preliminary response hook caused preflight 500 responses; it was removed before manual sign-in, passive logging was used instead, and all four protected API preflight checks then returned their normal 401 responses.

At completion both temporary observer processes were stopped and the normal `apps/backend/src/server.ts` process was running. The frontend preview remained on port 5173. The delivery worker was never started. Normal OAuth-state consumption and logout invalidation occurred through the application's real authentication routes; no reset, bulk cleanup or business-record deletion was performed.

Final database snapshot: one user, one Google-linked profile, one session/active session; zero emails, senders, schedules, Slack connections and notification records. An unused state from an additional authorization start was observed; it is expiry-checked by the existing implementation and was left untouched. No Ethereal or Slack configuration, email or Slack notification was performed. No commits, pushes or history changes occurred.

## Files and commands

New report: `docs/google-oauth.md` (currently untracked). No application source, dependency, schema, migration or `.env` file was modified during this verification. The prior local deployment preparation implementation was preserved.

Ignored local artifacts under `artifacts/local-deployment/`: `google-oauth-environment-fingerprints.json`, `observe-google-oauth-api.mjs`, `google-oauth-api.log`, `monitor-google-oauth-sessions.mjs`, `google-oauth-session-history.jsonl`, `google-oauth-verification.json`. These are metadata-only local verification artifacts; they remain ignored by Git. Temporary API/database observers are no longer running.

Commands/actions: inspected exact process command lines; stopped only verified API/frontend PIDs; started `node --import tsx artifacts/local-deployment/observe-google-oauth-api.mjs` temporarily, Vite preview and the read-only monitor; performed HTTP health/negative-auth checks and read-only Prisma aggregate queries; compared non-Google environment fingerprints; stopped observers; restored `node --import tsx apps/backend/src/server.ts`; ran `git diff --check` and checked artifact ignores. Existing heavy test suites were not repeated for this configuration-only/manual verification; local deployment preparation results remain in its report.

Current normal startup commands, from the repository root:

```powershell
node --import tsx apps/backend/src/server.ts
# Separate terminal; existing build already targets the original API:
node node_modules/vite/bin/vite.js preview --config apps/frontend/vite.config.ts --host 127.0.0.1 --port 5173 --strictPort
```

Stop the respective process with Ctrl+C in its terminal. Do not start the delivery worker as part of live Google OAuth verification.

## Completion and limitations

Live Google OAuth verification is complete for this local Google account using user-confirmed browser behavior and corroborating real backend/session evidence. Additional accounts, denied consent, expired/replayed states, long-duration seven-day expiry and public HTTPS deployment were not live-tested here. Existing automated authentication coverage and the dependency-audit limitations are unchanged. At this verification checkpoint, Ethereal and Slack remained outside the authorized scope.

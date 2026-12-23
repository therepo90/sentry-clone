# 0006. Login with a session, projects and e-mail settings in the app, resolving issues, client on npm

- Status: Accepted (amends 0002, 0004, 0005) (amended by 0008)
- Date: 2026-10-18
- Commit: this commit

## Context
Clicking the issue page's "JSON" link (Bearer-protected `/api/issues/:id`) answered 401 and the browser dropped its cached
Basic credentials, so every following `/app/api` call failed with 401. The owner also wants to create projects in the
UI, configure SMTP in the app, let a project (customer) send alerts through its own HTTP mail service, mark issues as
done, publish the client to npm, and deploy to Caprover.

## Decision
- **No login by default** (the owner's call): `APP_LOGIN=false` leaves `/app/api` open, the sidebar has no "Log out".
  `APP_LOGIN=true` enables the login below.
- **Login form + session cookie** (when enabled) instead of browser Basic auth: `POST /app/api/login` sets `lighty_session`
  (`<expiresAt>.<HMAC>`, HttpOnly, SameSite=Lax, Secure on https), key derived from API_SECRET and the dashboard
  credentials, `SESSION_TTL_HOURS`. `/app/api` 401s carry no `WWW-Authenticate`; the app shows its login form. Basic auth
  still works for scripts. Writes to `/app/api` must be JSON (415 otherwise). The app shell (`/app`) is public.
  The "JSON" link now points to `/app/api/issues/:id`.
- **Projects from the app**: create (dialog), rename, alert e-mails, rotate key, all through `ProjectService` (shared
  with the admin API).
- **Mail profiles**: one shape (`transport`, `http`, `smtp`) for the default delivery (CouchDB `settings:mail`, edited in
  Settings, overriding `.env`) and per-project overrides (`project.mail`). An HTTP mail service is just a URL in the
  app: its `pw` is an implementation detail of that service, set only as the optional `MAIL_HTTP_PASSWORD` and sent
  only to `MAIL_HTTP_URL` (also when the app settings or a project point at that URL). Secrets never leave the server
  (`passwordSet`), empty passwords keep the stored ones, incomplete profiles are rejected with field paths, and both
  places have a "send test e-mail". `MailerPool` keeps one mailer per profile; timeouts stay in `.env`.
- **Resolve**: issues have `status` (`unresolved`/`resolved`), `resolvedAt`, `regressions`. Resolving or reopening by
  hand sends nothing. An event received after `resolvedAt` reopens the issue once and starts notification round n+1
  (job id `uuidv5(issueId:n)`), mailing "Issue is back". The issue list defaults to unresolved; sidebar counts are
  unresolved issues (view `issue_counts`).
- **npm**: `client/` is publishable (`lighty-errors-client`, MIT, ESM + .d.ts, only dist/README/LICENSE);
  `docs/publish-client.md` has the commands.
- **Caprover**: `docs/deploy-caprover.md` and `caprover.env.example`; nothing in the image changed.

## Consequences
- Mail passwords set in the app live in CouchDB (protect CouchDB like the app's secrets).
- "One e-mail per issue" became "one per issue round": a resolved issue that comes back mails again.
- Without `APP_LOGIN` anyone who reaches `/app` can read errors and change settings - keep it private or turn the login on.
- With `APP_LOGIN=true` the app needs a login once per `SESSION_TTL_HOURS`; changing the password or API_SECRET logs everyone out.

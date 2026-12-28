# AGENTS.md

Part 1 is how we write code in general (applies to every project of this owner).
Part 2 is specific to **LightyErrors** (repo folder `sentry-clone`).

---

# Part 1 — General guidelines

## Language and runtime
- **TypeScript**, `strict`, ESM, on **Node 26** (pinned in `.nvmrc`, use `nvm use`). Never assume an older Node.
- Relative imports use the `.ts` extension; type-only imports use `import type`.
- Dev runs TypeScript directly with **tsx** (no build step); `tsc` builds `dist/` only for images/deploys.

## Code structure
- **OOP.** Services are classes. Use TypeScript `private` / `public` / `readonly` (parameter properties are fine) —
  never JavaScript `#private` fields.
- **Dependency injection with inversify.** Services are `@injectable()`, dependencies come through the constructor with
  `@inject(TYPES.X)` (tokens in one `types.ts`, wiring in one composition root). No hand-made singletons, no `new` of
  services inside business code. Constructors have **no side effects** (no I/O, timers, connections) — do that in
  `start()` / `init()`. Legacy decorators with explicit tokens; don't depend on `emitDecoratorMetadata`.
- **Types live in `*.models.ts`.** Every `interface` and `type` goes into a `<area>.models.ts` file next to the code that
  owns it. Implementation files only import them. (`as const` value lists that define a type may sit with that type.)
- **Explicit entry points, no mode flags.** An entry point file (`*.main.ts`) decides what runs; never a `ROLE` /
  mode env var that switches behaviour. Prefer one application process unless there is a real need to split.
- Small modules, explicit names, comments explain *why*, not *what*.

## Configuration
- All configuration is validated with **zod** at startup into a typed, frozen config object; invalid config stops the
  process with a clear message. Only the config loader reads the environment.
- **No hardcoding.** URLs, hosts, ports, timeouts, limits, sizes, retry counts, folders → config with a default in the
  schema, documented in `.env.example`. Fixed protocol values are named `static readonly` constants.
- **Secrets only in `.env`** (git-ignored) — never in code, logs, tests, commits. Mask them in logs.
- **Don't copy data into config that can be fetched.** If a service provides it (e.g. proxy lists), call its API every
  time it is needed; `.env` only holds how to reach the service and shared credentials.

## Libraries
- HTTP client: **got** (never axios). Validation: **zod**. DI: **inversify**. UUIDs: **uuid** (`validate`, never hand-written regexes).
- Browser automation: **patchright** (never plain playwright/puppeteer). User agents: **user-agents**.
- Write operations of an HTTP API are protected by a secret from env (`Authorization: Bearer …`, 401 otherwise);
  which routes is configurable. Read-only views/dashboards may stay open when the owner says so.
- Prefer a well-known library over hand-written parsing/validation.
- Add a dependency only when it clearly pays off; prefer the standard library.

## Dev workflow and scripts
- Scripts are **bash** (the owner uses Git Bash on Windows) — never `.bat` / PowerShell.
- Split scripts by responsibility: **1) dependencies** (docker) · **2) the app** (host) · **3) a client** that calls the
  app over HTTP · plus a **self test** that runs all three.
- Scripts **narrate what they do** (numbered steps, ✔/✘, where to look next) and also log to a file.
- **Dependencies in docker, the app on the host.** Don't rebuild app images in the dev loop. Mind networking: on the
  host the app reaches containers via `localhost:<published port>`; inside compose via service names.
- Every datastore gets a **web UI** reachable from the browser — built into the app or into the datastore itself
  (no extra containers just for UIs) — and the app gets a dashboard for its own state plus a `/metrics` endpoint.
- Use published host ports that don't clash with locally installed services (e.g. Postgres on 5433), and make
  scripts detect port conflicts and leftover containers.
- Long-running processes write a pid file so scripts can stop them; use `taskkill` on Windows.
- Never auto-restart (watch mode) a process that runs jobs unless explicitly in a dev mode; never run `npm install`
  from a script while the app may be running. APIs log every request (method, path, status, ms).

## Commits and decisions
- **Never commit (or push) unless the owner explicitly says so** ("zrób commit"). Make the changes, report them, wait.
- **Every commit adds an ADR** in `docs/adr/NNNN-kebab-title.md` (copy `docs/adr/template.md`, next number, add a row to
  `docs/adr/README.md`): context, decision, consequences. Reverted decisions are marked `Superseded by NNNN` /
  `Amended by NNNN`, never deleted.
- Conventional commit messages (`feat:`, `fix:`, `refactor:`, `docs:`, `chore:`) that reference the ADR.

## Before you finish
1. `npm run typecheck` passes.
2. The self test passes.
3. `.env.example`, `AGENTS.md` and an ADR are updated.

---

# Part 2 — LightyErrors

## What it is

A lightweight, self-hosted error tracker in the spirit of Sentry — deliberately small. Applications (many can share a **project**,
each event names its `app`, ADR 0011) report errors over HTTP, usually through the **client library** in `client/` (Sentry-like API). The API only
validates and enqueues (**pg-boss**); a worker groups events into **issues** by fingerprint and stores everything in
**CouchDB**; the first event of a new issue triggers **one e-mail per alert recipient** (one global list, Settings),
repeats are only counted. Issues can be **resolved**; one that comes back reopens and mails once more. The **app**
(`web/`, Svelte 5 + SCSS, at `/app`, login form + session cookie; `APP_LOGIN=false` opens it) shows projects, issues, events and the queues from
JSON under `/app/api`, creates projects and edits Settings: alert recipients and an optional SMTP server (the HTTP mail
service and "log" exist only in `.env`). Events carry the client's context (`extra`) and log lines (`logs`). The **landing page + pricing** (`landing/`, Astro + SCSS) is at `/`.
One process serves all of it, deployed with **Caprover** (Dockerfile + captain-definition).

```
app + client/ ── POST /api/projects/:slug/events[/batch] (X-Project-Key) ──▶ IngestController ──▶ pg-boss "ingest"
  (batches, retries, flush)          202 { eventId | results[] }                                     │
                                                                                 IngestProcessor ◀──┘
                                                       CouchDB ◀── issue (create-only) ─┤ Fingerprinter
                                                               ◀── event (create-only) ─┤
                              pg-boss "notify" (job id = uuidv5(issueId)) ◀── if pending ┘
                                   └──▶ NotificationProcessor ──▶ Mailer (http | smtp | log), per recipient, progress on the issue
operator ── /api/* admin (Bearer API_SECRET) · /app (Svelte) + /app/api/* (session cookie or Basic) · / (landing) · /health · /metrics
```

Decisions and reasons: `docs/adr/` — read the index before larger changes.

## Stack
API: Node 26 · TypeScript · inversify · zod · Express 5 (helmet, express-rate-limit) · pg-boss 10 (Postgres 14+) · CouchDB 3 · got · nodemailer · uuid · tsx.
App (`web/`): Svelte 5 (runes) · Vite · SCSS (sass) · no router/state libraries. Landing (`landing/`): Astro · SCSS.
npm workspaces: `client`, `web`, `landing` - one `npm install` at the root.
Dev dependencies in docker: Postgres (:5433), CouchDB (:5984), Mailpit (SMTP :1025, UI :8025; `MAIL_TRANSPORT=smtp`).
`client/`: zero-dependency TypeScript library (fetch), its own package `lighty-errors-client`.

## Commands

```bash
nvm use
./scripts/deps.sh              # 1) Postgres + CouchDB in docker, healthy + host login check        (npm run deps:up)
./scripts/app.sh               # 2) the app on the host, Ctrl+C stops it                             (npm run app)
./scripts/app.sh dev           #    watch src/                                                       (npm run app:dev)
./scripts/app.sh --bg          #    ...in background (app.log); ./scripts/app.sh stop
./scripts/report.sh <slug> <key> ["msg"]   # 3) HTTP client: report one error with curl               (npm run report)
./scripts/example.sh           #    client examples: example.ts, demo-api.ts (captureException), crash  (npm run example)
npm test                       # unit tests (node:test, no docker); npm run test:file -- <path> for one file
./selftest.sh                  # all of the above + typecheck + unit tests + scripts/e2e.ts + examples           (npm run selftest)
npm run dev:web:mock           # the app on mock data, no API needed (http://localhost:5173/app/)
npm run dev:web                # the app with hot reload against a running API (proxy /app/api -> :3000)
npm run dev:landing            # the landing page (http://localhost:4321/)
npm run build && npm start     # build web + landing + API, run compiled (what the docker image does)
npm run check:web              # svelte-check
npm run client:build           # client/dist (ESM + .d.ts)
npm run deploy                 # typecheck + caprover deploy of branch main (needs CAPROVER_PW)
```

UIs: app `http://localhost:3000/app/` (user `DASHBOARD_USER`, password `DASHBOARD_PASSWORD` or `API_SECRET`); its sidebar
section "Maintenance" links queues/failed jobs (`/app/queue`), CouchDB Fauxton, Mailpit (`MAIL_UI_URL`), `/health`,
`/metrics` · landing `http://localhost:3000/` and `/pricing/`.

## Layout

```
src/
  index.ts                     the entry point -> Bootstrap(TYPES.LightyApplication).run(process.env)
  app/                         Bootstrap, ProcessLifecycle (pid, signals, retries, shutdown), LightyApplication
  di/                          types.ts (tokens), container.ts (ContainerBuilder, singletons)
  config/                      config.models.ts (AppConfig), config.schema.ts (zod), config-loader.ts
  logging/ retry/              Logger (JSON lines), RetryPolicy
  storage/                     CouchClient (create-only / optimistic update / views), LightyDesign (views)
  projects/                    ProjectRepository, ProjectService (create/update/rotate, views without secrets),
                               ProjectKeyVerifier (cache + stale fallback), ProjectInputValidator, Dsn
  issues/                      Fingerprinter, IssueRepository (stats, daily counts, notification rounds, resolve/reopen),
                               EventRepository
  ingest/                      EventValidator (zod, truncation), IngestProcessor
  notify/                      MailSettingsService (project override > settings:mail in CouchDB > .env), MailerPool ->
                               HttpMailer | SmtpMailer | LogMailer, MailProfiles (mask/merge/check), MailInputValidator,
                               IssueMailComposer, NotificationProcessor (per recipient, rounds, time budget), QueueWorkers
  queue/                       QueueService (pg-boss wrapper, queue stats for the dashboard)
  dashboard/                   DashboardService (JSON for the app), dashboard.models.ts (mirrored in web/), StackParser
  api/                         ApiServer, IngestController (+batch, CORS), AdminController, AppApiController (/app/api:
                               login, projects, settings, resolve), StaticSitesController (/app SPA + landing),
                               Health/Metrics, AuthGuard (Bearer, session cookie, Basic), RateLimits, SecurityHeaders
  testing/                     fakes for tests (FakeCouchClient, FakeQueueService) and TestApp (the real API on a random port)
web/                           the app: Svelte 5 + Vite + SCSS. src/lib (api.models.ts, http-api, mock-api, auth, router,
                               forms, format), src/components (Sidebar, LoginPage, NewProjectDialog, SmtpForm,
                               TestMail, StackTrace, BarChart, Torch...), src/pages (Overview, Project, ProjectSettings,
                               Issue, Settings, Queue), src/styles/_tokens.scss, app.scss
landing/                       Astro + SCSS: src/pages/index.astro, pricing.astro, components (Plans, AppPreview, Torch)
client/                        lighty-errors-client (published to npm, docs/publish-client.md): src/ (LightyClient,
                               HttpTransport, parseDsn, index = Sentry-like API), example/, README.md, LICENSE
scripts/                       lib.sh, deps.sh, app.sh, report.sh, example.sh, e2e.ts (self test client)
Dockerfile, captain-definition Caprover deploy (docs/deploy-caprover.md, caprover.env.example) · docker-compose.yml
docs/adr/                      architecture decision records
```

## API

| Method | Path | Auth | Notes |
|---|---|---|---|
| `POST` | `/api/projects/:slug/events` | `X-Project-Key` (or `Bearer <key>`) | one event → `202 { eventId, status: queued\|duplicate }`; 400, 401, 413; 429, 503 = retry |
| `POST` | `/api/projects/:slug/events/batch` | `X-Project-Key` | `{ events: [...] }` (≤ `INGEST_MAX_BATCH`) → `202 { accepted, invalid, results: [{ index, status, eventId?, errors? }] }` |
| `POST` | `/api/projects` | Bearer `API_SECRET` | `{ slug, name? }` → `201` project incl. `key` and `dsn`; 409 exists |
| `GET` | `/api/projects`, `/api/projects/:slug` | Bearer | incl. `dsn` |
| `PATCH` | `/api/projects/:slug` | Bearer | `{ name }` |
| `GET`/`PUT` | `/api/settings/mail` | Bearer | the same as Settings in the app (for scripts, e.g. e2e) |
| `POST` | `/api/projects/:slug/rotate-key` | Bearer | new key, old one rejected at once |
| `DELETE` | `/api/projects/:slug` | Bearer | the project with its issues and events, for good → `{ slug, issues, events }` (ADR 0009) |
| `GET` | `/api/projects/:slug/issues` | Bearer | issues with `count`, `firstSeen`, `lastSeen`, `notification` |
| `GET` | `/api/issues/:id` | Bearer | issue + latest events |
| `POST` | `/api/issues/:id/resolve`, `/api/issues/:id/reopen` | Bearer | mark done / not done (no e-mail) |
| `POST` | `/app/api/login`, `/app/api/logout` | open | `{ user, password }` → session cookie (HttpOnly, SameSite=Lax) |
| `POST`/`PATCH`/`DELETE` | `/app/api/projects[/:slug]`, `/app/api/projects/:slug/rotate-key` | session | the app's project actions (JSON only, 415 otherwise) |
| `GET`/`PUT` | `/app/api/settings/mail`, `POST /app/api/settings/mail/test` | session | `{ recipients, smtp, subjectPrefix }` (view adds `delivery: smtp\|server`, `smtp.passwordSet`); test → `{ ok, error }` |
| `POST` | `/app/api/issues/:id/resolve`, `/app/api/issues/:id/reopen` | session | |
| `POST` | `/app/api/issues/bulk` | session | `{ action: resolve\|reopen\|delete, issueIds }` (≤ 1000) → `{ done }`; delete is for good, events first (ADR 0011) |
| `GET` | `/app/api/session`, `/app/api/overview`, `/app/api/projects/:slug/issues` and `/app/api/issues` (every project) `?q=&app=&level=&status=unresolved\|resolved\|all&sort=&page=`, `/app/api/issues/:id?event=`, `/app/api/queue` | session | JSON for the app |
| `GET` | `/app/*` | open | the app shell (web/dist, index.html for client routes; no data); `/dashboard*` redirects here |
| `GET` | `/`, `/pricing/` | open | landing page (landing/dist) |
| `GET` | `/health` | open | Postgres + CouchDB |
| `GET` | `/metrics` | session, Basic or Bearer | memory + jobs per queue/state |

Ingest routes send CORS headers (`*`) so browsers can report. DSN: `<scheme>://<key>@<host>[/base]/<slug>` (from `PUBLIC_URL`).
Event body: `{ app, eventId?, timestamp?, level?: fatal|error|warning|info|debug, message?, exception?: { type, value?, stacktrace? },
fingerprint?: string[], environment?, release?, serverName?, tags?, user?, extra?, request?: { method?, url? } }` —
`app` (≤ 64 characters) and `message` or `exception` required; long texts are truncated (`EVENT_MAX_*`).

## Invariants — keep these true
1. **Ingest is asynchronous.** The HTTP handlers only authenticate, validate and enqueue; they never write CouchDB.
   If enqueueing fails they answer 503 so the client retries — an accepted (202) event is in Postgres.
2. **Every worker step is idempotent** (pg-boss retries at any point): issue and event are create-only documents with
   deterministic ids (`issue:<sha256(slug+app+fingerprint)>`, `event:<eventId>`); the eventId is the ingest job id and
   `uuidv5(issueId)` the notify job id, so pg-boss holds at most one of each. A batch is enqueued event by event; a
   resent batch only produces `duplicate`s.
3. **One e-mail per issue round and recipient.** Mail only while `issue.notification.status === 'pending'` for the
   job's round; each delivery (or permanent rejection) is recorded on the issue before the next recipient, so a retry
   continues where it stopped. After `sent`/`failed`/`skipped` the round never queues another notify job; repeats
   never send mail. **Resolve/reopen**: resolving by hand sends nothing; an event *received after* `resolvedAt`
   reopens the issue once (`reopenIfResolvedBefore`) and starts round n+1 (job id `uuidv5(issueId:n)`), which mails
   "Issue is back" once. Events received before the resolve (retried jobs, queue lag) never reopen it. A notify attempt
   uses at most 80 % of `NOTIFY_EXPIRE_SEC` (zod-checked against the timeouts), so pg-boss never runs it twice at once.
   Mailers throw `MailRejectedError` for permanent failures (HTTP 4xx except 408/425/429, SMTP 5xx), anything else is retried.
4. **Counts come from CouchDB views over events** (`issue_stats`, `issue_days`, `project_days`), never from counter
   fields — repeated events do not write the issue doc, so there are no update conflicts and nothing is counted twice.
5. **The issue is created before its event**, the event before the notify job.
6. **Multi-project:** every document carries `projectSlug`; the issue id hashes the slug and the `app`
   (events from before ADR 0011 have none and keep their ids). Project keys are compared in
   constant time; unknown project and wrong key look the same (401).
7. **Expiry > work** for ingest (`INGEST_EXPIRE_SEC` ≥ 4 CouchDB timeouts, zod-enforced).
8. Admin API needs `API_SECRET`. `/app/api` needs a login unless `APP_LOGIN=false` (only for a private
   network). The login is the session cookie
   (HMAC of the expiry, key derived from the credentials) or Basic auth, answers 401 without `WWW-Authenticate` (the app shows its login form - browser Basic
   prompts lost their credentials whenever another path answered 401). It always accepts writes only as JSON. The app
   never links to Bearer-protected `/api/*`. `/metrics` needs the app's login or Bearer `API_SECRET`. `/health`, the landing page and the app shell expose no data.
   The app renders data only through Svelte's escaping (never `{@html}` with event data).
9. Fingerprint = client `fingerprint`, else exception type + top `FINGERPRINT_FRAMES` frames without line/column numbers,
   query strings and hashes, else type + message with numbers/ids replaced. Changing it regroups future events (ADR).
10. **client/**: no runtime dependencies, never throws into the host app, never blocks it (timer `unref`), keeps events
    on network errors/5xx/429 (backoff 1–60 s, same eventIds), splits on 413, drops on other 4xx with a warning,
    flushes on `beforeExit`, reports uncaught exceptions and exits(1) like Node. The one exception to "never throws": `init` without `app`.
    A change the server requires from clients is deployed in the applications first, the server last. Being a published library it uses
    `.js` relative imports (its `.d.ts` must work for consumers) — the one exception to Part 1.
11. **App ↔ API contract**: `src/dashboard/dashboard.models.ts` and `web/src/lib/api.models.ts` describe the same JSON;
    change both together. `/app/api/*` never falls through to index.html. The mock (`web/src/lib/mock-api.ts`) must
    implement the same `Api` interface so `npm run dev:web:mock` keeps working.
12. **One build**: `npm run build` builds web/, landing/ and the API; the image serves web/dist and landing/dist
    (`WEB_DIST_DIR`, `LANDING_DIST_DIR`). Missing builds answer with a hint, the API keeps working.
13. **E-mail settings live in one place** (`settings:mail`, Settings in the app; until saved `.env`): the alert
    recipients for every project and an optional SMTP server. Projects have no recipients or delivery of their own
    (old `notifyEmails`/`mail` fields are dropped on the next write). Delivery = that SMTP server when it has a host,
    else the server's own profile from `.env` (`MAIL_TRANSPORT` smtp/http/log - HTTP and log are never offered in the
    app). Timeouts always from `.env` (they bound NOTIFY_EXPIRE_SEC). The SMTP password is never sent back
    (`passwordSet`), an empty one keeps the stored one; incomplete SMTP settings are rejected with field paths
    (`MailProfiles.smtpProblems`). `pw` of the HTTP service is only the optional `MAIL_HTTP_PASSWORD`.
14. **Events carry context and log**: `extra` (any JSON, shown as "Context") and `logs` (newest 200 lines kept,
    message ≤ 2000 chars, unknown levels → `log`, bad times normalized - never reject an event for its log). The
    client caps them (`maxLogs` 100, ~32 KB) and never records its own `[lighty]` console lines. The issue page's
    recent-events list omits logs.
15. **Secure by default (ADR 0008).** Every router that checks a secret mounts `RateLimits.failedLogins()` before the
    guard (one shared counter). `X-Forwarded-For` counts only with `TRUST_PROXY_HOPS`. The example `API_SECRET` works
    only on localhost and must stay equal in `.env.example` and `config.schema.ts` (tested). A stored secret is never
    sent to a host it was not entered for. The CSP allows scripts from this server only: no inline scripts, no CDNs.
    Unknown projects are never answered from the cache during an outage (503, not 401: the client drops events on 401).

## Checks specific to this app
- `./selftest.sh` ends with `✔ self test succeeded` (grouping, duplicate eventId, exactly 2 logged e-mails, example run + crash).
- Touched ingest/notify? Same error twice → 1 issue, count 2, 1 mail per recipient; mail service down → notify job
  retries (`/app/queue`) and mails each recipient once when it is back; CouchDB down → `POST …/events` still 202
  for a recently used project and the events are stored after CouchDB returns.
- Touched client/? `npm run client:build` and `./scripts/example.sh`; check the crash run exits 1 and its event arrives.
  `./scripts/example-external.sh` uses the published package, so it works only after the release.
- Touched web/? `npm run check:web`, `npm run dev:web:mock` (every page, narrow window too: login, new project, project
  settings, settings, resolve), `npm run build`.
- Touched auth, limits or headers? `npm test`; log in, click every link on the issue page (incl. "JSON"), make sure the app stays logged in.
- Touched landing/? `npm run dev:landing`, `npm run build`.

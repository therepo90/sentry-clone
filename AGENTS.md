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

A lightweight, self-hosted error tracker in the spirit of Sentry — deliberately small. Applications (one **project**
each) report errors over HTTP, usually through the **client library** in `client/` (Sentry-like API). The API only
validates and enqueues (**pg-boss**); a worker groups events into **issues** by fingerprint and stores everything in
**CouchDB**; the first event of a new issue triggers **one e-mail per recipient** (HTTP mail service, SMTP, or log),
repeats are only counted. A server-rendered dashboard (light theme) shows projects, issues, events and the queues.
One process, deployed with **Caprover** (Dockerfile + captain-definition).

```
app + client/ ── POST /api/projects/:slug/events[/batch] (X-Project-Key) ──▶ IngestController ──▶ pg-boss "ingest"
  (batches, retries, flush)          202 { eventId | results[] }                                     │
                                                                                 IngestProcessor ◀──┘
                                                       CouchDB ◀── issue (create-only) ─┤ Fingerprinter
                                                               ◀── event (create-only) ─┤
                              pg-boss "notify" (job id = uuidv5(issueId)) ◀── if pending ┘
                                   └──▶ NotificationProcessor ──▶ Mailer (http | smtp | log), per recipient, progress on the issue
operator ── /api/projects* (Bearer API_SECRET) · /dashboard (Basic auth) · /health · /metrics
```

Decisions and reasons: `docs/adr/` — read the index before larger changes.

## Stack
Node 26 · TypeScript · inversify · zod · Express 5 · pg-boss 10 (Postgres 14+) · CouchDB 3 · got · nodemailer · uuid · tsx.
Dev dependencies in docker: Postgres (:5433), CouchDB (:5984). E-mails in dev: `MAIL_TRANSPORT=log` (written to app.log).
`client/`: zero-dependency TypeScript library (fetch), its own package `lighty-errors-client`.

## Commands

```bash
nvm use
./scripts/deps.sh              # 1) Postgres + CouchDB in docker, healthy + host login check        (npm run deps:up)
./scripts/app.sh               # 2) the app on the host, Ctrl+C stops it                             (npm run app)
./scripts/app.sh dev           #    watch src/                                                       (npm run app:dev)
./scripts/app.sh --bg          #    ...in background (app.log); ./scripts/app.sh stop
./scripts/report.sh <slug> <key> ["msg"]   # 3) HTTP client: report one error with curl               (npm run report)
./scripts/example.sh           #    client library example: init(dsn), captureException, flush, crash (npm run example)
./selftest.sh                  # all of the above + typecheck + scripts/e2e.ts + example             (npm run selftest)
npm run build && npm start     # compiled (docker image)
npm run client:build           # client/dist (ESM + .d.ts)
npm run deploy                 # typecheck + caprover deploy of branch main (needs CAPROVER_PW)
```

UIs: dashboard `http://localhost:3000/dashboard` (user `DASHBOARD_USER`, password `DASHBOARD_PASSWORD` or `API_SECRET`)
· queues/failed jobs `/dashboard/queue` · CouchDB Fauxton `http://localhost:5984/_utils` · `/metrics` · `/health`.

## Layout

```
src/
  index.ts                     the entry point -> Bootstrap(TYPES.LightyApplication).run(process.env)
  app/                         Bootstrap, ProcessLifecycle (pid, signals, retries, shutdown), LightyApplication
  di/                          types.ts (tokens), container.ts (ContainerBuilder, singletons)
  config/                      config.models.ts (AppConfig), config.schema.ts (zod), config-loader.ts
  logging/ retry/              Logger (JSON lines), RetryPolicy
  storage/                     CouchClient (create-only / optimistic update / views), LightyDesign (views)
  projects/                    ProjectRepository, ProjectKeyVerifier (cache + stale fallback), ProjectInputValidator, Dsn
  issues/                      Fingerprinter, IssueRepository (stats, daily counts, notification), EventRepository
  ingest/                      EventValidator (zod, truncation), IngestProcessor
  notify/                      MailerFactory -> HttpMailer | SmtpMailer | LogMailer, IssueMailComposer,
                               NotificationProcessor (per recipient, time budget), QueueWorkers
  queue/                       QueueService (pg-boss wrapper, queue stats for the dashboard)
  dashboard/                   DashboardService, DashboardView + DashboardStyles (server-rendered HTML), StackParser
  api/                         ApiServer, IngestController (+batch, CORS), AdminController, DashboardController,
                               Health/Metrics, AuthGuard
client/                        lighty-errors-client: src/ (LightyClient, HttpTransport, parseDsn, index = Sentry-like API),
                               example/example.ts, README.md
scripts/                       lib.sh, deps.sh, app.sh, report.sh, example.sh, e2e.ts (self test client)
Dockerfile, captain-definition Caprover deploy · docker-compose.yml dev deps (+ app profile)
docs/adr/                      architecture decision records
```

## API

| Method | Path | Auth | Notes |
|---|---|---|---|
| `POST` | `/api/projects/:slug/events` | `X-Project-Key` (or `Bearer <key>`) | one event → `202 { eventId, status: queued\|duplicate }`; 400, 401, 413, 503 = retry |
| `POST` | `/api/projects/:slug/events/batch` | `X-Project-Key` | `{ events: [...] }` (≤ `INGEST_MAX_BATCH`) → `202 { accepted, invalid, results: [{ index, status, eventId?, errors? }] }` |
| `POST` | `/api/projects` | Bearer `API_SECRET` | `{ slug, name?, notifyEmails? }` → `201` project incl. `key` and `dsn`; 409 exists |
| `GET` | `/api/projects`, `/api/projects/:slug` | Bearer | incl. `dsn` |
| `PATCH` | `/api/projects/:slug` | Bearer | `{ name?, notifyEmails? }` |
| `POST` | `/api/projects/:slug/rotate-key` | Bearer | new key, old one rejected at once |
| `GET` | `/api/projects/:slug/issues` | Bearer | issues with `count`, `firstSeen`, `lastSeen`, `notification` |
| `GET` | `/api/issues/:id` | Bearer | issue + latest events |
| `GET` | `/dashboard`, `/dashboard/projects/:slug?q=&level=&sort=last\|first\|events&page=`, `/dashboard/issues/:id?event=`, `/dashboard/queue` | Basic | HTML |
| `GET` | `/health`, `/metrics` | open | Postgres + CouchDB; memory + jobs per queue/state |

Ingest routes send CORS headers (`*`) so browsers can report. DSN: `<scheme>://<key>@<host>[/base]/<slug>` (from `PUBLIC_URL`).
Event body: `{ eventId?, timestamp?, level?: fatal|error|warning|info|debug, message?, exception?: { type, value?, stacktrace? },
fingerprint?: string[], environment?, release?, serverName?, tags?, user?, extra?, request?: { method?, url? } }` —
`message` or `exception` required; long texts are truncated (`EVENT_MAX_*`).

## Invariants — keep these true
1. **Ingest is asynchronous.** The HTTP handlers only authenticate, validate and enqueue; they never write CouchDB.
   If enqueueing fails they answer 503 so the client retries — an accepted (202) event is in Postgres.
2. **Every worker step is idempotent** (pg-boss retries at any point): issue and event are create-only documents with
   deterministic ids (`issue:<sha256(slug+fingerprint)>`, `event:<eventId>`); the eventId is the ingest job id and
   `uuidv5(issueId)` the notify job id, so pg-boss holds at most one of each. A batch is enqueued event by event; a
   resent batch only produces `duplicate`s.
3. **One e-mail per issue and recipient.** Mail only while `issue.notification.status === 'pending'`; each delivery
   (or permanent rejection) is recorded on the issue before the next recipient, so a retry continues where it stopped.
   After `sent`/`failed`/`skipped` an issue never queues another notify job; repeats never send mail. A notify attempt
   uses at most 80 % of `NOTIFY_EXPIRE_SEC` (zod-checked against the timeouts), so pg-boss never runs it twice at once.
   Mailers throw `MailRejectedError` for permanent failures (HTTP 4xx except 408/425/429, SMTP 5xx), anything else is retried.
4. **Counts come from CouchDB views over events** (`issue_stats`, `issue_days`, `project_days`), never from counter
   fields — repeated events do not write the issue doc, so there are no update conflicts and nothing is counted twice.
5. **The issue is created before its event**, the event before the notify job.
6. **Multi-project:** every document carries `projectSlug`; the issue id hashes the slug. Project keys are compared in
   constant time; unknown project and wrong key look the same (401).
7. **Expiry > work** for ingest (`INGEST_EXPIRE_SEC` ≥ 4 CouchDB timeouts, zod-enforced).
8. Admin API needs `API_SECRET`; the dashboard is behind Basic auth (stack traces, keys); `/health` and `/metrics`
   stay open and expose no data. Everything rendered is HTML-escaped (`DashboardView.esc`).
9. Fingerprint = client `fingerprint`, else exception type + top `FINGERPRINT_FRAMES` frames without line/column numbers,
   query strings and hashes, else type + message with numbers/ids replaced. Changing it regroups future events (ADR).
10. **client/**: no runtime dependencies, never throws into the host app, never blocks it (timer `unref`), keeps events
    on network errors/5xx/429 (backoff 1–60 s, same eventIds), splits on 413, drops on other 4xx with a warning,
    flushes on `beforeExit`, reports uncaught exceptions and exits(1) like Node. Being a published library it uses
    `.js` relative imports (its `.d.ts` must work for consumers) — the one exception to Part 1.

## Checks specific to this app
- `./selftest.sh` ends with `✔ self test succeeded` (grouping, duplicate eventId, exactly 2 logged e-mails, example run + crash).
- Touched ingest/notify? Same error twice → 1 issue, count 2, 1 mail per recipient; mail service down → notify job
  retries (`/dashboard/queue`) and mails each recipient once when it is back; CouchDB down → `POST …/events` still 202
  for a recently used project and the events are stored after CouchDB returns.
- Touched client/? `npm run client:build` and `./scripts/example.sh`; check the crash run exits 1 and its event arrives.

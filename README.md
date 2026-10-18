# LightyErrors

Lightweight, self-hosted error tracker in the spirit of Sentry — without the bloat.

- **Client library with a Sentry-like API** (`client/`): `init({ dsn })`, `captureException`, `captureMessage`,
  `flush(2000)`; batches events, retries with backoff, flushes before the process exits, reports uncaught errors
- **HTTP API** for reporting (single events or batches), many **projects** (each with its own key/DSN and e-mail list)
- **asynchronous and reliable**: the API only enqueues (pg-boss / Postgres), workers retry with backoff, every step is idempotent
- events grouped into **issues** by fingerprint (stack frames without line numbers), stored in **CouchDB**
- **one e-mail per new issue** to the project's `notifyEmails` — via your HTTP mail service, SMTP, or just the log in dev;
  repeated occurrences are only counted
- **app** (Svelte, light, Sentry-like) at `/app`: projects with 14-day charts → issues (search, level filter, sort,
  charts) → issue page (stack frames, recent events, tag breakdown, request, user, extra data); "Maintenance" with the
  queues, CouchDB, Mailpit, health and metrics. Runs on mock data with `npm run dev:web:mock`
- **landing page + pricing** (Astro) at `/`

## Run locally

```bash
nvm use && npm install
./selftest.sh                 # docker deps + build + app + typecheck + end-to-end check + client examples
# or step by step:
./scripts/deps.sh             # Postgres :5433, CouchDB :5984, Mailpit :1025 / UI :8025
./scripts/app.sh              # builds web/ + landing/ if needed; http://localhost:3000/app/ (admin / API_SECRET)
./scripts/example.sh          # client examples against the running app (incl. demo API with captureException)
```

Front-end work:

```bash
npm run dev:web:mock          # the app on generated data, no API or database needed - http://localhost:5173/app/
npm run dev:web               # the app with hot reload against the running API
npm run dev:landing           # the landing page - http://localhost:4321/
npm run build                 # web/dist + landing/dist + dist (API), what the docker image runs
```

In dev, e-mails go to Mailpit (`MAIL_TRANSPORT=smtp`, UI at http://localhost:8025).

## Report errors with the client

```ts
import * as Lighty from 'lighty-errors-client'; // client/ in this repo (npm run client:build)

Lighty.init({ dsn: 'https://<project-key>@errors.example.com/shop', environment: 'production', release: 'shop@1.4.2' });

try {
  checkout();
} catch (err) {
  Lighty.captureException(err, { tags: { feature: 'checkout' }, extra: { orderId } });
}
await Lighty.flush(2000);
```

The DSN is on the project page of the app ("Connect an app") and in the admin API responses.
[client/example/demo-api.ts](client/example/demo-api.ts) is a small HTTP API whose error handler calls
`Lighty.captureException(err, { request, tags, user })` - run `./scripts/example.sh` and open the issues to see the
stack traces.
Details (batching, retries, process hooks, options): [client/README.md](client/README.md).
Create a project:

```bash
curl -X POST http://localhost:3000/api/projects -H "Authorization: Bearer $API_SECRET" \
  -H 'Content-Type: application/json' -d '{"slug":"shop","name":"Shop","notifyEmails":["dev@example.com"]}'
# -> { "slug": "shop", "key": "...", "dsn": "http://...@localhost:3000/shop", ... }
```

Without the client: `POST /api/projects/<slug>/events` with header `X-Project-Key` and
`{"exception":{"type":"TypeError","value":"x is undefined","stacktrace":"..."}}` → `202`. All endpoints and the event
format: [AGENTS.md](AGENTS.md#api).

## E-mails

| `MAIL_TRANSPORT` | What happens |
|---|---|
| `http` | `POST MAIL_HTTP_URL` with JSON `{ "to", "subject", "body", "pw": MAIL_HTTP_PASSWORD }`, one request per recipient; `body` is HTML (`MAIL_HTTP_BODY=text` for plain text) |
| `smtp` | SMTP server (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`) |
| `log` | written to the app log |

2xx = delivered; 408/425/429/5xx/network = retried with backoff; other 4xx (SMTP 5xx) = that recipient is marked rejected.
Every delivery is recorded on the issue, so a retry never mails the same person twice. `MAIL_SUBJECT_PREFIX` is put in
front of every subject.

## Deploy to Caprover

The repo has a `Dockerfile` and `captain-definition`; the image builds the app, the landing page and the API and runs
one process (API + app + landing + workers).

1. **Postgres**: one-click app *PostgreSQL* (e.g. app name `postgres`, database `lighty`).
2. **CouchDB**: one-click app *CouchDB* (e.g. `couchdb`) with an admin user/password.
3. **The app**: create app `lighty-errors`, *HTTP port* `3000`, enable HTTPS, then set environment variables:
   ```
   API_SECRET=<openssl rand -hex 32>
   PUBLIC_URL=https://lighty-errors.<your-caprover-domain>
   DATABASE_URL=postgres://<user>:<password>@srv-captain--postgres:5432/lighty
   COUCHDB_URL=http://srv-captain--couchdb:5984
   COUCHDB_USER=<admin>
   COUCHDB_PASSWORD=<password>
   MAIL_TRANSPORT=http
   MAIL_HTTP_URL=<your mail service URL>
   MAIL_HTTP_PASSWORD=<pw>
   MAIL_SUBJECT_PREFIX=LightyErrors
   ```
4. Deploy: `npm run deploy` (typecheck, then `caprover deploy -a lighty-errors -b main -n captain-01`, password in
   `CAPROVER_PW`) — Caprover builds the **committed** `main` branch.
5. Check `https://…/health` → `{"ok":true,…}`, open `/app/`, create projects, put the DSN into your apps.
   The landing page is at `/`, pricing at `/pricing/`.

The app creates the CouchDB database and views and the pg-boss schema on start and retries while the databases boot.

## Docs
- [AGENTS.md](AGENTS.md) — conventions, architecture, invariants, API
- [client/README.md](client/README.md) — the client library
- [docs/adr](docs/adr/README.md) — decisions
- [.env.example](.env.example) — every setting with its default

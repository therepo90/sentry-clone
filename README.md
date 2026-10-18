# LightyErrors

Lightweight, self-hosted error tracker in the spirit of Sentry — without the bloat.

- **Client library with a Sentry-like API** (`client/`): `init({ dsn })`, `captureException`, `captureMessage`,
  `flush(2000)`; batches events, retries with backoff, flushes before the process exits, reports uncaught errors
- **HTTP API** for reporting (single events or batches), many **projects** (each with its own key/DSN and e-mail list)
- **asynchronous and reliable**: the API only enqueues (pg-boss / Postgres), workers retry with backoff, every step is idempotent
- events grouped into **issues** by fingerprint (stack frames without line numbers), stored in **CouchDB**
- **one e-mail per new issue** to the project's `notifyEmails` — via your HTTP mail service, SMTP, or just the log in dev;
  repeated occurrences are only counted
- **dashboard** (light, Sentry-like): projects with 14-day charts → issues (search, level filter, sort, charts) →
  issue page (stack frames, recent events, tag breakdown, request, user, extra data); queue page with failed jobs

## Run locally

```bash
nvm use && npm install
./selftest.sh                 # docker deps + app + typecheck + end-to-end check + client example
# or step by step:
./scripts/deps.sh             # Postgres :5433, CouchDB :5984
./scripts/app.sh              # http://localhost:3000/dashboard  (admin / API_SECRET from .env)
./scripts/example.sh          # client example against the running app
```

In dev, e-mails are written to the app log (`MAIL_TRANSPORT=log`).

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

The DSN is on the project page of the dashboard ("Connect an app") and in the admin API responses.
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
| `log` | written to the app log (dev) |

2xx = delivered; 408/425/429/5xx/network = retried with backoff; other 4xx (SMTP 5xx) = that recipient is marked rejected.
Every delivery is recorded on the issue, so a retry never mails the same person twice. `MAIL_SUBJECT_PREFIX` is put in
front of every subject.

## Deploy to Caprover

The repo has a `Dockerfile` and `captain-definition`; the image runs one process (API + dashboard + workers).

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
5. Check `https://…/health` → `{"ok":true,…}`, open `/dashboard`, create projects, put the DSN into your apps.

The app creates the CouchDB database and views and the pg-boss schema on start and retries while the databases boot.

## Docs
- [AGENTS.md](AGENTS.md) — conventions, architecture, invariants, API
- [client/README.md](client/README.md) — the client library
- [docs/adr](docs/adr/README.md) — decisions
- [.env.example](.env.example) — every setting with its default

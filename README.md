# sentry-clone

Lightweight, self-hosted error tracker in the spirit of Sentry — without the bloat.

- **HTTP API** for reporting errors, many **projects** (each with its own key and e-mail list)
- **asynchronous and reliable**: the API only enqueues (pg-boss / Postgres), workers retry with backoff, every step is idempotent
- events grouped into **issues** by fingerprint (stack frames without line numbers), stored in **CouchDB**
- **one e-mail per new issue** to the project's `notifyEmails`; repeated occurrences are only counted
- **dashboard**: projects → issues (count, first/last seen) → events (stack, tags, user, extra); queues and failed jobs

## Run locally

```bash
nvm use && npm install
./selftest.sh                 # docker deps + app + typecheck + end-to-end check (grouping, dedupe, e-mails)
# or step by step:
./scripts/deps.sh             # Postgres :5433, CouchDB :5984, Mailpit :1025/:8025
./scripts/app.sh              # http://localhost:3000/dashboard  (admin / API_SECRET from .env)
```

## Report errors

```bash
# 1) create a project (admin API)
curl -X POST http://localhost:3000/api/projects -H "Authorization: Bearer $API_SECRET" \
  -H 'Content-Type: application/json' -d '{"slug":"shop","name":"Shop","notifyEmails":["dev@example.com"]}'
# -> { "slug": "shop", "key": "<project key>", ... }

# 2) report from your app
curl -X POST http://localhost:3000/api/projects/shop/events -H 'X-Project-Key: <project key>' \
  -H 'Content-Type: application/json' \
  -d '{"exception":{"type":"TypeError","value":"x is undefined","stacktrace":"TypeError: x is undefined\n    at main (app.js:1:1)"},"environment":"prod","release":"1.2.0"}'
# -> 202 { "eventId": "...", "status": "queued" }
```

Node.js reporter (no SDK needed):

```ts
async function report(err: Error, extra: Record<string, unknown> = {}) {
  await fetch(`${process.env.SENTRY_CLONE_URL}/api/projects/shop/events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Project-Key': process.env.SENTRY_CLONE_KEY! },
    body: JSON.stringify({ exception: { type: err.name, value: err.message, stacktrace: err.stack ?? '' }, extra }),
  }).catch(() => {}); // never let error reporting crash the app
}
// after an uncaught exception the process state is unknown: report, then exit (let your process manager restart it)
process.on('uncaughtException', (err) => void report(err).finally(() => process.exit(1)));
process.on('unhandledRejection', (err) => void report(err instanceof Error ? err : new Error(String(err))));
```

Send an `eventId` (UUID) if you retry on network errors — the same event is then never counted twice.
All endpoints and the event format: [AGENTS.md](AGENTS.md#api).

## Deploy to Caprover

The repo has a `Dockerfile` and `captain-definition`; the image runs one process (API + dashboard + workers).

1. **Postgres**: one-click app *PostgreSQL* (e.g. app name `postgres`, database `sentry`). Persistent volume is part of the one-click app.
2. **CouchDB**: one-click app *CouchDB* (e.g. `couchdb`) with an admin user/password.
3. **The app**: create app `sentry-clone`, *HTTP port* `3000`, enable HTTPS, then set environment variables:
   ```
   API_SECRET=<openssl rand -hex 32>
   PUBLIC_URL=https://sentry-clone.<your-caprover-domain>
   DATABASE_URL=postgres://<user>:<password>@srv-captain--postgres:5432/sentry
   COUCHDB_URL=http://srv-captain--couchdb:5984
   COUCHDB_USER=<admin>  COUCHDB_PASSWORD=<password>
   SMTP_HOST=<smtp host>  SMTP_PORT=587  SMTP_SECURE=false  SMTP_USER=<user>  SMTP_PASSWORD=<password>
   MAIL_FROM=sentry-clone <alerts@your-domain>
   MAIL_UI_URL=
   ```
4. Deploy: `npm run deploy` (typecheck, then `caprover deploy -a sentry-clone -b main -n captain-01`, password in
   `CAPROVER_PW`) — Caprover builds the **committed** `main` branch, so commit first (incl. `package-lock.json`).
5. Check `https://…/health` → `{"ok":true,…}`, open `/dashboard`, create projects via the admin API.

The app creates the CouchDB database and views and the pg-boss schema on start and retries while the databases boot.
`/dashboard` is behind HTTP Basic auth (`DASHBOARD_USER`, `DASHBOARD_PASSWORD` or `API_SECRET`).

## Docs
- [AGENTS.md](AGENTS.md) — conventions, architecture, invariants, API
- [docs/adr](docs/adr/README.md) — decisions
- [.env.example](.env.example) — every setting with its default

# LightyErrors

Lightweight, self-hosted error tracker in the spirit of Sentry — without the bloat.

![An issue in LightyErrors: its context, stack trace, events per day and tags](docs/images/issue.png)

![Projects with the errors of the last 14 days](docs/images/overview.png)

<sub>Screenshots of the app on generated sample data (`npm run dev:web:mock`).</sub>

- **Client library with a Sentry-like API** (`client/`): `import { Lighty }`, `init({ dsn, extra })`, `captureException`,
  `captureMessage`, `setContext`, `flush(2000)`; batches events, retries with backoff, flushes before the process exits,
  reports uncaught errors; sends your **context** (`extra`) and the app's recent **log** (console + `addLog`) with every event
- **HTTP API** for reporting (single events or batches), many **projects** (each with its own key/DSN)
- **asynchronous and reliable**: the API only enqueues (pg-boss / Postgres), workers retry with backoff, every step is idempotent
- events grouped into **issues** by fingerprint (stack frames without line numbers), stored in **CouchDB**
- **one e-mail per new issue** to the alert recipients (one list for all projects, **Settings** in the app) — via
  SMTP, or the server's own delivery from `.env` (an HTTP mail service, SMTP, or just the log); repeated occurrences are
  only counted. Mark issues as **resolved** (big button on the issue); if one comes back it reopens and mails once more
- **settings in the app**: alert recipients, an SMTP server (optional) and a test button - one place for every project
- **app** (Svelte, light, Sentry-like) at `/app` (with a login): create projects, projects with 14-day charts → issues
  (unresolved/resolved, search, level filter, sort, charts) → issue page (context, stack frames, the app's log before the error, recent events, tag breakdown, request, user); "Maintenance" with the
  queues, CouchDB, Mailpit, health and metrics. Runs on mock data with `npm run dev:web:mock`
- **landing page + pricing** (Astro) at `/`

## Technologies

| Part | Built with |
|---|---|
| API and workers | Node.js 26, TypeScript (strict), Express 5, inversify, zod, got, nodemailer |
| Queue | pg-boss on PostgreSQL 17 |
| Data | CouchDB 3 (issues and events, counts from views) |
| App | Svelte 5, Vite, SCSS |
| Landing page | Astro, SCSS |
| Client library | TypeScript, no dependencies, [on npm](https://www.npmjs.com/package/lighty-errors-client) |
| Tests | `node:test`, an end-to-end self test on real databases |
| Running it | Docker, Caprover |

How an error travels: the client sends a batch → the API checks the project key and puts the events on the queue
(`202`) → a worker groups them into issues in CouchDB → a second queue sends one e-mail per new issue. Every step can be
repeated without duplicates. Reasons are in the [decision records](docs/adr/README.md).

## Run locally

```bash
nvm use && npm install
npm test                      # unit tests, no docker needed
./selftest.sh                 # docker deps + build + app + typecheck + unit tests + end-to-end check + client examples
# or step by step:
./scripts/deps.sh             # Postgres :5433, CouchDB :5984, Mailpit :1025 / UI :8025
./scripts/app.sh              # builds web/ + landing/ if needed; http://localhost:3000/app/ (log in: admin / API_SECRET from .env)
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

```bash
npm i lighty-errors-client      # published from client/ - see docs/publish-client.md
```

```ts
import { Lighty } from 'lighty-errors-client';

Lighty.init({
  dsn: 'https://<project-key>@errors.example.com/shop',
  app: 'shop-api', // required: which application this is
  environment: 'production',
  release: 'shop@1.4.2',
  extra: { region: 'eu-central' }, // context on every event
});

try {
  checkout();
} catch (err) {
  // extra = what this event is about; console lines before it are sent along as its log
  Lighty.captureException(err, { tags: { feature: 'checkout' }, extra: { orderId, cart } });
}
await Lighty.flush(2000);
```

The DSN is on the project page of the app ("Connect an app") and in the admin API responses.
[client/example/demo-api.ts](client/example/demo-api.ts) is a small HTTP API whose error handler calls
`Lighty.captureException(err, { request, tags, user })` - run `./scripts/example.sh` and open the issues to see the
stack traces.
Details (batching, retries, process hooks, options): [client/README.md](client/README.md).
[examples/external](examples/external) uses the published npm package (plain Node, `import { Lighty } from
'lighty-errors-client'`): `./scripts/example-external.sh`, or against a deployed server
`LIGHTY_URL=https://... ./scripts/example-external.sh`.
Create a project in the app (**New project**), or with the admin API:

```bash
curl -X POST http://localhost:3000/api/projects -H "Authorization: Bearer $API_SECRET" \
  -H 'Content-Type: application/json' -d '{"slug":"shop","name":"Shop"}'
# -> { "slug": "shop", "key": "...", "dsn": "http://...@localhost:3000/shop", ... }
```

Without the client: `POST /api/projects/<slug>/events` with header `X-Project-Key` and
`{"app":"shop-api","exception":{"type":"TypeError","value":"x is undefined","stacktrace":"..."}}` → `202`. All endpoints and the event
format: [AGENTS.md](AGENTS.md#api).

## E-mails

| `MAIL_TRANSPORT` | What happens |
|---|---|
| `http` | `POST MAIL_HTTP_URL` with JSON `{ "to", "subject", "body" }` (plus `"pw"` only when the optional `MAIL_HTTP_PASSWORD` is set for that URL), one request per recipient; `body` is HTML (`MAIL_HTTP_BODY=text` for plain text) |
| `smtp` | SMTP server (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`) |
| `log` | written to the app log |

2xx = delivered; 408/425/429/5xx/network = retried with backoff; other 4xx (SMTP 5xx) = that recipient is marked rejected.
Every delivery is recorded on the issue, so a retry never mails the same person twice.

Who gets the alerts is set once, for every project, in **Settings** in the app (until then `MAIL_TO` from `.env`).
The same page can point delivery at an SMTP server (with "Send test"); with no SMTP host there, the server's own
delivery from `.env` is used. The HTTP mail service and "log" are only configured in `.env`, never in the app.
The SMTP password entered in the app is stored in CouchDB and never shown again.

## Security

- The app needs a login; ten wrong passwords in 15 minutes block the address for a while. `APP_LOGIN=false` opens the
  app to everyone who can reach it, so use it only on a private network.
- Set your own `API_SECRET` (`openssl rand -hex 32`): the example value works only on localhost.
- Behind a proxy set `TRUST_PROXY_HOPS` (Caprover: 1), otherwise all visitors share one limit.
- A project key only allows reporting errors to that project, but keep it out of public repositories: anyone who has it
  can send false errors. It can be replaced in the project's settings.
- docker compose publishes the databases on 127.0.0.1 only.

## Deploy to Caprover

Step by step: [docs/deploy-caprover.md](docs/deploy-caprover.md). In short: one-click PostgreSQL (`lighty-postgres`)
and CouchDB (`lighty-couchdb`), an app `lighty-errors` with container port 3000 and HTTPS, environment variables from
[caprover.env.example](caprover.env.example), then commit and `npm run deploy`.

## Docs
- [AGENTS.md](AGENTS.md) — conventions, architecture, invariants, API
- [client/README.md](client/README.md) — the client library, [docs/publish-client.md](docs/publish-client.md) — publishing it to npm
- [docs/deploy-caprover.md](docs/deploy-caprover.md) — deployment
- [docs/adr](docs/adr/README.md) — decisions
- [.env.example](.env.example) — every setting with its default
- [CHANGELOG.md](CHANGELOG.md) — what changed

## License
[MIT](LICENSE)

# 0004. LightyErrors: HTTP mail transport, client library, batch ingest, new dashboard

- Status: Accepted (amends 0002 and 0003), amended by 0005, 0006
- Date: 2026-10-18
- Commit: this commit

## Context
The owner sends e-mail through an HTTP mail service (`POST { to, subject, body, pw }`), not SMTP; Mailpit in docker was
unwanted. Applications need a Sentry-like client (`captureException`, `flush`) that batches events and does not lose them
when the process exits. The first dashboard was plain and dark-capable; a light, Sentry-like UI was requested. The
product is renamed to LightyErrors.

## Decision
- **Mail transports** behind one `Mailer` interface chosen by `MAIL_TRANSPORT`: `http` (got, JSON, one request per
  recipient, `pw` from `.env`), `smtp` (nodemailer), `log` (dev default). Mailpit removed from docker compose.
- **Per-recipient delivery**: the notify worker mails one recipient at a time and records each delivery or permanent
  rejection (`MailRejectedError`) on the issue, so retries continue where they stopped and nobody is mailed twice.
  An attempt uses at most 80 % of `NOTIFY_EXPIRE_SEC` (validated against the timeouts at startup) and hands the rest
  to the retry. Notification states: `pending`, `sent`, `failed` (all rejected), `skipped` (nobody to mail).
- **Batch ingest** `POST /api/projects/:slug/events/batch` with per-event results; CORS on ingest routes; projects get a
  Sentry-style **DSN** (`scheme://key@host/slug`) built from `PUBLIC_URL`. Default body limit 1 MB.
- **client/** (`lighty-errors-client`): zero-dependency TypeScript library over `fetch`; in-memory queue sent when
  `maxBatchSize` events wait or `flushIntervalMs` passed; backoff and resend with the same eventIds on network errors,
  429 and 5xx; split on 413; `flush(timeout)`, `close()`; Node hooks for `beforeExit`, uncaught exceptions (report,
  flush, exit 1) and unhandled rejections. Uses `.js` relative imports because its `.d.ts` files are published.
  Example in `client/example`, run by `scripts/example.sh` and the self test.
- **Dashboard** stays server-rendered (no build step, verified HTML), redesigned: light theme, sidebar with projects,
  issue list with 14-day charts, search/level filter/sort/paging, issue page with parsed stack frames (library frames
  folded), recent events, tag breakdown. Two more CouchDB views (`issue_days`, `project_days`) feed the charts.
  Svelte was considered; a build step and a second package were not worth it for four pages.
- Rename: package `lighty-errors`, Caprover app `lighty-errors`, defaults `lighty` (CouchDB db, Postgres user/db).

## Consequences
- Existing dev setups keep working with their own `.env` (old `sentry` names stay consistent there).
- A crash between "mail service accepted" and "recorded" can repeat the mail to that one recipient (at-least-once).
- The client is a separate package; publish or copy `client/dist` into apps.

# 0002. Asynchronous ingest via pg-boss, CouchDB storage, grouping and one e-mail per issue

- Status: Accepted, amended by 0004, 0006
- Date: 2026-10-18
- Commit: this commit

## Context
sentry-clone must accept error reports over HTTP from many projects, never lose an accepted report, group repeated
errors, e-mail interested people about new errors only, and stay small (one process, few moving parts). Workers can
crash or be redeployed at any moment; Postgres, CouchDB and SMTP can be temporarily down.

## Decision
- **Ingest is asynchronous**: `POST /api/projects/:slug/events` authenticates the project key, validates (zod,
  truncating long texts) and enqueues a pg-boss job (queue `ingest`), answering 202. The client's `eventId` (or a new
  UUID) is the job id, so a client retry is a no-op (`status: duplicate`).
- **Storage in CouchDB**, one database, documents `project:<slug>`, `issue:<id>`, `event:<eventId>`.
- **Grouping**: issue id = sha256(project slug + fingerprint); fingerprint = client `fingerprint`, else exception
  type + top N stack frames without line/column numbers, query strings and hashes, else type + normalized message.
- **Idempotent worker**: issue and event documents are create-only (CouchDB refuses an overwrite without `_rev`);
  counts and first/last seen are a CouchDB view (`_stats` over event `receivedAtMs`), not a counter field.
- **One e-mail per issue**: the issue carries `notification.status` (`pending` → `sent`|`skipped`). The ingest worker
  queues a notify job only while pending, with job id `uuidv5(issueId)`, so at most one exists. The notify worker
  mails `notifyEmails` via SMTP (nodemailer) and records the outcome; retries with backoff cover SMTP outages.
- **Project keys** are checked against CouchDB with a short cache; a stale cache entry is used while CouchDB is down so
  known projects keep reporting into the queue.
- Admin JSON API with `API_SECRET`; dashboard (server-rendered HTML, Basic auth) incl. a queue page that reads the
  pg-boss tables (the Postgres UI).

## Consequences
- An accepted event survives crashes and outages (retries up to `INGEST_RETRY_LIMIT` with backoff; failures visible on
  `/dashboard/queue`). Delivery of mails is at-least-once: a crash between SMTP accept and recording can send a duplicate.
- No write contention on hot issues; counting is exact under retries.
- Events are kept forever (no retention yet) and listing a project's issues reads all its issue stats — fine for the
  intended size; add retention/pagination when needed.
- No "resolve/regression" workflow: an issue mails once, ever. Changing the fingerprint algorithm regroups future
  events (needs an ADR).

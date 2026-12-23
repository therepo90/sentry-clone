# 0003. Caprover deploy, dev dependencies in docker

- Status: Accepted, amended by 0004, 0008
- Date: 2026-10-18
- Commit: this commit

## Context
The app runs in the cloud on Caprover, like scrap-anything. Locally the owner runs the app on the host (Windows, Git Bash)
and only the dependencies in docker.

## Decision
- `Dockerfile` (multi-stage, Node 26 slim, `node dist/src/index.js`) + `captain-definition`; `npm run deploy` runs the
  typecheck and `caprover deploy` of branch `main`. Postgres and CouchDB are separate Caprover one-click apps reached via
  `srv-captain--<name>`; SMTP is an external provider. No Docker `HEALTHCHECK`: a 503 from `/health` during a database
  outage must not make the orchestrator restart the app.
- `docker-compose.yml` starts Postgres (:5433), CouchDB (:5984) and Mailpit (SMTP :1025, UI :8025) for development; the
  app can also run as a container (`--profile docker-app`).
- Scripts as in scrap-anything: `deps.sh`, `app.sh`, `report.sh` (HTTP client), `selftest.sh` (+ `scripts/e2e.ts`).

## Consequences
- Caprover builds from the committed branch, so `package-lock.json` must be committed for reproducible images.
- Mailpit makes e-mail testable locally (the self test counts the mails through its API).

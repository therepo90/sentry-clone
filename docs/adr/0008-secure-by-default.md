# 0008. Secure by default: login on, request limits, closed metrics, security headers

- Status: Accepted (amends 0003, 0006)
- Date: 2026-12-23
- Commit: this commit

## Context
The repository is about to become public, so other people may run LightyErrors with its defaults. A review found that
the defaults trusted the network too much: the app was open unless `APP_LOGIN=true`, passwords could be guessed without
a limit, `/metrics` answered everybody, the example `API_SECRET` was accepted on a public address, docker published
databases with default passwords on every interface, the stored SMTP password could be sent to any host entered in
Settings, there were no security headers, and made-up project names filled the memory. During a CouchDB outage a
project remembered as unknown got 401 instead of 503, which makes the client drop its events.

## Decision
- **Login is on by default.** `APP_LOGIN=false` stays for a private network.
- **Failed logins are limited** per IP address: 10 in 15 minutes (`LOGIN_MAX_FAILURES`, `LOGIN_WINDOW_SEC`), then 429.
  The login form, Basic auth and Bearer `API_SECRET` share one counter. Only 401 answers to requests that carry
  credentials count.
- **Reporting is limited** per IP address: 600 requests a minute (`INGEST_MAX_REQUESTS_PER_MIN`, 0 = off). The client
  library already keeps events on 429 and retries.
- **`X-Forwarded-For` is ignored** unless `TRUST_PROXY_HOPS` says how many proxies are in front (Caprover: 1).
- **`/metrics`** needs what the app needs (session or Basic), or Bearer `API_SECRET`. `/health` stays open.
- **The example `API_SECRET`** works only with `PUBLIC_URL` on localhost, and the server then listens on 127.0.0.1 only
  (`LISTEN_HOST` overrides it for the container in docker compose). Unfilled `<...>` placeholders are rejected.
- **docker compose publishes its ports on 127.0.0.1.**
- **The stored SMTP password is kept only for the same host.** A new host needs the password again.
- **Security headers** come from helmet. Scripts only from this server, no framing, HSTS when `PUBLIC_URL` is https.
- **Unknown projects** have their own bounded cache (`UNKNOWN_PROJECT_CACHE_MAX`), which is never a fallback during an
  outage: the answer is 503 and the client retries.
- Limits use `express-rate-limit` with counters in memory, because there is one process.
- Unit tests with `node:test` sit next to the code; `src/testing/` holds the fakes and `TestApp`.

## Consequences
- After upgrading, an installation without `APP_LOGIN` in its environment asks for a login.
- Behind a proxy without `TRUST_PROXY_HOPS=1` all visitors share one counter: a few wrong passwords block everybody for
  15 minutes, and all reporting apps share one limit.
- Monitoring that reads `/metrics` must send `Authorization: Bearer <API_SECRET>`.
- Many apps reporting from one address may need a higher `INGEST_MAX_REQUESTS_PER_MIN`.
- A restart resets the counters; more than one process would need a shared store.
- New front-end code cannot use inline scripts or other hosts without changing the policy in `SecurityHeaders`.

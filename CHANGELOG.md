# Changelog

Format: [Keep a Changelog](https://keepachangelog.com), newest first, one section per commit.

## 2026-12-28 – feat: names of applications, all issues in one list, bulk actions (ADR 0011)

### Added
- Every event says which application it comes from (`app`). The name is shown on issues and events and in the alerts; a click on it filters
  the list. Many applications can now share one project and one DSN.
- "All issues": one list of the issues of every project.
- Issues can be selected and resolved, reopened or deleted together, also all that match the filters.

### Changed
- **Breaking:** the server refuses events without `app`. Client library 0.2.0 requires it in `Lighty.init`; update the applications before
  the server.
- The same error of two applications makes two issues. Known errors appear once more as new after an application starts to send its name.

### Fixed
- The self test no longer fails with "demo API did not deliver its events": it checked before the events were sent.

## 2026-12-28 – refactor: alerts always go from the internal account

### Removed
- `MAIL_HTTP_SENDER`: alerts through the HTTP mail service always go from its internal account.

## 2026-12-28 – feat: resolving an issue resets its counter (ADR 0010)

### Changed
- Resolving an issue resets its counter of events. When the error comes back, only the new events are counted (ADR 0010).
- Alerts sent through the HTTP mail service go from its internal account (`MAIL_HTTP_SENDER`).

## 2026-12-26 – feat: deleting a project (ADR 0009)

### Added
- Projects can be deleted, with all their issues and events (project settings, ADR 0009). The app asks to type the slug first.

## 2026-12-26 – fix: login page without hints for strangers

### Changed
- The login page no longer fills in the user "admin" and does not say which settings hold the password.

## 2026-12-24 – fix: Node version check in scripts

### Fixed
- Scripts detect the installed Node version more reliably (they read `node -v`).

### Changed
- The lockfile matches version 0.1.1 of the client library.

## 2026-12-23 – docs: README with a screenshot, MIT license

### Added
- README: a screenshot of the app, the list of technologies and a Security section.
- MIT license for the whole repository (the client library already had it).

## 2026-12-23 – feat: secure by default (ADR 0008)

### Added
- Limit of failed logins: after 10 wrong passwords in 15 minutes an address has to wait.
- Limit of reported events: 600 requests a minute per address; the client library waits and sends the rest later.
- Security headers on every page and answer.
- Unit tests (`npm test`), also part of the self test.

### Changed
- The app asks for a login by default. `APP_LOGIN=false` switches it off.
- `/metrics` needs a login or `API_SECRET`.
- The example `API_SECRET` works only on localhost.
- The databases and Mailpit from docker compose can be reached only from this machine.
- A new SMTP host in Settings needs the password again.
- Behind Caprover set `TRUST_PROXY_HOPS=1`, so the limits count each visitor separately.

### Fixed
- Events of a project created during a database outage were dropped; now the client retries them.
- Made-up project names could fill the server's memory.

### Removed
- The address and project key of a real server from `scripts/example-external.sh`.

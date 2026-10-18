# 0007. Context and logs on events, one place for e-mail settings, `import { Lighty }`, SEO landing with Free/Pro

- Status: Accepted (amends 0004, 0005, 0006)
- Date: 2026-10-18
- Commit: this commit

## Context
The owner wants to see what an event was about and what led up to it (Sentry's `extra` and breadcrumbs, "the whole
logger output"), a bigger Resolve button, e-mail settings in exactly one place (no per-project recipients or delivery,
no "HTTP mail service" or "Log only" in the app - those belong to the server's code/config), the client imported as
`import { Lighty } from 'lighty-errors-client'`, and a landing page that is good for SEO, names the author
(RepoGamesStudio, https://therepo90.github.io/), drops the "202 in milliseconds" claim and offers only Free and Pro.

## Decision
- **Context**: `extra` can be set in `init({ extra })`, by `setExtra` / `setExtras` / `setContext(name, obj | null)`,
  and per capture; merged in that order. The issue page shows it first, as **Context**, field by field.
- **Log**: the client records `console.debug/log/info/warn/error` (`captureConsole`, default on; never its own
  `[lighty]` lines; the console is restored on `close`) and `Lighty.addLog(message, data?, level?)` for any logger, keeps
  the last `maxLogs` (100) lines within ~32 KB and sends them as `logs` with every event. The server keeps the newest
  200 lines, truncates long messages, normalizes unknown levels and bad times instead of rejecting the event, stores
  them on the event document, and the issue page shows them under **Log** with the time relative to the event. The
  recent-events list omits logs (size).
- **E-mail settings in one place**: `settings:mail` = `{ recipients, smtp, subjectPrefix }` for all projects
  (`MAIL_TO` until saved). Delivery = that SMTP server when it has a host, else the server's profile from `.env`
  (`MAIL_TRANSPORT` smtp/http/log). Projects lose `notifyEmails` and `mail` (dropped on their next write); the per-project
  test e-mail is gone. Admin API gets `GET/PUT /api/settings/mail` for scripts (e2e).
- **Client import**: `export const Lighty = { init, captureException, ... }` plus a default export and the same
  functions as named exports (old `import * as` code keeps working, but docs and snippets use `{ Lighty }`).
- **Landing / SEO**: canonical URLs, Open Graph + Twitter card (`og.png` 1200x630), `apple-touch-icon.png`,
  JSON-LD (Organization, WebSite, SoftwareApplication with Free/Pro offers, FAQPage on pricing), `sitemap.xml`,
  `robots.txt` (not `/app/`, `/api/`), `noindex` on the app shell. Absolute URLs are built with the placeholder
  `https://lighty-site.invalid` (Astro `site`) and replaced with `PUBLIC_URL` by `StaticSitesController` when served,
  so one build works on any domain. Footer: "Made by RepoGamesStudio". Pricing: Free and Pro only.
- **Resolve** is a large green button with a check mark; Reopen a large secondary one.

## Consequences
- Events are bigger (up to ~32 KB of log each); CouchDB stores them with the event.
- Existing per-project recipients are ignored: set the recipients once in Settings (or `MAIL_TO`) after upgrading.
- An app that patches `console` itself after `init` still works; one that replaces `console` entirely is not recorded.

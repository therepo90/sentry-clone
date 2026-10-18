# 0005. Svelte app, Astro landing page, one build; Mailpit back; torch logo

- Status: Accepted (amends 0004), amended by 0006
- Date: 2026-10-18
- Commit: this commit

## Context
The owner wants the app written in Svelte with SCSS instead of server-rendered HTML, runnable on mock data, a landing
page and a pricing page (Astro is fine), one build for API + front-ends, a torch as logo and app icon, the
maintenance links (queue, CouchDB, health, metrics) tucked away, and Mailpit back for local e-mail.

## Decision
- **npm workspaces** `client`, `web`, `landing` next to the API; one `npm install` at the root.
- **web/**: Svelte 5 (runes) + Vite + SCSS, built with base `/app/`. A ~60-line History-API router and plain `fetch`
  instead of extra libraries. Data comes from `/app/api/*` (JSON produced by `DashboardService`); the same `Api`
  interface is implemented by `MockApi`, which `npm run dev:web:mock` (Vite mode `mock`) uses with no backend.
  The sidebar groups Queue, CouchDB, Mail (Mailpit), Health and Metrics under a collapsible "Maintenance".
- **landing/**: Astro + SCSS, static: `/` (product, features, client, Caprover/SMTP/HTTP integrations, plans) and
  `/pricing/` (Free 5,000 events/month, Pro 100,000 events/month for $10, Self-hosted unlimited). Quotas are not
  enforced by the software yet; the page states the offer.
- **API serves both**: `/app/*` (Basic auth, index.html for client routes, immutable caching for hashed assets),
  `/` landing (public); `/dashboard*` redirects to `/app/`. Server-rendered dashboard removed.
- **One build**: `npm run build` = web + landing + API; the Dockerfile builds all three and the image serves
  `web/dist` and `landing/dist`. `scripts/app.sh` builds missing front-ends.
- **Mailpit restored** in docker compose; dev default `MAIL_TRANSPORT=smtp` to Mailpit; the self test counts mails there.
- **Torch** logo/favicon (SVG) shared by app and landing.
- **Client demo**: `client/example/demo-api.ts`, an HTTP API whose error handler calls `Lighty.captureException`
  with request, route tag and user; `scripts/example.sh` drives it.

## Consequences
- The app needs a build step (Vite); a missing build is reported, the API keeps working.
- Two descriptions of the app JSON (`src/dashboard/dashboard.models.ts`, `web/src/lib/api.models.ts`) must be kept in sync.
- Front-end dependencies only exist at build time; the runtime image installs production deps only.

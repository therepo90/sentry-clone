# Deploying LightyErrors to Caprover

The image (`Dockerfile`, `captain-definition`) builds the app (Svelte), the landing page (Astro) and the API, and runs
one Node process on port 3000. Postgres (queue) and CouchDB (data) run as separate Caprover apps.

## 1. Databases (once)

In the Caprover dashboard, **Apps > One-Click Apps/Databases**:

1. **PostgreSQL** - app name `lighty-postgres`, database `lighty`, a user and a password.
   Inside Caprover it is reachable as `srv-captain--lighty-postgres:5432`.
2. **CouchDB** - app name `lighty-couchdb`, an admin user and password.
   Reachable as `srv-captain--lighty-couchdb:5984`.

Both one-click apps keep their data in persistent volumes. Do not enable "Expose as web app" for them unless you want
CouchDB's admin UI on the internet (LightyErrors does not need it).

## 2. The app (once)

**Apps > Create a new app**: name `lighty-errors`, without persistent data.

- **HTTP Settings**: Container HTTP Port `3000`, **Enable HTTPS**, then **Force HTTPS**. Optionally connect your own
  domain (e.g. `errors.example.com`) and use it as `PUBLIC_URL`.
- **App Configs > Environmental Variables > Bulk Edit**: paste `caprover.env` (copy of `caprover.env.example`, filled
  in). `PUBLIC_URL` must be the https address people open - links in e-mails, DSNs and the secure login cookie use it.

## 3. Deploy

From your computer (Git Bash), once: `npm i -g caprover` and `caprover login` (machine name `captain-01`, as for
scrap-anything). Then for every release:

```bash
cd /c/Users/Repo/projects/claude/sentry-clone
git status                      # Caprover builds the COMMITTED branch main - commit first
export CAPROVER_PW=<caprover password>
npm run deploy                  # typecheck, then caprover deploy -a lighty-errors -b main -n captain-01
```

The first build takes a few minutes (npm ci + Vite + Astro + tsc). On a server with 1 GB RAM, add swap or build may
run out of memory.

## 4. Check

1. `https://<PUBLIC_URL>/health` -> `{"ok":true,"postgres":true,"couchdb":true}`
2. `https://<PUBLIC_URL>/` - landing page, `/pricing/`
3. `https://<PUBLIC_URL>/app/` - (log in with `DASHBOARD_USER` / `DASHBOARD_PASSWORD` if you set `APP_LOGIN=true` - recommended on a public
   domain, the app is open otherwise), **Settings**: the alert recipients (or `MAIL_TO`), optionally an SMTP server,
   then "Send test"
4. **New project** -> copy the DSN into your app -> `Lighty.captureException(err)` -> the issue appears within seconds

## Troubleshooting

- App restarts in a loop: open **Deployment > App logs**. `Invalid configuration: ...` names the variable to fix.
- `/health` says `couchdb:false` / `postgres:false`: check the `srv-captain--...` names, users and passwords.
- No e-mails: **Maintenance > Queue** in the app lists retrying/failed notify jobs with the error; **Settings >
  Send test** shows the mail service's answer.

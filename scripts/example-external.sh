#!/usr/bin/env bash
# Runs examples/external (plain Node + the PUBLISHED lighty-errors-client from npm) against a LightyErrors server:
#   ./scripts/example-external.sh                      local app (./scripts/app.sh --bg), project "example-external"
#   LIGHTY_URL=https://... ./scripts/example-external.sh   a deployed server (API_SECRET in .env must be its secret)
#   LIGHTY_DSN=https://<key>@host/<project> ./scripts/example-external.sh   use this DSN, skip the admin API
. "$(dirname "$0")/lib.sh"
ensure_node >/dev/null
EX=examples/external

LIGHTY_DSN=https://PROJECT_KEY@lighty.idontknowhatimdoing.com/example
LIGHTY_URL=https://lighty.idontknowhatimdoing.com

TARGET=${LIGHTY_URL:-$API_URL}
TARGET=${TARGET%/}

step "1/4 server $TARGET"
wait_http "$TARGET/health" 10 "LightyErrors" >/dev/null || { fail "no LightyErrors at $TARGET - start it (./scripts/app.sh --bg) or set LIGHTY_URL"; exit 1; }
ok "server is up"

step "2/4 DSN"
if [ -n "${LIGHTY_DSN:-}" ]; then
  DSN=$LIGHTY_DSN
else
  DSN=$(node --env-file-if-exists=.env --input-type=module -e "
    const base = process.argv[1], auth = { authorization: 'Bearer ' + process.env.API_SECRET, 'content-type': 'application/json' };
    let r = await fetch(base + '/api/projects/example-external', { headers: auth });
    if (r.status === 404) r = await fetch(base + '/api/projects', { method: 'POST', headers: auth, body: JSON.stringify({ slug: 'example-external', name: 'External example (npm)' }) });
    if (!r.ok) { console.error('admin API answered HTTP ' + r.status + ' ' + await r.text()); process.exit(1); }
    console.log((await r.json()).dsn);
  " "$TARGET") || { fail "cannot get the project (API_SECRET in .env not the server's? set LIGHTY_DSN instead)"; exit 1; }
fi
ok "DSN $DSN"

step "3/4 npm install in $EX (lighty-errors-client from the npm registry)"
( cd "$EX" && npm install --no-fund --no-audit --no-package-lock --silent ) || { fail "npm install failed in $EX"; exit 1; }
ok "lighty-errors-client $(node -p "require('./$EX/node_modules/lighty-errors-client/package.json').version")"

step "4/4 run: handled errors + a message, then an uncaught crash"
( cd "$EX" && LIGHTY_DSN="$DSN" node app.mjs ) || { fail "example failed"; exit 1; }
ok "events delivered"
( cd "$EX" && LIGHTY_DSN="$DSN" node app.mjs --crash ) >/dev/null 2>&1
code=$?
if [ $code -eq 1 ]; then ok "crash run exited with 1 after reporting the error"; else fail "expected exit code 1, got $code"; exit 1; fi
info "open $TARGET/app/projects/${DSN##*/} - TypeError (2 events, Context + Log), OrderError with its cause, the fatal crash"

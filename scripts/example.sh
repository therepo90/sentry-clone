#!/usr/bin/env bash
# Client example: makes sure project "example" exists (admin API), takes its DSN and runs
# client/example/example.ts twice - normally (handled errors + flush) and with --crash (uncaught exception).
#   ./scripts/example.sh            (needs the app running: ./scripts/app.sh --bg)
. "$(dirname "$0")/lib.sh"
ensure_node >/dev/null
[ -d node_modules ] || { fail "run npm install first"; exit 1; }
wait_http "$API_URL/health" 5 "api" >/dev/null || { fail "app is not running at $API_URL - start it: ./scripts/app.sh --bg"; exit 1; }

step "1/3 project \"example\" (admin API, Bearer API_SECRET)"
DSN=$(node --env-file-if-exists=.env --input-type=module -e "
  const base = process.argv[1], auth = { authorization: 'Bearer ' + process.env.API_SECRET, 'content-type': 'application/json' };
  let r = await fetch(base + '/api/projects/example', { headers: auth });
  if (r.status === 404) r = await fetch(base + '/api/projects', { method: 'POST', headers: auth, body: JSON.stringify({ slug: 'example', name: 'Client example' }) });
  if (!r.ok) { console.error('admin API answered HTTP ' + r.status + ' ' + await r.text()); process.exit(1); }
  console.log((await r.json()).dsn);
" "$API_URL") || { fail "cannot get the example project (is API_SECRET in .env the one the app runs with?)"; exit 1; }
ok "DSN $DSN"

step "2/3 example: handled errors, an error with a cause, a message, flush(2000)"
LIGHTY_DSN="$DSN" node --import tsx client/example/example.ts || { fail "example failed"; exit 1; }
ok "example finished"

step "3/3 example --crash: uncaught exception -> reported, flushed, exit code 1"
LIGHTY_DSN="$DSN" node --import tsx client/example/example.ts --crash
code=$?
if [ $code -eq 1 ]; then ok "crashed with exit code 1 as expected (the error was reported before exiting)"; else fail "expected exit code 1, got $code"; exit 1; fi
info "see the issues: $API_URL/dashboard/projects/example"

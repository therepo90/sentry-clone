#!/usr/bin/env bash
# Client examples against the running app (./scripts/app.sh --bg):
#   1) project "example" (admin API) -> its DSN
#   2) client/example/example.ts: handled errors, an error with a cause, a message, flush(2000)
#   3) client/example/demo-api.ts: an HTTP API whose error handler calls Lighty.captureException;
#      this script calls its endpoints (one bug in nested order code, one payment error with a cause)
#   4) example.ts --crash: an uncaught exception is reported, flushed, and the process exits with 1
. "$(dirname "$0")/lib.sh"
ensure_node >/dev/null
[ -d node_modules ] || { fail "run npm install first"; exit 1; }
wait_http "$API_URL/health" 5 "api" >/dev/null || { fail "app is not running at $API_URL - start it: ./scripts/app.sh --bg"; exit 1; }
DEMO_PORT=$(envval DEMO_PORT 4005)

step "1/4 project \"example\" (admin API, Bearer API_SECRET)"
DSN=$(node --env-file-if-exists=.env --input-type=module -e "
  const base = process.argv[1], auth = { authorization: 'Bearer ' + process.env.API_SECRET, 'content-type': 'application/json' };
  let r = await fetch(base + '/api/projects/example', { headers: auth });
  if (r.status === 404) r = await fetch(base + '/api/projects', { method: 'POST', headers: auth, body: JSON.stringify({ slug: 'example', name: 'Client example' }) });
  if (!r.ok) { console.error('admin API answered HTTP ' + r.status + ' ' + await r.text()); process.exit(1); }
  console.log((await r.json()).dsn);
" "$API_URL") || { fail "cannot get the example project (is API_SECRET in .env the one the app runs with?)"; exit 1; }
ok "DSN $DSN"

step "2/4 example.ts: handled errors, an error with a cause, a message, flush(2000)"
LIGHTY_DSN="$DSN" node --import tsx client/example/example.ts || { fail "example failed"; exit 1; }
ok "example finished"

step "3/4 demo-api.ts: an HTTP API reporting its errors with Lighty.captureException"
LIGHTY_DSN="$DSN" DEMO_PORT="$DEMO_PORT" node --import tsx client/example/demo-api.ts > demo-api.log 2>&1 &
wait_http "http://localhost:$DEMO_PORT/users/7" 30 "demo API" || { tail -n 20 demo-api.log; exit 1; }
for call in "GET /orders/42" "GET /orders/42" "POST /payments" "GET /users/7"; do
  set -- $call
  code=$(curl -s -o /dev/null -w '%{http_code}' -X "$1" -H 'x-user-id: 7' "http://localhost:$DEMO_PORT$2")
  info "$1 $2 -> HTTP $code"
done
curl -s -X POST "http://localhost:$DEMO_PORT/shutdown" >/dev/null || true
# both final lines say "delivered"; "flushing events..." comes earlier and must not end the wait
for _ in $(seq 1 20); do grep -q 'delivered' demo-api.log 2>/dev/null && break; sleep 0.5; done
if grep -q 'all events delivered' demo-api.log; then ok "demo API flushed its events on shutdown"; else fail "demo API did not deliver its events"; tail -n 20 demo-api.log; exit 1; fi

step "4/4 example.ts --crash: uncaught exception -> reported, flushed, exit code 1"
LIGHTY_DSN="$DSN" node --import tsx client/example/example.ts --crash
code=$?
if [ $code -eq 1 ]; then ok "crashed with exit code 1 as expected (the error was reported before exiting)"; else fail "expected exit code 1, got $code"; exit 1; fi
info "see the issues and their stack traces: $API_URL/app/projects/example"

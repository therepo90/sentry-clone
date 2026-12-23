#!/usr/bin/env bash
# End-to-end self test. Says what it does at every step; everything is also written to selftest.log.
#   ./selftest.sh              KEEP_APP=1 ./selftest.sh   -> leave the app running afterwards
cd "$(dirname "$0")"
. scripts/lib.sh
exec > >(tee selftest.log) 2>&1

started=$(date +%s)
echo "${B}LightyErrors self test${N} · $(date)"
info "1) dependencies in docker  2) app (API + workers) on this machine  3) typecheck + unit tests  4) report errors over HTTP + check grouping and e-mails  5) client example  6) summary"

step "1/6 dependencies: Postgres (queues) + CouchDB (data) + Mailpit (e-mail)"
./scripts/deps.sh || { fail "dependencies did not start"; exit 1; }

step "2/6 application: HTTP API + dashboard + queue workers, one process"
./scripts/app.sh --bg || { fail "app did not start, see $APP_LOG"; exit 1; }

step "3/6 typecheck (tsc --noEmit) + unit tests (npm test)"
if npm run -s typecheck; then ok "types OK"; else warn "typecheck failed (app still runs via tsx) - see above"; fi
if npm test; then ok "unit tests OK"; else fail "unit tests failed - see above"; tests_failed=1; fi

step "4/6 report errors: POST /api/projects/:slug/events -> worker -> issues + e-mails"
E2E_APP_LOG="$APP_LOG" node --env-file-if-exists=.env --import tsx scripts/e2e.ts; rc=$?
[ -z "${tests_failed:-}" ] || rc=1

step "5/6 client example: Lighty.init(dsn), captureException, flush, uncaught crash"
./scripts/example.sh || rc=1

step "6/6 summary"
if [ $rc -eq 0 ]; then ok "self test succeeded"; else fail "self test failed (exit $rc) - last app log lines:"; tail -n 20 "$APP_LOG"; fi
info "app:       $API_URL/app/   landing: $API_URL/   queue: $API_URL/app/queue"
info "CouchDB:   http://localhost:$COUCHDB_PORT/_utils/#database/$(envval COUCHDB_DB lighty)/_all_docs"
info "e-mails:   Mailpit http://localhost:$MAILPIT_UI_PORT (MAIL_TRANSPORT=$(envval MAIL_TRANSPORT smtp))"
info "metrics:   $API_URL/metrics · log: $APP_LOG"
if [ -z "${KEEP_APP:-}" ]; then ./scripts/app.sh stop; else ok "app left running (KEEP_APP=1) - stop: ./scripts/app.sh stop"; fi
info "took $(( $(date +%s) - started ))s · full log: selftest.log"
exit $rc

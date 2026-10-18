#!/usr/bin/env bash
# 2/3: the application (src/index.ts) = HTTP API + dashboard + queue workers, one process on this
#      machine, no build step (tsx). Needs ./scripts/deps.sh.
#   ./scripts/app.sh          foreground; Ctrl+C stops it
#   ./scripts/app.sh dev      foreground, restarts when files in src/ change (running jobs are retried)
#   ./scripts/app.sh --bg     background (app.log), waits until API + workers are ready
#   ./scripts/app.sh stop     stop the background process
#   ./scripts/app.sh docker   alternative: build and run it as a container (compose profile docker-app)
. "$(dirname "$0")/lib.sh"

ENTRY=src/index.ts

stop_app() {
  if [ -f "$PID_FILE" ]; then
    local pid; pid=$(tr -d '\r\n' < "$PID_FILE")
    kill_pid "$pid"; rm -f "$PID_FILE"; ok "app stopped (pid $pid)"
  else
    info "app not running in background"
  fi
}

prepare() {
  step "checking toolchain"
  ensure_node
  ensure_deps
  wait_http "http://localhost:$COUCHDB_PORT/_up" 5 "couchdb" >/dev/null || { fail "dependencies are not running - start them: ./scripts/deps.sh"; exit 1; }
  ok "dependencies reachable"
  if port_busy; then
    fail "something already answers on $API_URL - stop it first (./scripts/app.sh stop, or an old container: docker ps)"
    exit 1
  fi
}

case "${1:-fg}" in
  stop)
    step "stopping app"; stop_app ;;
  docker)
    step "building + starting the app container"
    docker compose --profile docker-app up -d --build app || exit 1
    wait_http "$API_URL/health" 120 "app" || { docker compose logs --tail=50 app; exit 1; }
    ok "dashboard: $API_URL/dashboard" ;;
  --bg)
    [ -f "$PID_FILE" ] && stop_app >/dev/null
    prepare
    step "starting the app in background (log: $APP_LOG)"
    PID_FILE="$PID_FILE" node --env-file-if-exists=.env --import tsx "$ENTRY" > "$APP_LOG" 2>&1 &
    wait_http "$API_URL/health" 90 "api" || { tail -n 30 "$APP_LOG"; exit 1; }
    for _ in $(seq 1 30); do grep -q '"workers started"' "$APP_LOG" 2>/dev/null && break; sleep 1; done
    if grep -q '"workers started"' "$APP_LOG"; then ok "queue workers started"; else fail "workers did not start"; tail -n 30 "$APP_LOG"; exit 1; fi
    ok "dashboard $API_URL/dashboard (login $(envval DASHBOARD_USER admin) / DASHBOARD_PASSWORD or API_SECRET) · log: $APP_LOG · stop: ./scripts/app.sh stop" ;;
  fg)
    prepare
    step "starting the app (Ctrl+C to stop) · dashboard $API_URL/dashboard"
    PID_FILE="$PID_FILE" exec node --env-file-if-exists=.env --import tsx "$ENTRY" ;;
  dev)
    prepare
    step "starting the app in watch mode (restarts on src/ changes) · dashboard $API_URL/dashboard"
    warn "a restart interrupts running jobs; pg-boss retries them after INGEST_EXPIRE_SEC / NOTIFY_EXPIRE_SEC"
    PID_FILE="$PID_FILE" exec node --watch-path=src --env-file-if-exists=.env --import tsx "$ENTRY" ;;
  *) echo "usage: $0 [--bg|stop|dev|docker]"; exit 1 ;;
esac

#!/usr/bin/env bash
# 1/3: dependencies in docker: Postgres (pg-boss queues), CouchDB (data) and Mailpit (dev /SMTP + mail UI).
#   ./scripts/deps.sh        start and wait until healthy (+ checks the host can log in to Postgres)
#   ./scripts/deps.sh down   stop (data volumes are kept)
. "$(dirname "$0")/lib.sh"

if [ "${1:-}" = "down" ]; then
  step "stopping postgres + couchdb + mailpit"; docker compose stop postgres couchdb mailpit; exit
fi

step "starting dependencies in docker: postgres + couchdb + mailpit"
docker compose --profile docker-app rm -sf app >/dev/null 2>&1 || true
docker compose up -d --wait --remove-orphans postgres couchdb mailpit || {
  fail "docker compose failed - is Docker Desktop running? port taken? (netstat -ano | grep -E ':$POSTGRES_PORT|:$COUCHDB_PORT|:$MAILPIT_UI_PORT')"
  exit 1
}
docker compose ps postgres couchdb mailpit
wait_http "http://localhost:$COUCHDB_PORT/_up" 60 "couchdb" || exit 1
wait_http "http://localhost:$MAILPIT_UI_PORT/" 30 "mailpit" || exit 1

step "checking that this machine can log in to Postgres (DATABASE_URL from .env)"
ensure_node >/dev/null
ensure_deps >/dev/null
if node --env-file-if-exists=.env --input-type=module -e "
  const pg = (await import('pg')).default;
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await c.connect(); const r = await c.query('select current_user, version()'); await c.end();
  console.log('    connected as', r.rows[0].current_user, '-', r.rows[0].version.split(',')[0]);
"; then
  ok "postgres login OK on localhost:$POSTGRES_PORT"
else
  fail "cannot log in to Postgres with DATABASE_URL"
  info "is DATABASE_URL using port $POSTGRES_PORT (POSTGRES_PORT)? another Postgres on that port? (netstat -ano | grep :$POSTGRES_PORT)"
  info "changed POSTGRES_PASSWORD after the first start? reset the data: docker compose down -v"
  exit 1
fi
info "UIs: dashboard $API_URL/dashboard (once the app runs) · queue $API_URL/dashboard/queue"
info "     CouchDB http://localhost:$COUCHDB_PORT/_utils · Mailpit http://localhost:$MAILPIT_UI_PORT"

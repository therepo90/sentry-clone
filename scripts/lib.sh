# Shared helpers for scripts/*.sh (sourced, not executed).
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
[ -f .env ] || { cp .env.example .env; echo "created .env from .env.example"; }

# Read one value from .env without sourcing it (values may contain & ? < > etc.).
envval() { local v; v=$(grep -E "^$1=" .env | tail -n1 | cut -d= -f2- | tr -d '\r'); echo "${v:-$2}"; }
API_PORT=$(envval PORT 3000)
API_URL=$(envval API_URL "http://localhost:$API_PORT")
COUCHDB_PORT=$(envval COUCHDB_PORT 5984)
POSTGRES_PORT=$(envval POSTGRES_PORT 5433)
MAILPIT_UI_PORT=$(envval MAILPIT_UI_PORT 8025)
PID_FILE=.app.pid
APP_LOG=app.log

if [ -t 1 ]; then B=$'\e[1m'; G=$'\e[32m'; R=$'\e[31m'; Y=$'\e[33m'; N=$'\e[0m'; else B=; G=; R=; Y=; N=; fi
step() { echo; echo "${B}=== $*${N}"; }
info() { echo "    $*"; }
ok()   { echo "${G}  ✔ $*${N}"; }
warn() { echo "${Y}  ! $*${N}"; }
fail() { echo "${R}  ✘ $*${N}"; }

# Wait until a URL answers 2xx. usage: wait_http <url> <seconds> <name>
wait_http() {
  local url=$1 secs=$2 name=$3
  for i in $(seq 1 "$secs"); do
    if curl -fsS "$url" >/dev/null 2>&1; then ok "$name is up ($url)"; return 0; fi
    (( i % 10 == 0 )) && info "still waiting for $name... ${i}s"
    sleep 1
  done
  fail "$name not reachable after ${secs}s ($url)"; return 1
}

# Make sure the host runs Node 26 (nvm if available).
ensure_node() {
  local need=26 major
  major=$(node -v 2>/dev/null | tr -d '\r' | sed -E 's/^v([0-9]+).*/\1/' | tr -dc '0-9'); major=${major:-0}
  if [ "$major" -lt "$need" ]; then
    if command -v nvm >/dev/null 2>&1; then nvm use $need >/dev/null || nvm install $need
    elif [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh"; nvm use $need >/dev/null || nvm install $need
    fi
    major=$(node -v 2>/dev/null | tr -d '\r' | sed -E 's/^v([0-9]+).*/\1/' | tr -dc '0-9'); major=${major:-0}
  fi
  [ "$major" -ge "$need" ] || { fail "Node $need required, found $(node -v 2>/dev/null || echo none). Run: nvm install $need"; exit 1; }
  ok "node $(node -v)"
}

# npm install only when package.json / lock changed since the last install.
ensure_deps() {
  if [ ! -d node_modules ] || [ package.json -nt node_modules/.package-lock.json ] || { [ -f package-lock.json ] && [ package-lock.json -nt node_modules/.package-lock.json ]; }; then
    info "installing npm dependencies..."
    npm install --no-fund --no-audit || { fail "npm install failed"; exit 1; }
  fi
  ok "npm dependencies installed"
}

# Build the Svelte app and the Astro landing page when they are missing (the API serves web/dist and landing/dist).
# Builds web/ and landing/ when a build is missing or older than its sources (a stale SPA talks to a newer API).
front_stale() {
  local dist=$1; shift
  [ ! -f "$dist" ] && return 0
  [ -n "$(find "$@" -newer "$dist" -type f 2>/dev/null | head -n 1)" ]
}

ensure_front() {
  if front_stale web/dist/index.html web/src web/index.html web/vite.config.ts web/public \
    || front_stale landing/dist/index.html landing/src landing/astro.config.mjs landing/public; then
    info "building the app (web/) and the landing page (landing/)..."
    npm run -s build:front || { fail "front-end build failed (npm run build:front)"; exit 1; }
  fi
  ok "front-ends built (web/dist, landing/dist)"
}

# Kill a process by PID on Windows (Git Bash) or Unix.
kill_pid() {
  local pid=$1
  if command -v taskkill >/dev/null 2>&1; then taskkill //PID "$pid" //T //F >/dev/null 2>&1
  else kill "$pid" 2>/dev/null; fi
}

# Is something already answering on the API port?
port_busy() { curl -s -o /dev/null --max-time 2 "$API_URL/health"; }

#!/usr/bin/env bash
# 3/3: HTTP client - report one error to a running app, like an application would.
#   ./scripts/report.sh <project-slug> <project-key> ["message"]
# The key is shown in the dashboard (project page -> "project settings") or returned by POST /api/projects.
. "$(dirname "$0")/lib.sh"
[ $# -ge 2 ] || { echo "usage: $0 <project-slug> <project-key> [message]"; exit 1; }
SLUG=$1 KEY=$2 MSG=${3:-"Something broke at $(date +%T)"}
ensure_node >/dev/null
BODY=$(MSG="$MSG" node -e '
  const m = process.env.MSG;
  process.stdout.write(JSON.stringify({
    app: "report.sh", level: "error", environment: "dev", release: "manual",
    exception: { type: "Error", value: m, stacktrace: `Error: ${m}\n    at report (scripts/report.sh:1:1)\n    at main (scripts/report.sh:2:1)` },
    tags: { source: "report.sh" },
  }));')
step "POST $API_URL/api/projects/$SLUG/events"
curl -sS -X POST "$API_URL/api/projects/$SLUG/events" -H 'Content-Type: application/json' -H "X-Project-Key: $KEY" -d "$BODY" -w '\n    HTTP %{http_code}\n'
info "the worker processes it asynchronously - see $API_URL/app/projects/$SLUG"

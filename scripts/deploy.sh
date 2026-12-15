#!/usr/bin/env bash
# Deploys NSE Academy without taking the site down. Run on the production server, from the checkout, by the deploy workflow.
#
# Two copies of the app can exist side by side ("blue": api/cms/web, "green": api-green/cms-green/web-green; see docker-compose.yml).
# One serves the site. A deploy builds the other, starts it, waits until all three of its parts answer, and only then points nginx at it
# (a reload keeps every open connection). The old copy is stopped after a short drain. The database is never stopped or recreated, and
# if anything fails before the switch the copy that is serving is left untouched.
#
# Which copy is live is whatever the nginx upstream file below says. One-time server setup is described in PRODUCTION.md.
set -euo pipefail
cd "$(dirname "$0")/.."

# The green services are in a compose profile so a plain `docker compose up -d` never starts them; the script names them itself.
export COMPOSE_PROFILES=green
UPSTREAMS="${NSE_UPSTREAMS_FILE:-/etc/nginx/conf.d/nse-academy-upstreams.conf}"
DRAIN_SECONDS="${DRAIN_SECONDS:-30}"
READY_TIMEOUT="${READY_TIMEOUT:-420}"

# colour -> "api-port cms-port web-port" on the host
ports_of() { case "$1" in blue) echo "3011 1337 3010" ;; green) echo "13011 11337 13010" ;; esac; }
services_of() { case "$1" in blue) echo "api cms web" ;; green) echo "api-green cms-green web-green" ;; esac; }

write_upstreams() { # $1 = colour
  read -r api cms web <<<"$(ports_of "$1")"
  cat <<EOF
# Written by scripts/deploy.sh. The live copy of the app is "$1". Do not edit by hand while a deploy is running.
upstream nse_api { server 127.0.0.1:$api; }
upstream nse_cms { server 127.0.0.1:$cms; }
upstream nse_web { server 127.0.0.1:$web; }
EOF
}

reload_nginx() { nginx -t >/dev/null 2>&1 && { systemctl reload nginx 2>/dev/null || nginx -s reload; }; }

# --- which copy is live -------------------------------------------------------------------------------------------------------
# (Read into a variable first: `grep -q` closing a pipe early would fail the pipeline under pipefail.)
nginx_config=$(nginx -T 2>/dev/null || true)
if [ ! -f "$UPSTREAMS" ] || ! grep -q 'proxy_pass http://nse_api' <<<"$nginx_config"; then
  echo "nginx is not set up for blue/green deploys (no $UPSTREAMS, or the sites do not use it). Refusing to deploy: see PRODUCTION.md." >&2
  exit 1
fi
if grep -q 'server 127.0.0.1:13011;' "$UPSTREAMS"; then live=green; else live=blue; fi
if [ "$live" = blue ]; then next=green; else next=blue; fi
echo "==> Live copy: $live. Deploying to: $next"

# --- build (the live copy keeps serving the whole time) -------------------------------------------------------------------------
read -r -a target <<<"$(services_of "$next")"
build() { for s in "${target[@]}"; do docker compose build --pull "$s" || return 1; done; }
echo "==> Building ${target[*]}"
if ! build; then
  echo "==> Build failed, clearing BuildKit cache and retrying once"
  docker builder prune -af
  build
fi

# --- start the other copy beside the live one ----------------------------------------------------------------------------------
switched=0
cleanup() {
  status=$?
  if [ "$status" -ne 0 ] && [ "$switched" -eq 0 ]; then
    echo "==> Deploy failed before the switch. Stopping the new copy; the $live copy is still serving." >&2
    docker compose logs --tail 40 "${target[@]}" 2>&1 | sed 's/^/    /' >&2 || true
    docker compose stop -t 30 "${target[@]}" >/dev/null 2>&1 || true
  fi
}
trap cleanup EXIT

# The database is not part of this: --no-deps, and it is only ever started if it is not running, never recreated.
docker compose up -d --no-recreate postgres
echo "==> Starting the $next copy beside the $live copy"
docker compose up -d --no-deps "${target[@]}"

read -r api_port cms_port web_port <<<"$(ports_of "$next")"
wait_for() { # name url expected-status-regex
  local name=$1 url=$2 want=$3 code="000" waited=0
  until [[ "$code" =~ $want ]]; do
    if [ "$waited" -ge "$READY_TIMEOUT" ]; then echo "    $name did not answer in ${READY_TIMEOUT}s (last status $code)" >&2; return 1; fi
    sleep 3; waited=$((waited + 3))
    code=$(curl -s -o /dev/null -w '%{http_code}' --max-time 8 "$url" || true)
  done
  echo "    $name ready after ${waited}s"
}
echo "==> Waiting for the $next copy to answer"
wait_for api "http://127.0.0.1:$api_port/health" '^200$'
wait_for cms "http://127.0.0.1:$cms_port/_health" '^(200|204)$'
wait_for web "http://127.0.0.1:$web_port/" '^200$'

# --- switch ---------------------------------------------------------------------------------------------------------------------
echo "==> Switching traffic to the $next copy"
cp "$UPSTREAMS" "$UPSTREAMS.previous"
write_upstreams "$next" >"$UPSTREAMS"
if ! reload_nginx; then
  echo "==> nginx rejected the new settings, restoring the old ones" >&2
  mv "$UPSTREAMS.previous" "$UPSTREAMS"
  exit 1
fi
switched=1

# Through nginx exactly as visitors reach it. If it does not answer, go back at once; the old copy has not been stopped yet.
sleep 2
through_nginx() { curl -sk --max-time 20 -o /dev/null -f --resolve "$1:443:127.0.0.1" "https://$1$2"; }
if ! through_nginx api.nseacademy.co.ke /health || ! through_nginx admin.nseacademy.co.ke /_health || ! through_nginx nseacademy.co.ke /; then
  echo "==> The site did not answer through nginx after the switch. Switching back to the $live copy." >&2
  mv "$UPSTREAMS.previous" "$UPSTREAMS"
  reload_nginx || true
  docker compose stop -t 30 "${target[@]}" >/dev/null 2>&1 || true
  exit 1
fi
rm -f "$UPSTREAMS.previous"

# --- retire the old copy --------------------------------------------------------------------------------------------------------
echo "==> Letting the $live copy finish its open requests (${DRAIN_SECONDS}s)"
sleep "$DRAIN_SECONDS"
# shellcheck disable=SC2046
docker compose stop -t 60 $(services_of "$live")

echo "==> Pruning dangling images"
docker image prune -f >/dev/null

echo "==> Container status"
docker compose --profile green ps
echo "==> Done. Live copy is now: $next"

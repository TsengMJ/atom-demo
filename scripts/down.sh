#!/usr/bin/env bash
# Stop Relay web + Cloudflare tunnel started by scripts/up.sh.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

WEB_PORT="${RELAY_WEB_PORT:-3000}"
RUN_DIR="${RELAY_RUN_DIR:-$ROOT/.relay/run}"
WEB_PID_FILE="$RUN_DIR/web.pid"
TUNNEL_PID_FILE="$RUN_DIR/tunnel.pid"

log() { printf '%s\n' "$*"; }

stop_pidfile() {
  local file="$1"
  local label="$2"
  if [[ -f "$file" ]]; then
    local pid
    pid="$(cat "$file" 2>/dev/null || true)"
    if [[ -n "${pid:-}" ]] && kill -0 "$pid" 2>/dev/null; then
      log "Stopping $label (pid $pid)"
      kill "$pid" 2>/dev/null || true
      sleep 1
      kill -0 "$pid" 2>/dev/null && kill -9 "$pid" 2>/dev/null || true
    fi
    rm -f "$file"
  fi
}

free_port() {
  local port="$1"
  local pids
  pids="$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true)"
  if [[ -z "$pids" ]]; then
    return 0
  fi
  log "Freeing port $port (PID(s): $(echo "$pids" | tr '\n' ' '))"
  # shellcheck disable=SC2086
  kill $pids 2>/dev/null || true
  sleep 1
  pids="$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true)"
  if [[ -n "$pids" ]]; then
    # shellcheck disable=SC2086
    kill -9 $pids 2>/dev/null || true
  fi
}

stop_pidfile "$WEB_PID_FILE" "web"
stop_pidfile "$TUNNEL_PID_FILE" "tunnel"
pkill -f "next dev --turbopack --port ${WEB_PORT}" 2>/dev/null || true
pkill -f "cloudflared tunnel run" 2>/dev/null || true
sleep 0.5
free_port "$WEB_PORT"
log "Relay is down."

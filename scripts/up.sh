#!/usr/bin/env bash
# Start Relay web (HTTPS :3000) + Cloudflare tunnel.
# If the same ports/services are already running, stop them first.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

WEB_PORT="${RELAY_WEB_PORT:-3000}"
RUN_DIR="${RELAY_RUN_DIR:-$ROOT/.relay/run}"
WEB_LOG="$RUN_DIR/web.log"
TUNNEL_LOG="$RUN_DIR/tunnel.log"
WEB_PID_FILE="$RUN_DIR/web.pid"
TUNNEL_PID_FILE="$RUN_DIR/tunnel.pid"

mkdir -p "$RUN_DIR" data workspaces

log() { printf '%s\n' "$*"; }

free_port() {
  local port="$1"
  local pids
  pids="$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true)"
  if [[ -z "$pids" ]]; then
    return 0
  fi
  log "Port $port in use by PID(s): $(echo "$pids" | tr '\n' ' ') — stopping"
  # shellcheck disable=SC2086
  kill $pids 2>/dev/null || true
  sleep 1
  pids="$(lsof -nP -iTCP:"$port" -sTCP:LISTEN -t 2>/dev/null || true)"
  if [[ -n "$pids" ]]; then
    # shellcheck disable=SC2086
    kill -9 $pids 2>/dev/null || true
    sleep 0.5
  fi
}

stop_pidfile() {
  local file="$1"
  local label="$2"
  if [[ -f "$file" ]]; then
    local pid
    pid="$(cat "$file" 2>/dev/null || true)"
    if [[ -n "${pid:-}" ]] && kill -0 "$pid" 2>/dev/null; then
      log "Stopping previous $label (pid $pid)"
      kill "$pid" 2>/dev/null || true
      sleep 1
      kill -0 "$pid" 2>/dev/null && kill -9 "$pid" 2>/dev/null || true
    fi
    rm -f "$file"
  fi
}

stop_matching() {
  local pattern="$1"
  local label="$2"
  if pgrep -f "$pattern" >/dev/null 2>&1; then
    log "Stopping existing $label ($pattern)"
    pkill -f "$pattern" 2>/dev/null || true
    sleep 1
    pkill -9 -f "$pattern" 2>/dev/null || true
  fi
}

wait_https() {
  local url="$1"
  local tries="${2:-40}"
  local i
  for ((i = 1; i <= tries; i++)); do
    if curl -sk -o /dev/null -w '' --connect-timeout 1 --max-time 2 "$url" 2>/dev/null; then
      local code
      code="$(curl -sk -o /dev/null -w '%{http_code}' --connect-timeout 1 --max-time 2 "$url" || true)"
      if [[ "$code" =~ ^(200|301|302|307|308)$ ]]; then
        return 0
      fi
    fi
    sleep 0.5
  done
  return 1
}

# --- teardown conflicting services ---
stop_pidfile "$WEB_PID_FILE" "web"
stop_pidfile "$TUNNEL_PID_FILE" "tunnel"
stop_matching "next dev --turbopack --port ${WEB_PORT}" "Next.js dev"
stop_matching "next-server" "next-server"
# Prefer pattern used by this repo's tunnel helper
stop_matching "cloudflared tunnel run" "cloudflared tunnel"
free_port "$WEB_PORT"

if [[ ! -f .env ]]; then
  log "Missing .env — copy from .env.example" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

# Default: real `agent` CLI (logged-in host). Set RELAY_MOCK_CURSOR=1 only for offline UI demos.
export RELAY_MOCK_CURSOR="${RELAY_MOCK_CURSOR:-0}"
export RELAY_MOCK_HF="${RELAY_MOCK_HF:-1}"
log "mock_implement=${RELAY_MOCK_CURSOR} mock_assets=${RELAY_MOCK_HF}"

# --- start web ---
log "Starting web on https://localhost:${WEB_PORT} …"
: >"$WEB_LOG"
(
  cd "$ROOT"
  exec pnpm --filter @relay/web dev
) >>"$WEB_LOG" 2>&1 &
echo $! >"$WEB_PID_FILE"
WEB_PID="$(cat "$WEB_PID_FILE")"

if ! wait_https "https://127.0.0.1:${WEB_PORT}/"; then
  log "Web failed to become ready. Last log lines:" >&2
  tail -n 40 "$WEB_LOG" >&2 || true
  exit 1
fi
log "Web ready (pid $WEB_PID) — log: $WEB_LOG"

# --- start tunnel (optional if token missing) ---
TOKEN_FILE="${RELAY_TUNNEL_TOKEN_FILE:-$HOME/.config/relay/cloudflared.token}"
if [[ -z "${TUNNEL_TOKEN:-}" && -f "$TOKEN_FILE" ]]; then
  TUNNEL_TOKEN="$(cat "$TOKEN_FILE")"
fi
export TUNNEL_TOKEN

if [[ -z "${TUNNEL_TOKEN:-}" ]]; then
  log "No TUNNEL_TOKEN / $TOKEN_FILE — skipping tunnel"
else
  if ! command -v cloudflared >/dev/null 2>&1; then
    log "cloudflared not found — skipping tunnel" >&2
  else
    log "Starting Cloudflare tunnel …"
    : >"$TUNNEL_LOG"
    (
      cd "$ROOT"
      exec bash scripts/start-tunnel.sh
    ) >>"$TUNNEL_LOG" 2>&1 &
    echo $! >"$TUNNEL_PID_FILE"
    TUNNEL_PID="$(cat "$TUNNEL_PID_FILE")"
    # Wait briefly for registration line (non-fatal)
    for _ in $(seq 1 20); do
      if grep -q "Registered tunnel connection" "$TUNNEL_LOG" 2>/dev/null; then
        break
      fi
      if ! kill -0 "$TUNNEL_PID" 2>/dev/null; then
        log "Tunnel exited early. Last log lines:" >&2
        tail -n 30 "$TUNNEL_LOG" >&2 || true
        exit 1
      fi
      sleep 0.5
    done
    log "Tunnel running (pid $TUNNEL_PID) — log: $TUNNEL_LOG"
  fi
fi

log ""
log "Relay is up."
log "  Local:  https://localhost:${WEB_PORT}"
if [[ -n "${TUNNEL_TOKEN:-}" ]]; then
  log "  Public: https://atom-demo.youyusi.trade"
fi
log "  Stop:   make down"

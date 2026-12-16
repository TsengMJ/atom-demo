#!/usr/bin/env bash
set -euo pipefail
TOKEN_FILE="${RELAY_TUNNEL_TOKEN_FILE:-$HOME/.config/relay/cloudflared.token}"
if [[ -n "${TUNNEL_TOKEN:-}" ]]; then
  :
elif [[ -f "$TOKEN_FILE" ]]; then
  TUNNEL_TOKEN="$(cat "$TOKEN_FILE")"
else
  echo "Set TUNNEL_TOKEN or put token in $TOKEN_FILE" >&2
  exit 1
fi
exec cloudflared tunnel run --token "$TUNNEL_TOKEN"

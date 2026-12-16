#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ ! -f .env ]]; then
  echo "Missing .env — copy from .env.example" >&2
  exit 1
fi

set -a
# shellcheck disable=SC1091
source .env
set +a

mkdir -p data workspaces

if command -v pm2 >/dev/null 2>&1 && [[ "${USE_PM2:-0}" == "1" ]]; then
  pnpm --filter @relay/web build
  pm2 start "pnpm --filter @relay/web start" --name relay-web
  echo "Started with PM2 (relay-web)"
else
  pnpm --filter @relay/web build
  exec pnpm --filter @relay/web start
fi

#!/usr/bin/env bash
# Probe Higgsfield CLI for Relay headless asset pipeline.
# Does NOT set ready=true — that requires a real generated image under workspaces/*/assets/
# and writing readiness via this script's --mark-ready after verification.
#
# Usage:
#   ./scripts/higgsfield-smoke.sh
#   ./scripts/higgsfield-smoke.sh --mark-ready   # only after you verified a real image on this host

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/data/asset-pipeline-readiness.json"
mkdir -p "$ROOT/data"
MARK_READY=0
[[ "${1:-}" == "--mark-ready" ]] && MARK_READY=1

checked_at="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

write_json() {
  local ready="$1"
  local detail="$2"
  local path_kind="$3"
  cat >"$OUT" <<EOF
{
  "ready": $ready,
  "provider": "higgsfield",
  "checkedAt": "$checked_at",
  "detail": $(python3 -c 'import json,sys; print(json.dumps(sys.argv[1]))' "$detail"),
  "path": "$path_kind"
}
EOF
  echo "Wrote $OUT (ready=$ready, path=$path_kind)"
}

if ! command -v higgsfield >/dev/null 2>&1; then
  write_json false "higgsfield CLI not found" "headless_cli"
  echo "Install: npm i -g @higgsfield/cli && higgsfield auth login"
  exit 0
fi

if ! higgsfield --help >/dev/null 2>&1 && ! higgsfield help >/dev/null 2>&1; then
  write_json false "higgsfield CLI present but help probe failed" "headless_cli"
  exit 0
fi

# Require evidence of a non-tiny image in some workspace assets folder
HAS_REAL=0
if [[ -d "$ROOT/workspaces" ]]; then
  while IFS= read -r -d '' f; do
    sz=$(wc -c <"$f" | tr -d ' ')
    if [[ "$sz" -gt 2000 ]]; then HAS_REAL=1; break; fi
  done < <(find "$ROOT/workspaces" -type f \( -name '*.png' -o -name '*.jpg' -o -name '*.jpeg' -o -name '*.webp' \) -print0 2>/dev/null)
fi

if [[ "$MARK_READY" == "1" && "$HAS_REAL" == "1" ]]; then
  write_json true "CLI ok + non-tiny asset found under workspaces/; operator marked ready" "headless_cli"
elif [[ "$HAS_REAL" == "1" ]]; then
  write_json false "CLI ok + assets exist; re-run with --mark-ready to set ready=true" "headless_cli"
else
  write_json false "CLI ok; no non-tiny image under workspaces/*/assets yet — generate one via Cursor×Higgsfield first" "headless_cli"
fi

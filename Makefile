.PHONY: up down logs

# Start web (HTTPS :3000) + Cloudflare tunnel.
# Replaces any existing process already bound to the same ports/services.
up:
	@bash scripts/up.sh

# Stop services started by `make up` (and free :3000 / tunnel).
down:
	@bash scripts/down.sh

# Tail runtime logs.
logs:
	@mkdir -p .relay/run
	@touch .relay/run/web.log .relay/run/tunnel.log
	@tail -n 80 -f .relay/run/web.log .relay/run/tunnel.log

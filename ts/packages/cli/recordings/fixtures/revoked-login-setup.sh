# Points the recorded shell at the CLI suite's fake backend, stores a login there, then has the
# backend revoke that login's key (HTTP 401, slug `UserApiKey_Unauthorized`). The backend approves
# the next browser login by itself. The revoked-login recordings source this with typing and output
# hidden, so they show only the commands a user runs. Nothing here reaches a real Composio.

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
state=$(mktemp -d)
export HOME=$(mktemp -d)
export TMPDIR=/tmp

bun "$here/revoked-login-backend.ts" "$state" >"$state/backend.log" 2>&1 &
backend=$!
trap 'kill "$backend" 2>/dev/null; rm -rf "$state" "$HOME"' EXIT

for _ in $(seq 1 100); do [ -f "$state/env.sh" ] && break; sleep 0.1; done
[ -f "$state/env.sh" ] || { echo "the fake backend did not start" >&2; return 1; }
. "$state/env.sh"
unset COMPOSIO_API_KEY COMPOSIO_USER_API_KEY COMPOSIO_ORG_ID COMPOSIO_PROJECT_ID COMPOSIO_AGENT_HOST COMPOSIO_AGENT_SESSION_ID
# Recording from inside an agent would add the agent plugin hint to every recording.
for name in $(compgen -e | grep -E '^(CLAUDE|CODEX|OPENCLAW)'); do unset "$name"; done

composio login --user-api-key "$COMPOSIO_FAKE_USER_API_KEY" --no-skill-install >/dev/null 2>&1
kill -USR1 "$backend"
sleep 0.2
clear

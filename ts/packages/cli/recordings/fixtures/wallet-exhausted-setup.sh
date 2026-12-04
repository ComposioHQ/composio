# Points the recorded shell at the CLI suite's fake backend, which answers Apollo's exhausted-wallet
# refusal (HTTP 402, code 5508, slug `Metering_WalletBalanceExhausted`), and logs in with the key
# that deployment issued. The `wallet-exhausted` recording sources this with typing and output
# hidden, so the recording shows only the commands a user runs. Nothing here reaches a real Composio.

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
state=$(mktemp -d)
export HOME=$(mktemp -d)
# Short run-log paths, so the `RUN_LOG_FILE=` lines fit the terminal.
export TMPDIR=/tmp

bun "$here/wallet-exhausted-backend.ts" "$state" >"$state/backend.log" 2>&1 &
backend=$!
trap 'kill "$backend" 2>/dev/null; rm -rf "$state" "$HOME"' EXIT

for _ in $(seq 1 100); do [ -f "$state/env.sh" ] && break; sleep 0.1; done
[ -f "$state/env.sh" ] || { echo "the fake backend did not start" >&2; return 1; }
. "$state/env.sh"

composio login --user-api-key "$COMPOSIO_API_KEY" --no-skill-install >/dev/null 2>&1
clear

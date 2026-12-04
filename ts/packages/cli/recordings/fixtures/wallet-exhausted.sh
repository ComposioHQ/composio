#!/usr/bin/env bash
# The `wallet-exhausted` recording: what `composio execute`, `composio run`'s `execute()` and
# `proxy()`, and a `--parallel` batch print when the Instant wallet runs out. Replayed against
# the CLI suite's fake backend (see `wallet-exhausted-backend.ts`), never a live one.
set -u

here=$(cd "$(dirname "$0")" && pwd)
state=$(mktemp -d)
export HOME=$(mktemp -d)
# Short run-log paths, so the recorded `RUN_LOG_FILE=` lines fit the terminal.
export TMPDIR=/tmp

bun "$here/wallet-exhausted-backend.ts" "$state" >"$state/backend.log" 2>&1 &
backend=$!
trap 'kill $backend 2>/dev/null; rm -rf "$state" "$HOME"' EXIT INT TERM

for _ in $(seq 1 100); do [ -f "$state/env.sh" ] && break; sleep 0.1; done
[ -f "$state/env.sh" ] || { echo "the fake backend did not start" >&2; exit 1; }
. "$state/env.sh"

composio login --user-api-key "$COMPOSIO_API_KEY" --no-skill-install >/dev/null 2>&1
clear

# The terminal shows the human message, the recovery and its link; `.error` carries the same text
# for a caller that reads the JSON result.
composio execute SLACK_SEND_MESSAGE -d '{"channel":"general","text":"hello"}' | jq -r .error
sleep 0.4
# A script relays the error `execute()` throws.
composio run 'try { await execute("SLACK_SEND_MESSAGE", { channel: "general", text: "hello" }) } catch (error) { console.error(error.message) }'
sleep 0.4
# The same for a `proxy()` call the wallet refused.
composio run 'try { const request = await proxy("slack"); await request("/api/test") } catch (error) { console.error(error.message) }'
sleep 0.4
# A batch reports the one action once, and each refused tool keeps its own message.
composio execute --parallel SLACK_SEND_MESSAGE -d '{"channel":"general","text":"hello"}' GITHUB_GET_THE_AUTHENTICATED_USER -d '{}' | jq -r .userActionRequired

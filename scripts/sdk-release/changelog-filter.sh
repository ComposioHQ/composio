#!/usr/bin/env bash
# Reads changelog paths from stdin and skips generated SDK releases.
# Pass --skip-cli-releases to also skip generated CLI releases.
set -euo pipefail

while IFS= read -r path; do
  [ -n "$path" ] || continue
  if ! awk -v skip_cli="${1:-}" '
    NR == 1 { if ($0 !~ /^---\r?$/) exit 1; next }
    /^---\r?$/ { exit 1 }
    /^sdkRelease[[:space:]]*:[[:space:]]*[^[:space:]]/ { found = 1; exit 0 }
    /^cliRelease[[:space:]]*:[[:space:]]*[^[:space:]]/ && skip_cli == "--skip-cli-releases" { found = 1; exit 0 }
    END { exit !found }
  ' "$path"; then
    printf '%s\n' "$path"
  fi
done

#!/usr/bin/env bash
#
# Check the unsigned release manifest against the release this run is publishing, stamp its
# publication time, and sign it. The signer stamps released_at, so the soak the background
# updater waits counts from publication, not from when the draft was built or approved.
#
# Inputs (env):
#   MANIFEST      Path to cli-release-manifest.txt; the signature is written next to it (.sig)
#   MANIFEST_SHA256  SHA-256 the draft job recorded for the manifest it wrote
#   RELEASE_TAG   @composio/cli@<version>; the manifest must name this version
#   SOAK_HOURS    The soak this release was dispatched with
#   SIGNING_ROLE  beta or stable: the role of SIGNING_KEY, which must suit the release's channel
#   SIGNING_KEY   PEM private key
#   RELEASED_AT   Optional RFC 3339 time to stamp (default: now)
#   PINNED_KEYS   Optional path to the pinned key file
set -euo pipefail

# shellcheck source=SCRIPTDIR/signing.sh
source "$(dirname "${BASH_SOURCE[0]}")/signing.sh"

: "${MANIFEST:?MANIFEST is required}"
: "${MANIFEST_SHA256:?MANIFEST_SHA256 is required}"
: "${RELEASE_TAG:?RELEASE_TAG is required}"
: "${SOAK_HOURS:?SOAK_HOURS is required}"
: "${SIGNING_ROLE:?SIGNING_ROLE is required}"

fail() {
  echo "::error::$1" >&2
  exit 1
}

version=${RELEASE_TAG#@composio/cli@}
if [[ ! "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ || "$version" == "$RELEASE_TAG" ]]; then
  fail "Not a CLI release tag: $RELEASE_TAG"
fi
if [[ "$version" == *-* ]]; then channel=beta; else channel=stable; fi

if [[ "$SIGNING_ROLE" != "$channel" ]]; then
  fail "A $SIGNING_ROLE key cannot sign the $channel release $RELEASE_TAG"
fi
[[ "$SOAK_HOURS" =~ ^(0|[1-9][0-9]{0,3})$ ]] || fail "Invalid SOAK_HOURS: $SOAK_HOURS"

released_at=${RELEASED_AT:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}
[[ "$released_at" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$ ]] ||
  fail "Invalid RELEASED_AT: $released_at"

[[ -f "$MANIFEST" ]] || fail "Manifest not found: $MANIFEST"
# The manifest arrives as a workflow artifact, which code run after the draft job could replace.
[[ "$(sha256_of "$MANIFEST")" == "$MANIFEST_SHA256" ]] ||
  fail "$MANIFEST is not the manifest the draft job wrote (sha256 $MANIFEST_SHA256)"
if LC_ALL=C grep -q $'\r' "$MANIFEST"; then fail "$MANIFEST has CR line endings"; fi
# Command substitution drops a trailing newline, so a non-empty result means there was none.
[[ -z "$(tail -c 1 "$MANIFEST")" ]] || fail "$MANIFEST does not end with a newline"

expected_head=(
  'composio-cli release manifest v1'
  'product composio-cli'
  "version $version"
  "channel $channel"
)
line_number=0
files=0
stamped=$(mktemp)
trap 'rm -f "$stamped"' EXIT

while IFS= read -r line; do
  line_number=$((line_number + 1))
  if [[ "$line_number" -le ${#expected_head[@]} ]]; then
    want=${expected_head[$((line_number - 1))]}
    [[ "$line" == "$want" ]] || fail "Manifest line $line_number is '$line', expected '$want'"
  elif [[ "$line_number" -eq 5 ]]; then
    [[ "$line" =~ ^released_at\ [^\ ]+$ ]] || fail "Manifest line 5 must be released_at, got '$line'"
    line="released_at $released_at"
  elif [[ "$line_number" -eq 6 ]]; then
    [[ "$line" == "soak_hours $SOAK_HOURS" ]] || fail "Manifest has '$line', expected 'soak_hours $SOAK_HOURS'"
  else
    [[ "$line" =~ ^file\ [A-Za-z0-9._-]+\ [a-f0-9]{64}\ (0|[1-9][0-9]*)$ ]] || fail "Malformed manifest line: '$line'"
    files=$((files + 1))
  fi
  printf '%s\n' "$line" >>"$stamped"
done <"$MANIFEST"

[[ "$files" -gt 0 ]] || fail "$MANIFEST lists no archives"
duplicates=$(awk '$1 == "file" { print $2 }' "$stamped" | sort | uniq -d)
[[ -z "$duplicates" ]] || fail "$MANIFEST lists an archive twice: $duplicates"

cp "$stamped" "$MANIFEST"
sign_file "$MANIFEST" "$SIGNING_ROLE"
echo "Signed $MANIFEST for $RELEASE_TAG ($channel, released_at $released_at, soak_hours $SOAK_HOURS, $files archives)."

#!/usr/bin/env bash
#
# Loud failure gate before publishing: the draft must carry exactly the archives the signed
# manifest lists, each with the SHA-256 and size it records, and the manifest and signature
# assets must be the bytes this run signed. GitHub computes each asset's digest on upload, so
# this compares the signature against what clients will actually download.
#
# Inputs (env):
#   RELEASE_TAG   The draft's tag
#   MANIFEST      Path to the signed cli-release-manifest.txt (its .sig next to it)
#   GH_TOKEN      Token that can read the draft
#   PINNED_KEYS   Optional path to the pinned key file
set -euo pipefail

# shellcheck source=SCRIPTDIR/signing.sh
source "$(dirname "${BASH_SOURCE[0]}")/signing.sh"

: "${RELEASE_TAG:?RELEASE_TAG is required}"
: "${MANIFEST:?MANIFEST is required}"

fail() {
  echo "::error::$1" >&2
  exit 1
}

manifest_name=cli-release-manifest.txt
version=${RELEASE_TAG#@composio/cli@}
if [[ "$version" == *-* ]]; then channel=beta; else channel=stable; fi

# shellcheck disable=SC2046 # one argument per role
verify_signature "$MANIFEST" "$MANIFEST.sig" $(roles_for "$channel") ||
  fail "$MANIFEST.sig is not a valid $channel signature over $MANIFEST"

sha256_of() {
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$1" | awk '{ print $1 }'
  else
    shasum -a 256 "$1" | awk '{ print $1 }'
  fi
}

payload=$(gh release view "$RELEASE_TAG" --json assets)
# name, digest and size of every asset, one per line
assets=$(jq -r '.assets[] | [.name, (.digest // ""), (.size | tostring)] | join(" ")' <<<"$payload")

asset_field() {
  awk -v name="$1" -v field="$2" '$1 == name { print $field }' <<<"$assets"
}

for signed in "$manifest_name" "$manifest_name.sig"; do
  local_file=$MANIFEST
  [[ "$signed" == *.sig ]] && local_file=$MANIFEST.sig
  [[ "$(asset_field "$signed" 2)" == "sha256:$(sha256_of "$local_file")" ]] ||
    fail "The draft's $signed is not the file this run signed"
done

listed=$(awk '$1 == "file" { print $2 }' "$MANIFEST" | sort)
uploaded=$(awk '{ print $1 }' <<<"$assets" |
  grep -vxF -e checksums.txt -e "$manifest_name" -e "$manifest_name.sig" | sort || true)

if [[ "$listed" != "$uploaded" ]]; then
  echo "Signed manifest lists:" >&2
  awk '{ print "  " $0 }' <<<"$listed" >&2
  echo "Draft carries:" >&2
  awk '{ print "  " $0 }' <<<"$uploaded" >&2
  fail "The draft's archives differ from the signed manifest for $RELEASE_TAG"
fi

while read -r _ name sha256 size; do
  [[ "$(asset_field "$name" 2)" == "sha256:$sha256" ]] ||
    fail "$name has digest $(asset_field "$name" 2), but the signed manifest records sha256:$sha256"
  [[ "$(asset_field "$name" 3)" == "$size" ]] ||
    fail "$name is $(asset_field "$name" 3) bytes, but the signed manifest records $size"
done < <(awk '$1 == "file"' "$MANIFEST")

echo "All $(wc -l <<<"$listed" | tr -d ' ') archives match the signed manifest for $RELEASE_TAG."

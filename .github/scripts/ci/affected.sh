#!/usr/bin/env bash
# Answers "does the change from <base> to HEAD touch this check's inputs?" for CI.
#
#   affected.sh <base-sha> <scope>...          prints "<scope>=true|false" per scope,
#                                               hyphens turned into underscores, for $GITHUB_OUTPUT
#   affected.sh --value <base-sha> <scope>     prints only "true" or "false"
#
# Scopes and their globs live in .github/ci-scopes.json (override with CI_SCOPES_MANIFEST).
# It fails open: with no usable base (empty, all zeros, or not fetchable) every scope is
# affected. A change to the scope machinery itself affects every scope. An unknown scope
# exits 2, so a typo fails the job instead of skipping a check.
set -euo pipefail

manifest="${CI_SCOPES_MANIFEST:-.github/ci-scopes.json}"
value_only=false
if [[ "${1-}" == --value ]]; then value_only=true; shift; fi
base="${1-}"
shift || true
if (( $# == 0 )) || { $value_only && (( $# != 1 )); }; then
  echo "usage: affected.sh [--value] <base-sha> <scope>..." >&2
  exit 2
fi
for scope in "$@"; do
  if ! jq -e --arg s "$scope" '(.scopes[$s].paths // []) | length > 0' "$manifest" > /dev/null; then
    echo "affected.sh: unknown scope '$scope' in $manifest" >&2
    exit 2
  fi
done

report() { # <scope> <true|false>
  if $value_only; then echo "$2"; else echo "${1//-/_}=$2"; fi
}
everything() {
  for scope in "$@"; do report "$scope" true; done
  exit 0
}
touches() { # <glob>... ; status 0 when the diff touches any glob
  local rc=0 glob
  local paths=()
  for glob in "$@"; do
    if [[ $glob == '!'* ]]; then
      paths+=(":(glob,exclude)${glob#!}")
    else
      paths+=(":(glob)$glob")
    fi
  done
  git diff --quiet "$base" HEAD -- "${paths[@]}" || rc=$?
  (( rc != 0 ))
}

if [[ -z "$base" || "$base" =~ ^0+$ ]]; then everything "$@"; fi
if ! git cat-file -e "$base^{commit}" 2> /dev/null &&
   ! git fetch --no-tags --depth=1 origin "$base" > /dev/null 2>&1; then
  everything "$@"
fi
if touches '.github/ci-scopes.json' '.github/scripts/ci/**' '.github/workflows/ci.yml'; then
  everything "$@"
fi
for scope in "$@"; do
  globs=()
  while IFS= read -r glob; do globs+=("$glob"); done < <(jq -r --arg s "$scope" '.scopes[$s].paths[]' "$manifest")
  if touches "${globs[@]}"; then report "$scope" true; else report "$scope" false; fi
done

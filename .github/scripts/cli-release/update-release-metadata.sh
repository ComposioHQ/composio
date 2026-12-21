#!/usr/bin/env bash
#
# Publish the signed stable index and latest.txt to the orphan `cli-release-metadata` branch,
# so installers and the CLI resolve the latest stable release via raw.githubusercontent.com
# without touching the unauthenticated GitHub REST API.
#
# stable-index.txt lists the 20 newest stable versions, in semver order, newest first, under a
# sequence that only grows; stable-index.txt.sig signs its exact bytes. Clients refuse an index
# with a lower sequence than one they have seen, so a replayed index can't bring back a
# withdrawn release. latest.txt names the index's first release, for clients that predate the
# index.
#
# withdrawn.txt lists every withdrawn version, one per line. Writers refuse to list those
# versions again, so re-running an old promotion after a withdrawal fails instead of making the
# withdrawn release latest again. Re-listing one is a manual admin step: delete its line from
# withdrawn.txt on the metadata branch, then re-run the promotion's publish job.
#
# Two modes:
#   RELEASE_TAG=@composio/cli@X.Y.Z    add a published stable release to the index (a version
#                                      already listed changes nothing)
#   WITHDRAW_TAG=@composio/cli@X.Y.Z   remove a stable release from the index and record it
#                                      in withdrawn.txt
#
# The first index is seeded with the published stable releases, so withdrawing the first
# signed release still leaves one to fall back to.
#
# The push never forces: a writer that read an index another run has since replaced fails
# instead of listing a withdrawn release again.
#
# Inputs (env):
#   RELEASE_TAG or WITHDRAW_TAG   Exactly one, a stable tag matching @composio/cli@X.Y.Z
#   SIGNING_KEY          PEM private key of the stable (or recovery) role
#   SIGNING_ROLE         Optional role of SIGNING_KEY (default: stable)
#   PINNED_KEYS          Optional path to the pinned key file
#   REPOSITORY           Optional owner/repo (default: ${GITHUB_REPOSITORY:-ComposioHQ/composio})
#   METADATA_BRANCH      Optional branch name (default: cli-release-metadata)
#   GH_TOKEN / GITHUB_TOKEN  Token that can push the branch and list releases
#   METADATA_REMOTE_URL  Optional git remote override for local/hermetic tests
set -euo pipefail

# shellcheck source=SCRIPTDIR/signing.sh
source "$(dirname "${BASH_SOURCE[0]}")/signing.sh"

RELEASE_TAG=${RELEASE_TAG:-}
WITHDRAW_TAG=${WITHDRAW_TAG:-}
SIGNING_ROLE=${SIGNING_ROLE:-stable}
REPOSITORY=${REPOSITORY:-${GITHUB_REPOSITORY:-ComposioHQ/composio}}
METADATA_BRANCH=${METADATA_BRANCH:-cli-release-metadata}

INDEX_FILE=stable-index.txt
INDEX_HEADER='composio-cli stable index v1'
INDEX_LIMIT=20
STABLE_TAG_PATTERN='^@composio/cli@[0-9]+\.[0-9]+\.[0-9]+$'
VERSION_PATTERN='^[0-9]+\.[0-9]+\.[0-9]+$'
WITHDRAWN_FILE=withdrawn.txt

fail() {
  echo "::error::$1" >&2
  exit 1
}

if [[ -n "$RELEASE_TAG" && -n "$WITHDRAW_TAG" ]]; then
  fail 'Set RELEASE_TAG or WITHDRAW_TAG, not both'
fi
target_tag=${RELEASE_TAG:-$WITHDRAW_TAG}
if [[ ! "$target_tag" =~ $STABLE_TAG_PATTERN ]]; then
  fail "Refusing to publish non-stable CLI release tag to ${METADATA_BRANCH}: ${target_tag:-<empty>}"
fi
target_version=${target_tag#@composio/cli@}

case "$SIGNING_ROLE" in
  stable | recovery) ;;
  *) fail "A $SIGNING_ROLE key cannot sign the stable index" ;;
esac

if [[ ! "$REPOSITORY" =~ ^[A-Za-z0-9._-]+/[A-Za-z0-9._-]+$ ]]; then
  fail "Invalid REPOSITORY: ${REPOSITORY}"
fi

git_auth_args=()
if [[ -n "${METADATA_REMOTE_URL:-}" ]]; then
  remote_url=$METADATA_REMOTE_URL
else
  token=${GH_TOKEN:-${GITHUB_TOKEN:-}}
  if [[ -z "$token" ]]; then
    fail "GH_TOKEN or GITHUB_TOKEN is required to push ${METADATA_BRANCH}"
  fi
  remote_url="https://github.com/${REPOSITORY}.git"
  basic_auth=$(printf 'x-access-token:%s' "$token" | base64 | tr -d '\n')
  git_auth_args=(-c "http.https://github.com/.extraheader=AUTHORIZATION: basic ${basic_auth}")
fi

work_dir=$(mktemp -d)
trap 'rm -rf "$work_dir"' EXIT
repo=$work_dir/repo

git init -q "$repo"
git -C "$repo" config user.name 'github-actions[bot]'
git -C "$repo" config user.email '41898282+github-actions[bot]@users.noreply.github.com'

# Distinguish "branch does not exist yet" (exit 2 from ls-remote --exit-code)
# from real auth/network failures so we never silently overwrite an existing branch.
ls_remote_status=0
git ${git_auth_args[@]+"${git_auth_args[@]}"} -C "$repo" \
  ls-remote --exit-code --heads "$remote_url" "$METADATA_BRANCH" >/dev/null || ls_remote_status=$?

if [[ "$ls_remote_status" -eq 0 ]]; then
  git ${git_auth_args[@]+"${git_auth_args[@]}"} -C "$repo" \
    fetch -q --depth=1 "$remote_url" "refs/heads/${METADATA_BRANCH}:refs/heads/${METADATA_BRANCH}"
  git -C "$repo" checkout -q "$METADATA_BRANCH"
elif [[ "$ls_remote_status" -eq 2 ]]; then
  git -C "$repo" checkout -q --orphan "$METADATA_BRANCH"
else
  fail "Failed to inspect remote branch ${METADATA_BRANCH} (git ls-remote exit ${ls_remote_status})"
fi

published_stable_versions() {
  gh release list \
    --repo "$REPOSITORY" \
    --exclude-drafts \
    --exclude-pre-releases \
    --limit 1000 \
    --json tagName \
    --jq '.[].tagName' |
    { grep -E "$STABLE_TAG_PATTERN" || true; } |
    sed 's/^@composio\/cli@//' |
    sort_versions
}

# Newest first, by numeric semver: a lexical sort ranks 0.2.9 above 0.2.10.
sort_versions() {
  sort -u -t. -k1,1nr -k2,2nr -k3,3nr
}

current_withdrawn=$work_dir/withdrawn
if [[ -f "$repo/$WITHDRAWN_FILE" ]]; then
  { grep -E "$VERSION_PATTERN" "$repo/$WITHDRAWN_FILE" || true; } >"$current_withdrawn"
else
  : >"$current_withdrawn"
fi

if [[ -n "$RELEASE_TAG" ]] && grep -qxF "$target_version" "$current_withdrawn"; then
  fail "$RELEASE_TAG was withdrawn, so it is not listed in the stable index again. To re-list it deliberately, an admin deletes the line $target_version from ${METADATA_BRANCH}/$WITHDRAWN_FILE, then re-runs this job."
fi

current_releases=$work_dir/current
sequence=0
if [[ -f "$repo/$INDEX_FILE" ]]; then
  [[ "$(head -n 1 "$repo/$INDEX_FILE")" == "$INDEX_HEADER" ]] ||
    fail "${METADATA_BRANCH}/$INDEX_FILE does not start with '$INDEX_HEADER'"
  sequence=$(awk '$1 == "sequence" { print $2; exit }' "$repo/$INDEX_FILE")
  [[ "$sequence" =~ ^[0-9]+$ ]] || fail "${METADATA_BRANCH}/$INDEX_FILE has no valid sequence"
  awk '$1 == "release" { print $2 }' "$repo/$INDEX_FILE" >"$current_releases"
elif [[ -n "$WITHDRAW_TAG" ]]; then
  fail "${METADATA_BRANCH} has no $INDEX_FILE to withdraw $WITHDRAW_TAG from"
else
  published_stable_versions | { grep -vxFf "$current_withdrawn" || true; } >"$current_releases"
fi

# A version the index already lists changes nothing: no new sequence, no push.
if [[ -n "$RELEASE_TAG" && -f "$repo/$INDEX_FILE" ]] && grep -qxF "$target_version" "$current_releases"; then
  echo "${METADATA_BRANCH}/$INDEX_FILE already lists $target_version; nothing to change."
  exit 0
fi

next_releases=$work_dir/next
next_withdrawn=$work_dir/next-withdrawn
if [[ -n "$RELEASE_TAG" ]]; then
  { cat "$current_releases"; printf '%s\n' "$target_version"; } | sort_versions | head -n "$INDEX_LIMIT" >"$next_releases"
  if ! grep -qxF "$target_version" "$next_releases"; then
    fail "Refusing to add $RELEASE_TAG: it is older than all $INDEX_LIMIT releases in ${METADATA_BRANCH}/$INDEX_FILE"
  fi
  cp "$current_withdrawn" "$next_withdrawn"
else
  if ! grep -qxF "$target_version" "$current_releases"; then
    echo "::notice::$WITHDRAW_TAG is not in ${METADATA_BRANCH}/$INDEX_FILE; nothing to remove."
  fi
  { grep -vxF "$target_version" "$current_releases" || true; } >"$next_releases"
  if [[ ! -s "$next_releases" ]]; then
    fail "Refusing to withdraw $WITHDRAW_TAG: it is the only release in the stable index, so no release would be left to install"
  fi
  { cat "$current_withdrawn"; printf '%s\n' "$target_version"; } | sort_versions >"$next_withdrawn"
fi

latest_tag="@composio/cli@$(head -n 1 "$next_releases")"

index_changed=true
if [[ -f "$repo/$INDEX_FILE" ]] &&
  cmp -s "$current_releases" "$next_releases" &&
  [[ "$(cat "$repo/latest.txt" 2>/dev/null)" == "$latest_tag" ]]; then
  index_changed=false
fi
withdrawn_changed=true
if cmp -s "$current_withdrawn" "$next_withdrawn"; then
  withdrawn_changed=false
fi

if [[ "$index_changed" == false && "$withdrawn_changed" == false ]]; then
  echo "${METADATA_BRANCH} already lists $(head -n 1 "$next_releases") first; nothing to change."
  exit 0
fi

if [[ "$index_changed" == true ]]; then
  sequence=$((sequence + 1))
  {
    printf '%s\n' "$INDEX_HEADER"
    printf 'sequence %s\n' "$sequence"
    printf 'signed_at %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    sed 's/^/release /' "$next_releases"
  } >"$repo/$INDEX_FILE"
  sign_file "$repo/$INDEX_FILE" "$SIGNING_ROLE"
  printf '%s\n' "$latest_tag" >"$repo/latest.txt"
  git -C "$repo" add latest.txt "$INDEX_FILE" "$INDEX_FILE.sig"
fi
# Written in the same commit as the index that drops the release.
if [[ "$withdrawn_changed" == true ]]; then
  cp "$next_withdrawn" "$repo/$WITHDRAWN_FILE"
  git -C "$repo" add "$WITHDRAWN_FILE"
fi

if [[ -n "$RELEASE_TAG" ]]; then
  message="chore(cli-release): list ${RELEASE_TAG} in the stable index"
else
  message="chore(cli-release): withdraw ${WITHDRAW_TAG}"
fi

git -C "$repo" commit -q -m "$message"
if ! git ${git_auth_args[@]+"${git_auth_args[@]}"} -C "$repo" push -q "$remote_url" "HEAD:refs/heads/${METADATA_BRANCH}"; then
  fail "Push to ${METADATA_BRANCH} was rejected. Another run changed the index after this one read it; re-run to apply this change on top."
fi
echo "Updated ${METADATA_BRANCH}: $INDEX_FILE sequence $sequence, latest.txt -> $(cat "$repo/latest.txt")"

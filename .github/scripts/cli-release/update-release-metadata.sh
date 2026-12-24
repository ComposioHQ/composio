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
# withdrawn release latest again. The file is not signed, so it never removes a release the
# signed index lists: only a withdrawal, which signs the index it writes, does that. Re-listing
# a withdrawn version is a manual admin step: delete its line from withdrawn.txt on the metadata
# branch, then re-run the promotion's publish job.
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
# Anyone who can push the branch can change its files without a signing key, so the writer
# re-signs only releases it read from an index that verifies the way clients verify it: signed
# by a pinned stable or recovery key, well formed, and with a sequence no lower than any signed
# index the branch held before. An index that fails any of these, or a missing index after a
# signed one, stops the run instead of being signed again. After a stable key rotation, the
# index on the branch carries the retired key's signature until an admin re-signs it with the
# recovery key (.agents/skills/cli-release/references/release-signing.md, Rotate A CI Key).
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

auth_header=
if [[ -n "${METADATA_REMOTE_URL:-}" ]]; then
  remote_url=$METADATA_REMOTE_URL
else
  token=${GH_TOKEN:-${GITHUB_TOKEN:-}}
  if [[ -z "$token" ]]; then
    fail "GH_TOKEN or GITHUB_TOKEN is required to push ${METADATA_BRANCH}"
  fi
  remote_url="https://github.com/${REPOSITORY}.git"
  auth_header="AUTHORIZATION: basic $(printf 'x-access-token:%s' "$token" | base64 | tr -d '\n')"
fi

# The token reaches git through its environment, never its arguments: any process on the
# runner can read another's arguments.
remote_git() {
  if [[ -n "$auth_header" ]]; then
    GIT_CONFIG_COUNT=1 \
      GIT_CONFIG_KEY_0=http.https://github.com/.extraheader \
      GIT_CONFIG_VALUE_0="$auth_header" \
      git "$@"
  else
    git "$@"
  fi
}

work_dir=$(mktemp -d)
trap 'rm -rf "$work_dir"' EXIT
repo=$work_dir/repo

git init -q "$repo"
git -C "$repo" config user.name 'github-actions[bot]'
git -C "$repo" config user.email '41898282+github-actions[bot]@users.noreply.github.com'

# Distinguish "branch does not exist yet" (exit 2 from ls-remote --exit-code)
# from real auth/network failures so we never silently overwrite an existing branch.
ls_remote_status=0
remote_git -C "$repo" ls-remote --exit-code --heads "$remote_url" "$METADATA_BRANCH" >/dev/null || ls_remote_status=$?

if [[ "$ls_remote_status" -eq 0 ]]; then
  # The whole history: the sequence check below reads every index the branch has held.
  remote_git -C "$repo" fetch -q "$remote_url" "refs/heads/${METADATA_BRANCH}:refs/heads/${METADATA_BRANCH}"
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

# Prints the sequence of a stable index that verifies the way clients verify it: a pinned stable
# or recovery key signed it, it is LF-only text ending in a newline, it starts with the header,
# its sequence and signed_at lines appear once, and it lists distinct stable versions.
signed_index_sequence() {
  local index=$1 signature=$2
  [[ -s "$index" && -s "$signature" ]] || return 1
  # shellcheck disable=SC2046 # one argument per role
  verify_signature "$index" "$signature" $(roles_for index) || return 1
  if LC_ALL=C grep -q $'\r' "$index"; then return 1; fi
  [[ -z "$(tail -c 1 "$index")" ]] || return 1
  LC_ALL=C awk -v header="$INDEX_HEADER" '
    function reject() { failed = 1; exit 1 }
    NR == 1 { if ($0 != header) reject(); next }
    {
      split_at = index($0, " ")
      if (split_at <= 1) reject()
      key = substr($0, 1, split_at - 1)
      value = substr($0, split_at + 1)
      if (key == "release") {
        if (value !~ /^[0-9]+\.[0-9]+\.[0-9]+$/ || value in releases) reject()
        releases[value] = 1
        next
      }
      if (key in fields) reject()
      fields[key] = value
    }
    END {
      if (failed) exit 1
      if (fields["sequence"] !~ /^(0|[1-9][0-9]*)$/ || length(fields["sequence"]) > 16) exit 1
      if (!("signed_at" in fields)) exit 1
      print fields["sequence"]
    }
  ' "$index"
}

# The highest sequence among the signed indexes the branch has held, so a signed but older
# index pushed back onto the branch is not signed again under a newer sequence.
highest_sequence=0
past_index=$work_dir/past-index
if [[ "$ls_remote_status" -eq 0 ]]; then
  while read -r commit; do
    git -C "$repo" show "$commit:$INDEX_FILE" >"$past_index" 2>/dev/null || continue
    git -C "$repo" show "$commit:$INDEX_FILE.sig" >"$past_index.sig" 2>/dev/null || continue
    past_sequence=$(signed_index_sequence "$past_index" "$past_index.sig") || continue
    if ((past_sequence > highest_sequence)); then highest_sequence=$past_sequence; fi
  done < <(git -C "$repo" rev-list "$METADATA_BRANCH" -- "$INDEX_FILE" "$INDEX_FILE.sig")
fi

# current_releases is what the verified index lists. withdrawn.txt only blocks the release being
# added: a keyless push to it must not drop a signed release from the next index.
current_releases=$work_dir/current
sequence=0
if [[ -f "$repo/$INDEX_FILE" ]]; then
  sequence=$(signed_index_sequence "$repo/$INDEX_FILE" "$repo/$INDEX_FILE.sig") ||
    fail "${METADATA_BRANCH}/$INDEX_FILE does not verify with a pinned stable or recovery key, or is malformed, so its releases are not signed again. Restore the last signed $INDEX_FILE and $INDEX_FILE.sig on ${METADATA_BRANCH}, then re-run. After a stable key rotation, an admin first re-signs the current $INDEX_FILE with the recovery key, as in Rotate A CI Key in .agents/skills/cli-release/references/release-signing.md."
  if ((sequence < highest_sequence)); then
    fail "${METADATA_BRANCH}/$INDEX_FILE has sequence $sequence, older than the signed sequence $highest_sequence in the branch history, so it is not signed again. Restore the newest signed $INDEX_FILE and $INDEX_FILE.sig on ${METADATA_BRANCH}, then re-run."
  fi
  awk '$1 == "release" { print $2 }' "$repo/$INDEX_FILE" >"$current_releases"
elif ((highest_sequence > 0)); then
  fail "${METADATA_BRANCH} has no $INDEX_FILE, but held a signed one before, so the index is not seeded again. Restore the newest signed $INDEX_FILE and $INDEX_FILE.sig on ${METADATA_BRANCH}, then re-run."
elif [[ -n "$WITHDRAW_TAG" ]]; then
  fail "${METADATA_BRANCH} has no $INDEX_FILE to withdraw $WITHDRAW_TAG from"
else
  published_stable_versions | { grep -vxFf "$current_withdrawn" || true; } >"$current_releases"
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

# A version the index already lists changes nothing: no new sequence, no push.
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
if ! remote_git -C "$repo" push -q "$remote_url" "HEAD:refs/heads/${METADATA_BRANCH}"; then
  fail "Push to ${METADATA_BRANCH} was rejected. Another run changed the index after this one read it; re-run to apply this change on top."
fi
echo "Updated ${METADATA_BRANCH}: $INDEX_FILE sequence $sequence, latest.txt -> $(cat "$repo/latest.txt")"

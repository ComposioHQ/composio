#!/usr/bin/env bash
#
# Resolve the CLI release target and write its metadata to $GITHUB_OUTPUT for the
# jobs of build-cli-binaries.yml. Four modes:
#
#   - push to `next`                                        → rolling beta
#   - workflow_dispatch build-beta [version] from next      → rolling or explicitly versioned beta
#   - workflow_dispatch promote-stable tag=<beta tag>       → stable promotion of that beta's commit
#   - workflow_dispatch withdraw-stable tag=<stable tag>    → remove a stable from the signed index
#
# Every dispatch runs from `next`: only next can reach the signing environments, and a
# dispatch at a tag would run the workflow file from that tag's commit.
#
# promote-stable also reads git history from the current directory, which must be a full-history
# (unshallow) checkout of COMMIT_SHA.
#
# Inputs (env): EVENT_NAME, ACTION_INPUT, VERSION_INPUT, TAG_INPUT, URGENT_INPUT, REF_NAME,
#               REF_TYPE, GITHUB_TOKEN, REPOSITORY, RUN_NUMBER, COMMIT_SHA
# Output: key=value lines appended to $GITHUB_OUTPUT, including build_sha, the commit every
#         build job checks out, and soak_hours, the wait the signed manifest asks for.
set -euo pipefail

DEFAULT_SOAK_HOURS=48

# Latest STABLE @composio/cli release tag, by true semver order (empty if none).
#
# Every plain X.Y.Z tag counts, whatever its prerelease flag: withdraw-stable marks a stable
# release as a prerelease, and betas cut after it must still be numbered above it, or
# `upgrade --beta` would keep resolving the withdrawn version and it could never be promoted.
#
# A lexical sort is wrong here: "@composio/cli@0.2.9" sorts AFTER "0.2.10", so once a
# patch reaches double digits `last` would pick the older release and beta versions
# would regress. Parse the version triplet to numbers and sort numerically instead.
latest_stable_tag() {
  gh release list \
    --repo "$REPOSITORY" \
    --exclude-drafts \
    --limit 1000 \
    --json tagName \
    --jq '[.[]
            | select(.tagName | test("^@composio/cli@[0-9]+\\.[0-9]+\\.[0-9]+$"))]
          | sort_by(.tagName | ltrimstr("@composio/cli@") | split(".") | map(tonumber))
          | last | .tagName // empty'
}

# Echo the next "<major>.<minor>.<patch+1>" off the latest stable release.
next_beta_base_version() {
  local latest current
  latest=$(latest_stable_tag)
  if [[ -z "$latest" ]]; then
    echo "No stable @composio/cli release found; provide VERSION_INPUT for the first beta" >&2
    return 1
  fi
  current=${latest#@composio/cli@}

  local major minor patch
  IFS='.' read -r major minor patch <<<"$current"
  echo "${major}.${minor}.$((patch + 1))"
}

version_is_greater() {
  local candidate=$1 baseline=$2
  local candidate_major candidate_minor candidate_patch
  local baseline_major baseline_minor baseline_patch
  IFS='.' read -r candidate_major candidate_minor candidate_patch <<<"$candidate"
  IFS='.' read -r baseline_major baseline_minor baseline_patch <<<"$baseline"

  ((candidate_major > baseline_major)) ||
    ((candidate_major == baseline_major && candidate_minor > baseline_minor)) ||
    ((
      candidate_major == baseline_major &&
        candidate_minor == baseline_minor &&
        candidate_patch > baseline_patch
    ))
}

github_api() {
  curl -fsSL \
    -H "Authorization: Bearer ${GITHUB_TOKEN}" \
    -H "Accept: application/vnd.github+json" \
    "https://api.github.com/repos/${REPOSITORY}/$1"
}

url_encode() {
  jq -rn --arg t "$1" '$t | @uri'
}

emit_beta_target() {
  local requested_version=${1:-}
  local latest latest_version next_version release_tag
  if [[ -n "$requested_version" ]]; then
    if [[ ! "$requested_version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
      echo "Beta version must match <major>.<minor>.<patch>" >&2
      return 1
    fi
    next_version=$requested_version
    latest=$(latest_stable_tag)
    if [[ -n "$latest" ]]; then
      latest_version=${latest#@composio/cli@}
      if ! version_is_greater "$next_version" "$latest_version"; then
        echo "Beta version ${next_version} must be newer than latest stable ${latest_version}" >&2
        return 1
      fi
    fi
  else
    next_version=$(next_beta_base_version)
  fi
  release_tag="@composio/cli@${next_version}-beta.${RUN_NUMBER}"
  {
    echo "release_name=CLI Beta ${release_tag}"
    echo "release_tag=${release_tag}"
    echo "release_version=${next_version}"
    echo "prerelease=true"
    echo "make_latest=false"
    echo "mode=beta"
    echo "build_sha=${COMMIT_SHA}"
    echo "soak_hours=${DEFAULT_SOAK_HOURS}"
  } >>"$GITHUB_OUTPUT"
}

emit_stable_target() {
  local release_tag=$1 release_version=$2 build_sha=$3 soak_hours=$4
  {
    echo "release_name=CLI ${release_tag}"
    echo "release_tag=${release_tag}"
    echo "release_version=${release_version}"
    echo "prerelease=false"
    echo "make_latest=true"
    echo "mode=stable"
    echo "build_sha=${build_sha}"
    echo "soak_hours=${soak_hours}"
  } >>"$GITHUB_OUTPUT"
}

require_next_dispatch() {
  if [[ "${REF_TYPE:-}" != "branch" || "${REF_NAME:-}" != "next" ]]; then
    echo "$1 must be dispatched from next (--ref next); the selected ref was ${REF_TYPE:-?} ${REF_NAME:-?}" >&2
    exit 1
  fi
}

if [[ "${URGENT_INPUT:-false}" == "true" && "${ACTION_INPUT:-}" != "promote-stable" ]]; then
  echo "urgent applies only to promote-stable" >&2
  exit 1
fi

# Every push to next is a beta. Stable releases always promote an already-tested
# beta, so package metadata can never create a second version authority.
if [[ "$EVENT_NAME" == "push" ]]; then
  emit_beta_target
  exit 0
fi

if [[ "$EVENT_NAME" == "workflow_dispatch" && "$ACTION_INPUT" == "build-beta" ]]; then
  require_next_dispatch build-beta
  emit_beta_target "${VERSION_INPUT:-}"
  exit 0
fi

if [[ "$ACTION_INPUT" == "withdraw-stable" ]]; then
  require_next_dispatch withdraw-stable
  withdraw_tag=${TAG_INPUT:-}
  if [[ ! "$withdraw_tag" =~ ^@composio/cli@[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "withdraw-stable needs tag=@composio/cli@<major>.<minor>.<patch>" >&2
    exit 1
  fi
  if [[ "$(gh release view "$withdraw_tag" --json isDraft --jq '.isDraft' 2>/dev/null)" != "false" ]]; then
    echo "${withdraw_tag} is not a published release" >&2
    exit 1
  fi
  {
    echo "release_tag=${withdraw_tag}"
    echo "release_version=${withdraw_tag#@composio/cli@}"
    echo "mode=withdraw"
  } >>"$GITHUB_OUTPUT"
  exit 0
fi

if [[ "$ACTION_INPUT" != "promote-stable" ]]; then
  echo "Unknown action: $ACTION_INPUT" >&2
  exit 1
fi

require_next_dispatch promote-stable

beta_tag=${TAG_INPUT:-}

if [[ ! "$beta_tag" =~ ^@composio/cli@([0-9]+\.[0-9]+\.[0-9]+)-beta\.[0-9]+$ ]]; then
  echo "promote-stable needs tag=@composio/cli@<version>-beta.<number>" >&2
  exit 1
fi

stable_version="${BASH_REMATCH[1]}"
stable_tag="@composio/cli@${stable_version}"

encoded_beta_tag=$(url_encode "$beta_tag")

release_json=$(github_api "releases/tags/${encoded_beta_tag}")

is_prerelease=$(jq -r '.prerelease' <<<"$release_json")
if [[ "$is_prerelease" != "true" ]]; then
  echo "Release ${beta_tag} is not a beta prerelease" >&2
  exit 1
fi

# Refuse to re-promote an already-PUBLISHED stable release, but allow resuming an
# existing DRAFT (a prior promote run that built assets but did not publish). The
# REST `/releases/tags/{tag}` endpoint returns 404 for drafts, so use `gh release view`
# — it resolves drafts by name and exposes `isDraft`.
if isdraft=$(gh release view "$stable_tag" --json isDraft --jq '.isDraft' 2>/dev/null); then
  if [[ "$isdraft" == "true" ]]; then
    echo "Stable release ${stable_tag} exists as a draft — resuming (assets will be re-uploaded)."
  else
    echo "Stable release ${stable_tag} is already published" >&2
    exit 1
  fi
fi

target_commitish=$(jq -r '.target_commitish' <<<"$release_json")
if [[ -z "$target_commitish" || "$target_commitish" == "null" ]]; then
  echo "Beta release ${beta_tag} does not expose target_commitish" >&2
  exit 1
fi

tag_sha=$(github_api "commits/${encoded_beta_tag}" | jq -r '.sha // empty')
if [[ ! "$tag_sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo "Could not resolve the commit of ${beta_tag}" >&2
  exit 1
fi

if [[ "$target_commitish" != "$tag_sha" ]]; then
  echo "Beta tag ${beta_tag} resolves to ${tag_sha}, but its release targets ${target_commitish}" >&2
  exit 1
fi

# Every beta is built from a push to next, so its commit is on next's first-parent history.
# Being an ancestor is not enough: next takes merge commits, so a commit inside a merged branch
# is an ancestor too, though it never was next's tip. The prepare checkout carries the full
# commit history; a shallow clone would hide commits, so it is refused rather than trusted.
if [[ "$(git rev-parse --is-shallow-repository 2>/dev/null)" != "false" ]]; then
  echo "Cannot check ${beta_tag}: the checkout is shallow or not a git repository; check out next with fetch-depth: 0" >&2
  exit 1
fi
if ! git cat-file -e "${COMMIT_SHA}^{commit}" 2>/dev/null; then
  echo "Cannot check ${beta_tag}: next's commit ${COMMIT_SHA} is not in the checkout" >&2
  exit 1
fi
# Captured first, so grep -q exiting early cannot fail git rev-list under pipefail.
first_parent_history=$(git rev-list --first-parent "$COMMIT_SHA")
if ! grep -Fqx "$tag_sha" <<<"$first_parent_history"; then
  echo "${beta_tag} (${tag_sha}) is not on next's first-parent history from ${COMMIT_SHA}; promote a beta built from a push to next" >&2
  exit 1
fi

soak_hours=$DEFAULT_SOAK_HOURS
if [[ "${URGENT_INPUT:-false}" == "true" ]]; then
  soak_hours=0
fi

previous_stable_tag=$(latest_stable_tag)
echo "previous_stable_tag=$previous_stable_tag" >>"$GITHUB_OUTPUT"
emit_stable_target "$stable_tag" "$stable_version" "$tag_sha" "$soak_hours"

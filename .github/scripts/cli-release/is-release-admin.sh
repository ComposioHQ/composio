#!/usr/bin/env bash
# Only the person who dispatched the promotion can authorize it as an admin.
# GitHub retains the original actor's privileges when someone else reruns a job.
set -euo pipefail

[[ "$GITHUB_ACTOR" == "$GITHUB_TRIGGERING_ACTOR" ]] || exit 1
gh api "repos/$GITHUB_REPOSITORY/collaborators/$GITHUB_ACTOR/permission" |
  jq -e '.permission == "admin" and .user.type == "User" and
    (.user.id | tostring) == env.GITHUB_ACTOR_ID' >/dev/null

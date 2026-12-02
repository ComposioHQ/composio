#!/usr/bin/env bash
# Select only published Windows archives; explicit requirements must not silently skip.
# Inputs: VERSION_INPUT (tag, version, or latest), WINDOWS_X64 / WINDOWS_ARM64
# (true, false, or auto), GH_TOKEN, GITHUB_OUTPUT.
set -euo pipefail

x64="${WINDOWS_X64:-auto}"
arm64="${WINDOWS_ARM64:-auto}"
for requested in "$x64" "$arm64"; do
  case "$requested" in true|false|auto) ;; *) echo "Invalid Windows selection: $requested" >&2; exit 1 ;; esac
done

matrix='[]'
if [[ "$x64" == false && "$arm64" == false ]]; then
  echo "matrix=$matrix" >> "$GITHUB_OUTPUT"
  exit 0
fi

release_tag="${VERSION_INPUT:-latest}"
if [[ "$release_tag" == latest ]]; then
  release_tag=$(gh release list --limit 1000 --exclude-drafts --exclude-pre-releases --json tagName \
    --jq '[.[] | select(.tagName | startswith("@composio/cli@"))][0].tagName // empty')
  if [[ -z "$release_tag" ]]; then echo 'No published stable CLI release found.' >&2; exit 1; fi
elif [[ "$release_tag" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-beta\.[0-9]+)?$ ]]; then
  release_tag="@composio/cli@$release_tag"
fi
assets=$(gh release view "$release_tag" --json assets)

for arch in x64 arm64; do
  if [[ "$arch" == x64 ]]; then
    requested="$x64"
    archive=composio-windows-x64.zip
    runner=windows-2025
  else
    requested="$arm64"
    archive=composio-windows-aarch64.zip
    runner=windows-11-arm
  fi
  if [[ "$requested" == false ]]; then
    echo "Windows $arch installation: SKIPPED (not selected)." >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
    continue
  fi
  if ! jq -e --arg name "$archive" '.assets | any(.name == $name and .state == "uploaded")' <<< "$assets" >/dev/null; then
    if [[ "$requested" == true ]]; then
      echo "Release $release_tag has no uploaded $archive." >&2
      exit 1
    fi
    echo "Windows $arch installation: SKIPPED (release has no uploaded $archive)." >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
    continue
  fi
  matrix=$(jq -c --arg arch "$arch" --arg runner "$runner" '. + [{arch: $arch, runner: $runner}]' <<< "$matrix")
done
printf 'matrix=%s\nrelease_tag=%s\n' "$matrix" "$release_tag" >> "$GITHUB_OUTPUT"

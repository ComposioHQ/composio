#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
suite_tmp="$(mktemp -d)"
survivor_pid=

cleanup() {
  if [[ -n ${survivor_pid:-} ]]; then
    kill "$survivor_pid" 2>/dev/null || true
    wait "$survivor_pid" 2>/dev/null || true
  fi
  rm -rf "$suite_tmp"
}
trap cleanup EXIT

fail() {
  printf 'FAIL: %s\n' "$*" >&2
  exit 1
}

stat_inode() {
  if stat -f '%i' "$1" >/dev/null 2>&1; then
    stat -f '%i' "$1"
  else
    stat -c '%i' "$1"
  fi
}

assert_no_residue() {
  local install_dir=$1
  if [[ -n $(find "$install_dir" -maxdepth 1 \( -name '.composio-install.*' -o -name '.composio-aside.*' -o -name '.composio-update.lock*' \) -print -quit) ]]; then
    fail "installer residue remains in $install_dir"
  fi
}

platform=$(uname -ms)
case $platform in
'Darwin x86_64') target=darwin-x64 ;;
'Darwin arm64') target=darwin-aarch64 ;;
'Linux aarch64'|'Linux arm64') target=linux-aarch64 ;;
'Linux x86_64') target=linux-x64 ;;
*) fail "unsupported test platform: $platform" ;;
esac

if command -v sha256sum >/dev/null 2>&1; then
  archive_sha256=$(printf 'fixture archive\n' | sha256sum | awk '{ print $1 }')
else
  archive_sha256=$(printf 'fixture archive\n' | shasum -a 256 | awk '{ print $1 }')
fi

fake_bin="$suite_tmp/bin"
mkdir -p "$fake_bin"

cat >"$fake_bin/curl" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
output=
url=
while (($# > 0)); do
  case $1 in
  --output|-o)
    output=$2
    shift 2
    ;;
  --proto|--proto-redir|--write-out|--max-filesize)
    shift 2
    ;;
  --fail|--silent|--show-error|--location|--progress-bar)
    shift
    ;;
  --*) shift ;;
  *)
    url=$1
    shift
    ;;
  esac
done

case $url in
# No manifest: these releases predate signing.
*/cli-release-manifest.txt)
  printf 'Not Found\n' >"$output"
  printf 404
  ;;
*/checksums.txt) printf '%s  composio-%s.zip\n' "$TEST_ARCHIVE_SHA256" "$TEST_TARGET" >"$output" ;;
*) printf 'fixture archive\n' >"$output" ;;
esac
EOF
chmod +x "$fake_bin/curl"

cat >"$fake_bin/unzip" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
dest=
while (($# > 0)); do
  case $1 in
  -d)
    dest=$2
    shift 2
    ;;
  -*d)
    dest=$2
    shift 2
    ;;
  *) shift ;;
  esac
done

bundle="$dest/composio-$TEST_TARGET"
mkdir -p "$bundle/services" "$bundle/acp-adapters"
printf '%s\n' 'new-support' >"$bundle/run-bun.mjs"
printf '%s\n' 'new-service' >"$bundle/services/example.txt"
printf '%s\n' 'new-adapter' >"$bundle/acp-adapters/current.txt"

if [[ ${TEST_ARCHIVE_MODE:-complete} == with-sidecars ]]; then
  mkdir -p "$bundle/local-tools-binaries/peekaboo"
  printf '%s\n' bundled-sidecar >"$bundle/local-tools-binaries/peekaboo/peekaboo"
fi

if [[ ${TEST_ARCHIVE_MODE:-complete} == missing-binary ]]; then
  exit 0
fi

cat >"$bundle/composio" <<'BIN'
#!/bin/sh
# new-binary-marker
case ${1:-} in
--version|version) printf '%s\n' 'composio fixture 98.0.0' ;;
*) printf '%s\n' 'new-binary' ;;
esac
BIN
chmod +x "$bundle/composio"
EOF
chmod +x "$fake_bin/unzip"

# Inject competing writers immediately before or after a filesystem operation.
cat >"$fake_bin/intercept" <<'EOF'
#!/usr/bin/env bash
set -euo pipefail

lock_dir=$COMPOSIO_INSTALL_DIR/.composio-update.lock
race=${TEST_LOCK_RACE:-}
takeover=${TEST_LOCK_TAKE_OVER:-}

replace_owner() {
  /bin/rm -f "$lock_dir"/owner-*
  printf 'token %s\npid %s\nhost %s\n' "$1" "$2" "$3" >"$lock_dir/owner-$1"
}

case ${0##*/} in
mkdir)
  if [[ $race == claim && $1 == */.composio-update.lock ]]; then
    /bin/mkdir "$@"
    replace_owner racer 777 racer
  else
    exec /bin/mkdir "$@"
  fi
  ;;
rm)
  if [[ ${TEST_FAIL_ASIDE_CLEANUP:-} == 1 && $* == */.composio-aside.acp-adapters ]]; then
    exit 23
  fi
  if [[ $race == fresh && $* == */.composio-update.lock/owner-dead ]]; then
    replace_owner racer 777 racer
  fi
  if [[ $takeover == journals && $* == */.composio-upgrade-AAAAAA ]]; then
    replace_owner theirs 4242 elsewhere
  fi
  exec /bin/rm "$@"
  ;;
rmdir)
  if [[ ($race == third || $race == release) && $1 == */.composio-update.lock ]]; then
    replace_owner third 888 third
  fi
  if [[ $takeover == sidecars && $1 == */.composio-install.* ]]; then
    replace_owner theirs 4242 elsewhere
    mkdir -p "$COMPOSIO_INSTALL_DIR/local-tools-binaries"
    printf 'theirs\n' >"$COMPOSIO_INSTALL_DIR/local-tools-binaries/new.txt"
  fi
  exec /bin/rmdir "$@"
  ;;
mv)
  if [[ $2 == */.composio-update.lock/owner-* ]]; then
    [[ $race != fail-claim ]] || exit 23
    exec /bin/mv "$@"
  fi
  if [[ -n ${TEST_LOCK_OWNER_CAPTURE:-} && ! -e $TEST_LOCK_OWNER_CAPTURE ]]; then
    /bin/cp "$lock_dir"/owner-* "$TEST_LOCK_OWNER_CAPTURE"
    printf '%s\n' "$PPID" >"$TEST_LOCK_OWNER_CAPTURE.installer-pid"
  fi
  if [[ $takeover == 1 && $1 == */.composio-install.*/* ]]; then
    replace_owner theirs 4242 elsewhere
  fi
  if [[ $takeover == aside && $2 == */.composio-aside.* ]]; then
    /bin/mv "$@"
    replace_owner theirs 4242 elsewhere
    exit 0
  fi
  if [[ $takeover == recreate && -d $1 && ! -e $2 &&
    $1 == */.composio-install.*/* && $1 != */.composio-aside.* ]]; then
    replace_owner theirs 4242 elsewhere
    /bin/mkdir "$2"
    printf '%s\n' theirs >"$2/theirs.txt"
  fi
  if [[ $race == restore* && $2 == */acp-adapters ]]; then
    if [[ $1 == */.composio-install.*/acp-adapters ]]; then
      exit 23
    elif [[ $race == restore-race && $1 == */.composio-aside.acp-adapters ]]; then
      /bin/mkdir "$2"
      printf '%s\n' theirs >"$2/theirs.txt"
    fi
  fi
  exec /bin/mv "$@"
  ;;
esac
EOF
chmod +x "$fake_bin/intercept"
for command in mkdir rm rmdir mv; do
  ln -s intercept "$fake_bin/$command"
done

# The installer waits for another update's lock a second at a time; the test needn't.
cat >"$fake_bin/sleep" <<'EOF'
#!/usr/bin/env bash
printf '%s\n' "$*" >>"${0%/*}/sleeps.log"
EOF
chmod +x "$fake_bin/sleep"

interpreters=("$(command -v sh)")
if command -v dash >/dev/null 2>&1 && [[ $(command -v dash) != "${interpreters[0]}" ]]; then
  interpreters+=("$(command -v dash)")
fi

version='@composio/cli@98.0.0'
for interpreter in "${interpreters[@]}"; do
  interpreter_name=$(basename "$interpreter")
  case_root="$suite_tmp/$interpreter_name"
  install_dir="$case_root/install"
  home="$case_root/home"
  mkdir -p "$install_dir" "$home"

  run_installer() {
    local archive_mode=$1
    local fail_aside_cleanup=${2:-0}
    env \
      PATH="$fake_bin:$PATH" \
      HOME="$home" \
      COMPOSIO_INSTALL_DIR="$install_dir" \
      COMPOSIO_BIN_DIR="$install_dir" \
      COMPOSIO_INSTALL_PLUGINS=0 \
      COMPOSIO_INSTALL_HELP=0 \
      COMPOSIO_QUIET=1 \
      COMPOSIO_GITHUB_URL=https://github.example.test \
      COMPOSIO_GITHUB_OWNER=FakeOwner \
      COMPOSIO_GITHUB_REPO=fake-repo \
      TEST_TARGET="$target" \
      TEST_ARCHIVE_SHA256="$archive_sha256" \
      TEST_ARCHIVE_MODE="$archive_mode" \
      TEST_FAIL_ASIDE_CLEANUP="$fail_aside_cleanup" \
      "$interpreter" "$repo_root/install.sh" "$version"
  }

  first_output=$(run_installer complete 2>&1)
  [[ $first_output != *update-policy.txt* ]] || fail "$interpreter_name missing policy diagnostic: $first_output"
  [[ -x "$install_dir/composio" ]] || fail "$interpreter_name empty install executable"
  [[ -f "$install_dir/run-bun.mjs" ]] || fail "$interpreter_name empty install support file"
  [[ -f "$install_dir/services/example.txt" ]] || fail "$interpreter_name empty install service"
  [[ -f "$install_dir/acp-adapters/current.txt" ]] ||
    fail "$interpreter_name empty install adapter"
  [[ $(<"$install_dir/release-tag.txt") == "$version" ]] ||
    fail "$interpreter_name empty install metadata"
  assert_no_residue "$install_dir"

  run_installer with-sidecars >/dev/null 2>&1
  sidecar="$install_dir/local-tools-binaries/peekaboo/peekaboo"
  [[ -f "$sidecar" ]] || fail "$interpreter_name install removed bundled sidecar"
  [[ $(<"$sidecar") == bundled-sidecar ]] || fail "$interpreter_name installed sidecar contents"
  printf '%s\n' outdated >"$sidecar"
  printf '%s\n' stale >"$install_dir/local-tools-binaries/stale.txt"
  run_installer with-sidecars >/dev/null 2>&1
  [[ -f "$sidecar" ]] || fail "$interpreter_name reinstall removed bundled sidecar"
  [[ $(<"$sidecar") == bundled-sidecar ]] || fail "$interpreter_name reinstall sidecar contents"
  [[ ! -e "$install_dir/local-tools-binaries/stale.txt" ]] ||
    fail "$interpreter_name reinstall retained stale sidecar contents"
  assert_no_residue "$install_dir"

  marker="$case_root/old-process"
  cat >"$install_dir/composio" <<'EOF'
#!/bin/sh
marker=$1
: >"$marker.ready"
while [ ! -f "$marker.release" ]; do
  sleep 0.05
done
printf '%s\n' old-process >"$marker.result"
EOF
  chmod +x "$install_dir/composio"
  printf '%s\n' stale >"$install_dir/acp-adapters/stale.txt"
  mkdir -p "$install_dir/local-tools-binaries/peekaboo"
  printf '%s\n' legacy >"$install_dir/local-tools-binaries/peekaboo/peekaboo"
  old_inode=$(stat_inode "$install_dir/composio")
  "$install_dir/composio" "$marker" &
  survivor_pid=$!
  for _ in {1..100}; do
    [[ -f "$marker.ready" ]] && break
    sleep 0.05
  done
  [[ -f "$marker.ready" ]] || fail "$interpreter_name old process did not start"

  run_installer complete >/dev/null 2>&1
  new_inode=$(stat_inode "$install_dir/composio")
  [[ $new_inode != "$old_inode" ]] || fail "$interpreter_name reinstall kept the binary inode"
  grep -Fq 'new-binary-marker' "$install_dir/composio" ||
    fail "$interpreter_name reinstall binary contents"
  [[ ! -e "$install_dir/acp-adapters/stale.txt" ]] ||
    fail "$interpreter_name reinstall retained stale directory contents"
  [[ ! -e "$install_dir/local-tools-binaries" ]] ||
    fail "$interpreter_name reinstall retained obsolete local-tools-binaries"
  : >"$marker.release"
  wait "$survivor_pid"
  survivor_pid=
  [[ $(<"$marker.result") == old-process ]] || fail "$interpreter_name old process changed"
  assert_no_residue "$install_dir"

  binary_before=$(<"$install_dir/composio")
  support_before=$(<"$install_dir/run-bun.mjs")
  tag_before=$(<"$install_dir/release-tag.txt")
  if missing_output=$(run_installer missing-binary 2>&1); then
    fail "$interpreter_name missing binary archive succeeded"
  fi
  grep -Fq 'Binary not found in extracted archive' <<<"$missing_output" ||
    fail "$interpreter_name missing binary error"
  [[ $(<"$install_dir/composio") == "$binary_before" ]] ||
    fail "$interpreter_name missing binary changed executable"
  [[ $(<"$install_dir/run-bun.mjs") == "$support_before" ]] ||
    fail "$interpreter_name missing binary changed support file"
  [[ $(<"$install_dir/release-tag.txt") == "$tag_before" ]] ||
    fail "$interpreter_name missing binary changed metadata"
  assert_no_residue "$install_dir"

  printf '%s\n' old-aside >"$install_dir/acp-adapters/recoverable.txt"
  if ! aside_cleanup_output=$(run_installer complete 1 2>&1); then
    fail "$interpreter_name aside cleanup failure aborted published install"
  fi
  grep -Fq 'Published install entry; previous contents retained at' <<<"$aside_cleanup_output" ||
    fail "$interpreter_name aside cleanup warning"
  grep -Fq 'Published CLI; retained recovery staging directory at' <<<"$aside_cleanup_output" ||
    fail "$interpreter_name retained staging warning"
  grep -Fq 'new-binary-marker' "$install_dir/composio" ||
    fail "$interpreter_name aside cleanup did not publish executable"
  retained_stage=$(find "$install_dir" -maxdepth 1 -type d -name '.composio-install.*' -print -quit)
  [[ -n $retained_stage ]] || fail "$interpreter_name missing retained recovery staging directory"
  [[ $(<"$retained_stage/.composio-aside.acp-adapters/recoverable.txt") == old-aside ]] ||
    fail "$interpreter_name retained aside is not recoverable"

  rm -rf "$retained_stage"
  lock_dir="$install_dir/.composio-update.lock"
  mkdir "$lock_dir"
  printf 'token theirs\npid 4242\nhost elsewhere\n' >"$lock_dir/owner-theirs"
  binary_before=$(<"$install_dir/composio")
  rm -f "$fake_bin/sleeps.log"
  if locked_output=$(run_installer complete 2>&1); then
    fail "$interpreter_name install over a live lock succeeded"
  fi
  [[ $(wc -l <"$fake_bin/sleeps.log") -eq 120 ]] ||
    fail "$interpreter_name install did not wait 2 minutes for a live lock"
  grep -Fq 'Another Composio CLI update (process 4242 on elsewhere) is changing' <<<"$locked_output" ||
    fail "$interpreter_name live lock error"
  [[ $(<"$install_dir/composio") == "$binary_before" ]] ||
    fail "$interpreter_name install over a live lock changed the executable"
  [[ $(sed -n 's/^token //p' "$lock_dir/owner-theirs") == theirs ]] ||
    fail "$interpreter_name install over a live lock removed it"

  touch -t 200001010000 "$lock_dir/owner-theirs" "$lock_dir"
  if run_installer complete >/dev/null 2>&1 || [[ ! -f $lock_dir/owner-theirs ]]; then
    fail "$interpreter_name install broke an old remote lock"
  fi
  host=$(uname -n)
  printf 'token theirs\npid %s\nhost %s\n' "$$" "$host" >"$lock_dir/owner-theirs"
  touch -t 200001010000 "$lock_dir/owner-theirs" "$lock_dir"
  if run_installer complete >/dev/null 2>&1 || [[ ! -f $lock_dir/owner-theirs ]]; then
    fail "$interpreter_name install broke an old live local lock"
  fi
  rm "$lock_dir/owner-theirs"

  dead_owner() {
    printf 'token dead\npid 999999999\nhost %s\n' "$host" >"$lock_dir/owner-dead"
    touch -t 200001010000 "$lock_dir/owner-dead" "$lock_dir"
  }
  dead_owner
  run_installer complete >/dev/null 2>&1 || fail "$interpreter_name install over a stale lock failed"

  # A reinstall clears the records of CLI updates that stopped partway, so the CLI can update again.
  # It keeps a download another update staged before taking the lock.
  mkdir "$install_dir/.composio-upgrade-AbC123" "$install_dir/.composio-upgrade-notes" \
    "$install_dir/.composio-upgrade-XyZ789"
  printf 'not a journal' >"$install_dir/.composio-upgrade-AbC123/.composio-swap-journal.json"
  printf 'downloaded' >"$install_dir/.composio-upgrade-XyZ789/composio"
  run_installer complete >/dev/null 2>&1 || fail "$interpreter_name install over a leftover swap failed"
  [[ ! -e "$install_dir/.composio-upgrade-AbC123" ]] ||
    fail "$interpreter_name reinstall kept a leftover swap record"
  [[ -d "$install_dir/.composio-upgrade-notes" ]] ||
    fail "$interpreter_name reinstall removed a folder composio did not create"
  [[ $(<"$install_dir/.composio-upgrade-XyZ789/composio") == downloaded ]] ||
    fail "$interpreter_name reinstall removed another update's download"
  rmdir "$install_dir/.composio-upgrade-notes"
  rm -r "$install_dir/.composio-upgrade-XyZ789"
  assert_no_residue "$install_dir"

  # The owner file names the installer's process, and its token is that process's alone.
  owner_capture="$case_root/lock-owner"
  TEST_LOCK_OWNER_CAPTURE="$owner_capture" run_installer complete >/dev/null 2>&1 ||
    fail "$interpreter_name install capturing the lock owner failed"
  installer_pid=$(<"$owner_capture.installer-pid")
  [[ $(sed -n 's/^pid //p' "$owner_capture") =~ ^[0-9]+$ ]] ||
    fail "$interpreter_name lock owner pid is not a number: $(<"$owner_capture")"
  [[ $(sed -n 's/^pid //p' "$owner_capture") == "$installer_pid" ]] ||
    fail "$interpreter_name lock owner pid is not the installer's ($installer_pid): $(<"$owner_capture")"
  [[ $(sed -n 's/^token //p' "$owner_capture") == install-sh-"$installer_pid"-* ]] ||
    fail "$interpreter_name lock owner token does not name the installer: $(<"$owner_capture")"
  assert_no_residue "$install_dir"

  # Another writer takes the lock over mid-install: the installer stops before the executable.
  printf '%s\n' 'installed before the take-over' >"$install_dir/composio"
  printf '%s\n' previous-adapter >"$install_dir/acp-adapters/current.txt"
  if take_over_output=$(TEST_LOCK_TAKE_OVER=1 run_installer complete 2>&1); then
    fail "$interpreter_name install after a lock take-over succeeded"
  fi
  grep -Fq 'took over' <<<"$take_over_output" ||
    fail "$interpreter_name lock take-over error: $take_over_output"
  [[ $(<"$install_dir/composio") == 'installed before the take-over' ]] ||
    fail "$interpreter_name install after a lock take-over changed the executable"
  [[ $(sed -n 's/^token //p' "$lock_dir/owner-theirs") == theirs ]] ||
    fail "$interpreter_name install after a lock take-over removed the other writer's lock"
  retained_stage=$(find "$install_dir" -maxdepth 1 -type d -name '.composio-install.*' -print -quit)
  [[ -n $retained_stage && $(<"$retained_stage/.composio-aside.acp-adapters/current.txt") == previous-adapter ]] ||
    fail "$interpreter_name install removed the backup after losing the lock"
  rm -rf "$lock_dir" "$retained_stage"
  assert_no_residue "$install_dir"

  # Another writer takes the lock over right after the installer sets a directory aside: the
  # installer leaves the target to that writer instead of publishing or restoring it, and keeps the
  # previous contents in its staging directory.
  if take_over_output=$(TEST_LOCK_TAKE_OVER=aside run_installer complete 2>&1); then
    fail "$interpreter_name install after a take-over following the aside move succeeded"
  fi
  grep -Fq 'took over' <<<"$take_over_output" ||
    fail "$interpreter_name take-over after the aside move error: $take_over_output"
  [[ ! -e "$install_dir/acp-adapters" ]] ||
    fail "$interpreter_name install wrote the directory it set aside after losing the lock"
  retained_stage=$(find "$install_dir" -maxdepth 1 -type d -name '.composio-install.*' -print -quit)
  [[ -n $retained_stage && $(<"$retained_stage/.composio-aside.acp-adapters/current.txt") == new-adapter ]] ||
    fail "$interpreter_name take-over after the aside move did not keep the previous contents"
  grep -Fq "/${retained_stage##*/}/.composio-aside.acp-adapters" <<<"$take_over_output" ||
    fail "$interpreter_name take-over after the aside move did not name the kept contents: $take_over_output"
  [[ $(<"$install_dir/composio") == 'installed before the take-over' ]] ||
    fail "$interpreter_name take-over after the aside move changed the executable"
  [[ $(sed -n 's/^token //p' "$lock_dir/owner-theirs") == theirs ]] ||
    fail "$interpreter_name take-over after the aside move removed the other writer's lock"
  rm -rf "$lock_dir" "$retained_stage"
  assert_no_residue "$install_dir"

  # Another writer takes the lock over and makes a directory again between the installer's lock
  # check and its rename, so the staged directory lands inside the new one: the installer removes
  # that nested copy, keeps the previous contents it set aside, and stops.
  mkdir -p "$install_dir/acp-adapters"
  printf '%s\n' previous-adapter >"$install_dir/acp-adapters/current.txt"
  if take_over_output=$(TEST_LOCK_TAKE_OVER=recreate run_installer complete 2>&1); then
    fail "$interpreter_name install that published into a recreated directory succeeded"
  fi
  grep -Fq 'took over' <<<"$take_over_output" ||
    fail "$interpreter_name recreated directory error: $take_over_output"
  [[ ! -e "$install_dir/acp-adapters/acp-adapters" ]] ||
    fail "$interpreter_name install left its directory nested inside the other writer's"
  [[ $(<"$install_dir/acp-adapters/theirs.txt") == theirs ]] ||
    fail "$interpreter_name install changed the other writer's directory"
  [[ $(<"$install_dir/composio") == 'installed before the take-over' ]] ||
    fail "$interpreter_name install into a recreated directory changed the executable"
  [[ $(sed -n 's/^token //p' "$lock_dir/owner-theirs") == theirs ]] ||
    fail "$interpreter_name install into a recreated directory removed the other writer's lock"
  retained_stage=$(find "$install_dir" -maxdepth 1 -type d -name '.composio-install.*' -print -quit)
  [[ -n $retained_stage && $(<"$retained_stage/.composio-aside.acp-adapters/current.txt") == previous-adapter ]] ||
    fail "$interpreter_name install into a recreated directory did not keep the previous contents"
  grep -Fq "/${retained_stage##*/}/.composio-aside.acp-adapters" <<<"$take_over_output" ||
    fail "$interpreter_name install into a recreated directory did not name the kept contents: $take_over_output"
  rm -rf "$lock_dir" "$retained_stage"
  assert_no_residue "$install_dir"

  printf '%s\n' previous-adapter >"$install_dir/acp-adapters/current.txt"
  if TEST_LOCK_RACE=restore run_installer complete >/dev/null 2>&1; then
    fail "$interpreter_name failed publication succeeded"
  fi
  [[ $(<"$install_dir/acp-adapters/current.txt") == previous-adapter ]] ||
    fail "$interpreter_name failed publication did not restore the previous directory"
  assert_no_residue "$install_dir"

  if restore_output=$(TEST_LOCK_RACE=restore-race run_installer complete 2>&1); then
    fail "$interpreter_name failed publication with a recreated restore target succeeded"
  fi
  [[ $(<"$install_dir/acp-adapters/theirs.txt") == theirs ]] ||
    fail "$interpreter_name restore changed the recreated directory"
  [[ ! -e $install_dir/acp-adapters/.composio-aside.acp-adapters ]] ||
    fail "$interpreter_name restore nested a backup in the recreated directory"
  retained_stage=$(find "$install_dir" -maxdepth 1 -type d -name '.composio-install.*' -print -quit)
  backup="$retained_stage/.composio-aside.acp-adapters"
  [[ -n $retained_stage && $(<"$backup/current.txt") == previous-adapter && $restore_output == *"$backup"* ]] ||
    fail "$interpreter_name restore lost the previous contents or their path: $restore_output"
  rm -rf "$retained_stage"

  if TEST_LOCK_RACE=fail-claim run_installer complete >/dev/null 2>&1; then
    fail "$interpreter_name install continued after failing to write the lock owner"
  fi
  assert_no_residue "$install_dir"

  # Compete before the stale owner is unlinked, before rmdir, or after a successful mkdir.
  for race in fresh third claim; do
    if [[ $race != claim ]]; then
      mkdir "$lock_dir"
      dead_owner
    fi
    if [[ $race == third ]]; then holder='process 888 on third' token=third; else holder='process 777 on racer' token=racer; fi
    if race_output=$(TEST_LOCK_RACE=$race run_installer complete 2>&1); then
      fail "$interpreter_name install that lost a stale-lock race ($race) succeeded"
    fi
    if [[ $race != claim ]]; then
      grep -Fq "Another Composio CLI update ($holder) is changing" <<<"$race_output" ||
        fail "$interpreter_name stale-lock race ($race) error: $race_output"
    fi
    [[ $(<"$install_dir/composio") == 'installed before the take-over' ]] ||
      fail "$interpreter_name install that lost a stale-lock race ($race) changed the executable"
    [[ $(sed -n 's/^token //p' "$lock_dir/owner-$token") == "$token" ]] ||
      fail "$interpreter_name install that lost a stale-lock race ($race) did not keep the holder's lock"
    [[ -z $(find "$lock_dir" -mindepth 1 ! -name "owner-$token" -print -quit) ]] ||
      fail "$interpreter_name stale-lock race ($race) left debris inside the holder's lock"
    rm -rf "$lock_dir"
    assert_no_residue "$install_dir"
  done

  TEST_LOCK_RACE=release run_installer complete >/dev/null 2>&1 ||
    fail "$interpreter_name install failed when another writer claimed the lock at release"
  [[ -f $lock_dir/owner-third ]] || fail "$interpreter_name release removed the next writer's lock"
  rm -rf "$lock_dir"

  mkdir "$install_dir/.composio-upgrade-AAAAAA" "$install_dir/.composio-upgrade-BBBBBB"
  journal=.composio-swap-journal.json
  touch "$install_dir/.composio-upgrade-AAAAAA/$journal" "$install_dir/.composio-upgrade-BBBBBB/$journal"
  if TEST_LOCK_TAKE_OVER=journals run_installer complete >/dev/null 2>&1; then
    fail "$interpreter_name install continued after losing the lock during journal cleanup"
  fi
  [[ -f $lock_dir/owner-theirs && -f $install_dir/.composio-upgrade-BBBBBB/$journal ]] ||
    fail "$interpreter_name install removed the next writer's journal or lock"
  rm -rf "$lock_dir" "$install_dir/.composio-upgrade-BBBBBB"

  if TEST_LOCK_TAKE_OVER=sidecars run_installer complete >/dev/null 2>&1; then
    fail "$interpreter_name install continued after losing the lock before sidecar cleanup"
  fi
  [[ -f $lock_dir/owner-theirs && $(<"$install_dir/local-tools-binaries/new.txt") == theirs ]] ||
    fail "$interpreter_name install removed the next writer's sidecars or lock"
  rm -rf "$lock_dir"

  # A writer that died before writing its owner file leaves only the directory, stale by its own age.
  mkdir "$lock_dir"
  touch -t 200001010000 "$lock_dir"
  run_installer complete >/dev/null 2>&1 || fail "$interpreter_name install over an owner-less stale lock failed"
  grep -Fq 'new-binary-marker' "$install_dir/composio" ||
    fail "$interpreter_name install over an owner-less stale lock did not install"
  assert_no_residue "$install_dir"

  printf 'install.sh atomic replacement passed under %s\n' "$interpreter_name"
done

printf 'install.sh atomic replacement tests passed\n'

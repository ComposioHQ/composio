#!/usr/bin/env bash
#
# Shared signing helpers for the CLI release scripts. Source this file; it defines functions only.
#
# Signatures are raw RSA PKCS#1 v1.5 over SHA-256, as `openssl dgst -sha256 -sign` writes them,
# and are checked against the public keys pinned in ts/packages/cli/release-keys.pem. Each key
# there follows a "# role beta|stable|recovery" line.
#
# Inputs (env):
#   PINNED_KEYS   Optional path to the pinned key file (default: the repository's copy)
#   SIGNING_KEY   PEM private key, read only by sign_file

release_keys_file() {
  if [[ -n "${PINNED_KEYS:-}" ]]; then
    printf '%s\n' "$PINNED_KEYS"
  else
    printf '%s\n' "$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)/ts/packages/cli/release-keys.pem"
  fi
}

# Writes the pinned public key for <role> to <out>; fails when the role has no key.
pinned_key() {
  local role=$1 out=$2 keys
  keys=$(release_keys_file)
  awk -v role="$role" '
    $0 == "# role " role { grab = 1; next }
    grab { print }
    grab && $0 == "-----END PUBLIC KEY-----" { exit }
  ' "$keys" >"$out"
  if ! grep -q 'BEGIN PUBLIC KEY' "$out"; then
    echo "::error::$keys pins no key for role $role" >&2
    return 1
  fi
}

# The roles whose keys may sign a document for <channel>: beta, stable or index.
roles_for() {
  case "$1" in
    beta) echo 'beta recovery' ;;
    stable | index) echo 'stable recovery' ;;
    *)
      echo "Unknown signed document kind: $1" >&2
      return 1
      ;;
  esac
}

# Succeeds when <sig> is a signature over <file> by the pinned key of any of <roles...>.
verify_signature() {
  local file=$1 sig=$2 role pub
  shift 2
  pub=$(mktemp)
  for role in "$@"; do
    pinned_key "$role" "$pub" || continue
    if openssl dgst -sha256 -verify "$pub" -signature "$sig" "$file" >/dev/null 2>&1; then
      rm -f "$pub"
      return 0
    fi
  done
  rm -f "$pub"
  return 1
}

# Signs <file> into <file>.sig with SIGNING_KEY, then checks the result against the key pinned
# for <role>, so a secret holding the wrong key fails here instead of on every client.
sign_file() {
  local file=$1 role=$2 key_dir status=0
  if [[ -z "${SIGNING_KEY:-}" ]]; then
    echo "::error::SIGNING_KEY is required to sign $file" >&2
    return 1
  fi

  key_dir=$(mktemp -d)
  chmod 700 "$key_dir"
  (umask 077 && printf '%s\n' "$SIGNING_KEY" >"$key_dir/key.pem")
  openssl dgst -sha256 -sign "$key_dir/key.pem" -out "$file.sig" "$file" || status=$?
  rm -rf "$key_dir"
  if [[ "$status" -ne 0 ]]; then
    echo "::error::openssl could not sign $file" >&2
    rm -f "$file.sig"
    return 1
  fi

  if ! verify_signature "$file" "$file.sig" "$role"; then
    echo "::error::The signing key does not match the $role key pinned in $(release_keys_file)" >&2
    rm -f "$file.sig"
    return 1
  fi
}

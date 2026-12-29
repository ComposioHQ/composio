#!/bin/sh
set -eu

error() {
    printf 'error: %s\n' "$*" >&2
    exit 1
}

warn() {
    printf 'warning: %s\n' "$*" >&2
}

is_true() {
    case ${1:-} in
        1 | true) return 0 ;;
        *) return 1 ;;
    esac
}

info() {
    if ! is_true "${COMPOSIO_QUIET:-}"; then
        printf '%s\n' "$*"
    fi
}

debug() {
    if is_true "${COMPOSIO_DEBUG:-}"; then
        printf '+ %s\n' "$*" >&2
    fi
}

# Replays a captured subprocess log on the debug channel. The installer owns
# its own presentation, so delegated output is suppressed by default and stays
# available for troubleshooting through COMPOSIO_DEBUG.
debug_captured_output() {
    debug_captured_label=$1
    debug_captured_file=$2
    if ! is_true "${COMPOSIO_DEBUG:-}" || [ ! -s "$debug_captured_file" ]; then
        return 0
    fi
    debug "$debug_captured_label"
    sed 's/^/+   /' "$debug_captured_file" >&2 || :
}

tildify() {
    case $1 in
        "$HOME"/*) printf '%s/%s\n' '~' "${1#"$HOME"/}" ;;
        *) printf '%s\n' "$1" ;;
    esac
}

print_usage() {
    printf '%s\n' \
        'Usage: install.sh [--agent] [--no-plugins] [version-tag]' \
        '' \
        'Options:' \
        '  --agent       Agent signup is currently unavailable. Install without this flag.' \
        '  --no-plugins  Skip agent plugin installation.' \
        '  -h, --help    Show this help.' \
        '' \
        'Set COMPOSIO_INSTALL_SHELL=auto|zsh|bash|fish|none to control automatic shell setup' \
        "(default auto: detect the login shell from \$SHELL; none: install only)." \
        'Version tags may be stable or beta, for example 0.3.1 or @composio/cli@0.3.1-beta.329.'
}

validate_identifier() {
    printf '%s\n' "$2" | grep -Eq '^[A-Za-z0-9._-]+$' ||
        error "$1 contains invalid characters (got \"$2\")"
}

url_authority() {
    printf '%s\n' "$1" | sed -e 's#^[a-zA-Z][a-zA-Z0-9+.-]*://##' -e 's#[/?#].*$##'
}

is_allowed_http_authority() {
    case $1 in
        localhost | localhost:* | 127.0.0.1 | 127.0.0.1:* | '[::1]' | '[::1]':*) return 0 ;;
    esac

    if [ -n "${COMPOSIO_INSTALL_ALLOW_HTTP_HOST:-}" ]; then
        case $1 in
            "$COMPOSIO_INSTALL_ALLOW_HTTP_HOST" | "$COMPOSIO_INSTALL_ALLOW_HTTP_HOST":*) return 0 ;;
        esac
    fi

    return 1
}

validate_url() {
    validate_url_value=$1
    case $validate_url_value in
        *[![:print:]]* | *[[:space:]]*) return 1 ;;
    esac

    validate_url_authority=$(url_authority "$validate_url_value")
    [ -n "$validate_url_authority" ] || return 1
    case $validate_url_authority in
        *@*) return 1 ;;
    esac

    case $validate_url_value in
        https://*) return 0 ;;
        http://*) is_allowed_http_authority "$validate_url_authority" ;;
        *) return 1 ;;
    esac
}

# Callers must validate_url first, so the scheme is https, or http on an allowed host.
curl_proto_flags() {
    case $1 in
        https://*) printf '%s\n' '=https' ;;
        *) printf '%s\n' '=http,https' ;;
    esac
}

curl_fetch() {
    curl_fetch_url=$1
    validate_url "$curl_fetch_url" || error "Refusing unsafe URL \"$curl_fetch_url\""
    debug "curl GET $curl_fetch_url"
    curl --fail --silent --location --proto "$(curl_proto_flags "$curl_fetch_url")" \
        --proto-redir '=https' "$curl_fetch_url"
}

curl_download() {
    curl_download_url=$1
    curl_download_output=$2
    curl_download_quiet=${3:-0}
    curl_download_max_bytes=${4:-}
    validate_url "$curl_download_url" || error "Refusing unsafe URL \"$curl_download_url\""
    debug "curl GET $curl_download_url -> $curl_download_output"

    if [ "$curl_download_quiet" = 1 ] || is_true "${COMPOSIO_QUIET:-}"; then
        curl_download_ui=--silent
    else
        curl_download_ui=--progress-bar
    fi

    # A signed size stops an oversized download early; the size is checked again after it.
    if [ -n "$curl_download_max_bytes" ]; then
        curl --fail --location "$curl_download_ui" --proto "$(curl_proto_flags "$curl_download_url")" \
            --proto-redir '=https' --max-filesize "$curl_download_max_bytes" \
            --output "$curl_download_output" "$curl_download_url"
    else
        curl --fail --location "$curl_download_ui" --proto "$(curl_proto_flags "$curl_download_url")" \
            --proto-redir '=https' --output "$curl_download_output" "$curl_download_url"
    fi
}

normalize_version() {
    normalize_version_value=$1
    case $normalize_version_value in
        @composio/cli@*) normalize_version_bare=${normalize_version_value#@composio/cli@} ;;
        *) normalize_version_bare=$normalize_version_value ;;
    esac

    printf '%s\n' "$normalize_version_bare" |
        grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+(-beta\.[0-9]+)?$' ||
        error "Invalid Composio CLI version \"$normalize_version_value\". Expected X.Y.Z or X.Y.Z-beta.N."

    printf '@composio/cli@%s\n' "$normalize_version_bare"
}

CLI_RELEASE_METADATA_URL='https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata/latest.txt'

# Public keys that sign releases, copied from ts/packages/cli/release-keys.pem.
COMPOSIO_RELEASE_KEY_BETA='-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAk5McoSQaQDBaW6n+LeYk
7WfLsW6/kZODyNZvHC0z/bkrGW9utJhzCxCsgeZc8lxiK1TEaGxHuUyWWvt6Hu1E
RzzTvfbsldqRlu6QfkmDDEngFUkmGIwfzFeF/BQJKdLEtAD50ohpp5aggbEFpN6N
57yIr9XkreoDOqbowWe7hCTsoSuESyvm9seFsfHS0qbYYJzNE2VoLhwuRAIzjAG5
Xv+zjAyjBwqp13rmAr36ZwUcwUX4lPOL55J8WJLzP92Q7Q+amyEL2B716qMVe3Qw
0juYYX7vxpb7kn80Vvb2UIznqa3ZPthoYdYFyEP9j3iGPH3N+NSiw2/+ybwLNcrn
1C+1kUnmB278dzfAHam/Pl21uDOVbNaTTf7RHLLg6pvrllNkU1JFlUSktlOgr+lI
4dbOaHcYHrWt+5NcI2K2vQ69hsjG2E4oyQrhe2iP1eK4nGrfcZFrEdotA+3R4IOB
L3qQ/WW9xt+PY9wsYsE4rgIfZUhOjTNu0MDl+j/UxR7XAgMBAAE=
-----END PUBLIC KEY-----'
COMPOSIO_RELEASE_KEY_STABLE='-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAt2XVPnU/tbp0B+DjkE0e
ZkLp8lkjDw567vAEdkALqtKNJ7bdFpSqBGfmzTcVkY3oTP29tENo8s7m5CD4tJJK
tPPMt7rbK3OW5k3jwDqUtLaNYYdaTf+J2ZIMX9+VtMvkqbbayl/D6rkZRuS/CIzk
Z3EFwYpXc7y08ctq+9rfD362S9yVARLQbqf80R1Sf7hPHpmdN8JxSDWi6Hx2skz7
WhFFHuZ7wrEQQR6+EfspD2n24IX662l3EyN0B4mnjwdH5VlgwY5VXHKbMb4ieakj
hpIyEbVRja2FjDTeNyCd9a4NB/uUn6W3G9W6ee5i3LrCIGvT7MxHfHle4nkLiIa3
mnY9p3AeeY6wdD6VkB01CWljOvOruTzMhXSTyJ9rXBasEv1W6UVgf5RDT9ZFE0fk
DaWr9/H3Na8mRRdv4jzx0cPTUyyvJ1RcGLrDd+Wle1nY8lVHQsofcyK1ey5Oqag/
IYkEgIRiwpUILGOtwTdetYlmm9avjZTdfeFbkJVUvEXZAgMBAAE=
-----END PUBLIC KEY-----'
COMPOSIO_RELEASE_KEY_RECOVERY='-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAtbgjy2qGk5ELN7uLW6Yi
buihjaOhk+9UkCmI0rj4pfzq7TBw6jMfNZ53fcPM8sypCi1CrD3b+tguvYgCmdvN
RPzupuSdARkcfgDP3y30YiLGIRj1O6pt33Utj7LB6y/6iasFP9tnDdp+hvZRdjsw
qrlyeSbXPAuIa5t8pNRmu+OXrx/iBxJnzZbQqf7iwcTtvs7OiP6c+OLOCkg89sJ3
jyNxaEjcV8MjSciOXn2jzd+UrsrMs02w94G6s7cdZhJpCeRo28h/KbWFsqNABw13
euMJdSc8JXhPOPagebvbKQ6qqPYqHDJlCJ5+4luM3/iypokY+MC33JPS86hd9lsj
MtdDjG+gdJGiMgmejIn3pvx2qbwpFHB2LEn6u8evYdb2dd1qul4FX6PXRucrErkC
oD5N8a+D9HxhFmAXdLBjpZopor/9nYFdHbsWytpyo8EAKfBy74YOSyIbAs37fAfp
qO+cKFrr0UaGLxhkCqXc0KxtbTxvve28k0ChA+i4fyP3AgMBAAE=
-----END PUBLIC KEY-----'
CLI_STABLE_INDEX_URL='https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata/stable-index.txt'
CLI_RELEASE_MANIFEST_ASSET=cli-release-manifest.txt
SIGNED_TEXT_MAX_BYTES=65536
SIGNATURE_MAX_BYTES=1024

# Returns 0 when the archive exists and 1 when the server answers 404, so it was never
# published. Any other answer, a timeout or a failed connection returns 2, and leaves the
# HTTP status (000 when none came back) in release_archive_status.
release_archive_exists() {
    release_archive_url=$1
    debug "curl HEAD $release_archive_url"
    release_archive_exit=0
    release_archive_status=$(curl --fail --silent --location --head --proto '=https' \
        --proto-redir '=https' --output /dev/null --write-out '%{http_code}' "$release_archive_url") ||
        release_archive_exit=$?
    case $release_archive_exit:$release_archive_status in
        0:2[0-9][0-9]) return 0 ;;
        *:404) return 1 ;;
        *) return 2 ;;
    esac
}

resolve_latest_cli_release_from_metadata() {
    metadata_body=$(curl_fetch "$CLI_RELEASE_METADATA_URL") || return 1
    metadata_version=$(printf '%s' "$metadata_body" | tr -d '\r')
    case $metadata_version in
        *'
'*) return 1 ;;
    esac
    printf '%s\n' "$metadata_version" | grep -Eq '^@composio/cli@[0-9]+\.[0-9]+\.[0-9]+$' || return 1

    metadata_archive_url=$github_repo/releases/download/$metadata_version/$archive_name
    release_archive_exists "$metadata_archive_url" || return 1
    printf '%s\n' "$metadata_version" "$metadata_archive_url"
}

# Downloads a signed text or its signature, refusing anything over the size cap.
# Sets signed_file_found to 1 on HTTP 200 and 0 on 404. Any other answer is an
# error, so a failed fetch never passes for a release that publishes no signature.
fetch_signed_file() {
    signed_file_url=$1
    signed_file_output=$2
    signed_file_max_bytes=$3
    validate_url "$signed_file_url" || error "Refusing unsafe URL \"$signed_file_url\""
    debug "curl GET $signed_file_url -> $signed_file_output"
    signed_file_status=$(curl --silent --location --proto "$(curl_proto_flags "$signed_file_url")" \
        --proto-redir '=https' --max-filesize "$signed_file_max_bytes" --output "$signed_file_output" \
        --write-out '%{http_code}' "$signed_file_url") ||
        error "Failed to download \"$signed_file_url\". Refusing to install."
    case $signed_file_status in
        200) ;;
        404)
            signed_file_found=0
            return 0
            ;;
        *) error "Failed to download \"$signed_file_url\" (HTTP $signed_file_status). Refusing to install." ;;
    esac

    signed_file_size=$(wc -c <"$signed_file_output" | tr -d '[:space:]')
    [ "$signed_file_size" -le "$signed_file_max_bytes" ] ||
        error "\"$signed_file_url\" is larger than $signed_file_max_bytes bytes. Refusing to install."
    signed_file_found=1
}

release_key_pem() {
    case $1 in
        beta) printf '%s\n' "$COMPOSIO_RELEASE_KEY_BETA" ;;
        stable) printf '%s\n' "$COMPOSIO_RELEASE_KEY_STABLE" ;;
        recovery) printf '%s\n' "$COMPOSIO_RELEASE_KEY_RECOVERY" ;;
        *) return 1 ;;
    esac
}

# Succeeds when a pinned key of one of the given roles signed the file.
verify_release_signature() {
    signature_data=$1
    signature_file=$2
    shift 2
    for signature_role in "$@"; do
        signature_key=$tmpdir/release-key-$signature_role.pem
        release_key_pem "$signature_role" >"$signature_key" || return 1
        if openssl dgst -sha256 -verify "$signature_key" -signature "$signature_file" "$signature_data" >/dev/null 2>&1; then
            debug "$signature_data verified with the $signature_role key"
            return 0
        fi
    done
    return 1
}

require_openssl() {
    command -v openssl >/dev/null 2>&1 && return 0
    error "$1 is signed, and checking its signature needs openssl, which is not installed.
Install openssl with your package manager (for example \`apt-get install openssl\`, \`dnf install openssl\`, \`apk add openssl\` or \`brew install openssl\`), then retry:

  $2"
}

# Signed texts are LF-only and end with a newline, so the signed bytes have one reading.
is_signed_text_layout() {
    [ -s "$1" ] || return 1
    if LC_ALL=C grep -q "$(printf '\r')" "$1"; then
        return 1
    fi
    [ -z "$(tail -c 1 "$1")" ]
}

# Reads a manifest whose signature verified. Prints "ok <sha256> <size>" for the
# archive, or "error <reason>". Keys other than file may appear once; unknown keys are skipped.
read_release_manifest() {
    LC_ALL=C awk -v version="$1" -v channel="$2" -v asset="$3" '
        function fail(reason) {
            if (!failed) print "error " reason
            failed = 1
            exit
        }
        NR == 1 {
            if ($0 != "composio-cli release manifest v1") fail("The signed manifest does not start with its header.")
            next
        }
        {
            split_at = index($0, " ")
            if (split_at <= 1) fail("The signed manifest has a malformed line.")
            key = substr($0, 1, split_at - 1)
            value = substr($0, split_at + 1)
            if (key == "file") {
                name = value
                sub(/ .*$/, "", name)
                rest = substr(value, length(name) + 2)
                sha = rest
                sub(/ .*$/, "", sha)
                size = substr(rest, length(sha) + 2)
                if (name == "" || length(sha) != 64 || sha !~ /^[0-9a-f]+$/ ||
                    size !~ /^(0|[1-9][0-9]*)$/ || length(size) > 16)
                    fail("The signed manifest has a malformed file line.")
                if (name in files) fail("The signed manifest lists " name " twice.")
                files[name] = sha " " size
                next
            }
            if (key in fields) fail("The signed manifest has two \"" key "\" lines.")
            fields[key] = value
        }
        END {
            if (failed) exit
            if (NR == 0) fail("The signed manifest is empty.")
            split("product version channel released_at soak_hours", required, " ")
            for (i = 1; i <= 5; i++)
                if (!(required[i] in fields)) fail("The signed manifest has no \"" required[i] "\" line.")
            if (fields["soak_hours"] !~ /^(0|[1-9][0-9]*)$/) fail("The signed manifest has a malformed soak_hours line.")
            if (fields["product"] != "composio-cli")
                fail("The signed manifest is for \"" fields["product"] "\", not composio-cli.")
            if (fields["version"] != version)
                fail("The signed manifest is for version " fields["version"] ", not " version ".")
            if (fields["channel"] != channel)
                fail("The signed manifest is for the " fields["channel"] " channel, not " channel ".")
            if (!(asset in files)) fail("The signed manifest for " version " does not list " asset ".")
            print "ok " files[asset]
        }
    ' "$4"
}

# Reads a stable index whose signature verified. Prints "ok" and the listed versions, newest
# first, on one line, or "error <reason>".
read_stable_index() {
    LC_ALL=C awk '
        function fail(reason) {
            if (!failed) print "error " reason
            failed = 1
            exit
        }
        NR == 1 {
            if ($0 != "composio-cli stable index v1") fail("The stable release index does not start with its header.")
            next
        }
        {
            split_at = index($0, " ")
            if (split_at <= 1) fail("The stable release index has a malformed line.")
            key = substr($0, 1, split_at - 1)
            value = substr($0, split_at + 1)
            if (key == "release") {
                if (value !~ /^[0-9]+\.[0-9]+\.[0-9]+$/) fail("The stable release index lists a version that is not a stable release.")
                if (value in releases) fail("The stable release index lists " value " twice.")
                releases[value] = 1
                listed = listed " " value
                next
            }
            if (key in fields) fail("The stable release index has two \"" key "\" lines.")
            fields[key] = value
        }
        END {
            if (failed) exit
            if (NR == 0) fail("The stable release index is empty.")
            if (fields["sequence"] !~ /^(0|[1-9][0-9]*)$/ || length(fields["sequence"]) > 16)
                fail("The stable release index has no valid sequence line.")
            if (!("signed_at" in fields)) fail("The stable release index has no signed_at line.")
            if (listed == "") fail("The stable release index lists no releases.")
            print "ok" listed
        }
    ' "$1"
}

# The signed index on the metadata branch names latest for the official source.
# Leaves latest_release empty when no index is published, so the unsigned
# lookups still apply; an index that is present must verify.
resolve_latest_cli_release_from_stable_index() {
    latest_release=
    stable_index=$tmpdir/stable-index.txt
    fetch_signed_file "$CLI_STABLE_INDEX_URL" "$stable_index" "$SIGNED_TEXT_MAX_BYTES"
    [ "$signed_file_found" = 1 ] || return 0

    require_openssl 'The stable release index' 'curl -fsSL https://composio.dev/install | sh'
    fetch_signed_file "$CLI_STABLE_INDEX_URL.sig" "$stable_index.sig" "$SIGNATURE_MAX_BYTES"
    [ "$signed_file_found" = 1 ] ||
        error 'The stable release index has no signature. Refusing to install.'
    verify_release_signature "$stable_index" "$stable_index.sig" stable recovery ||
        error 'The stable release index does not verify with a pinned stable or recovery key. Refusing to install.'
    is_signed_text_layout "$stable_index" ||
        error 'The stable release index is not LF-terminated text. Refusing to install.'

    stable_index_result=$(read_stable_index "$stable_index")
    case $stable_index_result in
        'ok '*) stable_index_versions=${stable_index_result#ok } ;;
        *) error "${stable_index_result#error } Refusing to install." ;;
    esac

    # A release whose build for this platform failed verification ships without its
    # archive, so take the newest listed release that has one, as `composio upgrade` does.
    # Only a 404 skips a release: any other failed check stops, so a failed request never
    # installs an older release than the index names.
    # read_stable_index admits only digits and dots, so splitting the list is safe.
    # shellcheck disable=SC2086
    for stable_index_candidate in $stable_index_versions; do
        stable_index_version=@composio/cli@$stable_index_candidate
        stable_index_archive_url=$github_repo/releases/download/$stable_index_version/$archive_name
        stable_index_probe=0
        release_archive_exists "$stable_index_archive_url" || stable_index_probe=$?
        case $stable_index_probe in
            0)
                latest_release="$stable_index_version
$stable_index_archive_url"
                return 0
                ;;
            1) debug "$stable_index_version has no $archive_name download; trying an older release" ;;
            *) error "Could not check the $archive_name download of $stable_index_version (HTTP status $release_archive_status). Refusing to install an older release instead. Try again, or specify a version manually." ;;
        esac
    done
    error "No release in the signed stable release index has a $archive_name download. Specify a version manually."
}

# Verifies the release's signed manifest when it publishes one. Sets
# manifest_found, and the archive's signed sha256 and size when found.
verify_release_manifest() {
    manifest_version=${version#@composio/cli@}
    case $manifest_version in
        *-*) manifest_channel=beta ;;
        *) manifest_channel=stable ;;
    esac
    manifest=$tmpdir/$CLI_RELEASE_MANIFEST_ASSET
    manifest_url=$github_repo/releases/download/$version/$CLI_RELEASE_MANIFEST_ASSET
    manifest_found=0
    fetch_signed_file "$manifest_url" "$manifest" "$SIGNED_TEXT_MAX_BYTES"
    [ "$signed_file_found" = 1 ] || return 0

    require_openssl "Composio CLI $manifest_version" "curl -fsSL https://composio.dev/install | sh -s -- $manifest_version"
    fetch_signed_file "$manifest_url.sig" "$manifest.sig" "$SIGNATURE_MAX_BYTES"
    [ "$signed_file_found" = 1 ] ||
        error "The release manifest for $version has no signature. Refusing to install."
    verify_release_signature "$manifest" "$manifest.sig" "$manifest_channel" recovery ||
        error "The release manifest for $version does not verify with a pinned $manifest_channel or recovery key. Refusing to install."
    is_signed_text_layout "$manifest" ||
        error "The release manifest for $version is not LF-terminated text. Refusing to install."

    manifest_result=$(read_release_manifest "$manifest_version" "$manifest_channel" "$archive_name" "$manifest")
    case $manifest_result in
        'ok '*) manifest_entry=${manifest_result#ok } ;;
        *) error "${manifest_result#error } Refusing to install." ;;
    esac
    manifest_archive_sha256=${manifest_entry%% *}
    manifest_archive_size=${manifest_entry#* }
    manifest_found=1
    info 'Release signature verified'
}

resolve_latest_cli_release() {
    resolve_page=1
    while [ "$resolve_page" -le 5 ]; do
        resolve_url="$github_api_repo/releases?per_page=100&page=$resolve_page"
        resolve_json=$(curl_fetch "$resolve_url") || return 1
        resolve_release=$(printf '%s\n' "$resolve_json" |
            sed 's/"tag_name"/\
"tag_name"/g; s/"browser_download_url"/\
"browser_download_url"/g' |
            awk -v asset_name="$archive_name" '
                BEGIN {
                    tag = ""
                    stable = "^@composio/cli@[0-9]+\\.[0-9]+\\.[0-9]+$"
                }
                /"tag_name":[[:space:]]*"/ {
                    tag = $0
                    sub(/^.*"tag_name":[[:space:]]*"/, "", tag)
                    sub(/".*$/, "", tag)
                    if (tag !~ stable) tag = ""
                }
                tag != "" && /"browser_download_url":[[:space:]]*"/ && index($0, "/" asset_name "\"") > 0 {
                    url = $0
                    sub(/^.*"browser_download_url":[[:space:]]*"/, "", url)
                    sub(/".*$/, "", url)
                    print tag
                    print url
                    exit
                }
            ')

        if [ -n "$resolve_release" ]; then
            printf '%s\n' "$resolve_release"
            return 0
        fi

        printf '%s\n' "$resolve_json" | grep -q '"tag_name"' || break
        resolve_page=$((resolve_page + 1))
    done

    return 1
}

detect_target() {
    platform=$(uname -ms)
    case $platform in
        'MINGW64'* | 'MSYS'* | 'CYGWIN'*)
            error 'Run this installer inside WSL, or try the experimental native build from PowerShell: irm https://raw.githubusercontent.com/ComposioHQ/composio/next/install.ps1 | iex'
            ;;
        'Darwin x86_64') target=darwin-x64 ;;
        'Darwin arm64') target=darwin-aarch64 ;;
        'Linux aarch64' | 'Linux arm64') target=linux-aarch64 ;;
        'Linux x86_64') target=linux-x64 ;;
        *) error "Unsupported platform: $platform" ;;
    esac

    if [ "$target" = darwin-x64 ]; then
        translated=$(sysctl -n sysctl.proc_translated 2>/dev/null || printf '0')
        if [ "$translated" = 1 ]; then
            target=darwin-aarch64
            info "Your shell is running in Rosetta 2. Downloading for $target instead"
        fi
    fi
}

compute_sha256() {
    if command -v sha256sum >/dev/null 2>&1; then
        sha256_value=$(sha256sum "$1" | awk '{ print $1 }')
    elif command -v shasum >/dev/null 2>&1; then
        sha256_value=$(shasum -a 256 "$1" | awk '{ print $1 }')
    else
        error 'No SHA-256 utility (sha256sum or shasum) is available, so the download cannot be verified. Install one and retry.'
    fi
}

verify_checksum() {
    checksum_archive=$1
    checksum_manifest=$2
    checksum_name=$3
    checksum_expected=$(awk -v name="$checksum_name" '{ sub(/\r$/, "") } $2 == name || $2 == "*" name { print $1; exit }' "$checksum_manifest")

    [ -n "$checksum_expected" ] ||
        error "checksums.txt has no entry for $checksum_name, so this release cannot be verified. Refusing to install."
    printf '%s\n' "$checksum_expected" | grep -Eq '^[0-9a-fA-F]{64}$' ||
        error "Malformed checksum for $checksum_name"

    compute_sha256 "$checksum_archive"
    checksum_actual=$sha256_value

    [ "$checksum_expected" = "$checksum_actual" ] ||
        error "Checksum mismatch for $checksum_name (expected $checksum_expected, got $checksum_actual)"
    info 'Checksum verified'
}

verify_signed_archive() {
    signed_archive=$1
    signed_archive_size=$(wc -c <"$signed_archive" | tr -d '[:space:]')
    [ "$signed_archive_size" = "$manifest_archive_size" ] ||
        error "Size mismatch for $archive_name (the signed manifest lists $manifest_archive_size bytes, got $signed_archive_size)"
    compute_sha256 "$signed_archive"
    [ "$sha256_value" = "$manifest_archive_sha256" ] ||
        error "Checksum mismatch for $archive_name (the signed manifest lists $manifest_archive_sha256, got $sha256_value)"
    info 'Checksum verified'
}

resolve_directory() {
    resolve_directory_value=$1
    mkdir -p "$resolve_directory_value" || error "Failed to create directory \"$resolve_directory_value\""
    (cd "$resolve_directory_value" && pwd -P)
}

# Shared with install.ps1 and the CLI. A unique owner file lets a delayed cleanup
# unlink only its own claim. rmdir fails while a successor has a claim.
install_lock_holder() {
    for holder in "$install_lock_dir"/owner-*; do
        [ -f "$holder" ] || continue
        printf 'process %s on %s' \
            "$(sed -n 's/^pid //p' "$holder" 2>/dev/null || :)" \
            "$(sed -n 's/^host //p' "$holder" 2>/dev/null || :)"
        return
    done
    printf 'a process that is starting'
}

install_lock_is_stale() {
    [ -n "$(find "$1" -prune -mmin +2 2>/dev/null)" ]
}

# Match the CLI's process identity. Salt the machine ID per lock so a shared
# install contains no persistent device identifier.
install_lock_fingerprint() {
    [ -n "$2" ] || return 0
    printf '%s:%s' "$1" "$2" | (compute_sha256 -; printf '%s' "$sha256_value")
}

install_lock_birth() {
    case $target in
        darwin-*) LC_ALL=C TZ=UTC0 /bin/ps -p "$1" -o lstart= 2>/dev/null | sed 's/^ *//;s/ *$//' ;;
        linux-*)
            # Field 22 follows the parenthesized process name, which can contain spaces.
            [ -n "$install_boot_id" ] || return 0
            ticks=$(sed 's/^.*) //' "/proc/$1/stat" 2>/dev/null | awk '{ print $20 }')
            [ -z "$ticks" ] || printf '%s/%s' "$install_boot_id" "$ticks"
            ;;
    esac
}

# A paused writer can already have passed the last check before a rename.
# Reclaim a claim on this host only after process exit or PID reuse.
install_lock_owner_exited() {
    {
        IFS= read -r owner_token &&
            IFS= read -r owner_pid &&
            IFS= read -r owner_host
    } 2>/dev/null <"$1" || return 1
    [ "$owner_token" = "token ${1##*/owner-}" ] || return 1
    owner_machine=$(sed -n 's/^machine //p' "$1" 2>/dev/null) || return 1
    if [ -n "$owner_machine" ]; then
        [ "$owner_machine" = "$(install_lock_fingerprint "${owner_token#token }" "$install_machine_id")" ] || return 1
    fi
    if [ -z "$install_lock_host" ] || [ "$owner_host" != "host $install_lock_host" ]; then
        # A clone can share the machine ID. Only trust a rename during the same boot.
        [ -n "$owner_machine" ] && [ -n "$install_boot_id" ] || return 1
        owner_boot=$(sed -n 's/^boot //p' "$1" 2>/dev/null) || return 1
        [ -n "$owner_boot" ] && [ "$owner_boot" = "$(install_lock_fingerprint "${owner_token#token }" "$install_boot_id")" ] || return 1
    fi
    case $owner_pid in
        'pid '*) owner_pid=${owner_pid#pid } ;;
        *) return 1 ;;
    esac
    case $owner_pid in
        '' | 0* | *[!0-9]*) return 1 ;;
    esac
    [ "$owner_pid" -le 2147483647 ] 2>/dev/null || return 1
    if probe_error=$(LC_ALL=C kill -0 "$owner_pid" 2>&1); then
        owner_birth=$(sed -n 's/^birth //p' "$1" 2>/dev/null) || return 1
        printf '%s\n' "$owner_birth" | grep -Eq '^[0-9a-f]{64}$' || return 1
        current_birth=$(install_lock_fingerprint "${owner_token#token }" "$(install_lock_birth "$owner_pid")")
        [ -n "$current_birth" ] && [ "$current_birth" != "$owner_birth" ]
        return
    fi
    case $probe_error in
        *'No such process') return 0 ;;
        *) return 1 ;;
    esac
}

break_stale_install_lock() {
    [ -d "$install_lock_dir" ] && [ ! -L "$install_lock_dir" ] || return 1
    removed_claim=0
    for claim in "$install_lock_dir"/owner-*; do
        [ -f "$claim" ] && [ ! -L "$claim" ] || continue
        install_lock_is_stale "$claim" && install_lock_owner_exited "$claim" || return 1
        rm -f "$claim" 2>/dev/null || return 1
        removed_claim=1
    done
    [ "$removed_claim" = 1 ] || install_lock_is_stale "$install_lock_dir" || return 1
    rmdir "$install_lock_dir" 2>/dev/null
}

acquire_install_lock() {
    install_lock_dir=$resolved_install_dir/.composio-update.lock
    install_lock_host=$(uname -n 2>/dev/null || :)
    install_machine_id=
    install_boot_id=
    case $target in
        darwin-*)
            install_boot_id=$(/usr/sbin/sysctl -n kern.bootsessionuuid 2>/dev/null || :)
            install_machine_id=$(/usr/sbin/ioreg -rd1 -c IOPlatformExpertDevice 2>/dev/null | awk -F '"' '/"IOPlatformUUID"/ {print $4}')
            ;;
        linux-*)
            install_boot_id=$(cat /proc/sys/kernel/random/boot_id 2>/dev/null || :)
            install_machine_id=$(cat /etc/machine-id 2>/dev/null || :)
            [ -n "$install_machine_id" ] || install_machine_id=$install_boot_id
            if [ -n "$install_machine_id" ]; then
                install_machine_id="$install_machine_id:$(readlink /proc/self/ns/pid 2>/dev/null || :)"
            fi
            ;;
    esac
    install_lock_waited=0
    install_lock_value=install-sh-$$-$(date +%s)-${stage##*.}
    # Move the populated directory into its parent. A competing claim is never
    # empty, so neither this rename nor a delayed rmdir can displace it.
    staged_lock=$stage/.composio-update.lock
    mkdir "$staged_lock" || error "Failed to stage the update lock."
    printf 'token %s\npid %s\nhost %s\nstarted_at %s\nmachine %s\nboot %s\nbirth %s\n' \
        "$install_lock_value" "$$" "$install_lock_host" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
        "$(install_lock_fingerprint "$install_lock_value" "$install_machine_id")" \
        "$(install_lock_fingerprint "$install_lock_value" "$install_boot_id")" \
        "$(install_lock_fingerprint "$install_lock_value" "$(install_lock_birth "$$")")" \
        >"$staged_lock/owner-$install_lock_value" || error "Failed to write the update lock."
    while :; do
        if [ ! -e "$install_lock_dir" ]; then
            if mv "$staged_lock" "$resolved_install_dir/" 2>/dev/null; then break; fi
            [ -d "$install_lock_dir" ] || error "Failed to lock \"$resolved_install_dir\" for the install"
        fi
        if break_stale_install_lock; then
            continue
        fi
        if [ "$install_lock_waited" -ge 120 ]; then
            error "Another Composio CLI update ($(install_lock_holder)) is changing \"$resolved_install_dir\". Try again once it finishes."
        fi
        [ "$install_lock_waited" != 0 ] ||
            info "Waiting up to 2 minutes for another Composio CLI update ($(install_lock_holder)) to finish..."
        sleep 1
        install_lock_waited=$((install_lock_waited + 1))
    done
    install_lock_owner=$install_lock_dir/owner-$install_lock_value
    install_lock_fence
}

install_lock_fence() {
    install_lock_token=
    IFS= read -r install_lock_token 2>/dev/null <"$install_lock_owner" || :
    if [ "$install_lock_token" != "token $install_lock_value" ]; then
        if [ -n "${1:-}" ]; then
            preserve_stage=1
            warn "Previous contents of $publish_target retained at $1"
        fi
        error "Another Composio CLI update took over \"$resolved_install_dir\"; the install stopped without changing anything more."
    fi
}

release_install_lock() {
    [ -n "${install_lock_owner:-}" ] || return 0
    rm -f "$install_lock_owner" || :
    rmdir "$install_lock_dir" 2>/dev/null || :
    install_lock_owner=
}

entry_inode() {
    # shellcheck disable=SC2012 # one path's inode; find has no portable way to print it
    ls -di "$1" 2>/dev/null | awk '{ print $1 }'
}

# Renames the staged entry onto its target after a fresh lock check. A directory made at the target
# after that check would take the entry inside it instead; that copy is removed and the install stops,
# keeping any entry it set aside in the staging directory since the target is no longer its own.
move_staged_entry() {
    move_inode=$(entry_inode "$publish_source")
    install_lock_fence "$publish_aside"
    mv "$publish_source" "$publish_target" || return 1
    move_nested=$publish_target/$publish_name
    if [ -n "$move_inode" ] && [ "$(entry_inode "$publish_target")" != "$move_inode" ] &&
        [ "$(entry_inode "$move_nested")" = "$move_inode" ]; then
        rm -rf "$move_nested"
        if [ -n "$publish_aside" ]; then
            preserve_stage=1
            warn "Previous contents of $publish_target retained at $publish_aside"
        fi
        install_lock_fence
        error "Another process created $publish_target while the install was publishing it; the install stopped."
    fi
}

# mv can move a backup inside a directory recreated during rollback.
# Only move it back out when its inode still identifies our backup.
restore_install_entry() {
    restore_inode=$(entry_inode "$publish_aside")
    install_lock_fence "$publish_aside"
    if [ -n "$restore_inode" ] && [ ! -e "$publish_target" ] && [ ! -L "$publish_target" ] &&
        mv "$publish_aside" "$publish_target"; then
        if [ "$(entry_inode "$publish_target")" = "$restore_inode" ]; then
            error "Failed to publish install entry: $publish_target"
        fi
        restore_nested=$publish_target/${publish_aside##*/}
        if [ "$(entry_inode "$restore_nested")" = "$restore_inode" ]; then
            mv "$restore_nested" "$publish_aside" ||
                error "Failed to restore $publish_target. Recover it from $restore_nested"
        fi
    fi
    preserve_stage=1
    error "Failed to publish install entry and restore the previous entry. Recover it from $publish_aside"
}

publish_staged_entry() {
    install_lock_fence
    publish_source=$1
    publish_name=${publish_source##*/}
    publish_target=$resolved_install_dir/$publish_name
    publish_aside=

    if [ -d "$publish_source" ] && [ ! -L "$publish_source" ] &&
        { [ -e "$publish_target" ] || [ -L "$publish_target" ]; }; then
        publish_aside=$stage/.composio-aside.$publish_name
        mv "$publish_target" "$publish_aside" ||
            error "Failed to move existing install entry aside: $publish_target"
        if move_staged_entry; then
            install_lock_fence "$publish_aside"
            rm -rf "$publish_aside" ||
                warn "Published install entry; previous contents retained at $publish_aside"
            return 0
        fi

        restore_install_entry
    fi

    move_staged_entry || error "Failed to publish install entry: $publish_target"
}

install_bundle() {
    install_bundle_root=$1
    install_bundle_dir=$install_bundle_root/composio-$target

    if [ ! -f "$install_bundle_dir/composio" ]; then
        rm -f "$install_bundle_root/$archive_name" "$install_bundle_root/checksums.txt"
        install_bundle_dir=$install_bundle_root
    fi
    [ -f "$install_bundle_dir/composio" ] || error 'Binary not found in extracted archive'

    if ! find "$install_bundle_dir" -mindepth 1 ! -name composio -print -quit | grep -q .; then
        warn 'This release archive has no bundled support files. Some CLI features may be unavailable.'
    fi

    stage=$(mktemp -d "$resolved_install_dir/.composio-install.XXXXXX") ||
        error "Failed to create staging directory in \"$resolved_install_dir\""
    debug "install staging directory: $stage"

    # Staging briefly holds a second copy of the bundle until the binary is published.
    cp -Rp "$install_bundle_dir"/. "$stage/" ||
        error "Failed to stage the CLI bundle in \"$resolved_install_dir\""
    chmod +x "$stage/composio" || error 'Failed to set permissions on staged executable'
    printf '%s\n' "$version" >"$stage/release-tag.txt" ||
        error "Failed to stage install metadata in \"$resolved_install_dir\""

    acquire_install_lock
    # Read by the CLI's background updater: a requested version stays installed, and
    # `composio upgrade --auto off` stays off. Read under the lock, which that command takes too.
    current_policy=$(tr -d '[:space:]' 2>/dev/null <"$resolved_install_dir/update-policy.txt" || :)
    if [ "$current_policy" = off ]; then
        update_policy=off
    elif [ -n "$requested_version" ]; then
        update_policy=pinned
    else
        update_policy=auto
    fi
    printf '%s\n' "$update_policy" >"$stage/update-policy.txt" ||
        error "Failed to stage install metadata in \"$resolved_install_dir\""
    for staged_entry in "$stage"/* "$stage"/.[!.]* "$stage"/..?*; do
        if [ ! -e "$staged_entry" ] && [ ! -L "$staged_entry" ]; then
            continue
        fi
        case ${staged_entry##*/} in
            composio | release-tag.txt | update-policy.txt) continue ;;
        esac
        publish_staged_entry "$staged_entry"
    done

    publish_staged_entry "$stage/release-tag.txt"
    publish_staged_entry "$stage/composio"
    # Last, so a failed install leaves the previous executable with its own policy.
    publish_staged_entry "$stage/update-policy.txt"
    # Installing the latest release forgets the versions `composio upgrade <older>` skipped.
    if [ -z "$requested_version" ]; then
        install_lock_fence
        rm -f "$resolved_install_dir/update-skip.txt" ||
            warn "Could not remove $resolved_install_dir/update-skip.txt"
    fi
    # A full install replaces every file, so records of earlier updates that stopped partway
    # are obsolete; removing them lets the CLI update again. A folder without a record may hold
    # another update's download, staged before it takes the lock; the CLI removes those later.
    for leftover_swap in "$resolved_install_dir"/.composio-upgrade-??????; do
        [ -f "$leftover_swap/.composio-swap-journal.json" ] || continue
        install_lock_fence
        rm -rf "$leftover_swap" || warn "Could not remove $leftover_swap"
    done
    rmdir "$stage" || warn "Published CLI; retained recovery staging directory at $stage"
    stage=

    # Remove legacy sidecars only when the selected release omits them.
    if [ ! -d "$install_bundle_dir/local-tools-binaries" ]; then
        install_lock_fence
        rm -rf "$resolved_install_dir/local-tools-binaries" ||
            warn "Could not remove obsolete $resolved_install_dir/local-tools-binaries"
    fi
    release_install_lock
}

install_entry_point() {
    entry_point=$resolved_bin_dir/composio
    if [ "$resolved_bin_dir" = "$resolved_install_dir" ]; then
        return 0
    fi
    if [ -d "$entry_point" ]; then
        error "Cannot replace entry point \"$entry_point\" because it is a directory"
    fi
    ln -sf "$resolved_install_dir/composio" "$entry_point" ||
        error "Failed to create entry point \"$entry_point\""
}

inherited_path_contains_bin_dir() {
    case :$inherited_path: in
        *:"$resolved_bin_dir":*) return 0 ;;
        *) return 1 ;;
    esac
}

# Renders a value as one POSIX-safe shell word so recovery commands stay
# copy-paste safe even when the installed path contains whitespace.
shell_quote() {
    case $1 in
        '') printf "''\n" ;;
        *[!A-Za-z0-9_./-]*) printf '%s\n' "$1" | sed "s/'/'\\\\''/g; s/^/'/; s/\$/'/" ;;
        *) printf '%s\n' "$1" ;;
    esac
}

# Follows symlinks and resolves the parent directory physically, so two paths
# compare equal exactly when they name the same executable: the final block's
# installed-vs-shadowed verdict must not change just because one side reaches
# the binary through a symlink alias.
resolve_physical_path() {
    resolve_physical_target=$1
    resolve_physical_steps=0
    while [ -L "$resolve_physical_target" ] && [ "$resolve_physical_steps" -lt 40 ]; do
        resolve_physical_link=$(readlink "$resolve_physical_target") || break
        case $resolve_physical_link in
            /*) resolve_physical_target=$resolve_physical_link ;;
            *) resolve_physical_target=$(dirname "$resolve_physical_target")/$resolve_physical_link ;;
        esac
        resolve_physical_steps=$((resolve_physical_steps + 1))
    done
    resolve_physical_base=$(basename "$resolve_physical_target")
    if resolve_physical_dir=$(cd "$(dirname "$resolve_physical_target")" 2>/dev/null && pwd -P); then
        printf '%s/%s\n' "$resolve_physical_dir" "$resolve_physical_base"
    else
        printf '%s\n' "$resolve_physical_target"
    fi
}

# Resolves the composio command against the PATH snapshot taken before any
# installer code could modify PATH: what the invoking terminal can run.
resolve_inherited_command() {
    PATH=$inherited_path command -v composio 2>/dev/null
}

compute_inherited_resolution() {
    inherited_command=$(resolve_inherited_command) || inherited_command=
    inherited_resolution=unresolved
    if [ -n "$inherited_command" ]; then
        if [ "$(resolve_physical_path "$inherited_command")" = "$(resolve_physical_path "$exe")" ]; then
            inherited_resolution=installed
        else
            inherited_resolution=shadowed
        fi
    fi
}

# Reject bin dirs that cannot be embedded safely in a managed rc line before
# delegating to `composio install --shell`. Mirrors UNSAFE_PATH_CHARS in
# ts/packages/cli/src/services/shell-config.ts:
#   ` $ " \  expanded inside double quotes in bash/zsh
#   CR LF :  structural line / PATH separators
is_unsafe_path() {
    case $1 in *':'* | *'`'* | *'$'* | *'"'* | *\\*) return 0 ;; esac
    unsafe_path_cr=$(printf '\r')
    case $1 in *"$unsafe_path_cr"* | *'
'*) return 0 ;; esac
    return 1
}

# Names the bash startup file a login shell reads the managed block from, so
# the confirmation message names the same files `composio install --shell` edits.
bash_login_path_file() {
    if [ ! -f "$HOME/.bash_profile" ] && [ -f "$HOME/.bash_login" ]; then
        printf '%s\n' "$HOME/.bash_login"
    else
        printf '%s\n' "$HOME/.bash_profile"
    fi
}

shell_path_files() {
    case $1 in
        zsh) printf '%s\n' "$HOME/.zshrc" ;;
        fish) printf '%s\n' "$HOME/.config/fish/config.fish" ;;
        bash) printf '%s\n' "$HOME/.bashrc" "$(bash_login_path_file)" ;;
        *) return 1 ;;
    esac
}

report_configured_shell() {
    report_configured_files=
    report_configured_list=$(shell_path_files "$requested_shell") || report_configured_list=
    while IFS= read -r report_configured_file; do
        [ -n "$report_configured_file" ] || continue
        if [ -z "$report_configured_files" ]; then
            report_configured_files=$(tildify "$report_configured_file")
        else
            report_configured_files="$report_configured_files and $(tildify "$report_configured_file")"
        fi
    done <<EOF
$report_configured_list
EOF
    if [ -n "$report_configured_files" ]; then
        info "Configured $requested_shell shell setup in $report_configured_files."
    else
        info "Configured $requested_shell shell setup."
    fi
}

setup_requested_shell() {
    if is_unsafe_path "$resolved_bin_dir"; then
        warn "Skipping automatic shell setup: the executable directory \"$resolved_bin_dir\" contains unsupported characters."
        return 1
    fi
    if ! "$exe" install --help 2>&1 | grep -q -- '--shell'; then
        debug "$exe does not support install --shell; skipping automatic shell setup"
        return 1
    fi
    debug "delegating shell setup to $exe install --shell $requested_shell"
    # The delegated CLI prints its own branded report for a command the user
    # never ran. Capture both of its streams so the installer keeps sole
    # ownership of the presentation, and replay them under COMPOSIO_DEBUG so
    # genuine failures stay diagnosable.
    setup_delegated_log=$tmpdir/shell-setup-delegated.log
    setup_delegated_status=0
    COMPOSIO_CLI_INVOCATION_ORIGIN=installer COMPOSIO_BIN_DIR="$resolved_bin_dir" \
        "$exe" install --shell "$requested_shell" >"$setup_delegated_log" 2>&1 ||
        setup_delegated_status=$?
    debug_captured_output \
        "delegated shell setup exited $setup_delegated_status; captured output:" \
        "$setup_delegated_log"
    if [ "$setup_delegated_status" -eq 0 ]; then
        report_configured_shell
        return 0
    fi
    return 1
}

# Final action block for every non-failure flow: one truthful ending chosen
# from the inherited-resolution and setup-outcome state. It must be the last
# output — the closing block is the instruction users copy, so nothing may
# print after it. Suppressible because it only covers normal success.
print_post_install_help() {
    [ "${COMPOSIO_INSTALL_HELP:-1}" != 0 ] || return 0
    if is_true "${COMPOSIO_QUIET:-}"; then
        return 0
    fi

    compute_inherited_resolution
    printf '\n'

    # Case A: the invoking terminal already resolves the installed executable.
    if [ "$inherited_resolution" = installed ]; then
        if [ "$shell_setup_outcome" = success ] || [ "$shell_setup_mode" = none ]; then
            printf 'composio is ready.\n\n  composio login\n'
            return 0
        fi
    fi

    if [ "$shell_setup_outcome" = success ]; then
        if [ "$inherited_resolution" = shadowed ]; then
            printf 'Another composio command at %s takes precedence in this terminal.\n' "$inherited_command"
            printf 'To use the newly installed CLI, run:\n\n  %s login\n' "$(shell_quote "$exe")"
        else
            # Case B: configured for future terminals, vocabulary-free.
            printf 'Open a new terminal, then run:\n\n  composio login\n'
        fi
        return 0
    fi

    # Install-only guidance: COMPOSIO_INSTALL_SHELL=none or an unrecognized
    # login shell. Never point the user at a shadowed bare command.
    if [ "$shell_setup_mode" = none ]; then
        printf 'Shell setup was skipped (COMPOSIO_INSTALL_SHELL=none).\n'
    else
        printf 'Automatic shell setup is not available for your shell.\n'
    fi
    case $inherited_resolution in
        shadowed) printf 'Another composio command at %s takes precedence in this terminal.\n' "$inherited_command" ;;
        unresolved)
            if ! inherited_path_contains_bin_dir; then
                printf 'Add %s to your PATH to use composio in new terminals.\n' "$(tildify "$resolved_bin_dir")"
            fi
            ;;
    esac
    printf 'To get started now, run:\n\n  %s login\n' "$(shell_quote "$exe")"
}

# Setup failure never fails the install. Recovery travels the stderr warn
# channel so quiet mode and COMPOSIO_INSTALL_HELP=0 cannot suppress it, and the
# trusted --version-verified installed executable is always the last output.
print_setup_failure_ending() {
    warn "Automatic PATH setup for $requested_shell failed. The Composio CLI is installed and unaffected."
    # The delegated CLI's own output is captured, so point at the channel that
    # replays it instead of leaving the failure undiagnosable.
    if ! is_true "${COMPOSIO_DEBUG:-}"; then
        warn 'Re-run with COMPOSIO_DEBUG=1 for details.'
    fi
    printf '\nTo get started, run:\n\n  %s login\n' "$(shell_quote "$exe")" >&2
}

cleanup() {
    release_install_lock || :
    if [ -n "${tmpdir:-}" ] && [ -d "$tmpdir" ]; then
        rm -rf "$tmpdir"
    fi
    if [ "${preserve_stage:-0}" != 1 ] && [ -n "${stage:-}" ] && [ -d "$stage" ]; then
        rm -rf "$stage"
    fi
}

cleanup_on_signal() {
    cleanup_signal=$1
    trap - 0 1 2 3 15
    cleanup || :
    exit $((128 + cleanup_signal))
}

main() {
    # Snapshot the PATH the invoking terminal handed us before any installer
    # code can modify it; every final-state decision uses only this snapshot.
    inherited_path=${PATH:-}

    install_agent=0
    install_plugins=${COMPOSIO_INSTALL_PLUGINS:-1}
    version_arg=
    requested_shell=${COMPOSIO_INSTALL_SHELL:-}

    case $install_plugins in
        0 | 1) ;;
        *) error 'COMPOSIO_INSTALL_PLUGINS must be 1 or 0' ;;
    esac

    case $requested_shell in
        '' | auto | zsh | bash | fish | none) ;;
        *) error "COMPOSIO_INSTALL_SHELL must be auto, zsh, bash, fish, or none (got \"$requested_shell\")" ;;
    esac

    while [ "$#" -gt 0 ]; do
        case $1 in
            --agent) install_agent=1 ;;
            --no-plugins) install_plugins=0 ;;
            -h | --help)
                print_usage
                return 0
                ;;
            --*) error "Unknown option: $1" ;;
            *)
                [ -z "$version_arg" ] || error 'Too many arguments. Expected at most one version tag.'
                version_arg=$1
                ;;
        esac
        shift
    done

    if [ "$install_agent" = 1 ]; then
        error "Agent signup is unavailable right now. Install without \`--agent\`, then ask a human to run \`composio login\`."
    fi

    # Resolve the setup mode right after argument parsing: auto (the default)
    # infers the login shell from $SHELL and degrades to install-only when it
    # is unset or unrecognized; none is the documented install-only opt-out.
    shell_setup_mode=${requested_shell:-auto}
    case $shell_setup_mode in
        auto)
            login_shell=$(basename "${SHELL:-}" 2>/dev/null) || login_shell=
            case $login_shell in
                zsh | bash | fish) requested_shell=$login_shell ;;
                *) requested_shell= ;;
            esac
            ;;
        none) requested_shell= ;;
    esac

    COMPOSIO_GITHUB_OWNER=${COMPOSIO_GITHUB_OWNER-ComposioHQ}
    COMPOSIO_GITHUB_REPO=${COMPOSIO_GITHUB_REPO-composio}
    COMPOSIO_GITHUB_URL=${COMPOSIO_GITHUB_URL-https://github.com}
    COMPOSIO_GITHUB_API_BASE_URL=${COMPOSIO_GITHUB_API_BASE_URL:-}
    COMPOSIO_INSTALL_DIR=${COMPOSIO_INSTALL_DIR:-"$HOME/.composio"}
    COMPOSIO_BIN_DIR=${COMPOSIO_BIN_DIR:-"$HOME/.local/bin"}

    validate_identifier COMPOSIO_GITHUB_OWNER "$COMPOSIO_GITHUB_OWNER"
    validate_identifier COMPOSIO_GITHUB_REPO "$COMPOSIO_GITHUB_REPO"
    validate_url "$COMPOSIO_GITHUB_URL" ||
        error "COMPOSIO_GITHUB_URL must use https or an explicitly allowed test host (got \"$COMPOSIO_GITHUB_URL\")"
    if [ -n "$COMPOSIO_GITHUB_API_BASE_URL" ]; then
        validate_url "$COMPOSIO_GITHUB_API_BASE_URL" ||
            error "COMPOSIO_GITHUB_API_BASE_URL must use https or an explicitly allowed test host (got \"$COMPOSIO_GITHUB_API_BASE_URL\")"
    fi

    detect_target
    command -v curl >/dev/null 2>&1 || error 'curl is required to install Composio CLI'
    command -v unzip >/dev/null 2>&1 || error 'unzip is required to install Composio CLI'

    github_repo=${COMPOSIO_GITHUB_URL%/}/$COMPOSIO_GITHUB_OWNER/$COMPOSIO_GITHUB_REPO
    if [ -n "$COMPOSIO_GITHUB_API_BASE_URL" ]; then
        github_api_base=${COMPOSIO_GITHUB_API_BASE_URL%/}
    elif [ "$COMPOSIO_GITHUB_URL" = https://github.com ]; then
        github_api_base=https://api.github.com
    else
        github_api_base=${COMPOSIO_GITHUB_URL%/}/api/v3
    fi
    github_api_repo=$github_api_base/repos/$COMPOSIO_GITHUB_OWNER/$COMPOSIO_GITHUB_REPO
    archive_name=composio-$target.zip

    # Only the official source publishes the latest stable tag in the metadata
    # branch. An overridden source (mirror, test host, custom API base) resolves
    # it from its releases API.
    official_release_source=0
    if [ "$COMPOSIO_GITHUB_URL" = https://github.com ] &&
        [ "$COMPOSIO_GITHUB_OWNER" = ComposioHQ ] &&
        [ "$COMPOSIO_GITHUB_REPO" = composio ] &&
        [ -z "$COMPOSIO_GITHUB_API_BASE_URL" ]; then
        official_release_source=1
    fi

    tmpdir=$(mktemp -d) || error 'Failed to create a temporary directory'
    install_lock_owner=
    trap cleanup 0
    trap 'cleanup_on_signal 1' 1
    trap 'cleanup_on_signal 2' 2
    trap 'cleanup_on_signal 3' 3
    trap 'cleanup_on_signal 15' 15
    debug "temporary directory: $tmpdir"

    requested_version=$version_arg
    if [ -z "$requested_version" ]; then
        requested_version=${COMPOSIO_INSTALL_VERSION:-}
    fi

    if [ -n "$requested_version" ]; then
        version=$(normalize_version "$requested_version")
        archive_url=$github_repo/releases/download/$version/$archive_name
    else
        info 'Finding latest stable CLI release...'
        latest_release=
        if [ "$official_release_source" = 1 ]; then
            resolve_latest_cli_release_from_stable_index
        fi
        if [ -z "$latest_release" ]; then
            if [ "$official_release_source" != 1 ] || ! latest_release=$(resolve_latest_cli_release_from_metadata); then
                latest_release=$(resolve_latest_cli_release) ||
                    error "Failed to determine the latest CLI release with a $archive_name asset. Specify a version manually."
            fi
        fi
        version=$(printf '%s\n' "$latest_release" | sed -n '1p')
        archive_url=$(printf '%s\n' "$latest_release" | sed -n '2p')
        if [ -z "$version" ] || [ -z "$archive_url" ]; then
            error 'The release API returned an incomplete CLI release'
        fi
        info "Found latest version: $version"
    fi
    validate_url "$archive_url" || error "Release API returned an unsafe archive URL \"$archive_url\""

    checksums_url=$github_repo/releases/download/$version/checksums.txt
    validate_url "$checksums_url" || error "Refusing unsafe checksum URL \"$checksums_url\""

    verify_release_manifest

    info "Installing Composio CLI $version for $target"
    archive_max_bytes=
    [ "$manifest_found" != 1 ] || archive_max_bytes=$manifest_archive_size
    curl_download "$archive_url" "$tmpdir/$archive_name" 0 "$archive_max_bytes" ||
        error "Failed to download from \"$archive_url\""

    if [ "$manifest_found" = 1 ]; then
        verify_signed_archive "$tmpdir/$archive_name"
    else
        curl_download "$checksums_url" "$tmpdir/checksums.txt" 1 ||
            error "Failed to download checksums.txt from \"$checksums_url\", so this release cannot be verified. Refusing to install."
        verify_checksum "$tmpdir/$archive_name" "$tmpdir/checksums.txt" "$archive_name"
    fi

    info 'Extracting bundle...'
    unzip -oqd "$tmpdir" "$tmpdir/$archive_name" || error 'Failed to extract archive'

    resolved_install_dir=$(resolve_directory "$COMPOSIO_INSTALL_DIR")
    resolved_bin_dir=$(resolve_directory "$COMPOSIO_BIN_DIR")
    install_bundle "$tmpdir"
    install_entry_point

    exe=$resolved_install_dir/composio
    "$exe" --version >/dev/null 2>&1 || error 'The installed Composio CLI failed its version check'
    info "Composio CLI was installed to $(tildify "$exe")"
    if [ "$resolved_bin_dir" != "$resolved_install_dir" ]; then
        info "The composio entry point is $(tildify "$resolved_bin_dir/composio")"
    fi

    # Delegated CLI invocations below may spawn composio subprocesses; make the
    # fresh entry point resolvable for them. Final-state decisions keep using
    # the inherited snapshot taken at the top of main().
    PATH=$resolved_bin_dir:$PATH
    export PATH

    if [ "$install_plugins" = 1 ]; then
        info 'Installing plugins for detected agent hosts...'
        COMPOSIO_CLI_INVOCATION_ORIGIN=installer "$exe" setup --target auto --yes --if-present ||
            error "Composio CLI was installed, but agent plugin setup failed. Retry with \`composio setup --target auto --yes\`."
    fi

    shell_setup_outcome=skipped
    if [ -n "$requested_shell" ]; then
        if setup_requested_shell; then
            shell_setup_outcome=success
        else
            shell_setup_outcome=failure
        fi
    fi

    if [ "$shell_setup_outcome" = failure ]; then
        print_setup_failure_ending
    else
        print_post_install_help
    fi
}

main "$@"

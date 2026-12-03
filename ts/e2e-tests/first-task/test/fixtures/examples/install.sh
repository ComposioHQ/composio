#!/bin/sh
set -eu

print_usage() {
  printf '%s\n' \
    'Usage: install.sh [version]' \
    '' \
    "  install.sh \"0.6.5\"" \
    '  COMPOSIO_INSTALL_DIR=/opt install.sh'
}

main() {
  echo 'not usage text'
}

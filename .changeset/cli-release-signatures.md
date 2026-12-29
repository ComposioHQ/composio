---
'@composio/cli': minor
---

CLI releases now publish a signed manifest, `cli-release-manifest.txt` and `cli-release-manifest.txt.sig`, that records the version, channel, and each archive's SHA-256 and size. `composio upgrade`, `install.sh`, and `install.ps1` verify it with the public keys they carry and refuse a release whose manifest doesn't verify or names another version or channel. They take the latest stable release from a signed index, so a withdrawn release stops being installed as latest. Releases published before signing still install by exact version on their `checksums.txt` checksum. On Linux and macOS, `install.sh` needs `openssl` to install a signed release.

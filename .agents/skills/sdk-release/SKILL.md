---
name: sdk-release
description: Request, monitor, and recover TypeScript and Python SDK releases on the stable, beta, and canary channels through sdk.release.yml and sdk.release.canary.yml, and explain how to install each channel from npm and PyPI. Covers release PRs, approval rules, npm and PyPI trusted publishing (OIDC) owner setup, and failed release recovery. Use when a contributor asks to cut or request an SDK release or beta, check what a canary contains, install a canary or beta, or fix a trusted publisher. Do not use for CLI binaries (cli-release) or Python packaging metadata and client pins (python-release).
---

# SDK Release

Use this skill to operate SDK releases. `ts/docs/internal/release.md` is the source of truth; read its Channels section first, then the section for the request.

Read `references/operations.md` for the commands an agent runs and where it stops.

## Release Contract

- Three channels: `latest` (stable), `beta` and `canary`. Stable and beta go through one release PR that a repository writer approves and a person merges. Canary publishes on every merge to `next` that changes SDK code, with no request.
- Agents stop at "release PR ready for approval". Never approve, merge, push to an `sdk-release/batch-*` branch, or create an `sdk-release/*` tag.
- Release notes are changesets. Python uses the private `@composio/python-sdk` marker. CLI changesets (`.changeset/cli-*.md`, targeting only `@composio/cli`) are not SDK notes: SDK plans skip them and leave them pending.
- Never publish from a laptop, and never ask for an npm or PyPI token. Every publish runs through trusted publishing in the workflows.
- Beta and canary publish core, slim and every TypeScript provider together. Tell users to install providers from the same channel as core.

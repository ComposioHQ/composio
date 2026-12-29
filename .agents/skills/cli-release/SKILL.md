---
name: cli-release
description: Release and recover first-party Composio CLI binaries through Build CLI Binaries, including automatic beta builds, promote-stable dispatches, beta-tag selection, urgent and withdraw-stable actions, release signing keys and their rotation, asset and installation verification, and failed release recovery. Use when a contributor asks to build a CLI beta, publish, promote or withdraw a stable CLI version, choose a release candidate, monitor a CLI release, set up or rotate CLI release signing keys, or diagnose a failed CLI release. Do not use for TypeScript or Python SDK releases (sdk-release) or CLI source implementation.
---

# CLI Release

Use this skill for the GitHub Release that powers the standalone `composio` binary and installer.

Read `references/release-workflow.md` before selecting a candidate or dispatching a workflow.

Read `references/release-signing.md` before creating the signing environments, keys, release App access or rulesets, and before rotating or replacing a signing key.

## Release Contract

- CLI release notes are changesets that target only `@composio/cli`, in files named `.changeset/cli-*.md`. `pnpm validate:changesets` rejects a CLI changeset with another target or another name. Never edit `ts/packages/cli/CHANGELOG.md` by hand.
- Treat a merge to `next` that touches CLI paths as a beta build. Promote a tested beta with the `promote-stable` workflow action for the normal stable-release path.
- Dispatch every workflow action from `next` (`--ref next`) and name the beta or stable tag in the `tag` input. The signing environments admit `next` only, so a release built from any other ref can't be signed and every client refuses it.
- Every release publishes a signed `cli-release-manifest.txt`. A verified repository admin's promotion proceeds automatically. Other promotions and all withdrawals require human approval of `cli-release-review`. An agent never approves a deployment.
- Never bump the private CLI `package.json` to select a binary version. For an
  intentional minor or major, build an explicitly versioned beta and promote
  that tested beta through the same stable path.
- Resolve beta tags and workflow state from GitHub immediately before acting. Never invent or reuse a stale candidate from memory.
- A stable promotion or withdrawal is a production write. If the user did not name the exact tag, present the resolved candidate and obtain explicit confirmation before dispatching it.
- Follow the release through asset verification and installation tests. Do not stop after the dispatch succeeds.
- Never print, paste or commit a private signing key. Key commands in `references/release-signing.md` keep the private half in a private temporary directory and print only the public half.

## Execution

1. Classify the request as automatic beta, manual beta, stable promotion, urgent promotion, withdrawal, recovery, or signing-key work.
2. Run the playbook's read-only preflight and identify the exact source commit and release tag.
3. Dispatch only the requested workflow action and watch the run to completion. Send the run URL to the user if GitHub requests approval.
4. Verify the published release, its signed manifest, the stable index, and downstream checks named in the playbook.
5. Report the released or withdrawn tag, source beta or commit, workflow URL, asset state, signature check, install-test result, and any remaining follow-up.

# CLI Release Workflow

## Contents

- [Sources Of Truth](#sources-of-truth)
- [Choose The Path](#choose-the-path)
- [Changeset Rule](#changeset-rule)
- [Inspect Candidates](#inspect-candidates)
- [Build A Manual Beta](#build-a-manual-beta)
- [Promote A Beta To Stable](#promote-a-beta-to-stable)
- [Verify Completion](#verify-completion)
- [Failure Recovery](#failure-recovery)

## Sources Of Truth

- `.github/workflows/build-cli-binaries.yml` owns beta and stable GitHub Releases.
- `.github/scripts/cli-release/resolve-release-target.sh` decides the tag and source commit.
- `.github/scripts/cli-release/verify-assets.sh` defines the required asset set.
- `ts/packages/cli/scripts/upgrade-from-release.ts` checks, on every native build leg, that the latest stable release can `composio upgrade` to the new ZIP. Add `--tar-xz <archive>` to verify that the candidate also upgrades from the checksummed Unix pilot asset. Run it locally (`pnpm --filter @composio/cli test:upgrade-from-release --archive <zip> --to <tag>`) after changing what an archive contains or how `upgrade` validates it.
- `.github/workflows/cli.test-installation.yml` validates installers after publication.
- `.github/workflows/cli.changelog.yml` opens one PR for the package and public changelogs as the SDK release App after a successful promotion.
- `.changeset/cli-*.md` changesets hold the notes for the next stable release.

`sdk.release.yml` owns stable and beta Python/TypeScript publication from `next`. CLI binary releases use their own workflow.

## Choose The Path

| Goal                        | Path                                                           | Result                                                                  |
| --------------------------- | -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| Ship an ordinary CLI change | Merge the reviewed PR to `next`                                | The push builds a rolling beta automatically.                           |
| Build a beta from a branch  | Dispatch `build-beta` at that branch                           | A prerelease is built from the branch commit.                           |
| Publish a stable CLI        | Dispatch promotion at an existing tested beta tag              | The beta's source commit is rebuilt and published under the stable tag. |
| Resume a failed promotion   | Re-run or re-dispatch the same beta after inspecting the draft | An unpublished draft can be resumed and its assets replaced.            |

The private CLI `package.json` uses a development sentinel and never selects a
binary version. If a release owner needs an intentional minor or major version,
dispatch an explicitly versioned beta, verify it, and promote that exact beta.

## Changeset Rule

Record each user-visible CLI change as a changeset that targets only `@composio/cli`,
in a file named `.changeset/cli-*.md`. SDK releases and canaries leave these pending.
The bump type only groups the note in the changelog; the release tag, not the
changeset, decides the CLI version.

After a stable promotion, the changelog workflow reads the CLI changesets in the
tree of each published stable tag (and the `## Unreleased` notes of tags cut before
CLI changesets). Its PR files the notes a release shipped under that version in
`ts/packages/cli/CHANGELOG.md`, adds them to the public docs changelog with the
release's publication date, and deletes the consumed changesets. If that PR was
missed, dispatch `cli.changelog.yml` on `next` to regenerate it.

Run this guard before handoff:

```bash
pnpm validate:changesets
```

## Inspect Candidates

Use live GitHub state. Do not select a beta from local tags or remembered versions.

```bash
REPOSITORY=ComposioHQ/composio

gh release list \
  --repo "$REPOSITORY" \
  --limit 100 \
  --json tagName,isPrerelease,isDraft,publishedAt \
  --jq '.[] | select(.tagName | startswith("@composio/cli@")) | select(.isPrerelease and (.isDraft | not))'
```

For the chosen candidate, require a published prerelease and inspect its commit and assets:

```bash
BETA_TAG='@composio/cli@0.0.0-beta.000'

gh release view "$BETA_TAG" \
  --repo "$REPOSITORY" \
  --json tagName,isDraft,isPrerelease,publishedAt,targetCommitish,assets \
  --jq '{tagName,isDraft,isPrerelease,publishedAt,targetCommitish,assets:[.assets[] | {name,state}]}'
```

The beta must have `isDraft: false`, `isPrerelease: true`, and the following assets in `uploaded` state:

- `composio-linux-x64.zip` and `composio-linux-x64.tar.xz`
- `composio-linux-aarch64.zip` and `composio-linux-aarch64.tar.xz`
- `composio-darwin-x64.zip` and `composio-darwin-x64.tar.xz`
- `composio-darwin-aarch64.zip` and `composio-darwin-aarch64.tar.xz`
- `composio-windows-x64.zip` (experimental: included when the `Windows x64` job passed)
- `composio-windows-aarch64.zip` (experimental: included when the `Windows ARM64` job passed)
- `composio-skill.zip`
- `checksums.txt`

A failed Windows architecture does not block the other platforms. Its archive is omitted before checksum generation and removed from a resumed draft. Older betas may have no ARM64 archive. Confirm the per-architecture native job results rather than assuming both exist.

Find the beta workflow run by its target commit and require it to be green, including the reusable installation-test jobs:

```bash
TARGET_COMMIT='replace-with-targetCommitish'

gh run list \
  --repo "$REPOSITORY" \
  --workflow build-cli-binaries.yml \
  --commit "$TARGET_COMMIT" \
  --limit 10
```

If the user asked for a stable release without naming a beta, show the candidate and stop for confirmation before dispatching.

## Build A Manual Beta

Use this only when an explicit beta build is requested. The selected ref
supplies both the workflow definition and source commit. Omit `version` for the
normal next-patch beta, or provide an exact `major.minor.patch` base for an
intentional minor or major release.

```bash
SOURCE_BRANCH='replace-with-branch'

gh workflow run build-cli-binaries.yml \
  --repo "$REPOSITORY" \
  --ref "$SOURCE_BRANCH" \
  --raw-field action=build-beta
```

For an intentional minor or major, add a version newer than the latest stable:

```bash
gh workflow run build-cli-binaries.yml \
  --repo "$REPOSITORY" \
  --ref "$SOURCE_BRANCH" \
  --raw-field action=build-beta \
  --raw-field version=0.3.0
```

Watch the returned run through publication and installation tests. A beta is not a stable release.

## Promote A Beta To Stable

Derive the stable tag by removing the beta suffix, then ensure no published stable release already exists:

```bash
STABLE_TAG="${BETA_TAG%%-beta.*}"

gh release view "$STABLE_TAG" --repo "$REPOSITORY" --json tagName,isDraft,isPrerelease,publishedAt
```

- If the stable tag is absent, promotion may proceed.
- If it is a draft, the promotion can resume it.
- If it is already published, stop. Never overwrite a published release.

Dispatch the workflow at the beta tag. The selected ref supplies the immutable source commit, and the workflow verifies that it matches the beta release before rebuilding:

```bash
gh workflow run build-cli-binaries.yml \
  --repo "$REPOSITORY" \
  --ref "$BETA_TAG" \
  --raw-field action=promote-stable
```

Use the returned URL when available. Otherwise identify the new dispatch, verify its creation time and actor, then watch it:

```bash
gh run list \
  --repo "$REPOSITORY" \
  --workflow build-cli-binaries.yml \
  --event workflow_dispatch \
  --commit "$TARGET_COMMIT" \
  --limit 5

gh run watch RUN_ID --repo "$REPOSITORY" --compact --exit-status
```

## Verify Completion

Do not call the release complete until all of these are true:

1. `Build CLI Binaries` completed successfully.
2. The stable release is published with `isDraft: false` and `isPrerelease: false`.
3. The four Linux/macOS archives, skill bundle and checksums are uploaded, plus each independently verified Windows archive. There are six to eight assets.
4. The workflow's installation-test matrix passed.
5. **Update CLI Changelog** opened or updated the bot PR for the package and public changelogs, which also deletes the consumed `.changeset/cli-*.md` files. After the PR merges and deploys, verify the public entry on the docs site.

```bash
gh release view "$STABLE_TAG" \
  --repo "$REPOSITORY" \
  --json tagName,isDraft,isPrerelease,publishedAt,targetCommitish,assets \
  --jq '{tagName,isDraft,isPrerelease,publishedAt,targetCommitish,assets:[.assets[] | {name,state}]}'
```

Report the stable tag, promoted beta, target commit, workflow URL, asset count and state, and installation result.

## Failure Recovery

- **Build matrix failed:** no release should publish. Fix the source, produce a new beta, and promote that candidate.
- **Draft exists, publish did not finish:** inspect the failure, then re-run or re-dispatch the same beta. Draft assets are safely replaced with `--clobber`.
- **Duplicate run says the release is already published:** this is an intentional safety failure. Verify the published release and stop the duplicate.
- **Installation failed after publication:** do not mutate the published tag. Fix forward through a new beta and the next stable patch.
- **SDK release says `@composio/cli` is not an SDK release target:** a changeset targets the CLI and an SDK package together. Split it into an SDK changeset and a `.changeset/cli-*.md` one, then run `pnpm validate:changesets`.

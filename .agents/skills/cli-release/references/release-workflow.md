# CLI Release Workflow

## Contents

- [Sources Of Truth](#sources-of-truth)
- [Choose The Path](#choose-the-path)
- [Changeset Rule](#changeset-rule)
- [Inspect Candidates](#inspect-candidates)
- [Build A Manual Beta](#build-a-manual-beta)
- [Promote A Beta To Stable](#promote-a-beta-to-stable)
- [Approve A Stable Run](#approve-a-stable-run)
- [Urgent Promotion](#urgent-promotion)
- [Withdraw A Stable Release](#withdraw-a-stable-release)
- [Verify Completion](#verify-completion)
- [Failure Recovery](#failure-recovery)

## Sources Of Truth

- `.github/workflows/build-cli-binaries.yml` owns beta and stable GitHub Releases, their signed manifests, and the withdraw action.
- `.github/scripts/cli-release/resolve-release-target.sh` decides the tag, the source commit (`build_sha`) and the soak.
- `.github/scripts/cli-release/verify-assets.sh` defines the required asset set.
- `.github/scripts/cli-release/sign-release-manifest.sh` checks and signs `cli-release-manifest.txt`, and only the copy whose SHA-256 the draft job recorded as a job output; `check-signed-assets.sh` compares the draft's assets with it before publishing.
- `.github/scripts/cli-release/update-release-metadata.sh` writes `stable-index.txt`, its signature and `latest.txt` on the `cli-release-metadata` branch.
- `ts/packages/cli/release-keys.pem` pins the beta, stable and recovery public keys. `references/release-signing.md` covers the environments, keys, App and rulesets behind them.
- `ts/packages/cli/scripts/upgrade-from-release.ts` checks that the latest stable release can `composio upgrade` to the new ZIP. It runs in the `upgrade-check` job, one leg per platform that can run its binary (all but linux-arm64), after the draft job uploaded the archives to the draft release. That job executes a published binary this run did not build, which may be unauthenticated, so it holds a read-only token, uses no cache and uploads nothing, and nothing it could replace ships: the signers take only the manifest the draft job wrote, and the publish jobs compare the signed manifest with the draft's own assets. The script takes the latest release from the signed stable index once one is published and refuses a release whose manifest fails verification; a release published before signing gets only its own `checksums.txt` check and a warning. Signing and publishing wait for every leg to pass, so a failed check leaves an unpublished draft. Add `--tar-xz <archive>` to verify that the candidate also upgrades from the checksummed Unix pilot asset. Run it locally (`pnpm --filter @composio/cli test:upgrade-from-release --archive <zip> --to <tag>`) after changing what an archive contains or how `upgrade` validates it.
- `.github/workflows/cli.test-installation.yml` validates installers after publication.
- `.github/workflows/cli.changelog.yml` opens one PR for the package and public changelogs as the SDK release App after a successful promotion.
- `.changeset/cli-*.md` changesets hold the notes for the next stable release.

`sdk.release.yml` owns stable and beta Python/TypeScript publication from `next`. CLI binary releases use their own workflow.

Every dispatch runs from `next`. `prepare` refuses any other ref, because only `next` can reach the signing environments:

| Job                        | Environment          | Holds                                      |
| -------------------------- | -------------------- | ------------------------------------------ |
| `Sign beta manifest`       | `cli-release`        | `CLI_RELEASE_BETA_SIGNING_KEY`             |
| `Review stable release`    | `cli-release-review` | Read access to the run's review history    |
| `Sign and publish stable`  | `cli-release-stable` | the stable key and the release App         |
| `Withdraw stable release`  | `cli-release-stable` | the stable key and the release App         |
| `Publish beta`, all others | none                 | `GITHUB_TOKEN`, which never signs anything |

## Choose The Path

| Goal                         | Path                                                                  | Result                                                                                        |
| ---------------------------- | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Ship an ordinary CLI change  | Merge the reviewed PR to `next`                                       | The push builds and signs a rolling beta automatically.                                       |
| Build a beta with a version  | Dispatch `build-beta` from `next` with `version`                      | A signed prerelease is built from `next`'s head commit.                                       |
| Publish a stable CLI         | Dispatch `promote-stable` from `next` with `tag` set to a tested beta | The workflow rebuilds the beta's commit. A verified admin's dispatch authorizes promotion.    |
| Ship a fix for a bad release | The same promotion with `urgent=true`                                 | The manifest waives the 48-hour soak, so background updaters take it at once.                 |
| Stop a bad stable release    | Dispatch `withdraw-stable` from `next` with `tag` set to the stable   | After a reviewer approves, the signed index drops it and `latest.txt` names the previous one. |
| Resume a failed promotion    | Re-run or re-dispatch the same beta after inspecting the draft        | An unpublished draft can be resumed and its assets replaced.                                  |

A beta can't be built from a feature branch: it could not be signed, so every client would refuse it. Merge the change to `next` first.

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
release's publication date, and deletes the consumed changesets. Merging this
PR alone doesn't start another beta. If the PR is missing, dispatch
`cli.changelog.yml` on `next` to regenerate it.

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
- `cli-release-manifest.txt` and `cli-release-manifest.txt.sig`

A failed Windows architecture does not block the other platforms. Its archive is omitted before checksum generation and removed from a resumed draft. Older betas may have no ARM64 archive. Confirm the per-architecture native job results rather than assuming both exist.

The promotion rebuilds the beta's commit, so the beta's own manifest isn't reused. A beta built before signing existed has no manifest; it can still be promoted, and the stable release gets one.

The beta's commit must be on `next`'s first-parent history from the dispatch commit: the line of commits `next` moved along, not the branches merged into it. Every beta built by a push to `next` qualifies. A commit inside a merged pull request branch is an ancestor of `next` but not on that history, so `prepare` refuses it. `prepare` also refuses a beta whose release is not a prerelease, or whose tag and release disagree about the commit. It reads the history from a full-history checkout and refuses to decide from a shallow one.

The workflow sets `cache-mode: none`, so no job in it, nor the Windows workflow it calls, restores or saves a cache. A promotion runs code from the beta's commit, and a cache saved from that code would land in `next`'s scope.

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

Use this only when an explicit beta build is requested. It builds `next`'s head
commit. Omit `version` for the normal next-patch beta, or provide an exact
`major.minor.patch` base for an intentional minor or major release.

```bash
gh workflow run build-cli-binaries.yml \
  --repo "$REPOSITORY" \
  --ref next \
  -f action=build-beta
```

For an intentional minor or major, add a version newer than the latest stable:

```bash
gh workflow run build-cli-binaries.yml \
  --repo "$REPOSITORY" \
  --ref next \
  -f action=build-beta \
  -f version=0.3.0
```

Watch the returned run through signing, publication and installation tests. A beta is not a stable release.

## Promote A Beta To Stable

Derive the stable tag by removing the beta suffix, then ensure no published stable release already exists:

```bash
STABLE_TAG="${BETA_TAG%%-beta.*}"

gh release view "$STABLE_TAG" --repo "$REPOSITORY" --json tagName,isDraft,isPrerelease,publishedAt
```

- If the stable tag is absent, promotion may proceed.
- If it is a draft, the promotion can resume it.
- If it is already published, stop. Never overwrite a published release.

Dispatch from `next` and name the beta in the `tag` input. `prepare` resolves the beta's commit and every build job checks out that commit, not `next`'s head:

```bash
gh workflow run build-cli-binaries.yml \
  --repo "$REPOSITORY" \
  --ref next \
  -f action=promote-stable \
  -f tag="$BETA_TAG"
```

Use the returned URL when available. Otherwise identify the new dispatch on `next`, verify its creation time and actor, then watch it:

```bash
gh run list \
  --repo "$REPOSITORY" \
  --workflow build-cli-binaries.yml \
  --event workflow_dispatch \
  --branch next \
  --user "$(gh api user --jq .login)" \
  --limit 5

gh run watch RUN_ID --repo "$REPOSITORY" --compact --exit-status
```

The workflow builds the draft and tests upgrades. When a repository admin dispatches the promotion, it checks the account ID and current permission at dispatch and again before signing. Other promotions pause at **Review stable release**. A failed initial lookup also requires review.

**Sign and publish stable** signs the manifest, verifies the draft assets, publishes with the release App, then signs a new `stable-index.txt` listing this version first. With `soak_hours 48`, background updaters wait two days. `composio upgrade` and fresh installs take it at once.

Promotions run one at a time: every `promote-stable` run shares one concurrency group, so a second dispatch waits until the first is published or rejected. GitHub keeps only one waiting run per group, so a third dispatch cancels the second while it waits.

## Approve A Stable Run

All withdrawals and promotions without a verified admin require review. Check the action, tag and target commit. A reviewer of `cli-release-review` approves on the run page (**Review deployments**) or with the API. An agent reports the run URL and never approves.

```bash
ENV_ID=$(gh api "repos/$REPOSITORY/environments/cli-release-review" --jq .id)

gh api "repos/$REPOSITORY/actions/runs/RUN_ID/pending_deployments" \
  --jq '.[] | {environment: .environment.name, current_user_can_approve}'

gh api -X POST "repos/$REPOSITORY/actions/runs/RUN_ID/pending_deployments" \
  -F "environment_ids[]=$ENV_ID" \
  -f state=approved \
  -f comment="Promote $BETA_TAG"
```

Reject with `-f state=rejected` to stop the run before anything is signed. A rejected promotion leaves an unpublished draft, which the next promotion of the same beta resumes.

## Urgent Promotion

Use `urgent=true` for a release that fixes a bad or withdrawn stable, or a security fix. The manifest then says `soak_hours 0`, so background updaters take the release on their next check. The same approval rules apply.

```bash
gh workflow run build-cli-binaries.yml \
  --repo "$REPOSITORY" \
  --ref next \
  -f action=promote-stable \
  -f tag="$BETA_TAG" \
  -f urgent=true
```

`urgent` is refused with any other action. Check the signed manifest says `soak_hours 0` after publication (see [Verify Completion](#verify-completion)).

## Withdraw A Stable Release

Withdraw a published stable release that must not reach more machines. Confirm the exact tag with the user first.

```bash
WITHDRAW_TAG='@composio/cli@0.0.0'

gh workflow run build-cli-binaries.yml \
  --repo "$REPOSITORY" \
  --ref next \
  -f action=withdraw-stable \
  -f tag="$WITHDRAW_TAG"
```

After a reviewer approves, **Withdraw stable release**:

1. signs a new `stable-index.txt` without the tag, at a higher `sequence`, so background updaters, `composio upgrade` and fresh installs stop resolving it as latest
2. points `latest.txt` at the next stable release in the index, for clients that predate the index
3. adds the version to `withdrawn.txt` on `cli-release-metadata` in the same commit, so a re-run of its promotion fails instead of listing it again
4. marks the GitHub release as a prerelease; immutable releases may refuse this, which the job reports as a warning, and the first two steps already stop every lookup of "latest". Betas cut afterwards are still numbered above the withdrawn version.

It refuses to withdraw the only release in the index. It shares a concurrency group with stable publication, so the two never write the index at once.

Machines that already installed the withdrawn release keep it, because the background updater only moves forward. Fix forward: merge the fix, then promote its beta with `urgent=true`. Until then, users can run `composio upgrade <previous version>`.

Verify the withdrawal (raw.githubusercontent.com may serve the old copy for a few minutes):

```bash
curl -fsSL https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata/stable-index.txt
curl -fsSL https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata/latest.txt
gh release view "$WITHDRAW_TAG" --repo "$REPOSITORY" --json isPrerelease
```

The index must no longer list the version and its `sequence` must have grown.

## Verify Completion

Do not call the release complete until all of these are true:

1. `Build CLI Binaries` completed successfully.
2. The stable release is published with `isDraft: false` and `isPrerelease: false`.
3. The eight Linux/macOS archives (ZIP and `tar.xz`), skill bundle, checksums, manifest and manifest signature are uploaded, plus each independently verified Windows archive. There are 12 to 14 assets.
4. The manifest verifies with the pinned key for its channel, names the release's version and channel, and has the expected `soak_hours`.
5. For a stable release, `stable-index.txt` lists it first, its signature verifies, and `latest.txt` names it.
6. The workflow's installation-test matrix passed.
7. **Update CLI Changelog** opened or updated the bot PR for the package and public changelogs, which also deletes the consumed `.changeset/cli-*.md` files. After the PR merges and deploys, verify the public entry on the docs site.

```bash
gh release view "$STABLE_TAG" \
  --repo "$REPOSITORY" \
  --json tagName,isDraft,isPrerelease,publishedAt,targetCommitish,assets \
  --jq '{tagName,isDraft,isPrerelease,publishedAt,targetCommitish,assets:[.assets[] | {name,state}]}'
```

Check the signatures from a checkout of `next`, against the pinned keys. Use `ROLE=beta` for a beta:

```bash
ROLE=stable
work=$(mktemp -d)
awk -v role="$ROLE" '$0 == "# role " role { grab = 1; next } grab { print } grab && /^-----END/ { exit }' \
  ts/packages/cli/release-keys.pem >"$work/key.pem"

gh release download "$STABLE_TAG" --repo "$REPOSITORY" --dir "$work" \
  --pattern cli-release-manifest.txt --pattern cli-release-manifest.txt.sig
openssl dgst -sha256 -verify "$work/key.pem" \
  -signature "$work/cli-release-manifest.txt.sig" "$work/cli-release-manifest.txt"
cat "$work/cli-release-manifest.txt"

metadata=https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata
curl -fsSL "$metadata/stable-index.txt" -o "$work/stable-index.txt"
curl -fsSL "$metadata/stable-index.txt.sig" -o "$work/stable-index.txt.sig"
openssl dgst -sha256 -verify "$work/key.pem" \
  -signature "$work/stable-index.txt.sig" "$work/stable-index.txt"
cat "$work/stable-index.txt"
curl -fsSL "$metadata/latest.txt"
rm -rf "$work"
```

Each `openssl` call must print `Verified OK`. A release or index signed with the offline recovery key verifies with `ROLE=recovery` instead.

Report the stable tag, promoted beta, target commit, workflow URL, dispatching admin or reviewer, asset count and state, signature result, `soak_hours`, and installation result.

## Failure Recovery

- **Build matrix failed:** no release should publish. Fix the source, produce a new beta, and promote that candidate.
- **Draft exists, publish did not finish:** inspect the failure, then re-run or re-dispatch the same beta. Draft assets are safely replaced with `--clobber`, and the old manifest is dropped so only a signature from the new run ships.
- **Duplicate run says the release is already published:** this is an intentional safety failure. Verify the published release and stop the duplicate. A re-run of **Sign and publish stable** after publication only updates the stable index, and refuses a release that was withdrawn since.
- **`must be dispatched from next`:** re-dispatch with `--ref next` and the tag in the `tag` input.
- **`is not on next's first-parent history`:** the beta was not built from a push to `next`: its commit is outside `next`, ahead of the dispatch commit, or inside a merged branch. Promote the beta that the push of the merge built.
- **`the checkout is shallow or not a git repository`:** the `prepare` checkout lost its full history. Restore `fetch-depth: 0` on that checkout.
- **`The signing key does not match the <role> key pinned`:** the environment secret and `ts/packages/cli/release-keys.pem` disagree, usually mid-rotation. Finish the steps in `references/release-signing.md`, then re-run the job.
- **Review or signing waits unexpectedly.** Check the pending environment and the settings in `references/release-signing.md`. A missing `cli-release-review` rule fails the review check. A reviewer on `cli-release-stable` prompts even for admins.
- **Admin recheck fails.** A partial rerun can reuse the original admin decision. The same admin must still have access and start that rerun. For an unpublished draft, dispatch the same beta again to reevaluate the request.
- **The existing stable index doesn't verify, or is older than one the branch already held:** someone pushed `cli-release-metadata` without the stable key, or replayed an old index. Publish and withdraw stop without signing. Restore the last signed `stable-index.txt` and `.sig` from the branch history, check them with the commands in [Verify Completion](#verify-completion), and re-run the job.
- **`Push to cli-release-metadata was rejected`:** another run changed the index after this one read it. Re-run the failed job; it reads the new index and applies its change on top.
- **`Refusing to withdraw ... the only release in the stable index`:** publish a fixed stable first, then withdraw.
- **`... was withdrawn, so it is not listed in the stable index again`:** a re-run of a withdrawn release's publish job. Stop unless the release must deliberately come back; then an admin deletes its line from `withdrawn.txt` on `cli-release-metadata` and re-runs the job.
- **Installation failed after publication:** do not mutate the published tag. Withdraw the release if machines must not take it, then fix forward through a new beta and an urgent promotion.
- **SDK release says `@composio/cli` is not an SDK release target:** a changeset targets the CLI and an SDK package together. Split it into an SDK changeset and a `.changeset/cli-*.md` one, then run `pnpm validate:changesets`.

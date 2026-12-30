# SDK releases

The TypeScript SDK (`@composio/core`, `@composio/slim` and the `@composio/*` providers on npm) and the Python SDK (`composio` and the `composio-*` providers on PyPI) ship on three channels. All three publish from `next` through GitHub Actions with trusted publishing (OIDC). No person or workflow holds an npm or PyPI token.

## Channels

| Channel  | What it contains                                      | How it gets published                                                        | npm                           | PyPI                               |
| -------- | ----------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------- | ---------------------------------- |
| `latest` | A reviewed release that consumes the changesets       | `sdk.release.yml`: request, release PR, approval, merge, tag, publish        | `npm i @composio/core`        | `pip install composio`             |
| `beta`   | A reviewed preview that leaves the changesets pending | `sdk.release.yml` with channel `beta`, same gate as `latest`                 | `npm i @composio/core@beta`   | `pip install composio==X.Y.ZbN`    |
| `canary` | Whatever `next` contains after a merge                | `sdk.release.canary.yml`, automatically on every merge that changes SDK code | `npm i @composio/core@canary` | `pip install composio==X.Y.Z.devN` |

- `X.Y.Z` is the version the pending changesets would release, or the next patch when none are pending. A beta adds `-beta.N` on npm and `bN` on PyPI. A canary adds `-canary.N` on npm and `.devN` on PyPI.
- Every beta and canary publishes `@composio/core`, `@composio/slim` and every provider from the same run. Each package keeps its own `X.Y.Z` and shares only the suffix, for example `@composio/core@0.29.0-canary.412` with `@composio/openai@0.11.1-canary.412`. Install providers by channel, not by core's version: `npm i @composio/core@canary @composio/openai@canary`. A core prerelease does not satisfy a stable provider's peer range.
- PyPI has no channel tags, so pin the exact version. `pip install --pre composio` installs the highest prerelease, and PEP 440 sorts `X.Y.Z.devN` before `X.Y.ZbN`, so it returns the beta whenever one exists for the same `X.Y.Z`. `pip index versions composio --pre` lists the published versions.
- A Python canary publishes only `composio`. Python providers accept it because their `composio` ranges are open.
- With uv, pin the same way: `uv add composio==X.Y.Z.devN`.
- A major version ships as betas from `next` until its stable release. There is no long-lived prerelease branch.
- The CLI is not on npm. Its per-merge GitHub Release builds are named `-beta.N` but match a canary here. See [Release CLI binaries](#release-cli-binaries).

## What a contributor needs

- To add a release note: `pnpm changeset` (see [Add a release note](#add-a-release-note)). Nothing else.
- To request a stable release or a beta: an active ComposioHQ membership. Repository writers can also dispatch the workflow with an authenticated GitHub CLI (`gh auth login`).
- To approve a release PR: repository write permission, and not being its requester unless you hold repository `admin`.
- To change trusted publishers, environments or rulesets: npm package owner with account 2FA (npm 11.15 or later for `npm trust`), PyPI project owner, and repository admin. See [Owner setup](#owner-setup).

## Stable releases and betas

`sdk.release.yml` releases the TypeScript SDK, the Python SDK, or both. A member requests the release, the bot opens one release PR, a reviewer approves it, and a person merges it. The workflow then publishes the files the PR checked, checks that users get exactly those files, and, for a stable release, opens a docs PR that pins the released versions.

```text
request (issue or dispatch) → release PR (bot) → candidate checks → approve → merge
  → tag sdk-release/<id> → publish npm + PyPI → verify → docs pin PR (stable)
```

## Release states

The request issue always shows where the release is: one status comment that the bot edits in place, and one `sdk-release:<state>` label. `scripts/sdk-release/state.ts` lists every state and which stage can end in it.

| State         | Meaning                                                                                                       | Issue  |
| ------------- | ------------------------------------------------------------------------------------------------------------- | ------ |
| `in-review`   | The release PR is open.                                                                                       | open   |
| `publishing`  | The merged PR is tagged; the tag run is publishing.                                                           | open   |
| `published`   | Every planned package is on its registry.                                                                     | closed |
| `failed`      | A job failed or was cancelled. **Re-run failed jobs** resumes it.                                             | open   |
| `needs-input` | The request form could not be read.                                                                           | closed |
| `waiting`     | Another release PR is open. Request again after it finishes.                                                  | closed |
| `blocked`     | A release merged into `next` but was never tagged. See [Recover a failed release](#recover-a-failed-release). | closed |
| `empty`       | No pending changesets for the selected languages.                                                             | closed |
| `abandoned`   | The release PR closed without merging. No workflow runs on that, so close the request issue by hand.          | closed |
| `refused`     | The release PR merged but failed the gate. See [Recover a failed release](#recover-a-failed-release).         | closed |

## Request

1. Open a GitHub issue with the **SDK release** form. Every active ComposioHQ member can use it, including members with repository Read access. Repository writers can instead run **SDK release** on `next` in Actions.
2. Choose the channel: `stable`, or `beta` for a preview.
3. Leave each language at `auto` to follow its changesets, or choose `patch`, `minor`, `major`, or `skip`. An explicit bump with no changesets creates a maintenance release; `auto` with no changesets ends as `empty`.

For a stable release, the bot plans versions on the current `next`, regenerates the SDK reference docs, writes the package changelogs and one docs changelog entry, and opens the release PR. Later `next` commits wait for the next release. Only one release PR is open at a time, across both channels.

### Betas

A beta goes through the same release PR, approval, gate and tag as a stable release. Only its versions and npm dist-tag differ:

- Its versions are the ones the pending changesets would release, suffixed with the planning run: `0.29.0-beta.<run>` on npm and `0.29.0b<run>` on PyPI. Core, slim and every provider release together in both languages.
- Its release PR commits only `.github/sdk-release-plan.json`. The candidate checks apply the versions where they build, so `next` keeps its stable versions and every changeset stays pending for the stable release.
- npm publishes it under the `beta` dist-tag and never moves `latest`. pip and uv install it only with `--pre` or an exact pin.
- It needs no docs check, writes no changelog and opens no docs pin PR.

## Review and approve

The release PR description lists each package's old and new version, the changesets it consumes or leaves for later, and links to the changelogs and regenerated references. It names the requester, who may approve only with repository admin permission.

1. Wait for the `SDK candidate (<language>)` and `SDK candidate smoke (<language>)` checks. The first builds the exact files that will be published. The second installs them in a clean project like a user would; for Python it also tests the new core with the latest published providers. A stable release also runs `SDK candidate docs`: it installs the docs against the candidate packages through a job-local registry, then runs the docs lint, type, snippet and build checks, so a guide that breaks against the new SDK blocks the release. Every release, stable or beta, also runs `SDK candidate reference`: it compiles the TypeScript SDK reference that ships in the `@composio/core` tarball under `dist/docs` against that candidate and checks the packed pages match the repository; a release without a core candidate passes it without work. The ordinary docs checks skip release PRs.
2. A repository writer other than the PR author approves the head. If you requested the release, you may approve it only while you have repository `admin` permission. The gate checks your current permission through GitHub when tagging or re-gating; `write` and `maintain` permission do not qualify for this exception. Any writer's outstanding change request still blocks the release.

Do not push to the release branch. The tag step accepts only the bot's commit, so a pushed commit (including **Update branch**) makes the merge fail the gate. To change the notes, fix the changesets on `next`, close the release PR, and request a new release.

## Merge and publish

A person merges the approved, green release PR under normal `next` protection. When the merge lands on `next`, the push starts the `tag` job. It runs the gate as `next` had it before the merge, finds the release from the plan the merge committed, and checks that the head is the bot's commit, the approval, and the candidate checks (plus `SDK candidate reference`, and `SDK candidate docs` for a stable release), then tags the head `sdk-release/<id>`. If the gate refuses the release it creates no tag and comments on the PR; [Recover a failed release](#recover-a-failed-release) says what to do next. Closing the release PR without merging abandons the release; close its request issue too. The `tag` job used to start from `pull_request_target`, which GitHub blocks on public repositories by default since 2026-12-02.

The tag run then:

1. Pins the candidate artifacts built on the release PR by ID and digest. It never rebuilds.
2. Logs in to npm through trusted publishing for every planned package and prints npm's answer for each. If npm refuses any package, the job fails before uploading anything and names the package and npm's reason. See [npm trusted publishing](#npm-trusted-publishing).
3. Uploads only the files npm and PyPI are missing. An existing file with identical bytes is accepted; different bytes stop the run with a conflict. npm versions are uploaded under a release-only dist-tag. npm scans each new version before serving it, which takes about 5 to 15 minutes, so the job polls with backoff for up to 20 minutes for each upload to become visible and for its provenance; a re-run during the scan does not upload again. Once every upload is visible and each tarball's provenance names `sdk.release.yml` at this release's tag and describes the reviewed bytes, the channel's tag (`latest` or `beta`) moves forward and the release-only tag is removed. A failed provenance check leaves the channel tag where it was.
4. Checks what users get: `npm audit signatures` passes on a fresh install, each PyPI file is attested by `sdk.release.yml` in `pypi-release`, and `pypi-attestations` verifies the signature.
5. For a stable release, creates a GitHub Release for each published package, once its registry job has verified it. TypeScript packages are tagged `<package>@<version>` and the Python train `py@<version>`, at the release tag's commit. Each body is the package's changelog section for that version. A release that already exists is left alone, and none becomes the repository's latest release, which stays the CLI's. A beta gets none. If this job fails, the request issue still says Published, with a note to re-run the failed jobs.
6. For a stable release, opens a docs PR that pins the released npm versions in `docs/package.json` and `docs/bun.lock`. Merging that PR after its checks pass is what makes twoslash type-check the docs against the released types. The `docs-merge` job waits until every check on the bot's commit has passed and no new check has appeared for a minute, then approves the commit with the docs approver App and squash-merges it. It leaves the PR for a person to review if a check fails, the checks run past an hour, the PR changes files other than the pins and reference snapshots, or someone else pushes to it. If the merge still fails, the bot dismisses the automatic approval, or closes the PR when it cannot. Without the approver App (see [Owner setup](#owner-setup)), the PR waits for a person to approve and merge it.

The last job of each stage shows the outcome on the request issue, including failed and cancelled jobs.

## Canaries

`sdk.release.canary.yml` runs on every push to `next` that changes `ts/packages` (except the CLI), `python`, `.changeset` (except CLI notes) or `scripts/sdk-release`. Nobody requests or approves it. The review of the merged PR is the review.

1. A build job with no credentials plans the canary versions in its checkout, builds the npm tarballs and the `composio` wheel and sdist, and installs them in a clean project like a user would. It commits nothing.
2. The npm job publishes the tarballs with provenance under `canary` through the `npm-canary` environment. It checks that provenance names `sdk.release.canary.yml` on `refs/heads/next`, and fails if `latest` or `beta` moved.
3. The PyPI job uploads the `composio` files through the `pypi-canary` environment and checks their attestations.

Runs queue and never cancel each other, so an older run cannot move `canary` back. **Re-run failed jobs** is safe: versions that are already published are skipped. To publish a canary without a merge, run **SDK release canary** on `next` in Actions.

## Recover a failed release

Pick the row that matches what happened.

| Situation                                                                           | Action                                                                              |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| The tag job failed on a GitHub error (5xx, timeout, rate limit)                     | Open the run and choose **Re-run failed jobs**. Creating the tag is safe to repeat. |
| The gate refused the release because of a bug in the gate, now fixed on `next`      | Run **SDK release** on `next` in Actions with action `regate`.                      |
| The gate refused the release because the release was wrong (approval, checks, head) | Revert the release PR on `next`, fix the cause, then request the release again.     |
| The candidate artifacts expired (30 days after the candidate build)                 | Revert the release PR on `next`, then request the release again.                    |
| The tag exists but publishing failed                                                | Open the tag run and choose **Re-run failed jobs**.                                 |

A re-run of the tag job runs the gate as `next` had it before the merge, so it repeats a gate bug. `regate` runs the gate as `next` has it now. It finds the release from the plan `next` carries and its release PR from the branch name, so it cannot be pointed at another PR or commit, and it applies exactly the same checks: the bot's head, an eligible approval of that head, and green candidate checks. It tags the reviewed head if the release passes, does nothing if that tag already exists, and shares a concurrency group with the tag job. The new tag starts publishing as usual, and the request issue reopens.

A re-run of the tag run publishes the same pinned files, skips files already published, and uploads the rest. This works while the candidate artifacts exist, 30 days from the candidate build. If a registry already serves different bytes, add changesets for the affected packages on `next` and request a new release. It plans from the versions in `next`, so the unpublished versions are skipped and the packages move to the next version.

While a merged release is untagged, new requests end as `blocked`. Recover it first.

### GitHub incidents

Before reopening a PR whose checks never started, or re-running jobs that failed on GitHub errors, check [githubstatus.com](https://www.githubstatus.com). During an Actions incident, runs start late or not at all; wait for the incident to resolve, then re-run. On 2026-11-09, the docs pin PR started no checks because of an Actions incident, not a workflow defect.

### npm trusted publishing

npm publishing logs in with the GitHub OIDC token, never a stored npm token. The job checks the login for every planned package before uploading and prints npm's answer for each.

- **`refused ... (404)` or `ENEEDAUTH`:** the package has no trusted publisher matching repository `ComposioHQ/composio`, workflow `sdk.release.yml`, environment `npm-release` (for a canary, `sdk.release.canary.yml` and `npm-canary`), or npm dropped it. npm drops a new trusted publisher that has not published within 2 days. Fix it on npmjs.com → package → Settings → Trusted publishing, then re-run the failed jobs.
- **`This trusted publisher cannot manage dist-tags`:** enable **Allow npm dist-tag** on the same settings page, then re-run the failed jobs. The npm CLI cannot change this setting; only the website can.
- Check a package's publishers with `npm trust list <package>` (needs a maintainer login with 2FA).

## Verify a release yourself

Anyone can check that a published version came from this workflow:

```bash
# npm: registry signatures and provenance of an installed version
npm install @composio/core@0.29.0 && npm audit signatures
# PyPI: the PEP 740 attestation of a published file
uvx pypi-attestations verify pypi --repository https://github.com/ComposioHQ/composio \
  https://files.pythonhosted.org/.../composio-0.29.0-py3-none-any.whl
```

## Add a release note

Run from the repository root:

```bash
pnpm changeset
```

Select every affected published TypeScript package and/or the private `@composio/python-sdk` marker. The marker versions the Python core and all supported providers together; it is never published to npm. TypeScript core and slim move together, while providers keep independent versions.

One changeset can cover both languages:

```markdown
---
'@composio/core': minor
'@composio/python-sdk': patch
---

Describe the public behavior and any migration steps.
```

A CLI change gets its own changeset that targets only `@composio/cli`, in a file named `.changeset/cli-*.md`. SDK releases leave it pending; see [Release CLI binaries](#release-cli-binaries).

Put prose types such as `Array<Tool>` in code spans because summaries become MDX. Docs-only, tests-only, and internal tooling changes need no note. If a source change doesn't affect public behavior, add `<!-- sdk-release-note-exempt: explain why public SDK behavior is unchanged -->` (at least 20 characters in the reason) to the PR description.

## Documentation

- The release PR commits the SDK reference docs, generated from the released source, and the docs changelog entry. `Docs - SDK reference drift` regenerates both references on every PR to `next` that changes SDK sources or the generators, so the release PR only changes version strings in them. Changelog snippets are not type-checked, because they may describe APIs released after the docs pins.
- `SDK candidate docs` checks every guide snippet against the release's candidate packages before approval. The docs pin PR then moves the docs to the released npm versions.
- `docs.sdk-change-sync.yml` keeps updating guides for SDK source changes; it no longer touches the version pins.

### Stable SDK reference promotion

The post-publication docs PR carries the npm pins and the reference snapshots for
stable core packages that passed their registry verification jobs. Each language can
advance independently. The tag checkout supplies the reference pages; a fresh
`next` checkout supplies the previous snapshot. Retries leave newer snapshots and
corrections to the same package version in place.

Production uses the Git-tracked snapshots under `docs/sdk-reference-snapshots/`
for both HTML and Markdown. A snapshot stores exactly what production serves: each
page carries a banner naming the package version with the exact install command,
its `PackageInstall` widgets already name that version, and its source links already
point at the manifest's `sourceCommit`. Pinning happens once, when the snapshot is
promoted, so the file a reviewer reads is the file users get. Line numbers in
snapshot pages must therefore match that commit.
Preview builds use the workspace reference. After this workflow
lands, require the **Stable SDK reference** check on `next` so the docs PR must pass
its installed-package checks and production-mode build before it merges.

Promotion never moves backwards. A release may advance the version, and it may also
replace its own first promotion of the same version while that promotion is still
revision 1 — that is how a bad release-tool render is repaired without hand edits.
Once anyone corrects a snapshot, the revision moves past 1 and the release job
stands down: it reports `not ahead of <version> revision <n>` instead of overwriting
the correction.

To correct the current reference between SDK releases, edit the affected snapshot's
pages and run `bun docs/scripts/sdk-reference-snapshot.ts revise <language>` from the
repository root. The command refuses a page that is not frozen — a missing version
banner, an unpinned install command, or a source link back to `next` — then records
the new digest against a bumped revision. CI verifies the new digest against the
current snapshot revision
and checks the pages against the same registry package. Also correct any affected
source example and regenerate the workspace reference so the next release carries
the fix. For immediate rollback, redeploy the previous successful Vercel
deployment and promote a corrected revision through a reviewed PR.

The initial snapshots were generated from the release source at
`sdk-release/44799501018` with the checked generators and corrected examples.
They cover `@composio/core@0.31.0` and `composio==0.34.0`.

## Owner setup

Complete these hosted prerequisites before the first release.

1. Install a dedicated SDK release App with repository Contents, Pull requests, and Issues write, Actions read, and organization Members read. It needs no protection bypass on `next`. Set the `SDK_RELEASE_APP_SLUG` and `SDK_RELEASE_APP_CLIENT_ID` variables. Put `SDK_RELEASE_APP_PRIVATE_KEY` only in the `sdk-release-control` environment, restricted to `next`. Every release job uses this pair, except the post-publish `docs` job: it runs on the release tag, which `sdk-release-control` does not admit, so it opens the docs pin PR with the `RELEASE_BOT_*` pair. Both pairs belong to the same App.
2. Protect `sdk-release/*` tags against creation, update, and deletion, with only this App allowed to bypass. Publishing trusts these tags, so check that an ordinary writer cannot create or move one.
3. Create `npm-release` and `pypi-release` environments that deploy only from `sdk-release/*` tags, and `npm-canary` and `pypi-canary` environments that deploy only from `next`.
4. Register trusted publishers for `.github/workflows/sdk.release.yml` with the `npm-release` environment on every npm package, and with `pypi-release` on every PyPI package. Always set the environment: PyPI treats a publisher without one as matching any environment. On npm, enable **Allow npm dist-tag**, because the publish jobs move `latest`, `beta` or `canary` and remove the release-only tag with `npm dist-tag`. Register within 2 days before the first release through this workflow, because npm drops a new trusted publisher that hasn't published within 2 days. **Allow npm dist-tag** can only be set on the npm website, not with the CLI. Confirm each package with `npm trust list <package>`.
5. Register a second trusted publisher for `.github/workflows/sdk.release.canary.yml` with the `npm-canary` environment on every npm package, and with `pypi-canary` on the `composio` PyPI project. npm allows up to 10 trusted publishers per package. Add them with `npm trust github <package> --repo ComposioHQ/composio --file sdk.release.canary.yml --env npm-canary --allow-publish --yes` from an interactive terminal: npm runs its browser 2FA flow only when stdin and stdout are a terminal, so don't capture its output, and tick the 5-minute 2FA skip on the first approval. npm 11.19's help still says a package takes one publisher, but adding a second works. **Allow npm dist-tag** still needs the website. Then run **SDK release canary** on `next` within 2 days so every new publisher publishes once.
6. Restrict pushes to `sdk-release/batch-*` branches to the App. The tag step refuses heads the App did not commit, so this only prevents confusion.
7. To merge docs promotion PRs automatically, install a second App with only repository Pull requests write; `next` needs an approval from someone other than the PR's author, the SDK release App. Set the `SDK_DOCS_APPROVER_CLIENT_ID` variable, and put `SDK_DOCS_APPROVER_PRIVATE_KEY` only in a `sdk-docs-approval` environment that deploys only from `sdk-release/*` tags. The `docs-merge` job is skipped while the variable is unset.
8. Keep Actions artifact retention at 30 days or more.

### Retire a publisher

A trusted publisher stays able to publish as long as its workflow file can run in this repository. When a workflow stops publishing, revoke its publisher on every npm package (`npm trust list <package>`, then `npm trust revoke --id <id> <package>`, or the website) and on every PyPI project (project → Settings → Publishing), then delete its GitHub environments.

## Release CLI binaries

Anyone with write access to `ComposioHQ/composio` can request a stable CLI
release on demand. Dispatch **Build CLI Binaries** from `next` and name the
exact tested beta tag. GitHub checks the dispatcher's repository admin permission
at the start and again before signing. Other promotions and all withdrawals
require human approval. The signing keys, environments
and withdraw action are described in the
[CLI release signing runbook](../../../.agents/skills/cli-release/references/release-signing.md).

1. Choose a published beta whose build and installation checks passed. Confirm
   that its corresponding stable tag is still unpublished. See the
   [candidate checks in the CLI release playbook](../../../.agents/skills/cli-release/references/release-workflow.md#inspect-candidates).
2. Replace `<tested-beta-tag>` with the full tag, including the `@composio/cli@`
   prefix, and run the workflow with an authenticated GitHub CLI.

   ```sh
   gh workflow run build-cli-binaries.yml --repo ComposioHQ/composio \
     --ref next -f action=promote-stable -f tag='<tested-beta-tag>'
   ```

3. If **Review stable release** waits, ask a reviewer of `cli-release-review`
   to approve it. Watch the run through publication and
   installation tests. Verify the stable GitHub Release, its uploaded assets and
   its signed manifest.
4. Confirm **Update CLI Changelog** opened or updated one PR for both
   `ts/packages/cli/CHANGELOG.md` and the public release entry in
   `docs/content/changelog/`. If the run was missed, dispatch
   `cli.changelog.yml` on `next`.
5. After the bot PR merges and deploys, verify the entry on the docs site.

CLI release notes are `.changeset/cli-*.md` changesets that target only
`@composio/cli`. The changelog PR files the ones a stable release shipped under its
version and deletes them. Never edit `ts/packages/cli/CHANGELOG.md` by hand.

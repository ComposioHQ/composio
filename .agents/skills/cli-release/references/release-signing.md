# CLI Release Signing

## Contents

- [What Is Signed](#what-is-signed)
- [One-Time Setup](#one-time-setup)
- [Verify The Setup](#verify-the-setup)
- [Publish A Key List](#publish-a-key-list)
- [Rotate A CI Key](#rotate-a-ci-key)
- [Replace A Compromised CI Key](#replace-a-compromised-ci-key)
- [Recovery Key](#recovery-key)

## What Is Signed

Every signature is RSA-3072 PKCS#1 v1.5 over SHA-256, as `openssl dgst -sha256 -sign` writes it. `ts/packages/cli/release-keys.pem` pins three public keys, each after a `# role` line:

| Role       | Private half                                             | May sign                                                 |
| ---------- | -------------------------------------------------------- | -------------------------------------------------------- |
| `beta`     | `CLI_RELEASE_BETA_SIGNING_KEY` in `cli-release`          | beta manifests                                           |
| `stable`   | `CLI_RELEASE_STABLE_SIGNING_KEY` in `cli-release-stable` | stable manifests and `stable-index.txt`                  |
| `recovery` | the owner's password manager, never GitHub               | anything, and the only key that signs `release-keys.txt` |

The required role comes from the version: `X.Y.Z-beta.N` needs a beta or recovery signature, and a plain `X.Y.Z` needs a stable or recovery one. A leaked beta key therefore can't vouch for a stable release.

Signed files:

- `cli-release-manifest.txt` and `.sig` on every release: the version, channel, `released_at`, `soak_hours`, and each archive's SHA-256 and size.
- `stable-index.txt` and `.sig` on the `cli-release-metadata` branch: the last 20 stable versions, newest first, under a `sequence` that only grows. `latest.txt` on the same branch names its first entry for older clients.
- `release-keys.txt` and `.sig` on the same branch, written by hand with the recovery key: the current beta and stable public keys. A CLI that can't verify a file with its pinned CI keys reads this list, so a client that missed a rotation still learns the new keys. The installers are fetched fresh from `next` and use only their pinned keys.

The CLI (`ts/packages/cli/src/release-keys.ts`), `install.sh` and `install.ps1` each carry a copy of the pinned keys. `test/release-keys-drift.test.ts`, run by `pnpm test:release-workflow`, fails when a copy differs from `release-keys.pem`.

## One-Time Setup

Run these as a repository admin, from a checkout of `next`, with an authenticated `gh`. Do all of them before the first signed release. Until the real public keys are pinned, every sign job fails with `The signing key does not match the <role> key pinned`.

```bash
REPOSITORY=ComposioHQ/composio
```

### 1. Create The Environments

All three environments admit only the branch `next`. A tag can point to workflow code from any branch. GitHub creates missing environments without rules or secrets.

**Existing installations.** Keep the reviewer on `cli-release-stable` while setting up `cli-release-review` with the same reviewers. Skip the signing environment creation loop. Before removing the old reviewer rule, verify the new workflow is on `next`, the latest push requires approval (step 6), and no earlier promotion or withdrawal can still publish without review. Check active runs and dispatches eligible for rerun. Remove only the reviewer rule from `cli-release-stable`. Keep its `next` policy and both secrets. Restore the rule before reverting the workflow.

**New installations.** Create the two signing environments without reviewers.

```bash
for env in cli-release cli-release-stable; do
  gh api -X PUT "repos/$REPOSITORY/environments/$env" --input - <<'JSON'
{"deployment_branch_policy": {"protected_branches": false, "custom_branch_policies": true}}
JSON
  gh api -X POST "repos/$REPOSITORY/environments/$env/deployment-branch-policies" \
    -f name=next -f type=branch
done
```

**Review environment.** Give `cli-release-review` a required reviewer and no secrets. Replace `REVIEWER_LOGIN`, or use `{"type": "Team", "id": TEAM_ID}` for a team.

```bash
REVIEWER_ID=$(gh api users/REVIEWER_LOGIN --jq .id)

gh api -X PUT "repos/$REPOSITORY/environments/cli-release-review" --input - <<JSON
{
  "reviewers": [{"type": "User", "id": $REVIEWER_ID}],
  "prevent_self_review": false,
  "deployment_branch_policy": {"protected_branches": false, "custom_branch_policies": true}
}
JSON
gh api -X POST "repos/$REPOSITORY/environments/cli-release-review/deployment-branch-policies" \
  -f name=next -f type=branch
```

Set `prevent_self_review` to `true` once two or more people review. The workflow checks the run's approval history for this environment. A missing reviewer rule cannot authorize a new request.

### 2. Generate The Signing Keys

This function writes the private key only inside a temporary directory created under `umask 077`, stores it as an environment secret, prints only the public half, and deletes the directory:

```bash
new_ci_signing_key() (
  set -eu
  umask 077
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$work/key.pem"
  gh secret set "$2" --env "$1" --repo "$REPOSITORY" <"$work/key.pem"
  openssl pkey -in "$work/key.pem" -pubout
)

new_ci_signing_key cli-release CLI_RELEASE_BETA_SIGNING_KEY
new_ci_signing_key cli-release-stable CLI_RELEASE_STABLE_SIGNING_KEY
```

The recovery key never enters GitHub. Generate it, save the private key in your password manager (as a document or secure note holding the whole PEM file) while the prompt waits, then let the directory be deleted:

```bash
(
  set -eu
  umask 077
  work=$(mktemp -d)
  trap 'rm -rf "$work"' EXIT
  openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$work/recovery.pem"
  openssl pkey -in "$work/recovery.pem" -pubout
  printf 'Save %s in the password manager, then press Enter.\n' "$work/recovery.pem"
  read -r _
)
```

Keep the three printed public keys for the next step. Never paste a private key into a PR, chat or issue.

### 3. Pin The Public Keys

In a branch from `next`, put each public key after its `# role` line in `ts/packages/cli/release-keys.pem`, then mirror the file:

- `ts/packages/cli/src/release-keys.ts`: the same text inside the `RELEASE_KEYS_PEM` template literal.
- `install.sh`: the PEM block, `BEGIN` and `END` lines included, inside `COMPOSIO_RELEASE_KEY_BETA='...'`, `COMPOSIO_RELEASE_KEY_STABLE='...'` and `COMPOSIO_RELEASE_KEY_RECOVERY='...'`.
- `install.ps1`: the `$releaseKeys` entries, as base64 big-endian modulus and exponent, because Windows PowerShell can't import a PEM key. This prints the three lines to paste (`genpkey` uses exponent 65537, which is `AQAB`):

```bash
for role in beta stable recovery; do
  modulus=$(awk -v role="$role" '$0 == "# role " role { grab = 1; next } grab { print } grab && /^-----END/ { exit }' \
    ts/packages/cli/release-keys.pem |
    openssl rsa -pubin -noout -modulus | cut -d= -f2 | xxd -r -p | base64 | tr -d '\n')
  printf "        @{ Role = '%s'; Modulus = '%s'; Exponent = 'AQAB' }\n" "$role" "$modulus"
done
```

Check the copies, then open the PR:

```bash
pnpm test:release-workflow
```

The drift test inside it names the copy that differs.

### 4. Give The Release App Its Access

The SDK release App (`sdkrelease`) also releases the CLI: its token is the only credential that creates stable tags and pushes `cli-release-metadata`. The workflow reads its client ID from the repository variable `SDK_RELEASE_APP_CLIENT_ID` and its private key from `SDK_RELEASE_APP_PRIVATE_KEY` in `cli-release-stable`.

```bash
APP_SLUG=$(gh variable get SDK_RELEASE_APP_SLUG --repo "$REPOSITORY")
gh api "apps/$APP_SLUG" --jq '{id, client_id, permissions}'
APP_ID=$(gh api "apps/$APP_SLUG" --jq .id)
```

`permissions.contents` must be `write`. Environment secrets can't be copied out of `sdk-release-control`, so generate a new private key for the App in its settings (**Private keys**, **Generate a private key**). An App can hold several keys, so the SDK release keeps working. Store the downloaded file only in `cli-release-stable`, then delete the download:

```bash
gh secret set SDK_RELEASE_APP_PRIVATE_KEY --env cli-release-stable --repo "$REPOSITORY" <PATH_TO_DOWNLOADED_KEY.pem
```

The SDK release workflows hold the same App, so they could also create a stable CLI tag or push `cli-release-metadata`. Clients still trust only what the stable or recovery key signed, and the stable key never leaves `cli-release-stable`.

### 5. Protect Stable Tags And The Metadata Branch

Both rulesets name the release App as their only bypass actor. Beta tags (`@composio/cli@X.Y.Z-beta.N`) are excluded, because the beta publish job creates them with `GITHUB_TOKEN`.

```bash
gh api -X POST "repos/$REPOSITORY/rulesets" --input - <<JSON
{
  "name": "CLI stable release tags",
  "target": "tag",
  "enforcement": "active",
  "bypass_actors": [{"actor_id": $APP_ID, "actor_type": "Integration", "bypass_mode": "always"}],
  "conditions": {
    "ref_name": {
      "include": ["refs/tags/@composio/cli@*"],
      "exclude": ["refs/tags/@composio/cli@*-*"]
    }
  },
  "rules": [{"type": "creation"}, {"type": "update"}, {"type": "deletion"}]
}
JSON

gh api -X POST "repos/$REPOSITORY/rulesets" --input - <<JSON
{
  "name": "CLI release metadata",
  "target": "branch",
  "enforcement": "active",
  "bypass_actors": [{"actor_id": $APP_ID, "actor_type": "Integration", "bypass_mode": "always"}],
  "conditions": {"ref_name": {"include": ["refs/heads/cli-release-metadata"], "exclude": []}},
  "rules": [{"type": "update"}, {"type": "deletion"}, {"type": "non_fast_forward"}]
}
JSON
```

### 6. Require Approval Of The Most Recent Push

An approval given before someone pushes a workflow change must stop counting. `next` is guarded by both classic branch protection and a repository ruleset, so set it in both:

```bash
gh api -X PATCH "repos/$REPOSITORY/branches/next/protection/required_pull_request_reviews" \
  -F require_last_push_approval=true

NEXT_RULESET_ID=$(gh api "repos/$REPOSITORY/rulesets" \
  --jq '.[] | select(.name == "next" and .source_type == "Repository") | .id')
gh api "repos/$REPOSITORY/rulesets/$NEXT_RULESET_ID" \
  --jq '{name, target, enforcement, conditions, bypass_actors,
         rules: [.rules[] | if .type == "pull_request" then .parameters.require_last_push_approval = true else . end]}' |
  gh api -X PUT "repos/$REPOSITORY/rulesets/$NEXT_RULESET_ID" --input -
```

## Verify The Setup

Environments, secrets and variables:

```bash
for env in cli-release cli-release-stable cli-release-review; do
  gh api "repos/$REPOSITORY/environments/$env" \
    --jq '{name, can_admins_bypass, deployment_branch_policy,
           rules: [.protection_rules[] | {type, reviewers: [.reviewers[]?.reviewer | .login // .slug]}]}'
  gh api "repos/$REPOSITORY/environments/$env/deployment-branch-policies" \
    --jq '[.branch_policies[] | {name, type}]'
  gh secret list --env "$env" --repo "$REPOSITORY"
  gh variable list --env "$env" --repo "$REPOSITORY"
done
```

- Each shows `custom_branch_policies: true` and exactly one policy, `{"name": "next", "type": "branch"}`.
- `cli-release` holds only `CLI_RELEASE_BETA_SIGNING_KEY` and has no reviewer rule.
- `cli-release-stable` holds `CLI_RELEASE_STABLE_SIGNING_KEY` and `SDK_RELEASE_APP_PRIVATE_KEY` and has no reviewer rule.
- `cli-release-review` has a `required_reviewers` rule naming the reviewers and no secrets.

Rulesets:

```bash
for id in $(gh api "repos/$REPOSITORY/rulesets" --jq '.[] | select(.name | startswith("CLI ")) | .id'); do
  gh api "repos/$REPOSITORY/rulesets/$id" \
    --jq '{name, enforcement, conditions, bypass_actors, rules: [.rules[].type]}'
done
gh api "repos/$REPOSITORY/rules/branches/cli-release-metadata" --jq '[.[].type]'
```

Both rulesets are `active` with the App as the only bypass actor, and the metadata branch reports `update`, `deletion` and `non_fast_forward`. Then prove that a person can't create a stable tag:

```bash
git fetch origin next
git push origin "$(git rev-parse origin/next):refs/tags/@composio/cli@0.0.0"
```

The push must be refused with `GH013`. If it succeeds, delete the tag at once with `git push origin :refs/tags/@composio/cli@0.0.0` and fix the tag ruleset.

Approval of the most recent push, both must print `true`:

```bash
NEXT_RULESET_ID=$(gh api "repos/$REPOSITORY/rulesets" \
  --jq '.[] | select(.name == "next" and .source_type == "Repository") | .id')
gh api "repos/$REPOSITORY/branches/next/protection" \
  --jq '.required_pull_request_reviews.require_last_push_approval'
gh api "repos/$REPOSITORY/rulesets/$NEXT_RULESET_ID" \
  --jq '.rules[] | select(.type == "pull_request") | .parameters.require_last_push_approval'
```

Don't check this with `rules/branches/next`: it also lists an organization ruleset's pull request rule, which may say `false`, and GitHub applies the strictest of them.

After the PR that pins the keys merges, its beta must reach **Publish beta** and its manifest must verify with `ROLE=beta` as in `references/release-workflow.md` (Verify Completion). Verify that a repository admin's promotion skips **Review stable release** and rechecks permission before signing. Other promotions and every withdrawal must wait for approval. Verify the signed `stable-index.txt` after publication.

## Publish A Key List

Rotation and compromise both publish a new `release-keys.txt`, signed by the recovery key, with a higher `sequence` than the one on the branch. Clients refuse a list with a lower `sequence` than one they have seen. The format is LF-only text with a trailing newline:

```text
composio-cli release keys v1
sequence <n>
key beta <base64 DER SubjectPublicKeyInfo>
key stable <base64 DER SubjectPublicKeyInfo>
```

Run this from the branch whose `ts/packages/cli/release-keys.pem` already holds the new public key, and stop if any command fails. `mktemp -d` creates a directory only you can read. Restore the recovery key from the password manager to `$work/recovery.pem` when prompted, with no other copy on disk:

```bash
work=$(mktemp -d)
pinned() {
  awk -v role="$1" '$0 == "# role " role { grab = 1; next } grab { print } grab && /^-----END/ { exit }' \
    ts/packages/cli/release-keys.pem
}
spki() { pinned "$1" | openssl pkey -pubin -outform DER | base64 | tr -d '\n'; }

git clone --quiet --depth 1 --branch cli-release-metadata "https://github.com/$REPOSITORY.git" "$work/metadata"
current=0
if [ -f "$work/metadata/release-keys.txt" ]; then
  current=$(awk '$1 == "sequence" { print $2 }' "$work/metadata/release-keys.txt")
fi
sequence=$((current + 1))
printf 'composio-cli release keys v1\nsequence %s\nkey beta %s\nkey stable %s\n' \
  "$sequence" "$(spki beta)" "$(spki stable)" >"$work/metadata/release-keys.txt"

printf 'Save the recovery key as %s, then press Enter.\n' "$work/recovery.pem"
read -r _
openssl dgst -sha256 -sign "$work/recovery.pem" \
  -out "$work/metadata/release-keys.txt.sig" "$work/metadata/release-keys.txt"
rm -f "$work/recovery.pem"
pinned recovery >"$work/recovery.pub.pem"
openssl dgst -sha256 -verify "$work/recovery.pub.pem" \
  -signature "$work/metadata/release-keys.txt.sig" "$work/metadata/release-keys.txt"
```

Only the release App may push `cli-release-metadata`. Give repository admins a bypass for the push, then remove it:

```bash
META_RULESET_ID=$(gh api "repos/$REPOSITORY/rulesets" --jq '.[] | select(.name == "CLI release metadata") | .id')
gh api "repos/$REPOSITORY/rulesets/$META_RULESET_ID" \
  --jq '{name, target, enforcement, conditions, rules,
         bypass_actors: (.bypass_actors + [{actor_id: 5, actor_type: "RepositoryRole", bypass_mode: "always"}])}' |
  gh api -X PUT "repos/$REPOSITORY/rulesets/$META_RULESET_ID" --input -

git -C "$work/metadata" add release-keys.txt release-keys.txt.sig
git -C "$work/metadata" commit -m "chore(cli-release): publish release keys sequence $sequence"
git -C "$work/metadata" push origin HEAD:refs/heads/cli-release-metadata

gh api "repos/$REPOSITORY/rulesets/$META_RULESET_ID" \
  --jq '{name, target, enforcement, conditions, rules,
         bypass_actors: [.bypass_actors[] | select(.actor_type == "Integration")]}' |
  gh api -X PUT "repos/$REPOSITORY/rulesets/$META_RULESET_ID" --input -
rm -rf "$work"
```

Confirm the published copy (raw.githubusercontent.com may serve the old one for a few minutes) and rerun the ruleset check in [Verify The Setup](#verify-the-setup):

```bash
curl -fsSL https://raw.githubusercontent.com/ComposioHQ/composio/cli-release-metadata/release-keys.txt
```

## Rotate A CI Key

A planned rotation replaces the beta or stable key. Read [What stops verifying](#what-stops-verifying) first: rotate only with a reason.

1. Pick a time with no promotion or withdrawal running or waiting for approval (`gh run list --repo "$REPOSITORY" --workflow build-cli-binaries.yml --status waiting`, and again with `--status in_progress`).
2. In a branch from `next`, generate the new key into its secret with `new_ci_signing_key` from [Generate The Signing Keys](#2-generate-the-signing-keys). From now until step 5, sign jobs for that role fail the pinned-key check: merges to `next` don't publish betas (beta key), or promotions and withdrawals fail (stable key).
3. Replace that role's public key in `release-keys.pem` and its three copies, as in [Pin The Public Keys](#3-pin-the-public-keys), and run `pnpm test:release-workflow`.
4. [Publish a key list](#publish-a-key-list) from that branch.
5. Open the PR and merge it.
6. For the stable key, re-sign the current index with the recovery key before the first promotion. The index on the branch still carries the retired key's signature, and the metadata writer signs a new index only on top of one that verifies with a pinned stable or recovery key, so without this step the promotion publishes its release and then fails to list it. Re-signing keeps the same bytes and `sequence`, and replaces only `stable-index.txt.sig`. From a checkout of `next`, confirm that the index verifies with the retired key, then sign it. Restore the recovery key to `$work/recovery.pem` when prompted, with no other copy on disk:

   ```bash
   work=$(mktemp -d)
   git fetch --quiet origin next
   pin_commit=$(git log -1 --format=%H origin/next -- ts/packages/cli/release-keys.pem)
   git log -1 --format='%h %s' "$pin_commit" # must be the merge of step 5
   pinned_at() {
     git show "$1:ts/packages/cli/release-keys.pem" |
       awk -v role="$2" '$0 == "# role " role { grab = 1; next } grab { print } grab && /^-----END/ { exit }'
   }
   pinned_at "$pin_commit^" stable >"$work/retired.pub.pem"
   pinned_at "$pin_commit" recovery >"$work/recovery.pub.pem"

   git clone --quiet --branch cli-release-metadata "https://github.com/$REPOSITORY.git" "$work/metadata"
   git -C "$work/metadata" log -1 --format='%h %an %s' -- stable-index.txt stable-index.txt.sig
   openssl dgst -sha256 -verify "$work/retired.pub.pem" \
     -signature "$work/metadata/stable-index.txt.sig" "$work/metadata/stable-index.txt"

   printf 'Save the recovery key as %s, then press Enter.\n' "$work/recovery.pem"
   read -r _
   openssl dgst -sha256 -sign "$work/recovery.pem" \
     -out "$work/metadata/stable-index.txt.sig" "$work/metadata/stable-index.txt"
   rm -f "$work/recovery.pem"
   openssl dgst -sha256 -verify "$work/recovery.pub.pem" \
     -signature "$work/metadata/stable-index.txt.sig" "$work/metadata/stable-index.txt"
   git -C "$work/metadata" status --short # only stable-index.txt.sig changed
   ```

   Stop if either `openssl dgst -verify` fails, or if the log line doesn't name a `chore(cli-release)` commit from a **Build CLI Binaries** run you expect. Then push inside the admin bypass shown in [Publish A Key List](#publish-a-key-list): add the bypass, run the lines below, and remove it.

   ```bash
   git -C "$work/metadata" add stable-index.txt.sig
   git -C "$work/metadata" commit -m 'chore(cli-release): re-sign the stable index with the recovery key'
   git -C "$work/metadata" push origin HEAD:refs/heads/cli-release-metadata
   rm -rf "$work"
   ```

7. Ship a release that pins the new key. For the beta key, the merge builds one; verify its manifest with `ROLE=beta`. For the stable key, promote a beta built from the merge commit at once, then verify the manifest and index with `ROLE=stable`.

### What stops verifying

The installers pin one key per role and don't read the key list. Once the new key is pinned on `next`, they refuse every file signed by the retired key:

- For a stable key, fresh installs of "latest" fail from the merge until the step 7 release, because the latest release's manifest carries the retired key's signature. Step 6 re-signs only the index.
- Exact-version installs of releases signed by the retired key keep failing, on the installers and on CLI builds that pin the new key. Releases from before signing still install on their checksum.

## Replace A Compromised CI Key

Treat a key as compromised when its secret may have been read outside a sign job, for example from a workflow change that echoed it or a leaked runner.

1. Stop CI from using it:

   ```bash
   gh secret delete CLI_RELEASE_BETA_SIGNING_KEY --env cli-release --repo "$REPOSITORY"
   gh secret delete CLI_RELEASE_STABLE_SIGNING_KEY --env cli-release-stable --repo "$REPOSITORY"
   ```

   Run only the line for the compromised key. This pauses its channel: betas stop publishing, or promotions and withdrawals stop.

2. Find what it may have signed since the suspected exposure. A key alone can't publish: a release needs repository write access, and stable tags and the metadata branch need the release App. Match each recent release and metadata commit with a **Build CLI Binaries** run you expect:

   ```bash
   gh release list --repo "$REPOSITORY" --limit 30 --json tagName,isPrerelease,isDraft,publishedAt \
     --jq '.[] | select(.tagName | startswith("@composio/cli@"))'
   gh api "repos/$REPOSITORY/commits?sha=cli-release-metadata&per_page=10" \
     --jq '.[] | {sha, date: .commit.committer.date, message: .commit.message, author: .author.login}'
   ```

3. Withdraw any stable release you didn't make. The workflow can't sign while the stable secret is gone, so sign the new index with the recovery key from a checkout of `next`, inside the admin bypass shown in [Publish A Key List](#publish-a-key-list):

   ```bash
   work=$(mktemp -d)
   printf 'Save the recovery key as %s, then press Enter.\n' "$work/recovery.pem"
   read -r _
   WITHDRAW_TAG='@composio/cli@X.Y.Z' SIGNING_ROLE=recovery SIGNING_KEY="$(cat "$work/recovery.pem")" \
     GH_TOKEN="$(gh auth token)" REPOSITORY="$REPOSITORY" \
     bash .github/scripts/cli-release/update-release-metadata.sh
   rm -rf "$work"
   gh release edit '@composio/cli@X.Y.Z' --repo "$REPOSITORY" --prerelease
   ```

   Delete a beta you didn't make with `gh release delete TAG --repo "$REPOSITORY" --yes`.

4. Generate the new key with `new_ci_signing_key`, pin it, and [publish a key list](#publish-a-key-list), as in steps 2 to 4 of [Rotate A CI Key](#rotate-a-ci-key).
5. Merge the PR. For the beta key, the merge publishes a beta signed with the new key. For the stable key, first re-sign the current index with the recovery key as in step 6 of [Rotate A CI Key](#rotate-a-ci-key). Skip that when step 3 already wrote the newest index with the recovery key. The compromised key's signature on the index proves nothing on its own, so also match the index's last commit with a run you expect, as in step 2. Then promote a beta built from the merge with `urgent=true`, so background updaters move to a build that pins the new key at once.
6. If repository write access or the release App may also be exposed, revoke the App's private key in its settings, generate a new one, store it with `gh secret set SDK_RELEASE_APP_PRIVATE_KEY --env cli-release-stable` (and in `sdk-release-control` for the SDK release), and rotate the people's credentials involved.

A CLI that hasn't updated still accepts the old key for its role. The stable tag and metadata rulesets are what keep someone holding only that key from publishing a stable release or an index to it, so rerun [Verify The Setup](#verify-the-setup) after a compromise.

## Recovery Key

- Restore it only into a temporary directory that only you can read (`mktemp -d`), and delete the directory when done. It signs key lists and emergency index changes.
- There is no remote rotation for the recovery key: clients pin it. Replacing it means pinning a new recovery key in `release-keys.pem` and its copies, merging, and shipping a stable release. Clients on older builds keep trusting the old key.
- If it is lost, key lists can no longer be published, so a CLI that missed a CI key rotation can only learn the new key by updating. Generate and pin a new recovery key as above.
- If it may be exposed, treat it like a compromised CI key with no list to fall back on: pin a new recovery key and ship an urgent stable release.

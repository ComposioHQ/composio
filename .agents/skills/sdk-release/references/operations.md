# SDK Release Operations

## Request A Stable Release Or Beta

Resolve state first: no open `sdk-release/batch-*` PR, and no request issue in `sdk-release:blocked`.

```bash
gh pr list --repo ComposioHQ/composio --search 'head:sdk-release/batch-' --state open
gh workflow run sdk.release.yml --repo ComposioHQ/composio --ref next \
  -f action=request -f channel=stable -f typescript=auto -f python=auto
```

Use `channel=beta` for a preview. Members without write access open an issue with the **SDK release** form instead. Watch the run, then report the release PR URL, the planned versions from its description, and the state of the `SDK candidate` checks. Stop there.

## Check A Canary

```bash
gh run list --repo ComposioHQ/composio --workflow sdk.release.canary.yml --limit 5
npm view @composio/core dist-tags
curl -s https://pypi.org/pypi/composio/json | jq -r '.releases | keys[]' | grep dev | tail -3
```

A canary run that failed after publishing can be re-run with `gh run rerun <run-id> --failed`. Published versions are skipped.

## Recover

Follow the "Recover a failed release" table in `ts/docs/internal/release.md`. `gh run rerun <run-id> --failed` covers GitHub errors and failed publishing. Dispatching `action=regate` is for a gate bug fixed on `next`. Never revert a release PR or delete a tag without the user's explicit request.

## Owner Setup

Owner setup changes environments, rulesets and trusted publishers, and needs npm and PyPI owner accounts with 2FA. Agents describe the steps from the runbook's Owner setup section and verify with `npm trust list <package>` output the user provides. They do not perform them.

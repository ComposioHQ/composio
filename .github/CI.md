# CI

How the GitHub Actions workflows in this repository fit together. For the checks a pull request needs before it merges, see [Merge checks](../CONTRIBUTING.md#merge-checks).

## The gate

[`ci.yml`](workflows/ci.yml) is the one entry point of the path-scoped suites. It runs on every pull request and on every push to `next`:

1. The `scope` job runs [`scripts/ci/affected.sh`](scripts/ci/affected.sh), which compares the change with the globs of each scope in [`ci-scopes.json`](ci-scopes.json) and reports `<scope>=true|false`.
2. Each suite is a reusable workflow (`on: workflow_call`) that `ci.yml` calls when its scope is touched.
3. `CI gate` always reports. It passes when every suite it needs passed or was out of scope.

`next` requires `CI gate` instead of the suites: a required check that a path filter skips never reports, and the pull request would wait on it forever.

Scope detection fails safe. With no usable base commit, every scope is affected. A change to `ci.yml`, `ci-scopes.json` or `scripts/ci/` affects every scope. An unknown scope name fails the job.

## Scopes

`ci-scopes.json` is the only place a suite's paths are listed. A suite that `ci.yml` calls has no trigger or path filter of its own.

| Scope                   | Runs                                                   | Pull request | Push to `next` | Blocks the gate |
| ----------------------- | ------------------------------------------------------ | ------------ | -------------- | --------------- |
| `ts-test`               | `ts.test.yml`                                          | yes          | yes            | yes             |
| `ts-typecheck`          | `ts.typecheck.yml`                                     | yes          | yes            | yes             |
| `ts-build`              | `ts.build.yml` (build, lint)                           | yes          | yes            | yes             |
| `ts-examples`           | `ts.examples.yml`                                      | yes          | yes            | yes             |
| `cli-check`             | `cli.check.yml` (CLI unit tests, install script tests) | yes          | yes            | yes             |
| `py-test`               | `py.test.yml`                                          | yes          | yes            | yes             |
| `py-check`              | `py.check.yaml`                                        | yes          | yes            | yes             |
| `docs-tests`            | `docs.check.yml`, job `test`                           | yes          | no             | yes             |
| `docs-typescript-check` | `docs.check.yml`, job `typescript-check`               | yes          | no             | yes             |
| `docs-python-snippets`  | `docs.check.yml`, job `python-snippets`                | yes          | no             | yes             |
| `docs-links`            | `docs.check.yml`, job `links`                          | yes          | no             | no              |
| `sdk-release-check`     | `sdk.release.check.yml`                                | yes          | no             | yes             |
| `cli-windows`           | `cli.windows.yml`                                      | yes          | no             | no              |
| `schema-fuzz`           | `sdk.schema-fuzz.yml` (strict schema fuzz)             | yes          | no             | yes             |

A suite that doesn't block the gate still reports on the pull request. It isn't one of the `needs` of the `gate` job.

Three scopes belong to checks that report on every pull request under their own name and skip their work when out of scope: `sdk-reference-drift`, `sdk-reference-snapshots` and `cli-skills`.

## Add or change a suite

1. Add the scope and its globs to `ci-scopes.json`. Include the suite's own workflow file and the setup action it uses.
2. Write the suite as a reusable workflow with `on: workflow_call` only. Give its `concurrency` group a fixed name: inside a called workflow, `github.workflow` is the caller's name.
3. In `ci.yml`, add the scope to the `affected.sh` call and the `scope` job's outputs, add a job that calls the suite, and add that job to the `needs` of `gate` if it should block merging.
4. Run `bun run test:ci-scopes`.

## Workflows outside the gate

These keep their own triggers, each for a reason.

**Report on every pull request under a fixed name.** `next` requires these checks by name, and a job inside a called workflow reports as `<caller> / <job>`, so they can't move behind the gate without a ruleset change.

- `agent-substrate.yml`: anti-slop lint and agent guidance validation. No path filter, because the stale-guidance scan reads the whole repository.
- `docs-sdk-reference-drift.yml`, `docs-sdk-reference-snapshots.yml`: the generated and the stable SDK reference.
- `sdk.release.note.yml`, `sdk.release.candidates.yml`: part of the SDK release process.
- `security.secrets-detection.yml`

**Advisory pull request checks.** They report without blocking.

- `ts.test-e2e.yml`, `cli.install-e2e.yml`: end-to-end suites that need Docker or a built binary.
- `ts.audit.yml`, `py.audit.yml`: dependency audits, which also run on `next` and on a schedule.
- `json-schema-official-suite.yml`: an informational drift report.
- `docs-agent-eval.yml`: runs when a pull request carries a `run-docs-tests` label.

**Release and post-merge.**

- `sdk.release.yml`, `sdk.release.canary.yml`: SDK releases.
- `build-cli-binaries.yml`: CLI releases. It calls `cli.windows.yml` and `cli.test-installation.yml`, and `cli.changelog.yml` follows it.
- `docs-search-sync.yml`, `docs.changelog-notification.yml`, `docs.changelog-to-docs.yml`, `docs.sdk-change-sync.yml`: react to docs and SDK changes that land on `next`.

**Scheduled or dispatched.**

- Production monitors: `cli.install-health-check.yml`, `docs.health-check.yml`, `docs-toolkit-parity.yml`, `docs-check-links.yml` (external links), `apollo-contract-nightly.yml`.
- Staging sweeps: `ts.examples-nightly.yml`, `examples-live.yml`.
- Fuzzing: `sdk.schema-fuzz-nightly.yml` calls `sdk.schema-fuzz.yml` with a fresh seed. See [Strict schema fuzz](#strict-schema-fuzz).
- Data and dependency syncs: `client.update.yml`, `docs-update-data.yml`, `docs.sync-connect-clients.yml`, `cli.update-toolkit-slugs.yml`.
- Maintenance: `ci.prewarm-e2e-images.yml`, `dead-code.yml`, `stale.yml`, `issue-triage.yml`, `context7-check.yml`.

`report-workflow-failure.yml` is a reusable helper the scheduled workflows call when they fail.

## Strict schema fuzz

`sdk.schema-fuzz.yml` checks that both SDKs agree on strict-mode tool calls. The TypeScript SDK draws seeded tool schemas and arguments a model may send for their strict declaration. It records its strict schema, the arguments it restores, and whether it accepts them. The Python SDK must reproduce every record.

On a pull request the seed is fixed, so the check fails only when the code under test changed behaviour. `sdk.schema-fuzz-nightly.yml` draws the seed from its run ID and ten times the cases. It also runs the schema property tests in both SDKs on fresh examples. The Python ones select the `explore` hypothesis profile from `python/tests/conftest.py`, because under CI hypothesis replays the same examples on every run.

The job summary names the seed and the count. A failure prints each mismatch with its seed and index, and uploads the records. A seed draws the same cases in the same order whatever the count, so a count above the index replays the record. Build the converter once with `pnpm exec turbo run build --filter=@composio/json-schema-to-zod` and install the Python SDK in `python/.venv`, then run:

```bash
bun ts/packages/core/scripts/strict-fuzz-records.ts --seed <seed> --count <index + 1> --out /tmp/records.jsonl
(cd python && .venv/bin/python scripts/check_strict_fuzz_records.py /tmp/records.jsonl)
```

To replay in CI, dispatch `sdk.schema-fuzz-nightly.yml` with the seed and count. A failing Python property test prints a `@reproduce_failure` blob, and a failing fast-check property prints its seed.

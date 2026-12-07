# Published examples

Does every code snippet Composio publishes still compile and run? This package inventories every
code block in the READMEs, the docs, `ts/examples`, `python/examples`, the provider demos,
`install.sh`, and `examples-manifest.json`; classifies each block by whether it can execute;
executes the ones that can run unattended against staging; and type-checks the TypeScript and
Python snippets against the published packages.

The package is `@e2e-tests/examples`. It runs on Bun and Effect, uses no Docker image, and holds
its own lock, reports, cache, and tests. Run every command on this page from
`ts/e2e-tests/examples`.

It is not the first-task suite. First-task asks whether a model, an SDK entry point, or a coding
agent completes a realistic first task; this package asks whether the published snippets still
work. They share a configuration file and its `Row` record, nothing else. See
[What this package imports from first-task](#what-this-package-imports-from-first-task).

## Contents

- [Layout](#layout)
- [Commands](#commands)
  - [Compare the working tree with the lock](#compare-the-working-tree-with-the-lock)
  - [Rewrite the lock and the reports](#rewrite-the-lock-and-the-reports)
  - [Run the examples](#run-the-examples)
- [Exit codes](#exit-codes)
- [Where the files come from and go](#where-the-files-come-from-and-go)
- [What this package imports from first-task](#what-this-package-imports-from-first-task)
- [Tests and typecheck](#tests-and-typecheck)
- [The workflows that run it](#the-workflows-that-run-it)

## Layout

| Path                          | Contents                                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `src/bin.ts`                  | The command line: `check`, `update`, `run`.                                                                  |
| `src/cli.ts`                  | The three commands as effects, and the layer they run on.                                                    |
| `src/inventory.ts`            | Walks the working tree, runs the docs' own extractor, and builds the inventory.                              |
| `src/classify.ts`             | The rules that decide whether a block is runnable, static-only, blocked, or excluded.                        |
| `src/plan.ts`                 | Run plans: what an example needs, what it asserts, and which model variants it has.                          |
| `src/run.ts`                  | Executes one example in its own workspace and turns the outcome into a `Row`.                                |
| `src/typecheck.ts`            | Type-checks the published snippets against the published dependencies.                                       |
| `src/proxy.ts`                | The local proxy that adds the real key and rewrites the user and model IDs a snippet hard-codes.             |
| `src/assertions.ts`           | What a passing example must show: sessions, printed records, tool payloads, offline runs.                    |
| `src/cli-check.ts`            | Checks published CLI blocks against an installed binary.                                                     |
| `src/lock.ts`, `src/model.ts` | The lock format and the inventory's own types.                                                               |
| `src/coverage.ts`             | Renders `examples/coverage.md` and the run summary.                                                          |
| `src/existing-checks.ts`      | The repository checks that already cover published blocks, and what each one catches.                        |
| `src/suite.ts`                | The one file that reads the configuration, the paths, and the cache.                                         |
| `src/process.ts`              | Re-export of first-task's subprocess runner. See the [boundary](#what-this-package-imports-from-first-task). |
| `examples/`                   | The committed lock, the coverage report, the run summary, and the existing-checks table.                     |
| `test/`                       | Keyless tests, and live tests named `*.live.test.ts` that skip without keys.                                 |
| `results/`                    | Batch output. Git ignores it.                                                                                |

## Commands

```bash
bun run src/bin.ts check [--strict]
bun run src/bin.ts update
bun run src/bin.ts run [--only a,b] [--max-cost usd] [--static-report-only]
```

Every command prints its result to stdout and its progress to stderr.

### Compare the working tree with the lock

`check` needs the docs dependencies, because it runs the docs' own code-example extractor. Run
`bun install --frozen-lockfile` in `docs/` once.

It fails when a published block changed, moved, or disappeared since the lock was written. When
the change is intended, run `update` and commit `examples/`.

A snippet that is a complete program, needs only the project key, and has no run plan is
`uncovered`. `check` reports uncovered snippets as notices. With `--strict`, it also fails on
them and on published blocks the lock does not hold yet.

### Rewrite the lock and the reports

`update` rewrites `examples/inventory.lock.json`, `examples/coverage.md`, and
`examples/existing-checks.md`, the table of repository checks that already cover published
blocks. It exits 1 while a snippet is unclassified, and names the rule file to add one to.

### Run the examples

`run` executes the examples that can run unattended, each in a clean workspace with the
published packages. An example that calls a model runs once as published and once for each
configured model it can address. It then type-checks the TypeScript and Python snippets against
the published packages, rewrites `examples/coverage.md` and `examples/run-summary.json`, and
writes rows to `results/examples-<timestamp>/`.

```bash
keyshroud run --only COMPOSIO_API_KEY,ANTHROPIC_API_KEY,OPENAI_API_KEY -- bun run src/bin.ts run
bun run src/bin.ts run --only installer
```

`--only` takes comma-separated run plan IDs, `<plan>@<model>` for one model of one example, or a
group: `typescript`, `python`, `cli`, `installer`, `offline`, and `static` for the type-check.
Any other name, or an empty list, stops the command before anything runs: it prints the valid
names to stderr and exits 2.

`--max-cost <amount>` stops starting model examples once that much is spent. The default is
`budget.maxBatchCost`. The example processes hold a placeholder key and a local proxy adds the
real one, so a snippet never sees it.

Published CLI blocks are checked against an installed binary when one exists at
`$HOME/.composio/composio`. Blocks that need a logged-in CLI are `blocked` rows.

Example rows pass the scanner before they are written, like every other row. Merge an example
batch into a first-task matrix with `report --merge` from `ts/e2e-tests/first-task`.

### Manifest harness wrappers

The root manifest harness and provisioner stay in their original locations. These package
scripts only make them discoverable from this directory:

| Script             | Root command                          |
| ------------------ | ------------------------------------- |
| `harness:selftest` | `node harness/run.mjs selftest`       |
| `provision`        | `node scripts/examples-provision.mjs` |
| `sweep`            | `node harness/run.mjs sweep`          |

Provisioning and sweeps use real staging resources. Do not run them without a dedicated
examples-project key. A sweep that needs connected accounts must source the exports from a
successful `provision` run first. For example,
`pnpm run sweep -- --client baseline --llm mock --exclude-toolkits googledrive` runs the
baseline manifest with aimock. See the
[runbook](../first-task/docs/RUNBOOK.md#schedules-this-suite-consolidates) for the OAuth
prerequisite and CI selection.

## Exit codes

`run` exits 1 when an example row is `failed` or a snippet fails the type-check, so
`run --only static` exits 1 while `examples/coverage.md` lists a failing snippet. `blocked` rows
do not change the exit code.

Add `--static-report-only` to print and record the type-check failures without counting them.
The command then exits 1 only for a failed example row. The weekly workflow passes this flag: a
failed example fails its job, and the snippets that fail the type-check are reported in
`examples/coverage.md` instead.

A name `--only` does not know exits 2.

## Where the files come from and go

Each example runs in its own workspace under `<tmpdir>/composio-first-task-<uid>/examples`.
`FIRST_TASK_EXAMPLES_CACHE` overrides that path. The cache directory must be private and owned
by the current user.

`bun run src/bin.ts cache prune` from `ts/e2e-tests/first-task` removes the entries nothing has
used for a while. Both packages use the same cache path and check its permissions before using it.

Batch output goes to `results/<batch>/`, which Git ignores. The committed files stay in
`examples/`.

## What this package imports from first-task

The examples suite reads the same staging configuration as the first-task suite, writes the same
`Row` record, and raises the same service errors. Those live in first-task, so they are imported
across the package boundary by relative path. The full list:

| Import                                                                                     | Why it stays in first-task                                                                                                                                                                                    |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `../../first-task/src/config` — `firstTaskConfig`, `Provider`, `SdkEntryPointId`           | `first-task.config.ts` is the single configuration file: the staging origin, the models and their prices, the SDK and CLI releases. A second copy would drift, and the examples run against the same staging. |
| `../../first-task/src/cache-paths` — `cachePath`, `privateCacheDirectory`                  | The cache runner and pruner use the same path and ownership checks.                                                                                                                                           |
| `../../first-task/src/domain` — `Row`, `Check`, `BlockReason`, `rowIdOf`                   | The rows this package writes go into the same `rows.jsonl` and the same matrix report; the report decodes them with first-task's schema.                                                                      |
| `../../first-task/src/rows` — `appendRow`                                                  | The one writer of `rows.jsonl`, with the scanner in front of it.                                                                                                                                              |
| `../../first-task/src/model/pricing` — `NO_COST`, `costOfPrice`, `money`                   | The one cost rule. A reported cost wins, then the price table, and an unlisted model has no cost rather than a guessed one.                                                                                   |
| `../../first-task/src/services` — `Endpoints`, `HostError`, `ModelError`, `SdkDriverError` | Where the backend and the providers are reached, and the errors a credential failure can be.                                                                                                                  |
| `../../first-task/src/endpoints` — `LiveHttpClient`, `ProvenOrigin`                        | Hands out the project key only after the configured origin answered a keyless request, and never follows a redirect that carries a key.                                                                       |
| `../../first-task/src/scan/index` — `scrubbedWrite`                                        | Every file this package writes passes the scanner first.                                                                                                                                                      |
| `../../first-task/src/process` — via `src/process.ts`                                      | A generic subprocess runner that hosts and examples both use. Re-exported here so the boundary is one file.                                                                                                   |

No file in first-task imports this package. The dependency runs one way, from here to there.

## Tests and typecheck

```bash
bun test
bun run typecheck
```

`bun test` runs keyless: no key, no network, no docs dependencies. `test/examples-run.live.test.ts`
is named `*.live.test.ts` and skips unless the keys are set. The root `pnpm test:e2e` runs this
suite with the others under `@e2e-tests/*`.

## The workflows that run it

- `.github/workflows/e2e.first-task.replay.yml` runs this package's Bun tests and checks the
  inventory lock on every pull request and push to `next` that touches this package or a published
  block. A changed, moved, or deleted block fails the job until the lock is updated in the same
  pull request.
- `.github/workflows/e2e.first-task.live.yml` runs the published and checkout examples through `bun:test`
  after the two paid first-task batches, with whatever a dispatch limit left of `max_cost`. It
  builds the workspace SDK packages first so the job can cover source provider examples as well
  as published ones, then scans and uploads `first-task-examples`.
- The same live workflow's `manifest-sweep` job runs weekly and on dispatch. The schedule is
  always a full baseline mock sweep excluding `googledrive`. Dispatch inputs also support
  narrowed selections, live baseline models, and candidate TypeScript/Python clients with mock
  models. Hosted candidate downloads require HTTPS URLs and repository-approved SHA-256
  digests. The job runs the manifest self-test and sweep through `bun:test`, then uploads
  `first-task-manifest-sweep` after scanning it.
- `.github/workflows/ts.examples.yml` runs the `openai` and `mastra` provider smokes through `bun:test` on
  same-repo pull requests and pushes. They call staging but no LLM; the staging project key is
  required, and fork pull requests keep the existing keyless job instead.
- The legacy `examples-live.yml` workflow has been removed; candidate-client comparison now
  lives in `manifest-sweep`. `ts.examples-nightly.yml` remains manual-only for full LLM provider
  runs until its scheduled replacement is proven green.

Read the CI section of the [first-task runbook](../first-task/docs/RUNBOOK.md#ci-workflows) for
how the examples job settles its budget against the two batches and for the manifest sweep's
one-time OAuth authorization prerequisite.

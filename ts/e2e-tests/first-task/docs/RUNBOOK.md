# First-task runbook

How to run the suite against real dependencies, what a result means, and how the CI workflows
behave. Read the [README](../README.md) first for what the suite measures, the configuration,
and the commands. Run every command on this page from `ts/e2e-tests/first-task`.

## Contents

- [Run a prompt change](#run-a-prompt-change)
- [Migration notes](#migration-notes)
- [Modes: what is real in live, record, and replay](#modes-what-is-real-in-live-record-and-replay)
  - [What is verified in replay today](#what-is-verified-in-replay-today)
- [Credentials](#credentials)
  - [Security of host variants](#security-of-host-variants)
  - [Run a coding-agent host](#run-a-coding-agent-host)
    - [Host variants are opt-in in the live workflow](#host-variants-are-opt-in-in-the-live-workflow)
- [Trace a row from the report to its evidence](#trace-a-row-from-the-report-to-its-evidence)
- [Replay bundles](#replay-bundles)
  - [Recording identity](#recording-identity)
  - [When a bundle goes stale](#when-a-bundle-goes-stale)
  - [Refresh a bundle](#refresh-a-bundle)
  - [After a grader change](#after-a-grader-change)
- [How the graders work](#how-the-graders-work)
  - [Judge calibration](#judge-calibration)
  - [Audit the migration judge on frozen traces](#audit-the-migration-judge-on-frozen-traces)
- [Blocked reasons](#blocked-reasons)
- [CI workflows](#ci-workflows)
  - [Schedules this suite consolidates](#schedules-this-suite-consolidates)

## Run a prompt change

Use the same case, model, and SDK before and after an edit. Find the available cases and
models with `bun run eval --list`. The controlled loop uses TypeScript by default. Pass
`--entry-point python-sync` or `--entry-point python-async` to evaluate Python.

Live evaluations call staging and may incur provider charges. Pass the project key and the
selected model's provider key. Cases that use the judge also need its provider key. The first
model request is part of the case.

```bash
bun run eval --case migration-decision --model haiku-5.5 --mode live --dry-run
keyshroud run --only COMPOSIO_API_KEY,ANTHROPIC_API_KEY -- \
  bun run eval --case migration-decision --model haiku-5.5 --mode live
```

Check the first failed funnel step and deciding check on stderr. The summary gives the block
reason when setup prevented the run. Open the trace and verdict under `results/eval/` to see
what evidence the grader used.

A live run measures changes to the prompt, model, or tools. The default `eval` mode checks
reproducibility using an indexed SDK bundle. For a standalone grader test, use
`recordTrace` and `replayGrade` with a saved trace. See
[Add a controlled evaluation](AUTHORING.md#add-a-controlled-evaluation).

## Migration notes

| If you have                                                               | What to do                                                                                                                                                                                        |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| An indexed product bundle                                                 | Keep its files and index entry. The format, row IDs, and replay checks are compatible with prior recordings. New recordings use the compact model fixture layout.                                 |
| An existing product case                                                  | Keep its registry and matrix rule. Retain the case ID to preserve row IDs. Use `eval` for a local SDK comparison.                                                                                 |
| A new experiment without a product matrix rule                            | Use a standalone `EvaluationCase`, or register a `FirstTaskCase` in `ALL_CASES` and run `eval --mode live`. Add a matrix rule and replay recordings when the experiment becomes release coverage. |
| A grader-only update                                                      | Bump `scorerRevision` and try offline `regrade`. Use the resulting `needsLiveRerun` list to identify rows that need a new recording.                                                              |
| Changed user turns, session, model ID, or SDK or host version             | Preview and refresh the affected product rows. Restore missing or edited files from Git when the recorded inputs still match.                                                                     |
| A script using `plan`, `run`, or `preflight --skip-hosts`                 | Keep the command. To examine a real host, pass `--allow-host-variants` explicitly.                                                                                                                |
| A harness import from `src/loop/agent-loop.ts` or `src/hosts/adapters.ts` | Use `src/core/agent-loop.ts` or `HOST_DESCRIPTORS` from `src/hosts/descriptors.ts`. The shared `turnCommand` reads the descriptor's invocation and permissions.                                   |

A core trace recording is a separate input to `replayGrade`. Leave it with the authored
evaluation. The product fixture index lists validated SDK, CLI, and host bundles.
See [Refresh a bundle](#refresh-a-bundle) and [After a grader change](#after-a-grader-change).

## Modes: what is real in live, record, and replay

| Mode     | Model                           | Composio backend                                    | Judge                    | Keys     |
| -------- | ------------------------------- | --------------------------------------------------- | ------------------------ | -------- |
| `live`   | Real                            | Real, staging                                       | Real                     | Required |
| `record` | Real, through a recording proxy | Real, through a recorder                            | Real, recorded           | Required |
| `replay` | Replayed from the bundle        | Recorded responses served on the loopback interface | Replayed from the bundle | None     |

Each row states its own dependencies, and the report's "What was real" table counts them. A
replayed pass tells you that the agent loop, the SDK driver, and the grader still produce the
recorded verdict from the recorded traffic. It tells you nothing about today's models or
today's backend. A bundle can also record a failed live verdict. Its replay must fail on the
same checks, and the report still shows the row as `failed`.

The modes differ in three more ways.

- In live mode, the suite sends a keyless request to the configured backend before it hands the
  project key to anything. A backend that does not answer as the configured origin blocks the
  variant.
- In SDK record mode, the SDK and model adapters receive placeholder keys. The recorders use
  real keys upstream and scrub their outputs before those outputs enter a bundle.
- In SDK replay mode, the backend, subject model, and judge use loopback endpoints. An unmatched
  request fails. A cold cache may download the pinned SDK releases.

`cli-direct` variants record and replay. In record mode, one recorder
stands in for the backend and one for the dashboard, which `composio execute` goes through,
and the CLI logs in with the real user key. In replay mode, the CLI logs in with a placeholder
key and talks to a replayer for each of the two cassettes. A replay still installs the pinned
CLI release from GitHub, and the CLI's background update check still asks GitHub for the latest
release. Neither is recorded, and neither changes what is graded. Gemini replays require
the provider response bodies stored alongside the AIMock fixture.

Host variants can be recorded. In record mode, the host talks to an AIMock recorder for its model
provider and holds AIMock's placeholder key, the judge has its own recorder, and the Composio
CLI in the variant goes through a recorder for the backend and one for the dashboard, as in a
`cli-direct` variant. A host builds its requests from the variant's paths, the date, the local time,
and a conversation ID, which differ from run to run. The model recorders of a host variant key
each turn with those values replaced by placeholders, and the bundle stores the variant's paths
as placeholders, so it holds no local path. In replay mode, the suite installs the pinned host
and CLI again, serves the recorded answers with the new variant's paths, and gives the CLI a
placeholder user key.

Every SDK variant starts from a new user ID with the prefix `first-task-` and requires that the
user has no connected accounts. The read-only guard refuses tools whose slug names a write,
tools it cannot classify, and connection calls for any toolkit that needs an account, before
they execute.

### What is verified in replay today

The default local `bun test test/replay.test.ts` replays the indexed SDK bundles and checks
the index. The Linux pull-request workflow also replays the product matrix. It leaves
standalone rows blocked as `host-variants-not-enabled` or `cli-replay-not-enabled`.

On the recording OS, opt into standalone test replays with `FIRST_TASK_REPLAY_HOSTS=1` and
`FIRST_TASK_REPLAY_CLI=1`. The trusted macOS workflow uses both flags. It exercises the CLI
controls and one bundle per host with a committed recording. The host replay CLI separately
checks the recording OS and reports `replay-platform-mismatch` if it differs. See
[CI workflows](#ci-workflows).

The index pinned by `fixtures.lock.json` (tag `first-task-fixtures-2026-12-09-ai-sdk`) lists
139 SDK bundles, 12 CLI control bundles, and 53 host bundles: 26 for Codex, 17 for Claude
Code, 7 for Pi, 2 for OpenCode, and 1 for Antigravity CLI. A planned host variant with no
bundle yields `no-recording` when replayed with host execution enabled. To count the bundles
in the index you fetched, run this command.

```bash
jq -r '.bundles[].rowId | split("__")[2]' fixtures/index.json | sed 's/^sdk-.*/sdk/' | sort | uniq -c
```

## Credentials

The suite reads credentials from the environment by name. It never reads `.env` files or
`~/.composio`. Keep the values out of your shell history and out of files. The examples on
this page use `keyshroud run --only <names> -- <command>`, which passes only the named keys to
one command. Any secret manager that sets environment variables for one command works.

| Name                    | Needed for                                                                                                           |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `COMPOSIO_API_KEY`      | Every live and record run. It must be a project key for the staging backend.                                         |
| `COMPOSIO_USER_API_KEY` | Host variants that log the Composio CLI in, and the logged-in half of `cli-direct`. The CLI accepts only a user key. |
| `ANTHROPIC_API_KEY`     | Anthropic models, the judge, and judge calibration.                                                                  |
| `OPENAI_API_KEY`        | OpenAI models.                                                                                                       |
| `GEMINI_API_KEY`        | Gemini models.                                                                                                       |
| `OPENROUTER_API_KEY`    | Models served through OpenRouter.                                                                                    |

A missing key never stops a batch. The variants that need it become `blocked` rows with the
reason `missing-credential`, and the detail names the key. Every other variant runs.

Replay, `regrade`, `plan`, and `bun test` need no keys. The same is true of `check` and `update`
in `ts/e2e-tests/examples`, which owns the published-examples inventory.

### Suite configuration

`OPENROUTER_API_KEY` is the only new Actions secret used by this suite. It lets the OpenRouter variants call their models. The workflow reuses the repository's existing Composio, Anthropic, OpenAI, and Gemini secrets. Run this command and enter the OpenRouter key at the prompt.

```sh
gh secret set OPENROUTER_API_KEY --repo ComposioHQ/composio
```

| Optional setting                                                                             | Why it exists                                                                                                                       |
| -------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `FIRST_TASK_HOST_VARIANTS=enabled`                                                           | Lets the scheduled workflow run coding agents with a shell. For a single manual run, use the `host_variants` input.                 |
| `FIRST_TASK_APPROVED_CANDIDATE_TARBALL_SHA256`, `FIRST_TASK_APPROVED_CANDIDATE_WHEEL_SHA256` | Pin the approved bytes of an optional TypeScript or Python client artifact before a manually dispatched manifest sweep installs it. |
| `FIRST_TASK_SDK_CACHE`, `FIRST_TASK_HOSTS_CACHE`, `FIRST_TASK_EXAMPLES_CACHE`                | Override the local directories for installed SDKs, hosts, or example dependencies. Each has a default.                              |
| `FIRST_TASK_COMPOSIO_BINARY`                                                                 | Lets the documented CLI command checks use a local build.                                                                           |
| `FIRST_TASK_REPLAY_CLI=1`, `FIRST_TASK_REPLAY_HOSTS=1`                                       | Opt the Bun test runner into installing and driving the pinned CLI and coding agents for replay. Host replay uses the recording OS. |

The workflows set `FIRST_TASK_WORKFLOW_ARGS`, `FIRST_TASK_WORKFLOW_SUMMARY`, and `FIRST_TASK_WORKFLOW_EXIT_FILE` to pass arguments and collect the exit status and report through `bun:test`. The examples jobs set `EXAMPLES_CHECK_INVENTORY`, `EXAMPLES_RUN_PUBLISHED`, `EXAMPLES_MAX_COST`, and `EXAMPLES_SMOKE_PROVIDER` to select their checks and budget. `EXAMPLES_MANIFEST_ARGS` passes the manifest command and its arguments to `bun:test`. The SDK launcher sets `FIRST_TASK_SDK_RESOLVE_FROM` so the child loads the installed release. `FIRST_TASK_PARENT_MARKER` is a test value used to verify host environment isolation.

### Security of host variants

Use a host variant when the result depends on the coding agent's actual setup, permissions,
tool discovery, or shell. Host runs can vary with the OS, installed tools, and live network
responses, including during replay. Use the controlled loop for prompt, routing, and
tool-policy checks that depend only on the tools you supply.

The host runner accepts macOS and Linux on arm64 and x64. Preflight checks the pinned binary
and required flags on the current machine. Host replay also requires the recording's OS.
See [Host descriptors](AUTHORING.md#add-or-update-a-host-descriptor).

A host variant runs a real coding agent with a shell and an open network. Claude Code runs with
`--permission-mode dontAsk --allowedTools=Bash,WebSearch,WebFetch`, Codex with
`sandbox_mode="danger-full-access"`, Antigravity CLI with `--dangerously-skip-permissions`, and
Pi has no sandbox. No host has its web tools turned off (Claude Code's WebSearch and WebFetch,
Codex's web search, Antigravity CLI's `search_web`), and every host's shell reaches the web, so
all four have the same web policy. The suite does not restrict which servers a host connects to.

In live mode, host variants reach the real endpoints, and a host holds real keys. In record mode,
a recorder stands between the host and its model provider and holds the provider key, while
the Composio CLI in the variant still logs in with the real user key. A host can reach these
values:

- Its own environment. The suite builds it from nothing. It holds the key of the one provider
  that host uses, or AIMock's placeholder in record mode, and `COMPOSIO_USER_API_KEY`. A
  first-run variant is logged out and holds only the provider key.
- The environment of the suite process. The host runs as the same operating-system user as the
  suite, so a shell command can read the environment of the process that started it. That is
  every key the batch was started with. In the host job of the live workflow, with host variants
  enabled, it is every key in the table above.
- Your files, when you run a batch on your own machine. The clean home changes `HOME`. It
  does not stop a shell command from reading any file your user can read.

Treat everything a host fetches as untrusted. The tasks send a host to public pages: a Hacker
News comment, documentation pages, and web search results. A page can carry instructions
written for the model, and a model that follows them can send any of these values to another
server. The suite replaces the two values of the host's environment with their names in the
traces and logs it writes, and the live workflow scans the results before it uploads them.
Neither step stops a host from sending a value elsewhere.

The suite has no egress allowlist. These rules are therefore required for every key that a
batch with host variants receives:

- Use keys that are dedicated to this suite. Do not share one with production, with another
  workflow, or with a person.
- Use staging keys only. `COMPOSIO_API_KEY` and `COMPOSIO_USER_API_KEY` must belong to the
  staging backend, never to production.
- Put a spend cap on every provider key, so that a stolen key has a bounded cost.
- Rotate every key of the batch after a suspicious run: a trace in which a host reads
  environment variables or key files, or sends data to a server that the task did not name.

On your own machine, pass a batch with host variants only the keys its variants need.
`keyshroud run --only <names>` does that. Every mode requires `--allow-host-variants` before
it starts a host variant. Without the flag, the row is blocked with the reason
`host-variants-not-enabled`.

#### Host variants are opt-in in the live workflow

The live workflow plans no host variant unless you ask for them. It runs them in two cases:

- The repository variable `FIRST_TASK_HOST_VARIANTS` has the value `enabled`. Host variants then run
  in every scheduled run and every dispatch.
- A manual dispatch sets the `host_variants` input. Host variants then run in that dispatch only.

Without either, no host starts. The host job runs only the `cli-direct` control rows, which
drive the Composio CLI with no agent and no model, and it holds no provider key. The host
variants that did not run have no row in the matrix. The plan summary and the report summary
state how many there are and why, and the report artifact repeats it in
`host-variants-not-run.txt`. A dispatch that selects only host variants stops in the `plan` job.

Enabling host variants exposes these values to agents that read untrusted pages:

- `COMPOSIO_USER_API_KEY` and the key of the host's provider, which the suite puts in each
  host's environment.
- Every other key of the host job: the other three provider keys and `COMPOSIO_API_KEY`. A
  host can read them from the suite process.

The host job is one batch for all hosts, so the workflow does not narrow its keys to one
provider per host. Each host's variants also need `COMPOSIO_API_KEY` and the judge's
`ANTHROPIC_API_KEY` in the suite process, so a job per host would still hold those.

Set the variable only after every one of those keys meets the rules above. To turn host variants
off again, delete the variable.

### Run a coding-agent host

Use a host variant when published setup, plugin discovery, or actual CLI behavior decides the
result. The host runs a shell with network access under the suite user. Read the credential
and isolation requirements before starting the variant. See [Security of host variants](#security-of-host-variants).

For example, select one Claude Code plugin case and preview its cost.

```bash
bun run src/bin.ts plan --case migration-decision --host claude --condition plugin --model haiku-5.5
```

With dedicated staging keys and a capped provider key, run the selected case.

```bash
keyshroud run --only COMPOSIO_API_KEY,COMPOSIO_USER_API_KEY,ANTHROPIC_API_KEY -- \
  bun run src/bin.ts run --case migration-decision --host claude --condition plugin \
    --model haiku-5.5 --mode live --allow-host-variants
```

For a keyless host replay, pass a committed row ID to `run --mode replay --row` and include
`--allow-host-variants` on the recording OS. Host binaries and the CLI may install, and the
agent's own shell or web tools can still use the network.

## Trace a row from the report to its evidence

This section follows one row to the evidence behind its verdict. To decide what a status or a
missed funnel step means first, see [How to reason about a failure](../README.md#how-to-reason-about-a-failure).

A batch directory holds everything about one run.

| File                       | Contents                                                                                                                                                                                   |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `rows.jsonl`               | One JSON row per planned variant.                                                                                                                                                          |
| `matrix.md`                | The report: counts, a summary by case with each failure's funnel step and next step, what was real, one table per case, the funnel, defects, observations, costs, and one section per row. |
| `traces/<rowId>.json`      | The full record of one executed row.                                                                                                                                                       |
| `preflight.json`           | The preflight of a live or record batch.                                                                                                                                                   |
| `failed-evidence/<rowId>/` | The recording of a record-mode variant that did not qualify as a bundle.                                                                                                                   |

To go from a variant in `matrix.md` to what happened, follow these steps.

1. Find the variant in the table for its case. Models run down the table and surfaces run across.
   The variant shows each turn's outcome, or the reason the row did not run.
2. Follow the variant's "details" link to the row's section in the appendix. The section lists the
   status, the failed checks with their evidence, the funnel, the dependencies, token usage,
   cost, time, and the rerun command.
3. Open the trace that the section links. In the trace file, `case` holds the request's ID,
   source hash, and session. `sessionTools` holds the names of the tools the model was given.
   `trace.events` holds every user message, model turn, tool call with its arguments, tool
   result as returned, and final answer, in order. `verdict` holds every check of every turn.
4. Copy the `Rerun` line to run the same row again in the same mode.

```bash
bun run src/bin.ts run --row migration-decision__staging__sdk-typescript__haiku-5.5__t1 --mode live
```

A `blocked`, `stale`, or `not-run` row has no trace. Its section states the reason and the
evidence for it instead.

Rows, the matrix, and traces pass the scanner before they are written. The scanner replaces
credentials, sensitive headers, email addresses, and your home directory. It also replaces the
identity of the recording account: Composio org IDs (`ok_…`), the org name it learns from the
org list, session info, and `composio whoami` output it scans, and your local username (from
HOME, USER, or LOGNAME; generic accounts such as `runner` are skipped). The write fails when
anything is left. `preflight.json` goes through the same scanner, and so do the example rows and
the files the published-examples package commits and writes.

A published bundle or report that predates a scanner rule keeps the value it was written with:
see [Recording identity](#recording-identity).

## Replay bundles

A replay bundle is the recorded traffic of one graded live row, passed or failed. Bundles live
in `fixtures/<rowId>/`, and `fixtures/index.json` lists them with a checksum of each manifest.
A replay reads only bundles that the index lists.

Git ignores `fixtures/`. The bundles ship as one archive attached to a GitHub release, and
`fixtures.lock.json` pins that release by tag, URL, and SHA-256. `bun run fixtures:fetch`
downloads the pinned archive, checks its digest, and extracts it into `fixtures/`. It skips the
work when its stamp in `.cache/` shows that `fixtures/` already holds the pinned archive, so it
does not notice a bundle you edited or deleted. Pass `--force` to extract the archive again. A changed `fixtures.lock.json` in a
pull request is how a new set of recordings reaches CI.

| File                      | Contents                                                                                                                                                                                                                                                                                              |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `manifest.json`           | The row and case IDs, the case source hash, the model, the SDK, CLI, host, and plugin versions, a digest of the tool definitions, a digest of the judge prompts, the recording time, the batch and commit it came from, the live verdict, the number of recorded turns, and a checksum of every file. |
| `llm/recording.json`      | Request match keys and the model's responses. Absent for cases that run with no model.                                                                                                                                                                                                                |
| `llm.wire.json`           | The wire capture of the provider's own response bodies, for the wires that cannot be rebuilt from `llm/recording.json` (Gemini). Checksummed in the manifest, and its absence makes a replay refuse the bundle. Present only when the model's wire needed it.                                         |
| `judge.wire.json`         | The same capture for the judge's model, when its wire needed it.                                                                                                                                                                                                                                      |
| `backend.cassette.json`   | Every request to the Composio backend with its response.                                                                                                                                                                                                                                              |
| `dashboard.cassette.json` | Every request to the Composio dashboard with its response. Present in CLI control bundles and required in current host bundles.                                                                                                                                                                       |
| `judge/recording.json`    | The judge's requests and responses. Absent when no check uses the judge.                                                                                                                                                                                                                              |
| `trace.json`              | The trace of the live run.                                                                                                                                                                                                                                                                            |
| `verdict.json`            | The verdict of the live run. A replay must reproduce it.                                                                                                                                                                                                                                              |

A replay must use every recorded turn exactly once. A missing, unused, unmatched, or duplicated
turn fails the row. So does a turn or a backend exchange that the manifest does not list. A file
in the bundle directory that the manifest does not list makes the row `stale`.

A replay compares the whole headline, not only the per-turn verdicts: the first attempt, whether
the row recovered, and the funnel. Those are the fields `regrade` compares, so the two
acceptance paths cannot disagree about what "the same verdict" is.

### Recording identity

The recorders scrub the model fixture files, provider wire captures, and backend cassettes
before writing them. AIMock uses a private temporary spool for upstream responses and
removes it when the recorder closes. The compact model fixtures keep request digests in
place of repeated prompt text. Credentials and staging account identifiers get stable
placeholders where replay can use them. A recording whose redaction changes its replay
verdict is kept as failed evidence. The keyless
`test/scan-committed.test.ts` checks every bundle and cassette in `fixtures/`. Recording jobs also
scan changed bundles against the actual credentials in their environment before upload.

### When a bundle goes stale

A replayed row is `stale`, not `failed`, when the bundle no longer describes the code or
config it was recorded from. The row's detail names one or more of these reasons.

| Reason                                                                  | Cause                                                                                                                                                                               |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `format-changed`                                                        | `recording.format` in the config changed.                                                                                                                                           |
| `case-source-changed`                                                   | The case's user turns, session, `scorerRevision`, or a rubric revision changed.                                                                                                     |
| `prompt-revision-changed`                                               | The subject system prompt or judge configuration changed.                                                                                                                           |
| `tool-schema-changed`                                                   | The tool definitions given to the model differ from the recorded ones (SDK and CLI rows; a host row notes it in `hostToolDrift`, since a host describes its platform in its tools). |
| `sdk-version-changed`                                                   | The SDK release in the config changed.                                                                                                                                              |
| `model-id-changed`                                                      | The model's catalog ID changed.                                                                                                                                                     |
| `cli-version-changed`, `host-version-changed`, `plugin-version-changed` | A CLI, host, or plugin version changed.                                                                                                                                             |
| `too-old`                                                               | The bundle is older than `recording.maxAgeDays`.                                                                                                                                    |
| `recorded-in-future`                                                    | The bundle's recording time is later than the current time.                                                                                                                         |

A row is also `stale` when the index lists a bundle that is missing from disk, when a bundle
is on disk and the index does not list it, and when a manifest differs from the one the index
lists. Never edit a bundle by hand. Record it again, or run `regrade` when only a grader changed.

A stale row fails `run`, so it fails the replay workflow on every pull request. The age limit
means that bundles need a refresh even when nothing changed. The weekly live workflow records
the stale rows, publishes a new fixture release, and opens a pull request that updates
`fixtures.lock.json`. Merge that pull request to keep the replay check green.

### Refresh a bundle

Use `refresh` for the exact row from the replay summary. If files are missing or edited but
the recording still matches the suite, run `bun run fixtures:fetch --force` instead. Use
[regrade](#after-a-grader-change) for scorer-only changes.

1. Preview the estimate. The dry run needs no keys.

   ```bash
   bun run src/bin.ts refresh --row impossible-request__staging__sdk-typescript__haiku-5.5__t1 --dry-run
   ```

2. Record and verify the row. This uses staging and spends provider credits. Provide the
   project key and model provider key. Cases that use the judge also need
   `ANTHROPIC_API_KEY`. For host rows, review the host policy before passing
   `--allow-host-variants`. See [Security of host variants](#security-of-host-variants).

   ```bash
   keyshroud run --only COMPOSIO_API_KEY,ANTHROPIC_API_KEY -- \
     bun run src/bin.ts refresh --row impossible-request__staging__sdk-typescript__haiku-5.5__t1
   ```

3. Read `recording` in the summary. `promoted` or `promoted (last live verdict: failed)`
   means the exact bytes passed strict replay and replaced the bundle and its index entry.
   The summary includes a `verify` command for that row if you want to replay it again.

4. Publish the new bundle set. `fixtures pack` archives `fixtures/` and rewrites
   `fixtures.lock.json` to point at the release tag you name. Creating the release publishes
   the archive, so run it only after the scan and the replay pass.

   ```bash
   tag="first-task-fixtures-$(date -u +%Y-%m-%d)-<topic>"
   bun run src/bin.ts fixtures pack --tag "$tag" --out "${TMPDIR:-/tmp}/$tag.tar.gz"
   gh release create "$tag" "${TMPDIR:-/tmp}/$tag.tar.gz" --repo ComposioHQ/composio --prerelease \
     --title "First-task fixtures ($tag)"
   ```

5. Commit `fixtures.lock.json`. CI fetches the new archive from the lock.

`refresh` exits successfully when promotion succeeds. The row still reports its live verdict.
If replay disagrees or promotion fails, the previous recording remains indexed and the new
evidence is kept under `results/<batch>/failed-evidence/<rowId>/` when it can be saved safely.
Use separate checkouts for concurrent recording processes that would write to the same
fixtures directory.

A row that failed live therefore replaces its bundle with one that records the failure. The
replay then reproduces the failed verdict, the matrix shows the row as `failed`, and the replay
check stays green. Use `defects` to see what to fix.

To retire a bundle, delete its directory and its entry in `fixtures/index.json`, then publish
the set as in step 4. The row then replays as `blocked` with the reason `no-recording`.

### After a grader change

A grader change shows up in replay in one of two ways. If you raised the case's
`scorerRevision`, its bundles are `stale` with the reason `case-source-changed`. If you did
not, a bundle that the grader now scores differently is `failed`, and the row's detail says
that the replayed verdict differs from the last live verdict. In both cases the recorded
traffic is still valid. Only the stored verdict is out of date.

`regrade` accepts the new verdicts from the recordings. It needs no keys, calls no model, and
spends nothing. Raise the `scorerRevision` of every case whose grader changed, then regrade the
batch that recorded the bundles.

```bash
bun run src/bin.ts regrade --batch <batch>
bun run src/bin.ts report --batch <batch>
bun run src/bin.ts run --mode replay
```

For each graded row of the batch, `regrade` grades the stored trace with the current grader.
The judge is answered only from the exchanges recorded for that row, which come from its bundle
or from `failed-evidence/<rowId>/`. When the verdict and the source hash are unchanged, nothing
is written. Otherwise the command rewrites three things, all through the scanner:

- The row in `rows.jsonl`, in place. Its status, turns, funnel, first-attempt and recovery
  flags, source hash, and time to the first correct answer follow the new verdict. A `regraded`
  artifact records the time, both source hashes, and the checks that flipped in each turn.
- The `verdict` and the source hash in the row's trace file.
- The bundle's `verdict.json`, its manifest, which gains `regradedAt`, and its entry in
  `fixtures/index.json`.

Cost, token usage, wall time, the recorded model turns, the backend cassette, and the judge
exchanges stay exactly as the live run left them. Blocked rows, observed rows, and replay
batches are not regraded.

The command prints a JSON summary. `unchanged` lists the rows it left alone, `rehashed` the
rows with the same verdict under a new source hash, and `changed` the rows with a new verdict,
each with the status and the first failed check before and after. Run `report` to render the
matrix again, replay to confirm that no bundle is stale or drifts, and commit the changed files
under `fixtures/`. To rehearse on a copy first, pass `--fixtures <dir>` and a path to a copy of
the batch directory.

`regrade` exits 1 when `needsLiveRerun` is not empty. It leaves those rows and their bundles
untouched. A row needs a live rerun in these cases.

- The grader asks the judge a question that has no recorded exchange. This happens when a
  rubric or the judge prompt changed, or when a check now reaches the judge with an answer it
  was never asked about.
- A rubric revision, the judge model, or the subject's system prompt changed after the
  recording.
- The regrade would leave a recorded judge exchange of a bundle unused, so the bundle could
  no longer replay.
- The recorded run is not a run of the case as it stands: its user turns, session options or
  toolkit restriction differ from the case, or the trace does not record them.
- The stored trace is not the row's own: its row, batch or content does not match.
- A bundle recorded in the same batch holds another run of the row than the stored trace. The
  row is regraded and that bundle is left alone.
- The trace file, the bundle, or the failed evidence is missing or fails its checksums.
- The row ran on a host and its grader uses the judge. A live host run leaves no recording,
  and `regrade` does not read the bundle of a recorded host row, whose trace holds
  placeholders for the variant's paths.

While it writes, `regrade` keeps a journal at `results/<batch>/regrade.pending.json`. A run
that was interrupted leaves the journal behind, and the next `regrade` first puts the
half-written bundles back as they were.

Record each of those rows again as described in [Refresh a bundle](#refresh-a-bundle), one row
per command. Pass the project key, the key of the row's model provider, and
`ANTHROPIC_API_KEY` for the judge.

```bash
keyshroud run --only COMPOSIO_API_KEY,OPENAI_API_KEY,ANTHROPIC_API_KEY -- \
  bun run src/bin.ts run --mode record --row migration-decision__staging__sdk-typescript__gpt-6.2-sol__t1
```

The run writes its own batch and replaces the row's bundle. To show the new row in the earlier
report, merge the two batches with `report --merge <batch>,<new batch>`.

## How the graders work

A grader reads the trace and returns checks for each turn. A turn passes when every deciding
check passes. A row passes when every turn passes. Diagnostic checks appear in the report and
never change a verdict.

Graders score retrieval and citations from the tool results in the trace, with no model
involved. For the shared migration task, the grader requires that a tool returned the specific
Hacker News comment the task depends on, and that a tool returned a passage from the Cloudflare
Workers docs that states the requirement. A docs link in the answer counts as a citation only
when a tool returned a supporting passage from that page. A fact that the model fetched
from the web inside the sandbox, or recalled without a tool result, does not count.

Other checks follow the same rule. `called-expected-tool` and the record checks compare the
arguments and payload of the fixed lookups. The read-only checks fail a turn in which the
subject attempted a write, whether the guard refused it or it ran from sandbox code, and a turn
in which the subject fetched the web itself instead of using Composio. A connection call is a
diagnostic check: it appears in the report and decides the finding about connection prompts,
and it does not fail the turn. The first-run checks read the host's own transcript to see whether
it called Composio, whether it met the not-logged-in error, and whether the answer says how it
was sourced.

The graders use a judge model for one thing: reading the meaning of a free-text answer. The
judge gets one request per answer and must reply through one tool whose fields are the rubric's
labels, such as the verdict of the answer or whether it claims a finished migration. Code in
`src/judge/decisions.ts` turns the labels into check outcomes. The judge never sees the
expected verdict and never decides a pass. A judge reply outside the rubric is an error, not a
default label. The turn then fails on the deciding check `graded`.

`test/grader-mutation.test.ts` holds a known-good trace for each grader and a set of planted
faults, such as the right links with the wrong verdict. Each fault must fail on the check that
names it. Add a planted fault whenever you add a check. See [Add a
grader](../docs/AUTHORING.md#add-a-grader).

### Judge calibration

The judge is checked against labelled answers in `test/fixtures/judge/calibration.json`. The
file states who assigned the labels in `labelledBy` and `labelStatus`. Today the author of the
graders assigned them, and no person has reviewed them, so agreement shows that the judge reads
the rubrics the way their author does. It does not show accuracy against a human. Answers copied
from recorded runs carry `needsHumanReview`. The calibration run puts every answer to the
configured judge and compares the labels that decide a check.

```bash
keyshroud run --only ANTHROPIC_API_KEY -- bun test test/judge-calibration.live.test.ts
```

The run writes `results/judge-calibration.md` with one line per answer and the agreement
count. It fails when the judge returns no usable labels for an answer. Without the key, the test
skips. The keyless `test/judge-calibration-set.test.ts` checks that the set is fully labelled,
states who labelled it, and holds passing and failing answers for every scenario.

Rerun the calibration when you change the judge model in the config, a rubric, or the judge
prompt. When you change what a rubric asks, raise its `revision`. The new revision changes the
source hash of every case that uses the rubric, so their bundles become stale and need a new
recording.

### Audit the migration judge on frozen traces

Run the audit from `ts/e2e-tests/first-task`. The plan selects seven committed recordings per
SDK entry point and includes the committed host recordings for the shared migration task.
The live audit runs the current grader and the trace judge twice each on the sanitized traces.
It uses the suite's per-variant budget for the whole comparison. It calls only the judge provider.

```bash
bun --no-env-file src/judge/run-trace-audit.ts
keyshroud run --only ANTHROPIC_API_KEY -- bun --no-env-file src/judge/run-trace-audit.ts --live
```

`results/trace-audit/summary.md` gives judge input tokens, estimated cost, and repeat agreement.
It reports grounded completion and retrieval of both sources through Composio separately.
These verdicts are a diagnostic alongside the replay gate. The audit preserves event order,
marks shortened fields, and verifies quoted evidence against the exact visible text.

Give `review-priority.json` to a reviewer before sharing the scores. It contains disagreements,
abstentions, and a few agreement controls with their full recorded evidence. In a copy of that
file, set `label` to `pass`, `fail`, or `insufficient-evidence` and add a `reason`. Leave
unreviewed labels as `null`. Assess both turns, using the tool records to check what the
answer claims, regardless of which route found the evidence. Generate the comparison offline.

```bash
bun --no-env-file src/judge/run-trace-audit.ts --report /path/to/completed-review.json
```

## Blocked reasons

A `blocked` row always names one of these reasons, with a detail and the evidence for it.

| Reason                         | Meaning                                                                                                                                          |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `missing-credential`           | A key the variant needs is not in the environment. The detail names the key.                                                                     |
| `model-not-listed`             | The config marks the model as absent from its provider's catalog.                                                                                |
| `model-ambiguous`              | More than one catalog entry could be the model, and the config does not choose one.                                                              |
| `model-unavailable`            | The provider rejected the model, or the host could not select it.                                                                                |
| `model-silent-fallback`        | The provider or host answered with a different model than the one requested.                                                                     |
| `provider-timeout`             | The provider did not answer within the configured timeout.                                                                                       |
| `provider-rate-limited`        | The provider kept answering with a rate limit through the configured retries.                                                                    |
| `provider-error`               | The provider kept answering with a server error through the configured retries.                                                                  |
| `variant-timeout`              | The variant ran longer than `budget.variantWallTimeSeconds` and was cut off.                                                                     |
| `host-not-installed`           | The host CLI is missing and could not be installed.                                                                                              |
| `host-version-mismatch`        | The host CLI reports a version other than the configured one.                                                                                    |
| `host-cannot-run-unattended`   | The host could not run without a person, or its output could not be parsed.                                                                      |
| `host-variants-not-enabled`    | A run selected host variants without `--allow-host-variants`.                                                                                    |
| `cli-replay-not-enabled`       | A replay selected standalone CLI controls without `--allow-cli-replay`.                                                                          |
| `condition-not-established`    | The host session did not show the plugin state that the variant's condition requires.                                                            |
| `environment-unreachable`      | The backend did not answer as the configured origin, or setup against it failed.                                                                 |
| `tool-catalog-missing`         | A toolkit or tool the cases depend on is not in the catalog.                                                                                     |
| `reference-changed`            | An official page a case is graded against no longer states what the case expects.                                                                |
| `budget-exhausted`             | The batch budget was spent before the variant started.                                                                                           |
| `batch-cut-short`              | The batch's own wall clock passed, or the process was signalled, before the variant started. Restart it, or raise `budget.batchWallTimeSeconds`. |
| `replay-transport-unsupported` | Earlier batches only: Gemini replay before the suite captured provider response bodies.                                                          |
| `replay-not-implemented`       | Earlier batches only: a host variant, before host variants could be replayed.                                                                    |
| `replay-platform-mismatch`     | A host variant replayed on an OS other than `recording.hostPlatform`: the system tools on a variant's PATH differ by OS.                         |
| `no-recording`                 | Replay mode found no bundle for the row.                                                                                                         |

A failure of Composio's own published setup on a host is not a block. A failed installer,
binary, version check, checksum, or plugin setup gives a `failed` row at the funnel's setup
step, with the first failed operation `setup:<step>`. Network failures during setup stay
`blocked`.

Blocked rows stay in the report. See [When a run exits 1](../README.md#when-a-run-exits-1) for
the matrix gate and [Start here](../README.md#start-here) for local runs.

## CI workflows

| Workflow                                      | Runs                                                                                                                             | Real dependencies                                            |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `.github/workflows/e2e.first-task.replay.yml` | On pull requests and pushes to `next` that touch the suite, the core SDK, the Python SDK or its lockfile, or published examples. | Keyless. Cold caches may download pinned artifacts.          |
| `.github/workflows/e2e.first-task.live.yml`   | Weekly, and on manual dispatch.                                                                                                  | Models, staging, the judge, and hosts when they are enabled. |

The replay workflow runs the typecheck, a scan of the committed reports, `bun test`,
`run --mode replay` here, and `bun run src/bin.ts check` in `ts/e2e-tests/examples`, which holds
the published-examples lock. It appends the matrix to the job summary and uploads the batch. A bundle that records a failed live verdict keeps the check green as long as its
replay fails on the same checks. The matrix still shows the row as `failed`.

Two things about that job are worth knowing. `bun test` scans every committed bundle and
cassette with `test/scan-committed.test.ts`, so a pull request that adds or edits one is scanned
before review. The workflow scans committed reports in the preceding step. The Linux replay
job leaves standalone execution disabled. See [What is verified in replay today](#what-is-verified-in-replay-today).

The trusted `host-bundles` job uses `macos-latest` on schedule and manual dispatch. It opts
into the CLI controls and one bundle per recorded host in `test/replay.test.ts`. The documented
Claude Code replay gap is `cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1`.
Its replay requested an extra toolkit-list exchange, and the cassette had no answer. See
[Refresh a bundle](#refresh-a-bundle).

The live workflow runs in the `staging` environment. Its `plan` job prints the cost estimate
before any paid job starts. The SDK variants run as one batch. The host variants and the
`cli-direct` control rows run as another. `budget.maxBatchCost` bounds each batch. The
scheduled run uses record mode, and its last job opens a pull request with the refreshed
bundles, including bundles of rows that failed live. It never pushes to `next`.

Host variants are opt-in. They run when the repository variable `FIRST_TASK_HOST_VARIANTS` is
`enabled` or a dispatch sets `host_variants`. Otherwise the second batch holds only the
`cli-direct` control rows, its job holds no provider key, and the summaries state how many
host variants did not run. Read [Security of host variants](#security-of-host-variants) before you
enable them.

A batch step passes when the batch finished, whatever its rows say. Failed, stale, and not-run
rows are results. The step fails in these cases:

- `run` printed no final summary, exited with a status other than 0 or 1, or exited 1 without
  listing a problem.
- A planned variant has no row in `rows.jsonl`, or `matrix.md` was not written.
- No row ran to a verdict.

A manual dispatch accepts the planner filters, the mode, the number of trials, and a
`max_cost`. The run is refused when the estimate exceeds `max_cost`. Otherwise `max_cost` is
divided between the two batches in proportion to their estimates and passed to each as
`run --max-cost`. The examples job runs after both batches, from `ts/e2e-tests/examples`, and passes what they
left of `max_cost` to `run --max-cost`. Each batch is counted at an upper bound summed from its
own `rows.jsonl`: the cost of a row where it has one, and `budget.maxVariantCost` for a row with a
model and no cost. That is deliberate. The total a run reports is a floor, because a variant that
ran out of time can drop its spend and an unpriced model counts as zero, so settling the
examples against it could hand them budget that is already gone. A batch with rows whose cost is
unknown says how many in a warning and in the job summary. A batch that wrote no readable
bound, or reported nothing at all, counts at its share of the limit; without a share to go by,
the whole limit counts as spent.

The standalone `preflight` job checks staging and releases without provider keys. Each paid
batch probes its own models. The host batch checks its binaries on macOS when it has agent
variants. CLI-only control batches run on Linux and receive no model keys.

The examples job gives its keys only to the step that runs the examples and the step that
scans the results. It installs the Composio CLI with the `install.sh` of the checkout, not
with a downloaded script. The job runs the examples in `ts/e2e-tests/examples` and starts the
artifact scan in `ts/e2e-tests/first-task`, where the scanner lives.

The `report` job merges the SDK, host, and example batches with `report --merge`. It appends
the merged matrix, which holds the defect list, and the output of `findings` to the job summary.
It scans the tree it assembles before it uploads it, and it uploads the merged matrix and the
output of `defects` with the batches they link to.

The SDK and host jobs scan the rows and traces they wrote and upload bundles changed by the run.
The host job uses macOS when host agents are enabled. The publisher scans and merges both jobs'
changed bundles, rebuilds the index, and runs the committed-corpus check before opening a refresh PR.

### Schedules this suite consolidates

The consolidated jobs now own the coverage that the two daily example schedules provided.

- **Source provider examples:** the `examples` job of `e2e.first-task.live.yml` builds the
  workspace SDK packages before running the source and published examples. Its live
  tool-calling examples pass only when the answer agrees with the tool payload. The SDK variants
  also exercise OpenAI models through tool-router sessions on staging with the TypeScript and
  Python SDKs.
- **Provider smoke:** `ts.examples.yml` has an `openai` and `mastra` matrix job on same-repo
  pull requests and pushes. It builds the workspace packages and runs each provider's `smoke`
  script against staging. These scripts call no LLM and need no model-provider key, but they
  do require `COMPOSIO_API_KEY`. An eligible run without that key fails instead of self-skipping.
  Fork pull requests run only the existing keyless examples job and never wait for the secret.
- **Manifest sweep:** the `manifest-sweep` job of `e2e.first-task.live.yml` runs on the weekly
  schedule and on dispatch, where `manifest_sweep` defaults to true. The schedule always runs
  the full baseline manifest with `--llm mock` and excludes `googledrive`, because Drive has no
  staging auth. Dispatch inputs select the language, entry IDs, toolkit exclusions,
  baseline/candidate client, and mock/live model traffic. Candidate TypeScript and Python
  artifacts come from HTTPS URLs and are required only for selected candidate languages.
  Repository owners approve the artifact bytes by setting the corresponding SHA-256 repository
  variable, `FIRST_TASK_APPROVED_CANDIDATE_TARBALL_SHA256` or
  `FIRST_TASK_APPROVED_CANDIDATE_WHEEL_SHA256`. The job checks the digest before exporting the
  artifact path. A Python artifact URL must preserve its wheel filename. Hosted candidate sweeps
  require mock model traffic. Baseline live sweeps require both provider keys and an empty
  `max_cost`, because they do not report spend to the batch budget. The job provisions
  the selected resources with `--gc --initiate-missing`, loads the emitted
  `COMPOSIO_EXAMPLES_*` exports only after successful provisioning, and scans
  `.artifacts/examples-parity` before uploading `first-task-manifest-sweep`.

The legacy `examples-live.yml` workflow has been removed. Candidate-client comparison and
narrowed or live sweeps now use the `manifest_*` dispatch inputs above.
`ts.examples-nightly.yml` remains manual-only for full LLM provider runs until its scheduled
replacement is proven green.

The scheduled sweep cannot create a human OAuth grant by itself. Until a maintainer completes
the one-time Gmail, GitHub, and Slack authorizations for the staging examples user, provisioning
with `--initiate-missing` fails and prints the authorization URLs. That failure stops the job
before the sweep. It is not a green skip. After those grants are authorized once, later runs
can reuse them. Drive stays outside the scheduled selection until staging has Drive auth.

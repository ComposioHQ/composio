# First-task authoring guide

How to add a case, write a grader, and register a coding-agent host. Read the
[README](../README.md) first for the concepts (case, variant, row, and the funnel), and the
[runbook](RUNBOOK.md) for the modes, the bundles, and the graders at work. Run every command on
this page from `ts/e2e-tests/first-task`. The inventory of published examples is a separate
package. See [`ts/e2e-tests/examples`](../../examples/README.md).

Most new cases start as a diagnostic case: you register it and run it with `eval`, with no host,
no matrix rule, and no recording. Promote it to the product matrix only when it should count in
release reporting and replay in CI.

## Contents

- [Add a diagnostic case](#add-a-diagnostic-case)
- [Add a product case](#add-a-product-case)
- [Add a grader](#add-a-grader)
- [Add a controlled evaluation](#add-a-controlled-evaluation)
- [Add or update a host descriptor](#add-or-update-a-host-descriptor)
- [The inventory of published examples](#the-inventory-of-published-examples)

## Add a diagnostic case

A diagnostic case isolates one step of the funnel, so that a failure of the shared task can be
traced to it. `eval` runs a registered case on an SDK, so the case needs no host, no matrix rule,
and no recording.

1. Define a `FirstTaskCase` in `src/cases/diagnostics.ts`. Give it an `id`, a one-line
   `title`, `split: 'diagnostic'`, the `userTurns` in the user's own words, and a `session`
   that names its toolkits and whether search is on. Use only toolkits that need no connected
   account: `hackernews`, `gleif`, or `cloudflare_docs_mcp`.
2. Set `guard: readOnlyGuard`. Pick a `grade` function from `src/graders/`, and write a new
   one only when no existing grader can decide the answer. See [Add a grader](#add-a-grader).
   Set `scorerRevision: 1`, and list the judge `rubrics` the grader uses, or none.
3. Add the case to `DIAGNOSTIC_CASES` at the end of the file. It now appears in
   `bun run eval --list`.
4. Name the product finding the case measures. Put the finding's number in the case's
   `findings`, and the case ID in that finding's `caseIds` in `src/cases/findings.ts`. The
   registry test fails for a case that no finding references.
5. Run the registry test.

   ```bash
   bun test test/cases-registry.test.ts
   ```

6. Preview the cost, then run the case live against staging. A new case has no recording, so
   replay blocks it with `no-recording`.

   ```bash
   bun run eval --case <id> --model haiku-5.5 --mode live --dry-run
   keyshroud run --only COMPOSIO_API_KEY,ANTHROPIC_API_KEY -- \
     bun run eval --case <id> --model haiku-5.5 --mode live
   ```

7. Read the trace under `results/eval/<batch>/traces/` before you trust the verdict. See
   [Run a prompt change](RUNBOOK.md#run-a-prompt-change).

The case stays out of `plan`, `run`, and the release report until it has a matrix rule. Add one
when the case should count as release coverage. See [Add a product case](#add-a-product-case).

## Add a product case

A product case has a rule in the config's `matrix`, so `plan` and `run` include its variants, the
release report counts it, and CI replays its bundles.

1. Start with a registered `FirstTaskCase`. If the case depends on a real host, register it
   in `HOST_ONLY_CASES` in `src/cases/first-run.ts`.
2. Write the grader in `src/graders/` and add a known-good trace and planted faults to
   `test/grader-mutation.test.ts`. Follow [Add a grader](#add-a-grader) for judge cases.
3. Add a rule to `matrix` in `first-task.config.ts`. A case can also have a model-free rule
   for its fixed lookup. Each rule must produce distinct row IDs.
4. Check the grader, registry, and plan.

   ```bash
   bun test test/grader-mutation.test.ts test/cases-registry.test.ts test/plan-matrix.test.ts
   bun run src/bin.ts plan --case <id>
   ```

5. Run a narrow live selection. Read the trace before you trust the verdict.
6. Record the required replay rows and publish their bundles in a new fixture release. See
   [Refresh a bundle](RUNBOOK.md#refresh-a-bundle).

Raise `scorerRevision` when the grader changes. Offline `regrade` can update the verdict
when the recorded traffic still answers the same requests. A changed user prompt or
session needs a new recording. See [After a grader change](RUNBOOK.md#after-a-grader-change).

## Add a grader

A grader lives in `src/graders/`. It reads the trace and returns checks for each turn: a turn
passes when every deciding check passes, and a diagnostic check appears in the report without
changing a verdict. Score retrieval and citations from the tool results in the trace, with no
model involved, wherever the check can be decided from them. A fact that the model fetched from
the web inside the sandbox, or recalled without a tool result, does not count.

1. Add the check, and give it an `id` that names what it measures. The report, `defects` and
   the mutation tests all quote that ID.
2. Add a known-good trace and a planted fault to `test/grader-mutation.test.ts`. The file holds a
   known-good trace for each grader and a set of planted faults, such as the right links with the
   wrong verdict. Each fault must fail on the check that names it, so add a planted fault
   whenever you add a check.
3. If the check needs the judge, add the question to a rubric in `src/judge/rubrics.ts` and map
   its labels to check outcomes in `src/judge/decisions.ts`. The judge gets one request per
   answer and must reply through one tool whose fields are the rubric's labels. It never sees the
   expected verdict and never decides a pass: a reply outside the rubric is an error, and the
   turn fails on the deciding check `graded`.
4. Add labelled answers to `test/fixtures/judge/calibration.json`, stating who assigned them in
   `labelledBy` and `labelStatus`, then run the calibration. See [Judge
   calibration](RUNBOOK.md#judge-calibration).
5. When you change what a rubric asks, raise its `revision`. The new revision changes the source
   hash of every case that uses the rubric, so their bundles become stale and need a new
   recording.
6. Run the keyless tests. `bun run src/bin.ts findings` also runs the mutation tests, because
   they decide the finding about weak graders.

```bash
bun test test/grader-mutation.test.ts
bun run src/bin.ts findings --batch <batch>
```

After a grader-only change, raise the `scorerRevision` of every case whose grader changed and
regrade the batch that recorded the bundles, instead of recording them again. A bundle that the
grader now scores differently is `failed` in replay until then: its detail says that the
replayed verdict differs from the last live verdict, because the recorded traffic is still
valid and only the stored verdict is out of date.

## Add a controlled evaluation

The evaluation core in `src/core/` runs one case with the model, tools, guard, and grader that
you supply, and needs no staging, registry, or recording. Use the core when a case can be judged from the conversation and tool results. A routing
check can require an expected tool call, a successful result, and an answer grounded in that
result. Use scripted adapters for repeatable checks of guard and grader behavior. Use live
`eval` to measure how current models respond to changes.

1. Define an `EvaluationCase` with an ID, user turns, a tool guard, and a grader. The verdict
   shape belongs to the case. For example, a routing grader can return the expected and
   actual tool names along with its verdict.
2. Call `evaluate(case, runtime)` from `src/core/evaluate.ts`. The runtime supplies the
   `ModelConversation`, `JourneySession`, limits, and cost function. An SDK session can supply
   the tools directly. The loop calls only listed tools and applies the guard before dispatch.
3. Inspect the returned `trace` and `verdict`. A grader error stays in the verdict `Result`,
   so you can still inspect the trace.
4. Pass the trace and a redactor to `recordTrace`. Serialize the returned recording to JSON.
   Use `decodeRecording` and `replayGrade` to grade that evidence again. Inspect the redacted
   trace before sharing it. Supply a scripted judge if the grader needs one for offline replay.

The runnable example uses a scripted model, a `get_status` tool, and a grader that requires
both the call and the grounded answer. The test then replays the redacted evidence.
See [Standalone evaluation example](../test/core-evaluation.test.ts).

```bash
bun test test/core-evaluation.test.ts
```

## Add or update a host descriptor

Read the host execution policy before changing an unattended command. Permission flags affect
what the agent can do with its shell and credentials. See [Security of host variants](RUNBOOK.md#security-of-host-variants).

1. Register the protocol in `src/hosts/descriptors.ts`. Set the installation method and
   supported operating systems and architectures. Use `path` for a preinstalled binary or
   `path-or-mise` for a pinned mise fallback. The runner checks the binary version against the
   pin in either case.
2. Declare the command's arguments in order. Use the slots from `src/hosts/invocation.ts` for
   the model, session resume arguments, permissions, or prompt. Choose stdin or an argv
   argument for the prompt. Put the sandbox mode, unattended flags, and any explicitly
   pre-approved tools under `permissions`. List the required help flags so preflight catches
   incompatible binary releases.
3. Supply the stream parser in `parse`. It returns the final answer, session ID, and trace
   events. Set the model-call and timing fields to match what the host actually reports.
   Add a `prepare`, `modelProbe`, or plugin hook when the protocol needs it. Hosts that take
   the configured model ID directly can use the default preparation.
4. For a new host ID, add it to `HostId` in `src/config-schema.ts` and the `Surface` schema
   in `src/domain.ts`. Register its pinned binary, model labels, credential name, and plugin
   conditions in `first-task.config.ts`. Register its clean-home paths in
   `src/hosts/environment.ts` and its inventory reader in `src/hosts/inventory.ts`.
5. Add representative stream and command examples to the keyless tests. Cover both prompt
   transport and session resume. Confirm help probes match the unattended flags.

```bash
bun run typecheck
bun test test/hosts-invocation.test.ts test/hosts-streams.test.ts test/host-record-replay.test.ts
bun run src/bin.ts plan --surface host
```

Check that the plan contains the expected host and plugin conditions. When you change an
existing host's command or parser, replay one of its bundles on the recording OS. Refresh
only the affected rows when the replay no longer matches. See
[Run a coding-agent host](RUNBOOK.md#run-a-coding-agent-host) and
[Host replay coverage](RUNBOOK.md#what-is-verified-in-replay-today).

## The inventory of published examples

The inventory of published examples is its own package: `ts/e2e-tests/examples`. It inventories
every code block in the READMEs, the docs, `ts/examples`, `python/examples`, the provider demos,
`install.sh`, and `examples-manifest.json`, classifies each block by whether it can execute,
runs the ones that can, and type-checks the snippets against the published packages.

Nothing in it is first-task specific. Read [`../../examples/README.md`](../../examples/README.md)
for its commands, its lock, its exit codes, and the files it commits. This guide stops at the two
places the two suites meet: they share `first-task.config.ts`, and their rows go into the same
`rows.jsonl` through the same `Row` record, so an example batch merges into a first-task matrix
with `report --merge`.

# First-task authoring guide

How to add a case and add a grader. Read the
[README](../README.md) for what the suite measures and the
[runbook](RUNBOOK.md) for the modes, the bundles and the graders at work. Run every command on
this page from `ts/e2e-tests/first-task`. The inventory of published examples is a separate
package: see [`ts/e2e-tests/examples`](../../examples/README.md).

## Contents

- [Add a controlled evaluation](#add-a-controlled-evaluation)
- [Add a product case](#add-a-product-case)
- [Add a grader](#add-a-grader)
- [The inventory of published examples](#the-inventory-of-published-examples)

## Add a controlled evaluation

1. Define an `EvaluationCase` with an ID, one or more user turns, a tool guard, and a grader.
   Grade the visible trace. For a routing check, require the expected tool call and the
   result needed to support the answer.
2. Pass the case and a `ModelConversation` and `JourneySession` to `evaluate`. Supply the tools
   and limits explicitly. Use a scripted model and tools for a keyless test, or pass an open
   SDK session and a provider adapter. The loop dispatches only listed tools and applies your
   guard before dispatch.
3. Use `recordTrace` with a redactor to capture frozen evidence. Serialize the result as JSON.
   Use `decodeRecording` and `replayGrade` to grade it again. Inspect the redacted trace before
   sharing it. A grader that uses a judge needs a scripted judge for offline replay.

The complete example uses just Effect and `src/core/`. Run it with
`bun test test/core-evaluation.test.ts`. See [the example case](../test/core-evaluation.test.ts).

For staging comparisons, add your case to `ALL_CASES` as a `FirstTaskCase` and use
`bun run src/bin.ts eval --case <id> --model <label> --mode live`. This path keeps the SDK
session setup and needs no product matrix rule. Add a matrix rule when the case belongs in
release reporting.

## Add a product case

1. Define a `FirstTaskCase` in `src/cases/`. Give it an `id`, a `title`, a `split`, the
   `findings` it relates to, the `userTurns`, the `session` with its toolkits and whether
   search is on, a `scorerRevision`, the `guard`, the `grade` function, and its `rubrics`.
   Write the request the way a user would. Don't name a tool, an ID, or the expected answer.
2. Add the case to `ALL_CASES` in `src/cases/index.ts`. A case that only hosts run goes in
   `HOST_ONLY_CASES` in `src/cases/first-run.ts`.
3. Write the grader in `src/graders/`. Add a known-good trace and planted faults to
   `test/grader-mutation.test.ts`.
4. If the grader needs the judge, add a rubric to `src/judge/rubrics.ts`, map its labels in
   `src/judge/decisions.ts`, add labelled answers to the calibration set, and run the
   calibration.
5. Name the case in exactly one rule of `matrix` in `first-task.config.ts`. The planner reports
   a case that no rule names and does not plan it.
6. Run the keyless tests, then check the plan and its cost.

   ```bash
   bun test
   bun run src/bin.ts plan --case <id>
   ```

7. Run the case live on one cheap model. Read the trace before you trust the verdict.
8. Record the cells you want replayed in pull requests, and commit the bundles.

The cases use toolkits that need no authentication, so a new project can run them with no
connected account. Keep new cases read-only.

When you change a request, a session, or what a grader requires, raise the case's
`scorerRevision`. The source hash changes, and the old bundles become stale instead of
replaying against a grader they were not recorded for. After a grader-only change, `regrade`
brings the bundles up to date without a new recording. See
[After a grader change](RUNBOOK.md#after-a-grader-change). A changed request or session needs a
new recording.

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

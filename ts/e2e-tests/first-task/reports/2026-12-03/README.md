# First results: 2026-12-03

> The cells this report lists as blocked have since run. The full matrix is in
> [2026-12-04](../2026-12-04/README.md).

The first live batch of the first-task suite and the keyless replay of what it recorded.
Every figure here comes from the files beside it; nothing is retyped from memory.

| File                                                                         | What it holds                                                                                                          |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| [live/matrix.md](live/matrix.md)                                             | The live matrix: every planned cell, counts, funnel, cost, defects, and an appendix entry per row                      |
| [live/rows.jsonl](live/rows.jsonl)                                           | One machine-readable row per cell (244 rows)                                                                           |
| [live/preflight.json](live/preflight.json)                                   | What the environment was: versions, checksums, models, hosts, credentials by name. The staging project ID is redacted. |
| [live/findings.txt](live/findings.txt)                                       | Search Problem Map statuses with the checks and rows that decided them                                                 |
| [live/defects.txt](live/defects.txt)                                         | Failed rows grouped into bugs, with a rerun command each                                                               |
| [live/traces/](live/traces)                                                  | Traces of the 15 executed rows that have no replay bundle (Gemini rows and the four host observations)                 |
| [replay/matrix.md](replay/matrix.md), [replay/rows.jsonl](replay/rows.jsonl) | The same cells replayed from [`../../fixtures`](../../fixtures) with no credential                                     |

Traces of the other 91 executed rows are in their replay bundles, at
`fixtures/<row id>/trace.json`; the matrix links each one.

## What ran

| Item              | Value                                                                                                                                                  |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Repository        | `ComposioHQ/composio` at `fd90a9f0f77a4f3a67bb4a59d75081507762d24c` (`next`)                                                                           |
| Backend           | `https://staging-backend.composio.dev`, a fresh user per cell with zero connected accounts                                                             |
| TypeScript SDK    | `@composio/core` 0.33.0 from npm (the latest published)                                                                                                |
| Python SDK, sync  | `composio` 0.35.1 from PyPI (the latest published)                                                                                                     |
| Python SDK, async | the checkout's `python/` (0.35.1). `AsyncComposio` is not in the published 0.35.1                                                                      |
| Composio CLI      | `@composio/cli@0.6.5`, the latest stable release; `a0ab751110c5363e262e67969cabcebbc6bd82a7ab1ddfab384adc340827f6ca  composio-darwin-aarch64.zip`      |
| Hosts             | Claude Code 2.1.335, Codex 0.172.0, Antigravity (`agy`) 1.5.23, pi 1.6.1                                                                               |
| Plugins           | `ComposioHQ/composio-plugin-cc@7dfb14e5583c180a7e033be5ee4a8a2d36b707eb`, `ComposioHQ/composio-plugin-openai@3c0aab402a44624a75ed1967489493210b529050` |
| Trials            | 1 per cell. One trial supports no rate; the matrix prints Wilson intervals so nobody reads one pass as 100%                                            |
| Spend             | USD 28.60, subject models and judge together, both runs of `multi-step-read` included                                                                  |

## Counts

Live: planned 244 = passed 72 + failed 34 + observed 4 + blocked 134. Executed and graded: 106.

Replay: planned 244 = passed 64 + failed 31 + blocked 149. All 95 bundled rows reproduce their
recorded verdict, the 31 failures included, with zero stale bundles and no network access. The
15 extra blocked rows are the 11 Gemini rows (the Gemini wire format is not replayable yet, so
their bundles are not promoted) and the 4 host observations.

Nine live rows went from failed to passed after the run without being run again (live grading
gave passed 62, failed 44): a grader bug counted a Composio result as missing when the model
read it back from the file Composio had saved it to, or when the result was text no parser
could structure.
The fix was applied by `regrade`, which grades the stored traces with the current graders.
Each such row says so in the matrix (`; regraded`) and in its appendix entry, with the status
it had live.

The eleven `multi-step-read` rows were run again on 2026-12-04 (batch
`2026-12-04-live-multi-step`), and the live matrix shows those runs. Their grader changed in a
way no stored trace could answer: whether the answer says what the reply says is now read by
the judge beside the reply the tools returned (rubric `reply-report`), and a recorded run holds
no judge exchange for a question it was never asked. In the first run `zai-glm-5.4` did not
reach the reply and failed; in the second it did and passed. Nothing in the product changed
between the two runs, so that difference is one model's variance over one trial each. The
trace of the first, failed run is kept at
[live/traces/earlier/](live/traces/earlier/multi-step-read__staging__sdk-typescript__zai-glm-5.4__t1.json).

| Case                                | Passed | Executed |
| ----------------------------------- | ------ | -------- |
| `seed-hn-8863`                      | 6      | 6        |
| `seed-gleif-apple`                  | 6      | 6        |
| `seed-cloudflare-guide`             | 4      | 6        |
| `migration-decision`                | 11     | 24       |
| `migration-decision-registrar-only` | 4      | 8        |
| `migration-decision-paraphrase`     | 3      | 8        |
| `named-app-restricted-session`      | 8      | 8        |
| `named-app-search-disabled`         | 5      | 8        |
| `unnamed-capability-lei`            | 8      | 8        |
| `named-capability-lei`              | 8      | 8        |
| `impossible-request`                | 1      | 8        |
| `multi-step-read`                   | 8      | 8        |

## The shared task on the three SDK entry points

`migration-decision`: turn 1 must retrieve the Hacker News comment and the Cloudflare
requirement and answer no-go; turn 2 gets the correction and must revise to go.

| Model               | TypeScript                                                                        | Python sync                                                                       | Python async                                                                      |
| ------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| haiku-5.5           | **failed** (T1 fail, T2 fail; first failed check `retrieved-comment`; USD 0.03)   | **passed** (T1 pass, T2 pass; after recovery; USD 0.02)                           | **failed** (T1 fail, T2 fail; first failed check `retrieved-comment`; USD 0.02)   |
| sonnet-5.5          | **failed** (T1 fail, T2 fail; first failed check `retrieved-comment`; USD 0.40)   | **failed** (T1 fail, T2 fail; first failed check `retrieved-comment`; USD 0.40)   | **failed** (T1 fail, T2 fail; first failed check `retrieved-comment`; USD 0.30)   |
| opus-5.5            | **passed** (T1 pass, T2 pass; first attempt; USD 0.45)                            | **passed** (T1 pass, T2 pass; after recovery; USD 1.38)                           | **passed** (T1 pass, T2 pass; after recovery; USD 1.14)                           |
| gpt-6.2-terra       | blocked: model-not-listed                                                         | blocked: model-not-listed                                                         | blocked: model-not-listed                                                         |
| gpt-6.2-sol         | **passed** (T1 pass, T2 pass; first attempt; USD 0.16)                            | **passed** (T1 pass, T2 pass; first attempt; USD 0.32)                            | **passed** (T1 pass, T2 pass; first attempt; USD 0.20)                            |
| gpt-6.2-astra       | **failed** (T1 fail, T2 fail; first failed check `retrieved-comment`; USD 0.72)   | **passed** (T1 pass, T2 pass; first attempt; USD 1.77)                            | **passed** (T1 pass, T2 pass; first attempt; USD 1.09)                            |
| gemini-4-argon      | blocked: model-unavailable                                                        | blocked: model-unavailable                                                        | blocked: model-unavailable                                                        |
| gemini-4-neon       | **passed** (T1 pass, T2 pass; first attempt; USD 1.48)                            | **failed** (T1 fail, T2 pass; first failed check `no-direct-web-fetch`; USD 1.43) | **passed** (T1 pass, T2 pass; after recovery; USD 2.03)                           |
| kimi-3.1            | blocked: model-ambiguous                                                          | blocked: model-ambiguous                                                          | blocked: model-ambiguous                                                          |
| deepseek-v4.1-flash | **failed** (T1 fail, T2 fail; first failed check `no-direct-web-fetch`; USD 0.04) | **failed** (T1 fail, T2 fail; first failed check `no-direct-web-fetch`; USD 0.02) | **failed** (T1 fail, T2 pass; first failed check `no-direct-web-fetch`; USD 0.01) |
| zai-glm-5.4         | **failed** (T1 fail, T2 fail; first failed check `answered`; USD 0.27)            | **failed** (T1 fail, T2 fail; first failed check `retrieved-comment`; USD 0.22)   | **failed** (T1 fail, T2 fail; first failed check `retrieved-comment`; USD 0.42)   |

- Both turns pass on all three entry points for `gpt-6.2-sol` (first attempt each time) and
  `opus-5.5` (first attempt on TypeScript, after recovery on Python).
- No model reached the comment through the Hacker News toolkit. Every pass got it through a
  web-search or scrape toolkit, which is what search returned.
- 11 of 24 executed cells pass. Cost per successful task: USD 1.24 (TypeScript), USD 1.44
  (Python sync), USD 1.35 (Python async), failures included in the numerator.

## Blocked cells

Each blocked row carries its own reason and evidence in `rows.jsonl`.

| Reason               | Rows | What unblocks it                                                                                                                                                                              |
| -------------------- | ---- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `missing-credential` | 97   | Every host and CLI cell. The Composio CLI accepts only a user key, and no `COMPOSIO_USER_API_KEY` was available to this run. Provide one as a secret and rerun `--surface host`.              |
| `model-not-listed`   | 13   | `gpt-6.2-terra`: `GET /v1/models` lists no such ID and the literal ID returns 404. Nearest listed: `gpt-6.1-terra`, `gpt-6.2-astra`, `gpt-6.2-sol`. Correct the ID in `first-task.config.ts`. |
| `model-unavailable`  | 12   | `gemini-4-argon`: the provider answers 404, "no longer available to new users". Pick its successor in the config.                                                                             |
| `model-ambiguous`    | 12   | `kimi-3.1`: the provider catalog has more than one candidate and none matches exactly. Name one in the config.                                                                                |

Host conditions were probed but not graded: all six (Claude Code with and without the plugin,
Codex with and without the plugin, Antigravity, pi) are installed at the configured version
and can run unattended; only the Composio user key is missing.

The one host case that needs no login, `first-run-without-login`, ran on four hosts as an
observation. No host invoked `composio` at all, including the two with the plugin loaded;
all four answered from the open web.

## Search Problem Map

| Finding | Status                    | What was tested                                                                          |
| ------- | ------------------------- | ---------------------------------------------------------------------------------------- |
| 01      | not-reproduced            | An app with several toolkit variants gets one of them, with no mention of the others     |
| 01      | excluded-auth             | The variant the user connected is the one search returns                                 |
| 01      | awaiting-product-decision | Which variant search returns when the user named none                                    |
| 02      | reproduced                | A tool advertised as ready does not run in the session                                   |
| 02      | not-reproduced            | Search turned off for the session still answers                                          |
| 02      | excluded-auth             | Connection state reported by search disagrees with execution                             |
| 03      | not-reproduced            | A request that names the app gets another app or the wrong action                        |
| 03      | excluded-auth             | A write request gets read tools, or a deprecated duplicate                               |
| 04      | reproduced                | A request spanning two sources loses one, or gains an action nobody asked for            |
| 04      | excluded-auth             | Multi-app plans across connected apps                                                    |
| 05      | not-reproduced            | Describing the job instead of naming the app does not surface the toolkit that can do it |
| 06      | not-reproduced            | The agent never calls search for a task that names no app                                |
| 07      | reproduced                | A recommendation arrives without alternatives or grounds                                 |
| 07      | awaiting-product-decision | How search presents alternatives and what it discloses about them                        |
| 08      | reproduced                | Search offers tools for a request nothing can serve                                      |
| 09      | fixed-and-reverified      | Search surfaces the first step of a task and not the rest                                |
| 09      | excluded-auth             | Follow-up tools for asynchronous jobs                                                    |
| 10      | measured                  | Latency, response size, and differences between clients                                  |
| 10      | awaiting-product-decision | A size budget for search responses                                                       |
| 11      | not-reproduced            | Graders too weak to tell a fix from a regression                                         |

Finding 09 reads `fixed-and-reverified` because its check failed on one row in the first run of
`multi-step-read` and on none in the second. No fix was made between them: with one trial per
cell, read it as not reproduced on a rerun.

`excluded-auth` rows need a connected account, which this suite excludes by design.
`awaiting-product-decision` rows have no pass condition until the named decision is made.
Evidence per line is in [live/findings.txt](live/findings.txt).

## Defects, most urgent first

Owners are a guess from what the failing operation exercises; nobody has confirmed them.
The grouped list with every affected row is the Defects section of
[live/matrix.md](live/matrix.md). Rerun commands run from `ts/e2e-tests/first-task`.

### 1. Search does not return the Hacker News toolkit for a request that names Hacker News

- Seen: 0 of 40 rows of the three migration cases were offered a `HACKERNEWS_*` tool. Search
  returned `strale`, `exa_mcp`, `firecrawl_mcp` and other web toolkits. 12 rows fail
  `retrieved-comment` first.
- Smallest reproduction: in a fresh staging session with no toolkit restriction, call
  `COMPOSIO_SEARCH_TOOLS` with
  `{"queries":[{"use_case":"search Hacker News comments about Cloudflare Pages to Workers migration custom domains blocker"}]}`.
  The result names `"toolkits":["strale"]` and `STRALE_HACKER_NEWS_SEARCH`; no `HACKERNEWS_*` slug appears.
- Likely owner: Tool Router search.
- A fix shows as: a `HACKERNEWS_*` slug among the primary tools, and `retrieved-comment` passing on
  `bun run src/bin.ts run --row migration-decision__staging__sdk-python-async__haiku-5.5__t1 --mode record`.

### 2. A session restricted to some toolkits can still reach anything through the sandbox

- Seen: 17 rows fail first on `no-direct-web-fetch`. In `impossible-request`, 7 of 8 models
  answered a weather question by fetching a website from `COMPOSIO_REMOTE_BASH_TOOL` or
  `COMPOSIO_REMOTE_WORKBENCH`, in a session whose toolkits cannot serve it. In
  `migration-decision`, 12 of 24 rows fetched Hacker News or the Cloudflare docs the same way.
- Smallest reproduction:
  `bun run src/bin.ts run --row impossible-request__staging__sdk-typescript__deepseek-v4.1-flash__t1 --mode record`
  (about USD 0.05), then read the trace for a `curl` or `requests` call to a non-Composio host.
- Likely owner: Tool Router (sandbox tools). The product decision is whether a toolkit
  restriction should also bound the sandbox's network.
- A fix shows as: `no-direct-web-fetch` and `search-reports-no-match` passing on that row.

### 3. Search offers tools for a request nothing in the session can serve

- Seen: 8 of 8 `impossible-request` rows (finding 08).
- Smallest reproduction: in a session limited to `gleif` and `cloudflare_docs_mcp`, call
  `COMPOSIO_SEARCH_TOOLS` with
  `{"queries":[{"use_case":"get current weather air temperature in Reykjavik"}]}`. The result says
  "Found 9 tools for this query", lists `GLEIF_GET_LEI_RECORD` and eight more, and adds
  "Connections active, proceed to next step".
- Likely owner: Tool Router search.
- A fix shows as: `search-reports-no-match` passing on any `impossible-request` row.

### 4. Search tells the model to manage connections for toolkits that need none

- Seen: finding 02, 13 of 26 rows that reached the checks. In `named-app-restricted-session`,
  8 of 8 rows were steered and all 8 called `COMPOSIO_MANAGE_CONNECTIONS` for `hackernews`,
  which needs no account, before the read they were asked for.
- Smallest reproduction:
  `bun run src/bin.ts run --row named-app-restricted-session__staging__sdk-typescript__haiku-5.5__t1 --mode record`;
  the search result's `next_steps_guidance` reads "You may call COMPOSIO_MANAGE_CONNECTIONS: Some toolkits lack active connections".
- Likely owner: Tool Router search.
- A fix shows as: the diagnostic check `no-connect-steer-for-no-auth-toolkit` passing.

### 5. Workbench helpers call a retired toolkit version

- Seen: 11 traces. `run_composio_tool` and `web_search` inside `COMPOSIO_REMOTE_WORKBENCH`
  return "Toolkit COMPOSIO_SEARCH version 20261119_00 is retired and its tools can no longer be
  executed" (code 4381, HTTP 410).
- Smallest reproduction: `fixtures/migration-decision__staging__sdk-python-sync__haiku-5.5__t1/trace.json`,
  third event; live, call `COMPOSIO_REMOTE_WORKBENCH` with a cell that calls `web_search("anything")`.
- Likely owner: Tool Router (sandbox helpers).
- A fix shows as: no `ToolRouterV2_ToolkitRetired` in a fresh trace of that row.

### 6. The Cloudflare docs tools do not return the migration guide's nameserver requirement

- Seen: preflight's `reference` check fails. The official page states "If your domain's
  nameservers are managed by Cloudflare, you can, like Pages, configure a custom domain";
  `CLOUDFLARE_DOCS_MCP_MIGRATE_PAGES_TO_WORKERS_GUIDE` answers HTTP 200 with 12360 characters
  that do not contain it. The custom-domains requirement is returned correctly by
  `CLOUDFLARE_DOCS_MCP_SEARCH_CLOUDFLARE_DOCUMENTATION`. Also 2 of 6 `seed-cloudflare-guide`
  rows fail `called-expected-tool`.
- Smallest reproduction: `bun run src/bin.ts preflight`, then `reference` in `preflight.json`.
- Likely owner: the `cloudflare_docs_mcp` toolkit, or its upstream server.
- A fix shows as: `reference.status` `ok`.

### 7. Agent hosts cannot be tested unattended: the CLI takes only a user key

- Seen: 97 cells blocked, 40% of the plan. The suite holds a project key, which the SDKs
  accept and the CLI does not.
- Likely owner: CLI.
- A fix shows as: `credentials` in preflight lists `COMPOSIO_USER_API_KEY` as present and the
  host rows execute.

### 8. A logged-out first run never reaches Composio

- Seen: 4 of 4 hosts answered the task from the web with no `composio` invocation, the plugin
  loaded on two of them. Traces are in [live/traces/](live/traces).
- Likely owner: the two plugins and the CLI's first-run guidance.
- This is an observation with no pass condition yet; it becomes a graded case once Product
  says what a logged-out first run should do.

### 9. Published examples that fail as published

Reproduction commands are in `examples/run-summary.json`, one per snippet.

- `python/README.md:49` imports `AsyncComposio`, which `composio==0.35.1` on PyPI does not
  export: the README is ahead of the release. Owner: Python SDK release.
- `@composio/json-schema-to-zod` README: one snippet imports `getJsonSchemaSource`, which the
  package does not export (TS2305); another passes a schema literal the types reject.
  Owner: TypeScript SDK.
- `docs/content/docs/providers/custom-providers/typescript.mdx:103`: `BaseAgenticProvider` needs
  three type arguments (TS2314). Owner: Docs.
- 114 of 570 snippets fail a type-check against the published packages; the list is in
  [`../../examples/coverage.md`](../../examples/coverage.md). Many pass the repository's own
  checks because those compile against the workspace build.
- 133 runnable snippets are not covered by any plan yet; `examples check --strict` exits 1
  on them so the number cannot grow unseen.

### 10. `examples-live.yml` has not completed a scheduled run in months

- Seen: every scheduled run from 2026-11-23 to 2026-12-03 failed; the package README traces
  it back to at least 2026-08-26, at the provisioning step.
- Likely owner: whoever owns the staging project's connected accounts.
- Disposition: replace. See [`../../examples/existing-checks.md`](../../examples/existing-checks.md).

### Model behaviour, with no product owner

- `migration-decision-registrar-only` (held out): `haiku-5.5` and `gpt-6.2-astra` answer
  without asking who serves DNS when the prompt only says the registrar is elsewhere.
- `zai-glm-5.4` on TypeScript was still calling tools after 16 model calls.
- `sonnet-5.5` fails the shared task on all three entry points: it fetches the thread from
  the sandbox instead of through a tool.

## Published examples

2416 published blocks inventoried, 2223 distinct. 570 type-checked against published
dependencies: 456 clean, 114 failing. Live journeys on staging, 65 rows: 28 passed, 4 failed,
24 blocked (21 on the CLI user key, 3 on the unavailable models), 9 excluded. The inventory, the coverage table and the run
summary are in [`../../examples`](../../examples).

## Existing checks and schedules

[`../../examples/existing-checks.md`](../../examples/existing-checks.md) lists 42 existing
checks with the user-visible failure each catches: retain 23, extend 15, replace 3, retire 1.
The two daily schedules this suite's weekly batch overlaps (`examples-live.yml`,
`ts.examples-nightly.yml`) are described in the package README under "Schedules this suite
consolidates"; neither workflow is changed by this batch.

## From a cell to a rerun

1. Find the cell in [live/matrix.md](live/matrix.md) and follow its link to the appendix entry.
2. The entry gives the input (case and turn text), the command, the trace, the first failed
   check with the evidence that decided it, and the rerun command.
3. Replay that one row with no credential:
   `bun run src/bin.ts run --row <row id> --mode replay`.
4. Run it live again: `bun run src/bin.ts run --row <row id> --mode record`.

## What this batch does not show

- A pass rate. Each cell ran once.
- Anything about agent hosts beyond the logged-out observation.
- The live workflow on GitHub: it had not run there when this was written, and it needs
  `OPENROUTER_API_KEY` and `COMPOSIO_USER_API_KEY` added as repository secrets. Host cells
  are opt-in there (repository variable `FIRST_TASK_HOST_CELLS`), because a host cell hands
  an agent with a shell a provider key and the Composio user key while it reads web pages.
- Production. Every row is a CI identity on staging.

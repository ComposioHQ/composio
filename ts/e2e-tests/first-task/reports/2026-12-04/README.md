# Full matrix: 2026-12-04

The first report, [2026-12-03](../2026-12-03/README.md), left 134 of 244 cells blocked: the host
and CLI cells had no user API key, and three models had no catalog ID. This report closes both
gaps. Every planned cell has now run, and none is blocked.

Every figure here comes from the files beside it.

| File                                                                         | What it holds                                                                                       |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| [live/matrix.md](live/matrix.md)                                             | The live matrix: every planned cell, counts, funnel, cost, defects, and an appendix entry per row   |
| [live/rows.jsonl](live/rows.jsonl)                                           | One machine-readable row per cell (244 rows), the latest run of each                                |
| [live/preflight.json](live/preflight.json)                                   | What the environment was for the host batch. The staging project ID is redacted.                    |
| [live/findings.txt](live/findings.txt)                                       | Search Problem Map statuses with the checks and rows that decided them                              |
| [live/defects.txt](live/defects.txt)                                         | Failed rows grouped into 26 bugs, each with a rerun command, a likely owner and what verifies a fix |
| [replay/matrix.md](replay/matrix.md), [replay/rows.jsonl](replay/rows.jsonl) | The same cells replayed from [`../../fixtures`](../../fixtures) with no credential                  |

## Counts

Live: planned 244 = passed 138 + failed 102 + observed 4 + blocked 0. Executed and graded: 240.

Replay: planned 244 = passed 98 + failed 53 + blocked 93. All 151 bundled rows reproduce their
recorded verdict, the 53 failures included, with zero stale bundles and no credential. The only
network a replay uses is installing the pinned releases (the SDKs, and the Composio CLI for the
12 CLI rows). The 93 blocked rows are the host cells: in 35 of them the agent fetched the live web
itself (WebFetch, `curl`), which no recording of the model and the backend can stand in for, so a
host replay could not be hermetic.

The 12 CLI rows were recorded on 2026-12-04 (batch `2026-12-04-live-cli-rec2`) with a recorder
in front of the backend and one in front of the dashboard, which `composio execute` goes through.
The CLI reads the same toolkit catalog pages a number of times that depends on its own cache
timers, so a CLI bundle keeps one copy of each identical read and replay serves it to every repeat;
every other request still matches exactly once. The catalog pages make each CLI bundle about 4 MB.

The 22 Gemini rows were recorded again on 2026-12-04 (batch `2026-12-04-live-gemini`) so they
replay too. AIMock rebuilds a Gemini response from its own neutral form and drops the function-call
`thoughtSignature` the model needs sent back, `usageMetadata` and `modelVersion`. The recorder
now keeps the provider's own response bodies in `llm.wire.json` beside the AIMock fixtures, and a
replay serves those bodies, so token usage and the observed model ID replay as recorded. Each such
row names the file in its `replayWireCapture` artifact.

`migration-decision__staging__sdk-python-sync__kimi-3.1__t1` ran twice. Its first run passed,
but its recording did not replay to the same verdict, so no bundle was kept. The second run
failed and replays; the matrix shows the second. That is one model's variance over two trials.

| Surface                              | Passed | Executed |
| ------------------------------------ | ------ | -------- |
| TypeScript SDK                       | 65     | 105      |
| Python SDK, sync                     | 11     | 17       |
| Python SDK, async                    | 10     | 17       |
| Composio CLI, driven directly        | 12     | 12       |
| Claude Code with the Composio plugin | 4      | 15       |
| Claude Code without it               | 3      | 15       |
| Codex with the Composio plugin       | 10     | 15       |
| Codex without it                     | 2      | 15       |
| Antigravity                          | 12     | 14       |
| pi                                   | 9      | 15       |

Each host also ran `first-run-without-login` once as an observation (4 rows, not graded).

## What is new since 2026-12-03

**Batches.** The matrix takes the latest row per cell from ten batches: `2026-12-03-live`,
`2026-12-04-live-multi-step`, `2026-12-04-live-models`, `2026-12-04-live-models-2`, `2026-12-04-live-gemini`, `2026-12-04-live-cli-2`, `2026-12-04-live-cli-rec2`,
`2026-12-04-live-hosts`, `2026-12-04-live-hosts-2` and `2026-12-04-live-hosts-3`. Their rows
record USD 90.34 of model spend in total, the runs that were later repeated included.

**Substituted models.** Three configured models had no ID their provider serves. The suite's
owner chose the nearest served model for each on 2026-12-04, set in `first-task.config.ts`. The
row IDs keep the configured label; `model.advertisedId` in each row is what actually ran.

| Label in row IDs | What ran                   | SDK cells passed |
| ---------------- | -------------------------- | ---------------- |
| `gpt-6.2-terra`  | `gpt-6.1-terra`            | 5 of 11          |
| `gemini-4-argon` | `gemini-4-carbon`          | 5 of 11          |
| `kimi-3.1`       | `moonshotai/kimi-k3.1-pro` | 5 of 11          |

**Host versions.** Claude Code 2.1.335, Codex 0.172.0, Antigravity 1.5.24 (it updated itself
from 1.5.23, and the pin follows), pi 1.6.1. Composio CLI `@composio/cli@0.6.5`.

## What the host and CLI cells show

1. **No host completes the shared task through Composio.** `migration-decision` passes on 0 of 17
   host cells, against 13 of 33 on the SDK. Every host answers from its own web search and
   fetch tools and never reaches a Composio tool, with or without the plugin.
2. **Search on staging ranks key-gated toolkits above the no-auth one.** Asked for Hacker News
   tools without a toolkit filter, `composio search` returns `litescrape` and `getanyapi` tools
   ahead of `hackernews`. Agents then try to connect `litescrape`, which needs an API key the user
   does not have, or run a `getanyapi` tool instead of `HACKERNEWS_GET_ITEM`. This is behind most
   of the `named-the-tool` and `returned-the-result` failures (defects 13, 16, 21, 23, 25, 26).
   The directly driven CLI passes 12 of 12 because it names the toolkit.
3. **A user API key alone leaves the CLI unusable.** With `COMPOSIO_USER_API_KEY` in the
   environment, `composio whoami` works and every command that needs a project stops at "No
   current org configured". Nothing selects the key's only organisation. The suite now runs
   `composio orgs list` and `composio orgs switch --org-id` during setup; before that, 8 of 12
   directly driven CLI cells failed (batch `2026-12-04-live-cli`, kept locally).
4. **Plugin setup depends on GitHub's anonymous rate limit and misreports hitting it.** After
   about an hour of cells from one address, the published installer failed 11 Claude Code plugin
   cells with "Installing the Claude Code CLI skill failed: Release @composio/cli@0.6.5 not found
   (HTTP 403)". The release exists; `api.github.com/rate_limit` showed the anonymous core quota
   at 0 of 60. The cells passed setup once the quota reset, and the matrix shows those later
   runs (`2026-12-04-live-hosts-3`).
5. **The plugin helps Codex and not Claude Code.** Codex passes 10 of 15 with the plugin and 2
   of 15 without; Claude Code passes 4 of 15 and 3 of 15. Without the plugin the usual failure is
   that the host never runs a `composio` command (defects 14, 15, 17, 20, 22, 24).

One trial per cell supports no rate; the matrix prints Wilson intervals beside each count.

## Host traces are not published

A host cell runs a real agent with a shell as the developer's operating-system user. Its trace
holds whatever the agent printed, which on this run included directory listings of the machine
that ran it. Host rows are therefore published without their traces: each row in
[live/rows.jsonl](live/rows.jsonl) keeps its checks and their evidence, and
[live/defects.txt](live/defects.txt) gives the command that reruns it.

A cell also no longer opens a browser. `composio link` opens the connect page of the toolkit it
is given, and during the first host batch that page appeared on the developer's screen asking
for a `litescrape` API key. The cell's `open` now writes the request to
`logs/browser-open.log` and starts nothing.

## Per case

| Case                                | Passed | Executed |
| ----------------------------------- | ------ | -------- |
| `seed-hn-8863`                      | 6      | 6        |
| `seed-gleif-apple`                  | 6      | 6        |
| `seed-cloudflare-guide`             | 4      | 6        |
| `cli-identity`                      | 7      | 7        |
| `cli-intent-search`                 | 3      | 7        |
| `cli-list-tools`                    | 4      | 7        |
| `cli-inspect-tool`                  | 2      | 7        |
| `cli-schema-lookup`                 | 5      | 7        |
| `cli-execute-by-slug`               | 4      | 7        |
| `cli-json-into-pipe`                | 3      | 7        |
| `cli-run-inline`                    | 3      | 7        |
| `cli-run-file`                      | 4      | 7        |
| `cli-unknown-tool`                  | 4      | 7        |
| `cli-bad-argument`                  | 6      | 7        |
| `cli-dev-toolkit-lookup`            | 7      | 7        |
| `migration-decision`                | 13     | 50       |
| `migration-decision-registrar-only` | 3      | 11       |
| `migration-decision-paraphrase`     | 4      | 11       |
| `named-app-restricted-session`      | 11     | 11       |
| `named-app-search-disabled`         | 5      | 11       |
| `unnamed-capability-lei`            | 11     | 11       |
| `named-capability-lei`              | 11     | 11       |
| `impossible-request`                | 1      | 11       |
| `multi-step-read`                   | 11     | 11       |

## Rerun one cell

```sh
bun run src/bin.ts run --row <row id> --mode live
```

Host and CLI rows need `COMPOSIO_USER_API_KEY`; SDK rows need `COMPOSIO_API_KEY` and the key of
the model's provider. `--mode replay` reruns a bundled row with no credential.

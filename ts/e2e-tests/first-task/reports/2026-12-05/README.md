# Host recording and replay: 2026-12-05

This report follows [2026-12-04](../2026-12-04/README.md). It covers two live host batches, the
harness defects the first one exposed, and a replay of every committed bundle after the second.

| File                                                                                                                             | What it holds                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| [live-hosts/matrix.md](live-hosts/matrix.md), [live-hosts/rows.jsonl](live-hosts/rows.jsonl)                                     | The first live host batch (`2026-12-04-live-hosts-rec`), before the fixes below         |
| [live-hosts-rerecord/matrix.md](live-hosts-rerecord/matrix.md), [live-hosts-rerecord/rows.jsonl](live-hosts-rerecord/rows.jsonl) | The second live host batch (`2026-12-05-live-hosts-rec`), with the fixes                |
| [replay/matrix.md](replay/matrix.md), [replay/rows.jsonl](replay/rows.jsonl)                                                     | Every planned cell replayed from [`../../fixtures`](../../fixtures), with no credential |

## Counts

| Batch                           | Planned | Passed | Failed | Observed | Blocked | Model spend |
| ------------------------------- | ------- | ------ | ------ | -------- | ------- | ----------- |
| First live host batch           | 93      | 10     | 79     | 4        | 0       | USD 13.46   |
| Second live host batch          | 93      | 33     | 55     | 4        | 1       | USD 15.01   |
| Replay of all committed bundles | 244     | 117    | 82     | 2        | 43      | none        |

Every one of the 201 committed bundles (50 of them host rows: 49 from the second batch and one Claude Code row recorded on 2026-12-04) reproduces its recorded verdict in
replay, with zero stale bundles. The 43 blocked rows have no bundle.

## Why the first live host batch failed

Most failures came from the harness, not from Composio. None of the 29 bundles that batch
produced was kept: each was recorded through at least one of these defects.

| Cause                                                                                                                                                                                                    | Rows | Fix                                                                                                                                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The model recorder could not see Codex's `custom_tool_call` items, so later Codex requests were answered from an earlier recorded turn, and a stream that ended at `response.completed` could be dropped | 25   | Extended Responses tool support, every request forwarded upstream, an AIMock patch for terminal frames, and a loud error for any relayed turn left unrecorded                                                                                |
| The backend recorder gave the CLI a redacted placeholder org ID and never restored it in request headers, so org-scoped calls failed with "Invalid user API key"                                         | 23   | Placeholders are restored in forwarded headers and path segments; each redacted value gets its own placeholder                                                                                                                               |
| Every cell's fresh home made the CLI check GitHub for updates, which used up the anonymous API quota (60 requests per hour) midway through the batch; the claude-plugin installer then got HTTP 403      | 10   | The update-check file is seeded, a rate-limited installer is reported as an environment block, and preflight checks the quota before claude-plugin cells. The CLI side is fixed in [#5719](https://github.com/ComposioHQ/composio/pull/5719) |
| Claude Code ran with WebSearch and WebFetch denied, unlike the other hosts                                                                                                                               | 7    | All hosts have the same web policy                                                                                                                                                                                                           |
| Cell homes lived inside the repository, so agents could read the suite's own fixtures                                                                                                                    | 4    | Cell homes, configs and the tools cache live in the OS temp directory; logs are copied back                                                                                                                                                  |
| The trace scanner refused a trace whose header values were already redacted, and the grader missed agy's file reads                                                                                      | 2    | Fixed in the scanner rule and the CLI-operations grader                                                                                                                                                                                      |

A host that updates itself in place (Claude Code moved from 2.1.335 to 2.1.336 overnight) is now
replaced by the pinned release through mise instead of blocking the cell.

## The second live host batch

63 rows were promoted to bundles. 14 of those were held back afterwards and are not committed:

- **9 Claude Code rows whose agent used WebFetch.** WebFetch fetches the live page again in
  replay and sends it to the model, so the replay depends on the page and is not hermetic. One
  of them failed to replay on a second run.
- **4 `cli-identity` rows.** The backend recorder answers the CLI with the redacted body, so a
  recorded agent sees `<redacted:email>` instead of the account's email and organization. Its
  answer then says the values are redacted, and the grader's verdict on it says nothing about the
  product. Fixing this needs the recorder to answer the CLI with the real body while storing the
  redacted one.
- **1 Codex row** (`cli-unknown-tool`, plugin) whose replay left a backend turn unused.

Of the 30 rows that were not promoted, 15 are agy rows: a Gemini host
recording has no `llm.wire.json` capture yet, so agy rows replay as stale.

The failures that remain look like product and agent findings rather than harness defects:
agents without a plugin that never ran `composio`, the Hacker News comment found only outside
Composio, `composio search` ranking `getanyapi` above the no-auth Hacker News toolkit, and pi
runs that reach the model-call cap.

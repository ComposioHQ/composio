# Host recording and replay: 2026-12-05

This report follows [2026-12-04](../2026-12-04/README.md). It records the first full host batch,
what made most of it fail, the harness fixes, and a replay of every committed bundle after them.

| File                                                                                         | What it holds                                                                                             |
| -------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [live-hosts/matrix.md](live-hosts/matrix.md), [live-hosts/rows.jsonl](live-hosts/rows.jsonl) | The 93 host cells recorded live on 2026-12-04 (batch `2026-12-04-live-hosts-rec`), before the fixes below |
| [replay/matrix.md](replay/matrix.md), [replay/rows.jsonl](replay/rows.jsonl)                 | Every planned cell replayed from [`../../fixtures`](../../fixtures) after the fixes, with no credential   |

## Counts

Live hosts: planned 93 = passed 10 + failed 79 + observed 4. The batch spent USD 13.46 on model calls.

Replay: planned 244 = passed 98 + failed 54 + blocked 92. All 152 bundled rows reproduce their
recorded verdict with zero stale bundles. The 92 blocked rows are host cells with no bundle.

## Why the live host batch failed

Most failures came from the harness, not from Composio. None of the 29 bundles that batch
produced was kept: each was recorded through at least one of these defects, so its verdict says
more about the harness than about the product.

| Cause                                                                                                                                                                                                    | Rows | Fix                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The model recorder could not see Codex's `custom_tool_call` items, so later Codex requests were answered from an earlier recorded turn, and a stream that ended at `response.completed` could be dropped | 25   | Extended Responses tool support, every request forwarded upstream, an AIMock patch for terminal frames, and a loud error for any relayed turn left unrecorded |
| The backend recorder gave the CLI a redacted placeholder org ID and never restored it in request headers, so org-scoped calls failed with "Invalid user API key"                                         | 23   | Placeholders are restored in forwarded headers and path segments; each redacted value gets its own placeholder                                                |
| Every cell's fresh home made the CLI check GitHub for updates, which used up the anonymous API quota (60 requests per hour) midway through the batch; the claude-plugin installer then got HTTP 403      | 10   | The update-check file is seeded, a rate-limited installer is reported as an environment block, and preflight checks the quota before claude-plugin cells      |
| Claude Code ran with WebSearch and WebFetch denied, unlike the other hosts                                                                                                                               | 7    | All hosts have the same web policy                                                                                                                            |
| Cell homes lived inside the repository, so agents could read the suite's own fixtures                                                                                                                    | 4    | Cell homes, configs and the tools cache live in the OS temp directory; logs are copied back                                                                   |
| The trace scanner refused a trace whose header values were already redacted, and the grader missed agy's file reads                                                                                      | 2    | Fixed in the scanner rule and the CLI-operations grader                                                                                                       |

The rest are genuine findings, among them agents that ignored Composio for a research task and
agents without a plugin that never discovered the installed CLI.

A host that updates itself in place (Claude Code moved from 2.1.335 to 2.1.336 overnight) is now
replaced by the pinned release through mise instead of blocking the cell.

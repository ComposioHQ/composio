# TanStack AI example

This example runs [TanStack AI](https://tanstack.com/ai)'s `chat()` with the tools of a Composio session, using `@composio/tanstack-ai`. It also shows how to pause a tool call for approval and resume the run.

## Setup

1. Install dependencies and build the SDK packages from the repository root:

   ```bash
   pnpm install
   pnpm exec turbo build --filter=@composio/tanstack-ai
   ```

2. Configure the environment:

   ```bash
   cp .env.example .env
   ```

   Then set:

   - `COMPOSIO_API_KEY` from the [Composio dashboard](https://dashboard.composio.dev/settings)
   - `GEMINI_API_KEY` from [Google AI Studio](https://aistudio.google.com/apikey)

## Run

```bash
pnpm start
```

[`src/index.ts`](src/index.ts) asks Gemini about the Hacker News user `pg`. Gemini calls the session's tools, Composio runs the calls, and the example prints each tool call and the answer.

## Approve a call, then resume

```bash
pnpm start:approval
pnpm start:approval --deny
```

[`src/approval.ts`](src/approval.ts) needs no API keys. A scripted model from `@tanstack/ai/testing` stands in for the LLM, and a fake executor stands in for Composio:

1. The provider is created with `requireApproval: ['GITHUB_STAR_A_REPOSITORY_FOR_THE_AUTHENTICATED_USER']`.
2. In one step, the model stars a repository and looks up a Hacker News user. The lookup runs. The star pauses, and `chat()` finishes the run with an interrupt.
3. `readComposioApproval(interrupt)` from `@composio/tanstack-ai/client` reads the prompt. `approve()` or `deny()` builds the answer.
4. A second `chat()` call passes `parentRunId` and `resume` with that answer. An approved star runs once. A denied star never reaches Composio, and the model gets a "did not run" result.

The resumed call sends back the result of every call that already ran. Without it, TanStack AI runs those calls again. Use the same provider instance for both calls: by default it signs approval tickets with a key held in memory. See the [package README](../../packages/providers/tanstack-ai/README.md#approvals) to share approvals across processes.

In a browser app, pass the answer to `interrupt.resolveInterrupt()` instead, and have your route forward `parentRunId` and `resume` to `chat()`.

## Test

```bash
pnpm test
```

The test runs the approval flow without keys. CI runs it in `.github/workflows/ts.examples.yml`.

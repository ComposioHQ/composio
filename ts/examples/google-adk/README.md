# Google ADK Example

This example runs a [Google ADK](https://google.github.io/adk-docs/) agent with the tools of a Composio session, using `@composio/google-adk`.

## Setup

1. Install dependencies:

   ```bash
   pnpm install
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

The agent asks Gemini about the Hacker News user `pg`. Gemini searches the session's tools, Composio runs the calls, and the agent prints its answer.

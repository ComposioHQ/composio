# AGENTS.md

TypeScript runtime and CLI end-to-end test guidance.

## Scope

`ts/e2e-tests/` contains Docker-based runtime tests for Node.js, Cloudflare Workers, and CLI suites, plus Convex runtime tests that run a local Convex backend.

`ts/e2e-tests/first-task/` is different: a Bun and Effect suite with no Docker image that runs first-task cases across models, SDK entry points, and coding-agent hosts against staging. Read `first-task/README.md` before changing it.

`ts/e2e-tests/examples/` is its own Bun and Effect package: it inventories the code snippets in `docs/` and the READMEs and checks that they still compile and run. It shares `first-task.config.ts` and the scanner with `first-task`, and `first-task` does not import it. Read `examples/README.md` before changing it.

## Skill Routing

Use `typescript-testing` for runtime E2E selection. Use `cli-e2e` for tests under `ts/e2e-tests/cli/`. Use `effect-v4` for code under `ts/e2e-tests/first-task/` and `ts/e2e-tests/examples/`.

## Commands

Run from the repository root:

```bash
pnpm test:e2e
pnpm test:e2e:node
pnpm test:e2e:cloudflare
pnpm test:e2e:convex
pnpm test:e2e:cli
```

Run the first-task suite from `ts/e2e-tests/first-task`:

```bash
bun test
bun src/bin.ts run
bun src/bin.ts plan
```

`bun src/bin.ts run` replays committed recordings and needs no keys.

## Rules

- Docker E2E tests require a running Docker daemon.
- Convex E2E tests need no API keys or Docker; keep them runnable on fork PRs.
- CLI E2E tests run the compiled standalone binary in a fresh container.
- Keep package manifests private and scoped under `@e2e-tests/*`.
- Drive TypeScript tests in `first-task`, `examples`, and CLI agent journeys with `bun:test`.
  Launch Python examples and SDK drivers with `uv run`.
- Prefer adding narrow E2E coverage for packaging/runtime regressions instead of broad duplicative tests.
- In `first-task/`, models, hosts, SDK versions, budgets, and the backend come only from `first-task.config.ts`.
- `first-task` live and record runs target staging and cost money. Run `plan` first, and pass keys through the environment by name.

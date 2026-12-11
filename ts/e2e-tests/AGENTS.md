# AGENTS.md

TypeScript runtime and CLI end-to-end test guidance.

## Scope

`ts/e2e-tests/` contains Docker-based runtime tests for Node.js, Cloudflare Workers, and CLI suites, plus Convex runtime tests that run a local Convex backend.

## Skill Routing

Use `typescript-testing` for runtime E2E selection. Use `cli-e2e` for tests under `ts/e2e-tests/cli/`.

## Commands

Run from the repository root:

```bash
pnpm test:e2e
pnpm test:e2e:node
pnpm test:e2e:cloudflare
pnpm test:e2e:convex
pnpm test:e2e:cli
```

## Rules

- Docker E2E tests require a running Docker daemon.
- Convex E2E tests need no API keys or Docker; keep them runnable on fork PRs.
- CLI E2E tests run the compiled standalone binary in a fresh container.
- Keep package manifests private and scoped under `@e2e-tests/*`.
- Prefer adding narrow E2E coverage for packaging/runtime regressions instead of broad duplicative tests.
- The tooling scripts (`_utils/scripts/`, the agent-journeys `eval.ts`, `mutate.ts` and `record.ts`, and the fake backend's `src/main.ts`) follow the [repository script rules](../../scripts/README.md). The suites and the libraries they share do not.

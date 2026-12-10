# E2E Tests

End-to-end tests for `@composio/core` and the CLI across different runtimes.

## Directory Structure

One row per directory. Each suite has its own `README.md` with the cases it covers, and its own
`package.json` with the `test:e2e` script the root commands below call. The counts are the
directories on disk.

| Directory                  | Covers                                                                                                                                                                                                                                                                                              | Needs Docker                    | Needs keys                                                                                              | How to run                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `_utils/`                  | The shared runner: Docker image build and lifecycle, fixtures, output sanitizing, the `e2e()` entry point. Not a suite.                                                                                                                                                                             | Builds the images               | None                                                                                                    | Through the suites below                                                     |
| `runtimes/node/` (19)      | `@composio/core` and the provider packages on Node.js: CJS/ESM interop, custom tools, file round trip, eve, Google ADK and GenAI, Tool Router (files, pagination, `proxyExecute`, `session.update`), zod compatibility, Vercel AI SDK, Claude Agent SDK.                                            | Yes, one image per Node version | `COMPOSIO_API_KEY` in the suites that call the live API, `GEMINI_API_KEY` in `google-genai`             | `pnpm test:e2e:node`, or `bun test e2e.test.ts` in one directory             |
| `runtimes/cloudflare/` (3) | `@composio/core` inside workerd: Workers basics, file handling, and Tool Router with Workers AI.                                                                                                                                                                                                    | No: `wrangler` and miniflare    | Yes, a real `COMPOSIO_API_KEY`; `OPENAI_API_KEY` for the Workers AI suite                               | `pnpm test:e2e:cloudflare`                                                   |
| `runtimes/convex/` (1)     | `@composio/core` and `@composio/convex` deployed to a local Convex backend behind a mock API.                                                                                                                                                                                                       | No                              | No: a stand-in key and a local mock backend                                                             | `pnpm test:e2e:convex`                                                       |
| `cli/` (13 packages)       | The standalone CLI binary in a fresh container: `version`, `whoami`, `toolkits` (`list`, `info`, `search`), `operations`, `run`, `setup-plugins`, `upgrade`, `install`, `agent-signin`, and the agent journeys. `fake-backend` is the server several of them drive.                                 | Yes, a scratch image            | `ANTHROPIC_API_KEY` for the agent journeys; none elsewhere                                              | `pnpm test:e2e:cli`, `pnpm test:e2e:install`, or `bun test` in one directory |
| `first-task/`              | Models, SDK entry points and coding-agent hosts against the staging backend, graded row by row, plus a keyless replay of the committed bundles. Bun and Effect, no image. See [`first-task/README.md`](./first-task/README.md).                                                                     | No                              | None for replay, `plan` and the tests; staging project, user and provider keys for live and record runs | From `ts/e2e-tests/first-task`: `bun test`, `bun run src/bin.ts run`         |
| `examples/`                | Every code block Composio publishes, in the READMEs, the docs, `ts/examples` and `python/examples`: classified, checked against a committed lock, run against staging, and type-checked against the published packages. Bun and Effect, no image. See [`examples/README.md`](./examples/README.md). | No                              | None for `check`, `update` and the tests; staging project and provider keys to run the examples         | From `ts/e2e-tests/examples`: `bun test`, `bun run src/bin.ts check`         |

The Node suites are `cjs-basic`, `claude-agent-sdk`, `custom-tools`, `esm-basic`, `eve`,
`eve-live`, `file-roundtrip`, `google-adk`, `google-genai`, `json-schema-to-zod-v4`,
`mastra-tool-router-zod-v4`, `openai-zod4-compat`, `tool-router-files`,
`tool-router-pagination`, `tool-router-proxy-execute`, `tool-router-session-update`,
`typescript-mjs-import-nodenext`, `vercel-ai-sdk-v6` and `vercel-ai-sdk-v7`. The Workers
suites are `cf-workers-basic`, `cf-workers-files` and `cf-workers-tool-router-ai`, and the
Convex suite is `convex-basic`. The CLI packages are `agent-journeys`, `agent-signin`,
`fake-backend`, `install`, `operations`, `run`, `setup-plugins`, `toolkits/info`,
`toolkits/list`, `toolkits/search`, `upgrade`, `version` and `whoami`.

## Running Tests

### All E2E Tests

```bash
pnpm test:e2e
```

### Node.js Tests Only

```bash
pnpm test:e2e:node
```

Runs Node.js tests in Docker using `bun test`. The default Node.js version is determined by `mise.toml`.

To run with a specific Node.js version:

```bash
COMPOSIO_E2E_NODE_VERSION=22.23.5 pnpm test:e2e:node
```

### Cloudflare Workers Tests Only

```bash
pnpm test:e2e:cloudflare
```

### Convex Tests Only

```bash
pnpm test:e2e:convex
```

### CLI Tests Only

```bash
pnpm test:e2e:cli
```

To run with a specific CLI version:

```bash
COMPOSIO_E2E_CLI_VERSION=0.1.24 pnpm test:e2e:cli
```

### First-task Suite Only

The first-task suite does not use Docker. `pnpm test:e2e` runs its keyless tests, which include a replay of every committed recording. Run its commands from `ts/e2e-tests/first-task`:

```bash
bun test                      # keyless tests
bun run src/bin.ts run        # replay the matrix from committed recordings, no keys
bun run src/bin.ts plan       # list the variants of a live run and estimate their cost
```

Live runs target staging and cost money. See [`first-task/README.md`](./first-task/README.md) for the commands, and its [`docs/RUNBOOK.md`](./first-task/docs/RUNBOOK.md) for the modes, the credentials, the security of host variants, and the report format.

### Published Examples Package Only

The published-examples package is keyless for `check`, `update`, and its tests, and
`pnpm test:e2e` runs those tests with the rest. Run its commands from `ts/e2e-tests/examples`:

```bash
bun test                          # keyless tests
bun run src/bin.ts check           # compare every published block with the committed lock
bun run src/bin.ts run             # run the executable examples against staging, refresh coverage.md
pnpm run harness:selftest         # verify the root manifest harness
```

`check` needs `bun install --frozen-lockfile` in `docs/` first, because it runs the docs' own
code-example extractor. See [`examples/README.md`](./examples/README.md) for the flags, the exit
codes, the files it commits, and the `provision` and `sweep` wrappers. The consolidated live
workflow owns the weekly full-manifest mock sweep; the two legacy example workflows are
manual-only. See the [runbook](./first-task/docs/RUNBOOK.md#schedules-this-suite-consolidates)
for job ownership and the staging OAuth prerequisite.

## Adding New Tests

### Node.js Runtime Tests

1. Create a new directory under `runtimes/node/` (e.g., `runtimes/node/my-test`)
2. Add a `package.json` with name `@e2e-tests/node-my-test`
3. Add `test:e2e` and `test:e2e:node` scripts
4. Create an `e2e.test.ts` file with inline configuration:

```typescript
import { e2e, type E2ETestResult } from '@e2e-tests/utils';
import { TIMEOUTS } from '@e2e-tests/utils/const';
import { describe, it, expect, beforeAll } from 'bun:test';

e2e(import.meta.url, {
  versions: {
    node: ['22.23.5', '24.22.3', '26.13.1'], // Optional: defaults to the current version in mise.toml
  },
  env: { MY_VAR: process.env.MY_VAR }, // Optional: env vars (validated at startup)
  defineTests: ({ runtime, runFixture }) => {
    let result: E2ETestResult;

    beforeAll(async () => {
      result = await runFixture({ filename: 'fixtures/test.mjs' });
    }, TIMEOUTS.FIXTURE);

    describe('output', () => {
      it('exits successfully', () => {
        expect(result.exitCode).toBe(0);
      });

      it('contains expected output', () => {
        expect(result.stdout).toContain('expected text');
      });
    });
  },
});
```

5. Add fixture files in a `fixtures/` directory

### Tests with External Dependencies (npm install)

For tests that need to install npm packages at runtime, use `usesFixtures: true` and the `setup` option:

```typescript
import { e2e, type E2ETestResultWithSetup } from '@e2e-tests/utils';
import { TIMEOUTS } from '@e2e-tests/utils/const';
import { describe, it, expect, beforeAll } from 'bun:test';

e2e(import.meta.url, {
  versions: {
    node: ['22.23.5', '24.22.3', '26.13.1'],
  },
  usesFixtures: true, // Sets cwd to fixtures/ directory
  env: { MY_API_KEY: process.env.MY_API_KEY },
  defineTests: ({ runFixture }) => {
    let result: E2ETestResultWithSetup;

    beforeAll(async () => {
      result = await runFixture({
        filename: 'index.mjs',
        setup: 'npm install --legacy-peer-deps', // Runs before fixture
      });
    }, TIMEOUTS.FIXTURE);

    describe('setup', () => {
      it('npm install completes successfully', () => {
        expect(result.setup.exitCode).toBe(0);
      });
    });

    describe('fixture', () => {
      it('exits successfully', () => {
        expect(result.exitCode).toBe(0);
      });
    });
  },
});
```

### Cloudflare Runtime Tests

1. Create a new directory under `runtimes/cloudflare/` (e.g., `runtimes/cloudflare/my-test`)
2. Add a `package.json` with name `@e2e-tests/cf-my-test`
3. Add `test:e2e` and `test:e2e:cloudflare` scripts
4. Configure vitest with `@cloudflare/vitest-pool-workers`

### CLI Runtime Tests

1. Create a new directory under `cli/` (e.g., `cli/my-test`)
2. Add a `package.json` with name `@e2e-tests/cli-my-test`
3. Add `test:e2e` and `test:e2e:cli` scripts
4. Create an `e2e.test.ts` file with inline configuration:

```typescript
import { e2e, sanitizeOutput, type E2ETestResult } from '@e2e-tests/utils';
import { TIMEOUTS } from '@e2e-tests/utils/const';
import { describe, it, expect, beforeAll } from 'bun:test';

e2e(import.meta.url, {
  versions: {
    cli: ['current'],
  },
  defineTests: ({ runCmd }) => {
    let result: E2ETestResult;

    beforeAll(async () => {
      result = await runCmd('composio version');
    }, TIMEOUTS.FIXTURE);

    describe('output', () => {
      it('exits successfully', () => {
        expect(result.exitCode).toBe(0);
      });

      it('stdout matches snapshot', () => {
        expect(sanitizeOutput(result.stdout)).toMatchSnapshot();
      });
    });
  },
});
```

## Debugging

Each test suite generates an ephemereal `DEBUG.log` file in its directory with structured output:

```
================================================================================
E2E Test: my-test
Started: 2026-01-30T12:18:42.000Z
Test file: ts/e2e-tests/runtimes/node/my-test/e2e.test.ts
Runtime versions: Node.js 22.23.5, Node.js 24.22.3, Node.js 26.13.1
================================================================================

################################################################################
### Node.js 22.23.5
################################################################################
Image: composio-e2e-node:22.23.5

--- Phase 1/2: setup ---
Container: e2e-my-test-22-23-5-1769775520382-setup
Command: npm install
Duration: 2.55s
Exit Code: 0 (success)

[stdout]
added 3 packages in 2s

[stderr]
(empty)

--- Phase 2/2: fixture ---
Container: e2e-my-test-22-23-5-1769775520382-fixture
Command: node index.mjs
Duration: 0.56s
Exit Code: 0 (success)

[stdout]
Test passed!

[stderr]
(empty)

================================================================================
Summary
================================================================================
Node.js 22.23.5: PASS (2 phases, 3.11s total)
Node.js 24.22.3: PASS (2 phases, 3.09s total)
Node.js 26.13.1: PASS (2 phases, 3.08s total)

Finished: 2026-01-30T12:18:46.500Z
Total duration: 4.50s
================================================================================
```

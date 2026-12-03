# E2E Tests

End-to-end tests for `@composio/core` and the CLI across different runtimes.

## Directory Structure

```
ts/e2e-tests/
├── _utils/                                  # Shared test infrastructure
│   ├── Dockerfile.node                      # Docker image for Node.js tests
│   ├── Dockerfile.cli                       # Docker image for CLI tests (scratch)
│   ├── scripts/                             # Docker build and cleanup scripts
│   │   ├── docker-build.ts                  # Pre-build images for all Node/CLI versions
│   │   └── docker-clean.ts                  # Remove all e2e Docker images
│   ├── src/                                 # TypeScript runner utilities
│   │   ├── config.ts                        # Configuration utilities
│   │   ├── const.ts                         # Well-known Node.js versions and timeouts
│   │   ├── e2e.ts                           # Main e2e test entry point
│   │   ├── image-lifecycle.ts               # Docker image build/run utilities
│   │   ├── index.ts                         # Public exports
│   │   ├── runner.ts                        # Docker test runner
│   │   ├── sanitize.ts                      # Output sanitization utilities
│   │   ├── types.ts                         # TypeScript type definitions
│   │   └── volume.ts                        # Docker volume management
│   └── README.md                            # Utils documentation
├── first-task/                              # First-task suite: models, SDKs, and coding-agent hosts against staging (Bun, no Docker)
├── runtimes/
    ├── node/                                # Node.js runtime tests
    │   ├── cjs-basic/                       # Node.js 22 require(esm) interop tests
    │   ├── claude-agent-sdk/                # @composio/claude-agent-sdk + Claude Agent SDK MCP tests
    │   ├── custom-tools/                    # Custom local tools execution (session.execute, proxyExecute, Zod validation)
    │   ├── esm-basic/                       # ESM compatibility tests
    │   ├── eve/                             # @composio/eve in a built eve server: restart and steering (no API keys)
    │   ├── eve-live/                        # @composio/eve in a built eve server against the live API and Claude
    │   ├── google-adk/                      # @composio/google-adk agent in @google/adk against the live API and Gemini
    │   ├── google-genai/                    # @composio/google tool loop with @google/genai against the live API and Gemini
    │   ├── json-schema-to-zod-v3/           # @composio/json-schema-to-zod + Zod v3 tests
    │   ├── json-schema-to-zod-v4/           # @composio/json-schema-to-zod + Zod v4 tests
    │   ├── mastra-tool-router-zod-v4/       # @composio/mastra Tool Router + Zod v4 tests
    │   ├── openai-zod4-compat/              # OpenAI + Zod v4 compatibility tests
    │   ├── tool-router-files/              # Tool Router session files (list, upload, download, delete)
    │   ├── tool-router-pagination/          # Tool Router session.toolkits() cursor pagination
    │   ├── tool-router-proxy-execute/       # Tool Router proxyExecute session option (live API)
    │   ├── tool-router-session-update/      # Tool Router session.update() with default options (live API)
    │   └── typescript-mjs-import-nodenext/  # TypeScript moduleResolution: nodenext tests
    ├── cloudflare/                          # Cloudflare runtime tests
    │   ├── cf-workers-basic/                # Basic Cloudflare Workers tests
    │   ├── cf-workers-files/                # Cloudflare Workers file handling tests
    │   └── cf-workers-tool-router-ai/       # Cloudflare Workers AI SDK tool router tests
    └── convex/                              # Convex runtime tests (local backend, no API keys)
        └── convex-basic/                    # @composio/core and @composio/convex deployed to Convex
└── cli/                                     # CLI runtime tests (scratch)
    ├── version/                             # composio version command tests
    ├── whoami/                              # composio whoami command tests
    └── toolkits/                            # composio toolkits command tests
        ├── list/                            # composio toolkits list tests
        ├── info/                            # composio toolkits info tests
        └── search/                          # composio toolkits search tests
```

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
bun run src/bin.ts plan       # list the cells of a live run and estimate their cost
```

Live runs target staging and cost money. See [`first-task/README.md`](./first-task/README.md) for the commands, credentials, and report format.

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

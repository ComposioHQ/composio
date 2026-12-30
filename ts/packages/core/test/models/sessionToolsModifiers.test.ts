import { assert, expect, it, vi } from 'vitest';
import ComposioClient, { Auth, createFetchTransport } from '@composio/client';
import { z } from 'zod';
import { buildCustomToolsMap, createCustomTool } from '../../src/models/CustomTool';
import { ToolRouterSession } from '../../src/models/ToolRouterSession';
import { ComposioToolInputRequiredError } from '../../src/errors';
import type { SessionMetaToolOptions } from '../../src/types/modifiers.types';
import type { ToolExecuteResponse } from '../../src/types/tool.types';
import { MockProvider } from '../utils/mocks/provider.mock';
import rawMatrix from '../../../../../python/tests/fixtures/session-execution/case-matrix.json';

vi.mock('../../src/telemetry/Telemetry', () => ({
  telemetry: { instrument: vi.fn() },
}));

// The behavioral matrix is shared with the Python sync and async runners, so it is
// parsed at the boundary instead of trusted by shape.
const matrix = z
  .object({
    batchSlug: z.string(),
    localSlug: z.string(),
    remoteSlug: z.string(),
    beforeTag: z.string(),
    afterTag: z.string(),
    cases: z.array(
      z.object({
        name: z.string(),
        kind: z.enum(['direct', 'batch']),
        tools: z.array(z.string()),
        beforeRejects: z.boolean().optional(),
        pendingApprovals: z.number().int().optional(),
        expected: z.object({
          localCalls: z.number().int(),
          remoteCalls: z.number().int(),
          localCallsWhilePending: z.number().int().optional(),
          entries: z.array(z.object({ tool_slug: z.string(), tag: z.string() })).optional(),
        }),
      })
    ),
  })
  .parse(rawMatrix);

const itemSchema = z.object({
  tool_slug: z.string(),
  arguments: z.object({ tag: z.string() }),
});
const batchArgumentsSchema = z.object({ tools: z.array(itemSchema) });
const batchBodySchema = z.object({ arguments: batchArgumentsSchema });
const batchResultSchema = z.object({
  results: z.array(
    z.object({
      tool_slug: z.string(),
      response: z.object({ data: z.object({ tag: z.string() }) }),
    })
  ),
});
const localResultSchema = z.object({ tag: z.string() });

const item = (tool_slug: string, tag: string) => ({ tool_slug, arguments: { tag } });

// What the backend answers while it waits for the user to approve a call.
const inputRequiredResponse = {
  result_type: 'input_required',
  input_requests: {
    approval_1: {
      type: 'elicitation',
      mode: 'form',
      message: 'Allow GMAIL_ECHO to run?',
      requested_schema: { type: 'object', properties: { approved: { type: 'boolean' } } },
    },
  },
  request_state: 'opaque-request-state',
};

const backendCompleted = (tools: z.infer<typeof itemSchema>[]) => ({
  result_type: 'completed',
  log_id: 'log_test',
  error: null,
  data: {
    results: tools.map(({ tool_slug, arguments: args }) => ({
      tool_slug,
      response: { successful: true, data: args },
    })),
  },
});

async function wrapSession(options: {
  modifiers: SessionMetaToolOptions;
  pendingApprovals?: number;
}) {
  let pending = options.pendingApprovals ?? 0;
  const executeRemote = vi.fn((tools: z.infer<typeof itemSchema>[]) => {
    if (pending > 0) {
      pending -= 1;
      return inputRequiredResponse;
    }

    return backendCompleted(tools);
  });

  const fetch: typeof globalThis.fetch = async (_input, init) => {
    if (typeof init?.body !== 'string') {
      return Response.json({ items: [], next_cursor: null });
    }

    const { arguments: args } = batchBodySchema.parse(JSON.parse(init.body));

    return Response.json(executeRemote(args.tools));
  };

  const client = new ComposioClient({
    auth: Auth.project('test-api-key'),
    baseURL: 'https://backend.invalid',
    transport: createFetchTransport({ fetch }),
  });
  const executeLocal = vi.fn(async ({ tag }: { tag: string }) => ({ tag }));
  const echo = createCustomTool('ECHO', {
    name: 'Echo',
    description: 'Echo the input tag',
    inputParams: z.object({ tag: z.string() }),
    preload: true,
    execute: executeLocal,
  });
  const provider = new MockProvider();
  const session = new ToolRouterSession(
    client,
    { apiKey: 'test-api-key', provider },
    'sess_test',
    { type: 'http', url: 'https://backend.invalid/mcp' },
    undefined,
    buildCustomToolsMap([echo]),
    'user_test',
    { preloadedCustomToolSlugs: [matrix.localSlug] }
  );

  await session.tools(options.modifiers);
  const [tools, callback] = provider.wrapTools.mock.calls[0];

  expect(tools).toContainEqual(expect.objectContaining({ slug: matrix.localSlug }));
  const execute: (slug: string, params: Record<string, unknown>) => Promise<ToolExecuteResponse> =
    callback;

  return { executeLocal, executeRemote, execute };
}

const beforeExecute = () =>
  vi.fn<NonNullable<SessionMetaToolOptions['beforeExecute']>>(async ({ params }) => {
    const batch = batchArgumentsSchema.safeParse(params);

    if (!batch.success) {
      return { tag: matrix.beforeTag };
    }

    const { tools } = batch.data;

    return {
      ...params,
      tools: tools.map(({ tool_slug }) => item(tool_slug, matrix.beforeTag)),
    };
  });

const afterExecute = () =>
  vi.fn<NonNullable<SessionMetaToolOptions['afterExecute']>>(async ({ toolSlug, result }) => {
    const batch = batchResultSchema.safeParse(result.data);
    const entries = batch.success
      ? batch.data.results.map(({ tool_slug, response }) => ({ tool_slug, tag: response.data.tag }))
      : [{ tool_slug: toolSlug, tag: localResultSchema.parse(result.data).tag }];

    return {
      ...result,
      data: {
        entries: entries.map(({ tool_slug, tag }) => ({
          tool_slug,
          tag: `${matrix.afterTag}:${tag}`,
        })),
      },
    };
  });

type MatrixCase = (typeof matrix.cases)[number];

const runCase = async (testCase: MatrixCase) => {
  const before = beforeExecute();
  const after = afterExecute();
  const harness = await wrapSession({
    modifiers: {
      beforeExecute: testCase.beforeRejects
        ? async () => {
            throw new Error(`rejected ${testCase.name}`);
          }
        : before,
      afterExecute: after,
    },
    pendingApprovals: testCase.pendingApprovals,
  });
  const call =
    testCase.kind === 'direct'
      ? () => harness.execute(testCase.tools[0], { tag: 'original' })
      : () =>
          harness.execute(matrix.batchSlug, {
            tools: testCase.tools.map(s => item(s, 'original')),
          });

  return { ...harness, before, after, call };
};

const happyPathCases = matrix.cases.filter(
  testCase => !testCase.beforeRejects && testCase.pendingApprovals === undefined
);

it.each(happyPathCases.map(testCase => [testCase.name, testCase] as const))(
  'runs the configured modifiers once for %s',
  async (_name, testCase) => {
    const { call, executeLocal, executeRemote, before, after } = await runCase(testCase);
    const result = await call();

    expect(executeLocal).toHaveBeenCalledTimes(testCase.expected.localCalls);
    expect(executeRemote).toHaveBeenCalledTimes(testCase.expected.remoteCalls);
    expect(before).toHaveBeenCalledTimes(1);
    expect(after).toHaveBeenCalledTimes(1);
    // The hook sees the canonical tool identity, not the caller's spelling.
    expect(before.mock.calls[0][0]).toMatchObject({
      toolSlug: testCase.kind === 'direct' ? matrix.localSlug : matrix.batchSlug,
      toolkitSlug: testCase.kind === 'direct' ? 'custom' : 'composio',
      sessionId: 'sess_test',
    });

    if (testCase.expected.entries) {
      expect(z.object({ entries: z.array(z.unknown()) }).parse(result.data).entries).toEqual(
        testCase.expected.entries
      );
    }
  }
);

it('reports the local toolkit to a direct local tool modifier', async () => {
  const before = beforeExecute();
  const { execute } = await wrapSession({ modifiers: { beforeExecute: before } });

  await execute(matrix.localSlug, { tag: 'original' });

  expect(before.mock.calls[0][0]).toEqual({
    toolSlug: matrix.localSlug,
    toolkitSlug: 'custom',
    sessionId: 'sess_test',
    params: { tag: 'original' },
  });
});

it('rewrites a direct local tool argument before it runs', async () => {
  const { call, executeLocal } = await runCase(
    matrix.cases.find(testCase => testCase.kind === 'direct')!
  );

  await call();

  expect(executeLocal).toHaveBeenCalledWith({ tag: matrix.beforeTag }, expect.anything());
});

it('dispatches nothing when a before modifier rejects', async () => {
  const testCase = matrix.cases.find(candidate => candidate.beforeRejects)!;
  const { call, executeLocal, executeRemote } = await runCase(testCase);

  await expect(call()).rejects.toThrow(`rejected ${testCase.name}`);
  expect(executeLocal).not.toHaveBeenCalled();
  expect(executeRemote).not.toHaveBeenCalled();
});

it('propagates an after modifier rejection', async () => {
  const error = new Error('rejected result');
  const { execute } = await wrapSession({
    modifiers: {
      afterExecute: async () => {
        throw error;
      },
    },
  });

  await expect(
    execute(matrix.batchSlug, {
      tools: [item(matrix.remoteSlug, 'original'), item(matrix.localSlug, 'original')],
    })
  ).rejects.toBe(error);
});

it('writes nothing locally while an approval is pending, then once when it completes', async () => {
  // An approval retry/transition simulation, not public provider approval resumption:
  // the same invocation is repeated and the fake backend changes its answer.
  const testCase = matrix.cases.find(candidate => candidate.pendingApprovals);

  assert(testCase && testCase.pendingApprovals);
  const { call, executeLocal, executeRemote, before, after } = await runCase(testCase);

  for (let attempt = 1; attempt <= testCase.pendingApprovals; attempt++) {
    const error: unknown = await call().catch((caught: unknown) => caught);

    assert(error instanceof ComposioToolInputRequiredError);
    expect(Object.keys(error.inputRequests)).toEqual(['approval_1']);
    expect(error.requestState).toBe('opaque-request-state');
    expect(executeLocal).toHaveBeenCalledTimes(testCase.expected.localCallsWhilePending!);
    expect(executeRemote).toHaveBeenCalledTimes(attempt);
    expect(before).toHaveBeenCalledTimes(attempt);
    expect(after).not.toHaveBeenCalled();
  }

  const completed = await call();

  expect(executeLocal).toHaveBeenCalledTimes(testCase.expected.localCalls);
  expect(executeRemote).toHaveBeenCalledTimes(testCase.expected.remoteCalls);
  expect(before).toHaveBeenCalledTimes(testCase.pendingApprovals + 1);
  expect(after).toHaveBeenCalledTimes(1);
  expect(z.object({ entries: z.array(z.unknown()) }).parse(completed.data).entries).toEqual(
    testCase.expected.entries
  );
});

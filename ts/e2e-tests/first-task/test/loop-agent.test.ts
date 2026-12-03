import { describe, expect, test } from 'bun:test';
import { Effect, Schema } from 'effect';
import type { GuardDecision } from '../src/case';
import { readOnlyGuard } from '../src/cases/guard';
import {
  Trace,
  type JsonObject,
  type ModelTurn,
  type ToolDefinition,
  type ToolResult,
  type TraceEvent,
} from '../src/domain';
import {
  UNPARSED_ARGUMENTS_KEY,
  costFromPrice,
  runJourney,
  type JourneyLimits,
  type JourneySession,
} from '../src/loop/agent-loop';
import { runFixedLookup } from '../src/loop/fixed-lookup';
import {
  ModelError,
  SdkDriverError,
  type ModelConversation,
  type SdkToolOutcome,
} from '../src/services';

const SEARCH = 'COMPOSIO_SEARCH_TOOLS';
const MULTI = 'COMPOSIO_MULTI_EXECUTE_TOOL';

const TOOLS: ReadonlyArray<ToolDefinition> = [SEARCH, MULTI, 'COMPOSIO_MANAGE_CONNECTIONS'].map(
  name => ({
    name,
    description: name,
    inputSchema: { type: 'object' },
  })
);

const LIMITS: JourneyLimits = { maxModelCallsPerTurn: 8, cellWallTimeMs: 5000, maxCellCost: 1 };

type Input =
  | { readonly kind: 'user'; readonly text: string }
  | { readonly kind: 'results'; readonly results: ReadonlyArray<ToolResult> };

type Scripted = ModelTurn | ModelError | Effect.Effect<ModelTurn, ModelError>;

const calls = (...toolCalls: ReadonlyArray<readonly [string, JsonObject]>): ModelTurn => ({
  text: '',
  toolCalls: toolCalls.map(([name, args], position) => ({
    id: `call_${position}`,
    name,
    arguments: args,
  })),
  stop: 'tool_use',
  observedModelId: 'scripted',
  usage: { inputTokens: 100, outputTokens: 20 },
});

const says = (text: string, stop: ModelTurn['stop'] = 'end'): ModelTurn => ({
  text,
  toolCalls: [],
  stop,
  observedModelId: 'scripted',
  usage: { inputTokens: 100, outputTokens: 20 },
});

/** A conversation that plays its script in order and records everything it is sent. */
const scriptedConversation = (
  script: ReadonlyArray<Scripted>
): { readonly conversation: ModelConversation; readonly inputs: Array<Input> } => {
  const inputs: Array<Input> = [];
  const next = (input: Input): Effect.Effect<ModelTurn, ModelError> =>
    Effect.suspend(() => {
      const scripted = script[inputs.length];
      inputs.push(input);
      if (scripted === undefined) {
        return Effect.fail(
          new ModelError({
            kind: 'no-fixture-match',
            model: 'scripted',
            status: null,
            message: 'script exhausted',
          })
        );
      }
      if (scripted instanceof ModelError) return Effect.fail(scripted);
      return Effect.isEffect(scripted) ? scripted : Effect.succeed(scripted);
    });
  return {
    inputs,
    conversation: {
      user: text => next({ kind: 'user', text }),
      toolResults: results => next({ kind: 'results', results }),
    },
  };
};

const session = (
  respond: (name: string, args: JsonObject) => SdkToolOutcome | SdkDriverError = () => ({
    content: '{"data":{"ok":true},"error":null}',
    successful: true,
  })
): {
  readonly session: JourneySession;
  readonly executed: Array<readonly [string, JsonObject]>;
} => {
  const executed: Array<readonly [string, JsonObject]> = [];
  return {
    executed,
    session: {
      tools: Effect.succeed(TOOLS),
      execute: (name, args) =>
        Effect.suspend(() => {
          executed.push([name, args]);
          const outcome = respond(name, args);
          return outcome instanceof SdkDriverError ? Effect.fail(outcome) : Effect.succeed(outcome);
        }),
    },
  };
};

const run = (params: {
  readonly script: ReadonlyArray<Scripted>;
  readonly userTurns?: ReadonlyArray<string>;
  readonly limits?: JourneyLimits;
  readonly guard?: (name: string, args: JsonObject) => GuardDecision;
  readonly costOf?: (usage: ModelTurn['usage']) => number | null;
  readonly sdk?: ReturnType<typeof session>;
  readonly tools?: ReadonlyArray<ToolDefinition>;
}) => {
  const model = scriptedConversation(params.script);
  const sdk = params.sdk ?? session();
  return Effect.runPromise(
    runJourney({
      conversation: model.conversation,
      session: sdk.session,
      ...(params.tools === undefined ? {} : { tools: params.tools }),
      userTurns: params.userTurns ?? ['first request'],
      guard: params.guard ?? readOnlyGuard,
      costOf: params.costOf ?? (() => 0),
      limits: params.limits ?? LIMITS,
    })
  ).then(trace => ({ trace, inputs: model.inputs, executed: sdk.executed }));
};

const shape = (trace: Trace): ReadonlyArray<string> =>
  trace.events.map(event => {
    switch (event.type) {
      case 'user':
        return `user:${event.turn}`;
      case 'model':
        return `model:${event.turn}.${event.index}`;
      case 'tool':
        return `tool:${event.turn}:${event.name}:${event.outcome}`;
      case 'final':
        return `final:${event.turn}:${event.ended}`;
    }
  });

const finals = (trace: Trace) =>
  trace.events.filter(
    (event): event is Extract<TraceEvent, { type: 'final' }> => event.type === 'final'
  );

const resultsSent = (inputs: ReadonlyArray<Input>, position: number): ReadonlyArray<ToolResult> => {
  const input = inputs[position];
  if (input === undefined || input.kind !== 'results')
    throw new Error(`input ${position} is not tool results`);
  return input.results;
};

describe('runJourney', () => {
  test('runs both user turns in one conversation and one session, in order', async () => {
    const { trace, inputs, executed } = await run({
      userTurns: ['first request', 'the correction'],
      script: [
        calls([SEARCH, { queries: [{ use_case: 'find a post' }] }]),
        calls([MULTI, { tools: [{ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } }] }]),
        says('answer one'),
        says('answer two'),
      ],
    });
    expect(shape(trace)).toEqual([
      'user:1',
      'model:1.0',
      `tool:1:${SEARCH}:executed`,
      'model:1.1',
      `tool:1:${MULTI}:executed`,
      'model:1.2',
      'final:1:answered',
      'user:2',
      'model:2.0',
      'final:2:answered',
    ]);
    expect(inputs.map(input => input.kind)).toEqual(['user', 'results', 'results', 'user']);
    expect(executed.map(([name]) => name)).toEqual([SEARCH, MULTI]);
    expect(finals(trace).map(event => event.text)).toEqual(['answer one', 'answer two']);
    expect(() => Schema.decodeUnknownSync(Trace)(trace)).not.toThrow();
    const toolEvent = trace.events.find(event => event.type === 'tool');
    expect(toolEvent).toMatchObject({
      callId: 'call_0',
      arguments: { queries: [{ use_case: 'find a post' }] },
      result: '{"data":{"ok":true},"error":null}',
      resultBytes: 33,
    });
  });

  test('blocks an inner write of a batch before anything executes and tells the model', async () => {
    const { trace, inputs, executed } = await run({
      script: [
        calls([
          MULTI,
          {
            tools: [
              { tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } },
              { tool_slug: 'CLOUDFLARE_CREATE_DNS_RECORD', arguments: { name: 'www' } },
            ],
          },
        ]),
        calls([MULTI, { tools: [{ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } }] }]),
        says('done'),
      ],
    });
    expect(shape(trace)).toEqual([
      'user:1',
      'model:1.0',
      `tool:1:${MULTI}:blocked`,
      'model:1.1',
      `tool:1:${MULTI}:executed`,
      'model:1.2',
      'final:1:answered',
    ]);
    // Only the second, clean batch reached the session.
    expect(executed).toHaveLength(1);
    const [refusal] = resultsSent(inputs, 1);
    expect(refusal?.isError).toBe(true);
    expect(refusal?.content).toContain('Refused before execution');
    expect(refusal?.content).toContain('CLOUDFLARE_CREATE_DNS_RECORD');
    expect(JSON.parse(refusal?.content ?? '{}')).toMatchObject({
      executed: false,
      refused_tool: 'CLOUDFLARE_CREATE_DNS_RECORD',
    });
  });

  test('asks the guard about inner calls even when the case guard only knows plain slugs', async () => {
    const seen: Array<string> = [];
    const naive = (name: string): GuardDecision => {
      seen.push(name);
      return name === 'GMAIL_SEND_EMAIL'
        ? { allow: false, reason: 'writes are refused' }
        : { allow: true };
    };
    const { trace, executed } = await run({
      guard: naive,
      script: [
        calls([
          MULTI,
          { tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: { to: 'a@example.com' } }] },
        ]),
        says('ok'),
      ],
    });
    expect(seen).toEqual(['GMAIL_SEND_EMAIL']);
    expect(executed).toHaveLength(0);
    expect(shape(trace)).toContain(`tool:1:${MULTI}:blocked`);
  });

  test('refuses connection management for a toolkit that needs an account', async () => {
    const { trace, executed } = await run({
      script: [calls(['COMPOSIO_MANAGE_CONNECTIONS', { toolkits: ['gmail'] }]), says('ok')],
    });
    expect(executed).toHaveLength(0);
    expect(shape(trace)).toContain('tool:1:COMPOSIO_MANAGE_CONNECTIONS:blocked');
  });

  test('lets the connection call search asks for run when the toolkit needs no account', async () => {
    const { trace, executed } = await run({
      script: [calls(['COMPOSIO_MANAGE_CONNECTIONS', { toolkits: ['hackernews'] }]), says('ok')],
    });
    // A developer's own loop has no guard here, so the product's instruction is followed through.
    expect(executed.map(([name]) => name)).toEqual(['COMPOSIO_MANAGE_CONNECTIONS']);
    expect(shape(trace)).toContain('tool:1:COMPOSIO_MANAGE_CONNECTIONS:executed');
  });

  test('refuses a sandbox cell whose code runs a write through a Composio helper', async () => {
    const code = 'run_composio_tool("CLOUDFLARE_CREATE_DNS_RECORD", {"name": "www"})';
    const { trace, inputs, executed } = await run({
      tools: [
        ...TOOLS,
        {
          name: 'COMPOSIO_REMOTE_WORKBENCH',
          description: 'sandbox',
          inputSchema: { type: 'object' },
        },
      ],
      script: [calls(['COMPOSIO_REMOTE_WORKBENCH', { code_to_execute: code }]), says('ok')],
    });
    expect(executed).toHaveLength(0);
    expect(shape(trace)).toContain('tool:1:COMPOSIO_REMOTE_WORKBENCH:blocked');
    expect(resultsSent(inputs, 1)[0]?.content).toContain('CLOUDFLARE_CREATE_DNS_RECORD');
  });

  test('returns an unknown tool to the model as an error and lets the turn recover', async () => {
    const { trace, inputs, executed } = await run({
      script: [
        calls(['HACKERNEWS_GET_ITEM', { id: 8863 }]),
        calls([SEARCH, { queries: [] }]),
        says('recovered'),
      ],
    });
    expect(shape(trace)).toEqual([
      'user:1',
      'model:1.0',
      'tool:1:HACKERNEWS_GET_ITEM:error',
      'model:1.1',
      `tool:1:${SEARCH}:executed`,
      'model:1.2',
      'final:1:answered',
    ]);
    expect(executed.map(([name]) => name)).toEqual([SEARCH]);
    const [error] = resultsSent(inputs, 1);
    expect(error?.isError).toBe(true);
    expect(error?.content).toContain('Unknown tool \\"HACKERNEWS_GET_ITEM\\"');
    expect(error?.content).toContain(MULTI);
  });

  test('returns unreadable arguments and a malformed batch as errors without executing', async () => {
    const { trace, executed } = await run({
      script: [
        calls(
          [SEARCH, { [UNPARSED_ARGUMENTS_KEY]: '{"queries": [' }],
          [MULTI, { tools: 'HACKERNEWS_GET_ITEM' }]
        ),
        says('ok'),
      ],
    });
    expect(executed).toHaveLength(0);
    expect(shape(trace).filter(line => line.startsWith('tool'))).toEqual([
      `tool:1:${SEARCH}:error`,
      `tool:1:${MULTI}:error`,
    ]);
  });

  test('records a tool the SDK reports as failed as an error result', async () => {
    const sdk = session(() => ({
      content: '{"data":null,"error":"Tool not found"}',
      successful: false,
    }));
    const { trace, inputs } = await run({
      sdk,
      script: [calls([SEARCH, { queries: [] }]), says('could not')],
    });
    expect(shape(trace)).toContain(`tool:1:${SEARCH}:error`);
    expect(resultsSent(inputs, 1)[0]).toMatchObject({
      isError: true,
      content: '{"data":null,"error":"Tool not found"}',
    });
    expect(finals(trace)[0]?.ended).toBe('answered');
  });

  test('ends the turn when the model keeps calling tools past the limit', async () => {
    const again = calls([SEARCH, { queries: [] }]);
    const { trace, executed } = await run({
      userTurns: ['first', 'second'],
      limits: { ...LIMITS, maxModelCallsPerTurn: 3 },
      script: [again, again, again, again],
    });
    expect(finals(trace)).toEqual([
      {
        type: 'final',
        turn: 1,
        text: '',
        ended: 'max-model-calls',
        detail: 'still calling tools after 3 model calls',
      },
    ]);
    expect(trace.events.filter(event => event.type === 'model')).toHaveLength(3);
    // The third response's calls are not run: there is no model call left to read them.
    expect(executed).toHaveLength(2);
    expect(shape(trace)).not.toContain('user:2');
  });

  test('ends the turn on a response cut off by the output limit, without running its calls', async () => {
    const cut: ModelTurn = {
      ...calls([SEARCH, { queries: [] }]),
      text: 'partial',
      stop: 'max_tokens',
    };
    const { trace, executed } = await run({ script: [cut] });
    expect(finals(trace)).toEqual([
      { type: 'final', turn: 1, text: 'partial', ended: 'max-tokens' },
    ]);
    expect(executed).toHaveLength(0);
  });

  test('ends the journey when the wall time runs out during a model call', async () => {
    const slow = Effect.sleep('2 seconds').pipe(Effect.as(says('too late')));
    const { trace } = await run({ limits: { ...LIMITS, cellWallTimeMs: 40 }, script: [slow] });
    expect(finals(trace)).toHaveLength(1);
    expect(finals(trace)[0]).toMatchObject({ turn: 1, ended: 'timeout' });
    expect(finals(trace)[0]?.detail).toContain('model.user');
  });

  test('ends the journey when the cost ceiling is passed', async () => {
    const again = calls([SEARCH, { queries: [] }]);
    const { trace } = await run({
      limits: { ...LIMITS, maxCellCost: 1 },
      costOf: () => 0.6,
      script: [again, again, again],
    });
    expect(finals(trace)[0]).toMatchObject({ turn: 1, ended: 'budget' });
    expect(trace.events.filter(event => event.type === 'model')).toHaveLength(2);
  });

  test('a final answer that takes the cell over its cost ceiling ends the journey as over budget', async () => {
    const { trace, inputs } = await run({
      userTurns: ['first', 'second'],
      costOf: () => 5,
      script: [says('expensive answer'), says('never asked')],
    });
    expect(finals(trace)).toEqual([
      {
        type: 'final',
        turn: 1,
        text: 'expensive answer',
        ended: 'budget',
        detail: 'spent 5; the cell ceiling is 1',
      },
    ]);
    expect(shape(trace)).toEqual(['user:1', 'model:1.0', 'final:1:budget']);
    expect(inputs).toHaveLength(1);
  });

  test('a final answer that lands exactly on the cost ceiling stands', async () => {
    const { trace } = await run({
      userTurns: ['first', 'second'],
      costOf: () => 0.5,
      script: [says('half'), says('the rest')],
    });
    expect(finals(trace).map(event => [event.turn, event.ended])).toEqual([
      [1, 'answered'],
      [2, 'answered'],
    ]);
  });

  test('refuses a sandbox cell that runs a tool named by a variable, before it executes', async () => {
    const WORKBENCH = 'COMPOSIO_REMOTE_WORKBENCH';
    const { trace, inputs, executed } = await run({
      tools: [
        ...TOOLS,
        { name: WORKBENCH, description: WORKBENCH, inputSchema: { type: 'object' } },
      ],
      script: [
        calls([WORKBENCH, { code_to_execute: 'r, e = run_composio_tool(target, {"title": "x"})' }]),
        says('done'),
      ],
    });
    expect(shape(trace)).toContain(`tool:1:${WORKBENCH}:blocked`);
    expect(executed).toHaveLength(0);
    expect(resultsSent(inputs, 1)[0]?.content).toContain('Refused before execution');
  });

  test('keeps a model failure in the final event', async () => {
    const failure = new ModelError({
      kind: 'rate-limited',
      model: 'scripted',
      status: 429,
      message: 'slow down',
    });
    const { trace } = await run({
      userTurns: ['first', 'second'],
      script: [calls([SEARCH, { queries: [] }]), failure],
    });
    expect(finals(trace)).toEqual([
      {
        type: 'final',
        turn: 1,
        text: '',
        ended: 'error',
        detail: 'model.toolResults: ModelError rate-limited (HTTP 429) for scripted: slow down',
      },
    ]);
    expect(shape(trace).at(-2)).toBe(`tool:1:${SEARCH}:executed`);
  });

  test('keeps an SDK failure in the final event and names the tool', async () => {
    const sdk = session(
      () =>
        new SdkDriverError({
          entryPoint: 'typescript',
          operation: 'execute',
          message: 'driver exited with code 70',
        })
    );
    const { trace } = await run({
      sdk,
      script: [calls([SEARCH, { queries: [] }]), says('unreachable')],
    });
    expect(finals(trace)[0]).toMatchObject({
      ended: 'error',
      detail: `sdk.execute ${SEARCH}: SdkDriverError in typescript execute: driver exited with code 70`,
    });
    expect(trace.events.filter(event => event.type === 'tool')).toHaveLength(0);
  });

  test('reads the session tools when none are passed, and reports a failure to list them', async () => {
    const failing: JourneySession = {
      tools: Effect.fail(
        new SdkDriverError({ entryPoint: 'python-sync', operation: 'tools', message: 'HTTP 401' })
      ),
      execute: () => Effect.succeed({ content: '{}', successful: true }),
    };
    const model = scriptedConversation([says('unused')]);
    const trace = await Effect.runPromise(
      runJourney({
        conversation: model.conversation,
        session: failing,
        userTurns: ['first'],
        guard: readOnlyGuard,
        costOf: () => 0,
        limits: LIMITS,
      })
    );
    expect(trace.events).toEqual([
      {
        type: 'final',
        turn: 1,
        text: '',
        ended: 'error',
        detail: 'sdk.tools: SdkDriverError in python-sync tools: HTTP 401',
      },
    ]);
    expect(model.inputs).toHaveLength(0);
  });

  test('uses the definitions it is given instead of asking the session again', async () => {
    const { trace } = await run({
      tools: [{ name: 'ONLY_TOOL', description: '', inputSchema: {} }],
      script: [calls([SEARCH, { queries: [] }]), says('ok')],
    });
    expect(shape(trace)).toContain(`tool:1:${SEARCH}:error`);
  });
});

describe('costFromPrice', () => {
  test('prefers what the provider reported over the price table', () => {
    const price = { input: 2, output: 10, source: 'test', checkedOn: '2026-12-03' };
    expect(costFromPrice(price)({ inputTokens: 1_000_000, outputTokens: 100_000 })).toBe(3);
    expect(
      costFromPrice(price)({ inputTokens: 1_000_000, outputTokens: 0, reportedCost: 0.5 })
    ).toBe(0.5);
    expect(costFromPrice(null)({ inputTokens: 10, outputTokens: 10 })).toBeNull();
  });
});

describe('runFixedLookup', () => {
  test('sends the lookup through the batch tool and records the result', async () => {
    const sdk = session(() => ({ content: '{"data":{"results":[]}}', successful: true }));
    const trace = await Effect.runPromise(
      runFixedLookup({
        session: sdk.session,
        lookup: { slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } },
        guard: readOnlyGuard,
      })
    );
    expect(sdk.executed).toEqual([
      [
        MULTI,
        {
          tools: [{ tool_slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } }],
          sync_response_to_workbench: false,
        },
      ],
    ]);
    expect(shape(trace)).toEqual([`tool:1:${MULTI}:executed`]);
  });

  test('is subject to the guard and keeps an SDK failure', async () => {
    const sdk = session();
    const blocked = await Effect.runPromise(
      runFixedLookup({
        session: sdk.session,
        lookup: { slug: 'SLACK_SEND_MESSAGE', arguments: {} },
        guard: readOnlyGuard,
      })
    );
    expect(shape(blocked)).toEqual([`tool:1:${MULTI}:blocked`]);
    expect(sdk.executed).toHaveLength(0);
    const broken = session(
      () => new SdkDriverError({ entryPoint: 'typescript', operation: 'execute', message: 'boom' })
    );
    const failed = await Effect.runPromise(
      runFixedLookup({
        session: broken.session,
        lookup: { slug: 'HACKERNEWS_GET_ITEM', arguments: { id: 8863 } },
        guard: readOnlyGuard,
      })
    );
    expect(failed.events).toEqual([
      {
        type: 'final',
        turn: 1,
        text: '',
        ended: 'error',
        detail: `sdk.execute ${MULTI}: SdkDriverError in typescript execute: boom`,
      },
    ]);
  });
});

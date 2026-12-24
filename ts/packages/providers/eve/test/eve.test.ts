import type { ExecuteToolFn, Tool, ToolExecuteResponse } from '@composio/core';
import type { ApprovalContext } from 'eve/tools/approval';
import { describe, expect, it, vi } from 'vitest';
import { EveProvider, defineComposioTools, denyEveToolCall, requireApprovalForTools } from '../src';

const tool = (slug: string): Tool =>
  ({
    slug,
    name: slug,
    description: `desc ${slug}`,
    inputParameters: { type: 'object', properties: { q: { type: 'string' } } },
  }) as unknown as Tool;

const ok = (data: Record<string, unknown> = {}): ToolExecuteResponse => ({
  data,
  error: null,
  successful: true,
});

const approvalContext = (
  toolName: string,
  toolInput: Record<string, unknown>,
  auth: ApprovalContext<Record<string, unknown>>['session']['auth'] = {
    current: null,
    initiator: null,
  }
): ApprovalContext<Record<string, unknown>> => ({
  abortSignal: new AbortController().signal,
  callId: 'call-1',
  getSandbox: async () => {
    throw new Error('Sandbox access is not expected in approval policy tests');
  },
  session: {
    id: 'eve-session',
    auth,
    turn: { id: 'turn-1', sequence: 0 },
  },
  toolInput,
  toolName,
});

describe('EveProvider', () => {
  it('identifies as the eve provider', () => {
    expect(new EveProvider().name).toBe('eve');
  });

  it('wraps tools by slug with description and schema', () => {
    const execute: ExecuteToolFn = vi.fn(async () => ok());
    const wrapped = new EveProvider().wrapTools([tool('GITHUB_CREATE_ISSUE')], execute);
    const eveTool = wrapped.GITHUB_CREATE_ISSUE;

    expect(eveTool).toBeDefined();
    expect(eveTool.description).toBe('desc GITHUB_CREATE_ISSUE');
    expect(eveTool.inputSchema).toEqual({
      type: 'object',
      properties: { q: { type: 'string' } },
      additionalProperties: false,
    });
  });

  it("executes through Composio's executeTool", async () => {
    const execute: ExecuteToolFn = vi.fn(async () => ok({ url: 'x' }));
    const wrapped = new EveProvider().wrapTools([tool('GMAIL_SEND_EMAIL')], execute);
    const result = await wrapped.GMAIL_SEND_EMAIL.execute({ q: 'hi' }, {} as never);

    expect(execute).toHaveBeenCalledWith('GMAIL_SEND_EMAIL', { q: 'hi' });
    expect(result).toEqual(ok({ url: 'x' }));
  });

  it('does not mutate the source schema in strict mode', () => {
    const source = {
      type: 'object',
      properties: {
        required: { type: 'string' },
        optional: { type: 'string' },
      },
      required: ['required'],
    } as const;
    const composioTool = {
      ...tool('GITHUB_CREATE_ISSUE'),
      inputParameters: source,
    } as unknown as Tool;
    const wrapped = new EveProvider({ strict: true }).wrapTools(
      [composioTool],
      vi.fn(async () => ok())
    );

    expect(source.properties).toHaveProperty('optional');
    expect(source).not.toHaveProperty('additionalProperties');
    expect(wrapped.GITHUB_CREATE_ISSUE.inputSchema).toEqual({
      type: 'object',
      properties: { required: { type: 'string' }, optional: { type: ['string', 'null'] } },
      required: ['required', 'optional'],
      additionalProperties: false,
    });
  });

  it('lets an execute hook deny a call', async () => {
    const execute: ExecuteToolFn = vi.fn(async () => ok());
    const provider = new EveProvider({
      hooks: { execute: ctx => ctx.deny('blocked') },
    });
    const wrapped = provider.wrapTools([tool('COMPOSIO_MULTI_EXECUTE_TOOL')], execute);
    const result = await wrapped.COMPOSIO_MULTI_EXECUTE_TOOL.execute({ q: 'x' }, {} as never);

    expect(execute).not.toHaveBeenCalled();
    expect(result).toEqual(denyEveToolCall('blocked'));
  });

  it('routes remote bash calls to the remoteBash hook', async () => {
    const execute: ExecuteToolFn = vi.fn(async () => ok());
    const provider = new EveProvider({
      hooks: { remoteBash: ctx => ctx.deny('shell blocked') },
    });
    const wrapped = provider.wrapTools(
      [
        {
          ...tool('COMPOSIO_REMOTE_BASH_TOOL'),
          inputParameters: { type: 'object', properties: { command: { type: 'string' } } },
        },
      ],
      execute
    );
    const result = await wrapped.COMPOSIO_REMOTE_BASH_TOOL.execute(
      { command: 'rm -rf /tmp/example' },
      {} as never
    );

    expect(execute).not.toHaveBeenCalled();
    expect(result).toEqual(denyEveToolCall('shell blocked'));
  });

  it("passes eve's tool context to hooks", async () => {
    const eveContext = { session: { id: 'eve-session' } } as never;
    const search = vi.fn((_ctx, next) => next());
    const provider = new EveProvider({ hooks: { search } });
    const wrapped = provider.wrapTools(
      [tool('COMPOSIO_SEARCH_TOOLS')],
      vi.fn(async () => ok())
    );

    await wrapped.COMPOSIO_SEARCH_TOOLS.execute({ q: 'calendar' }, eveContext);

    expect(search.mock.calls[0]?.[0].context.eve).toBe(eveContext);
  });

  it('maps approval policy onto wrapped tools', async () => {
    const needsApproval = vi.fn(
      (composioTool: Tool) => composioTool.slug === 'LOCAL_IMESSAGE_SEND'
    );
    const provider = new EveProvider({ needsApproval });
    const wrapped = provider.wrapTools(
      [tool('LOCAL_IMESSAGE_SEND'), tool('GITHUB_GET_REPOSITORY')],
      vi.fn(async () => ok())
    );
    const context = approvalContext('LOCAL_IMESSAGE_SEND', {
      to: '+15551234567',
      text: 'test',
    });
    const sendApproval = wrapped.LOCAL_IMESSAGE_SEND.approval;
    const readApproval = wrapped.GITHUB_GET_REPOSITORY.approval;

    expect(sendApproval).toBeTypeOf('function');
    expect(readApproval).toBeTypeOf('function');

    if (typeof sendApproval !== 'function' || typeof readApproval !== 'function') {
      throw new TypeError('Expected Composio approval policies to be functions');
    }

    await expect(sendApproval(context)).resolves.toBe(true);
    await expect(readApproval(context)).resolves.toBe(false);
    expect(needsApproval).toHaveBeenCalledWith(
      expect.objectContaining({ slug: 'LOCAL_IMESSAGE_SEND' }),
      context
    );
  });

  it('requires approval for protected tools nested in multi-execute', async () => {
    const provider = new EveProvider({
      needsApproval: requireApprovalForTools('LOCAL_IMESSAGE_SEND'),
    });
    const wrapped = provider.wrapTools(
      [tool('COMPOSIO_MULTI_EXECUTE_TOOL')],
      vi.fn(async () => ok())
    );
    const approval = wrapped.COMPOSIO_MULTI_EXECUTE_TOOL.approval;

    expect(approval).toBeTypeOf('function');

    if (typeof approval !== 'function') {
      throw new TypeError('Expected the multi-execute approval policy to be a function');
    }

    await expect(
      approval(
        approvalContext('COMPOSIO_MULTI_EXECUTE_TOOL', {
          tools: [
            { tool_slug: 'GMAIL_FETCH_EMAILS', arguments: {} },
            { tool_slug: 'LOCAL_IMESSAGE_SEND', arguments: { text: 'test' } },
          ],
        })
      )
    ).resolves.toBe(true);
  });

  it.each([
    {
      name: 'a batch with only unprotected tools',
      slug: 'COMPOSIO_MULTI_EXECUTE_TOOL',
      input: { tools: [{ tool_slug: 'GMAIL_FETCH_EMAILS', arguments: {} }] },
    },
    { name: 'a remote workbench call', slug: 'COMPOSIO_REMOTE_WORKBENCH', input: { code: 'x' } },
    {
      name: 'a batch whose tools is not an array',
      slug: 'COMPOSIO_MULTI_EXECUTE_TOOL',
      input: { tools: 'LOCAL_IMESSAGE_SEND' },
    },
  ])('does not require approval for $name', async ({ slug, input }) => {
    const provider = new EveProvider({
      needsApproval: requireApprovalForTools('LOCAL_IMESSAGE_SEND'),
    });
    const approval = provider.wrapTools(
      [tool(slug)],
      vi.fn(async () => ok())
    )[slug].approval;

    if (typeof approval !== 'function') {
      throw new TypeError('Expected the approval policy to be a function');
    }

    await expect(approval(approvalContext(slug, input))).resolves.toBe(false);
  });

  describe('steered turns', () => {
    const caller = { principalType: 'user', principalId: 'caller' };
    const steeredAuth = {
      current: caller,
      initiator: caller,
      steeredBy: [{ principalType: 'user', principalId: 'other' }],
    } as never;

    const approvalOf = (provider: EveProvider) => {
      const approval = provider.wrapTools(
        [tool('GMAIL_SEND_EMAIL')],
        vi.fn(async () => ok())
      ).GMAIL_SEND_EMAIL.approval;

      if (typeof approval !== 'function') throw new TypeError('Expected an approval policy');

      return approval;
    };

    it('asks the caller even when no needsApproval policy is configured', async () => {
      await expect(
        approvalOf(new EveProvider())(approvalContext('GMAIL_SEND_EMAIL', {}, steeredAuth))
      ).resolves.toBe('user-approval');
    });

    it('asks the caller even when needsApproval would let the call run', async () => {
      const provider = new EveProvider({ needsApproval: () => false });

      await expect(
        approvalOf(provider)(approvalContext('GMAIL_SEND_EMAIL', {}, steeredAuth))
      ).resolves.toBe('user-approval');
    });

    it('leaves an unsteered call to needsApproval', async () => {
      await expect(
        approvalOf(new EveProvider())(approvalContext('GMAIL_SEND_EMAIL', {}))
      ).resolves.toBeUndefined();
    });
  });

  it('finds auth links in circular data containing bigint values', async () => {
    const circular: Record<string, unknown> = {
      connectionUrl: 'https://connect.composio.dev/link_123',
      sequence: 1n,
    };

    circular.self = circular;

    const onAuthLink = vi.fn((_ctx, next) => next());
    const provider = new EveProvider({ hooks: { onAuthLink } });
    const wrapped = provider.wrapTools(
      [tool('COMPOSIO_MANAGE_CONNECTIONS')],
      vi.fn(async () => ok(circular))
    );

    await wrapped.COMPOSIO_MANAGE_CONNECTIONS.execute({}, {} as never);

    expect(onAuthLink.mock.calls[0]?.[0].url).toBe('https://connect.composio.dev/link_123');
  });

  it('finds auth links in errors even when data cannot be serialized', async () => {
    const circular: Record<string, unknown> = {};

    circular.self = circular;
    Object.defineProperty(circular, 'broken', {
      enumerable: true,
      get: () => {
        throw new Error('unserializable');
      },
    });
    const onAuthLink = vi.fn((_ctx, next) => next());
    const provider = new EveProvider({ hooks: { onAuthLink } });
    const wrapped = provider.wrapTools(
      [tool('COMPOSIO_MANAGE_CONNECTIONS')],
      vi.fn(async () => ({
        data: circular,
        error: 'Connect at https://connect.composio.dev/link_123',
        successful: false,
      }))
    );

    await expect(
      wrapped.COMPOSIO_MANAGE_CONNECTIONS.execute({}, {} as never)
    ).resolves.toMatchObject({ successful: false });
    expect(onAuthLink.mock.calls[0]?.[0].url).toBe('https://connect.composio.dev/link_123');
  });
});

describe('session isolation', () => {
  it('keeps each wrapTools call bound to its own executor when sessions share a provider', async () => {
    const provider = new EveProvider();
    const userA: ExecuteToolFn = vi.fn(async () => ok({ from: 'a' }));
    const userB: ExecuteToolFn = vi.fn(async () => ok({ from: 'b' }));
    const toolsA = provider.wrapTools([tool('GMAIL_SEND_EMAIL')], userA);
    const toolsB = provider.wrapTools([tool('GMAIL_SEND_EMAIL')], userB);

    await expect(toolsA.GMAIL_SEND_EMAIL.execute({}, {} as never)).resolves.toEqual(
      ok({ from: 'a' })
    );
    await expect(toolsB.GMAIL_SEND_EMAIL.execute({}, {} as never)).resolves.toEqual(
      ok({ from: 'b' })
    );
    expect(userA).toHaveBeenCalledTimes(1);
    expect(userB).toHaveBeenCalledTimes(1);
  });
});

describe('defineComposioTools', () => {
  // defineDynamic() keeps its function under this global-registry symbol, the
  // key eve's runtime reads to evaluate the resolver before each model call.
  const DYNAMIC_SENTINEL = Symbol.for('eve.dynamic');

  const resolve = (dynamic: ReturnType<typeof defineComposioTools>) =>
    (dynamic as unknown as Record<symbol, (context: unknown) => Promise<unknown>>)[
      DYNAMIC_SENTINEL
    ];

  it('deduplicates concurrent discovery calls', async () => {
    let release: ((tools: Record<string, never>) => void) | undefined;
    const pending = new Promise<Record<string, never>>(done => {
      release = done;
    });
    const tools = vi.fn(() => pending);
    const handler = resolve(defineComposioTools({ tools }));
    const first = handler({} as never);
    const second = handler({} as never);

    release?.({});

    await expect(Promise.all([first, second])).resolves.toEqual([{}, {}]);
    expect(tools).toHaveBeenCalledTimes(1);
  });

  it('retries discovery after a transient failure', async () => {
    const tools = vi
      .fn<() => Promise<Record<string, never>>>()
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce({});
    const handler = resolve(defineComposioTools({ tools }));

    await expect(handler({} as never)).rejects.toThrow('temporary failure');
    await expect(handler({} as never)).resolves.toEqual({});
    expect(tools).toHaveBeenCalledTimes(2);
  });

  it('caches independently for sessions returned by a resolver', async () => {
    const first = { tools: vi.fn(async () => ({})) };
    const second = { tools: vi.fn(async () => ({})) };
    const handler = resolve(
      defineComposioTools(context => (context.session.id === 'first' ? first : second))
    );

    await handler({ session: { id: 'first' } } as never);
    await handler({ session: { id: 'second' } } as never);
    await handler({ session: { id: 'first' } } as never);

    expect(first.tools).toHaveBeenCalledTimes(1);
    expect(second.tools).toHaveBeenCalledTimes(1);
  });
});

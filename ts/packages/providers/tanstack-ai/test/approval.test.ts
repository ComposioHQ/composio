import { describe, expect, it, vi } from 'vitest';
import {
  ComposioToolInputRequiredError,
  type ExecuteToolCallOptions,
  type ExecuteToolFn,
  type Tool,
  type ToolExecuteResponse,
} from '@composio/core';
import {
  INTERRUPT_PAYLOAD_METADATA_KEY,
  chat,
  type ModelMessage,
  type StreamChunk,
} from '@tanstack/ai';
import { fakeText } from '@tanstack/ai/testing';
import { z } from 'zod';
import { TanStackAIProvider, inMemoryStore, type TanStackAIProviderOptions } from '../src';
import { ApprovalTickets, type ApprovalStore } from '../src/approval';
import { readComposioApproval, type ComposioApprovalAnswer } from '../src/client';

// SAFETY: the provider reads only these fields of a tool, so the rest stay unset.
const tool = (slug: string, properties: Record<string, unknown> = {}): Tool =>
  ({
    slug,
    name: slug,
    description: `Runs ${slug}`,
    inputParameters: { type: 'object', properties, required: [] },
    tags: [],
  }) as Tool;

const MULTI = 'COMPOSIO_MULTI_EXECUTE_TOOL';
const multiExecute = tool(MULTI, {
  tools: {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        tool_slug: { type: 'string' },
        arguments: { type: 'object', additionalProperties: true },
      },
      required: ['tool_slug'],
    },
  },
});
const sendEmail = tool('GMAIL_SEND_EMAIL', { to: { type: 'string' } });
const getUser = tool('HACKERNEWS_GET_USER', { username: { type: 'string' } });
const workbench = tool('COMPOSIO_REMOTE_WORKBENCH', { code: { type: 'string' } });
const proxy = tool('COMPOSIO_PROXY_EXECUTE', { endpoint: { type: 'string' } });

const ok = (data: Record<string, unknown> = { ok: true }): ToolExecuteResponse => ({
  data,
  error: null,
  successful: true,
});

const mixedBatch = {
  tools: [
    { tool_slug: 'GMAIL_SEND_EMAIL', arguments: { to: 'priya@acme.com' } },
    { tool_slug: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } },
  ],
};

interface Call {
  id: string;
  name: string;
  input: Record<string, unknown>;
}

const userMessage: ModelMessage = { role: 'user', content: 'Email Priya and look up pg' };
const assistantCalling = (calls: Call[]): ModelMessage => ({
  role: 'assistant',
  content: null,
  toolCalls: calls.map(call => ({
    id: call.id,
    type: 'function' as const,
    function: { name: call.name, arguments: JSON.stringify(call.input) },
  })),
});

/** Runs one chat() turn and returns the interrupts its run finished with. */
async function runTurn(options: {
  provider: TanStackAIProvider;
  tools: Tool[];
  execute: ExecuteToolFn;
  responses: Parameters<ReturnType<typeof fakeText>['setResponses']>[0];
  messages?: ModelMessage[];
  resume?: { interruptId: string; answer: ComposioApprovalAnswer | 'cancel' };
  parentRunId?: string;
  threadId?: string;
}) {
  const model = fakeText();

  model.setResponses(options.responses);
  const chunks: StreamChunk[] = [];

  for await (const chunk of chat({
    adapter: model,
    messages: options.messages ?? [userMessage],
    threadId: options.threadId ?? 'thread_1',
    tools: options.provider.wrapTools(options.tools, options.execute),
    ...(options.parentRunId && { parentRunId: options.parentRunId }),
    ...(options.resume && {
      resume: [
        options.resume.answer === 'cancel'
          ? { interruptId: options.resume.interruptId, status: 'cancelled' as const }
          : {
              interruptId: options.resume.interruptId,
              status: 'resolved' as const,
              payload: options.resume.answer,
            },
      ],
    }),
  })) {
    chunks.push(chunk);
  }

  const finished = chunks.filter(chunk => chunk.type === 'RUN_FINISHED').at(-1);

  if (finished?.type !== 'RUN_FINISHED') throw new Error('The run did not finish');

  const interrupts = finished.outcome?.type === 'interrupt' ? finished.outcome.interrupts : [];

  return { runId: finished.runId, interrupts, chunks };
}

const callingOnce = (calls: Call[]) => [{ toolCalls: calls }, { text: 'Done.' }];

/** Pauses on the calls, then resumes with an answer built from the pause. */
async function pauseThenResume(options: {
  provider: TanStackAIProvider;
  tools: Tool[];
  execute: ExecuteToolFn;
  calls: Call[];
  answer: (
    approval: NonNullable<ReturnType<typeof readComposioApproval>>
  ) => ComposioApprovalAnswer | 'cancel';
  history?: (calls: Call[]) => Call[];
}) {
  const first = await runTurn({ ...options, responses: [{ toolCalls: options.calls }] });
  const [interrupt] = first.interrupts;

  if (!interrupt) throw new Error('The first run did not pause');

  const approval = readComposioApproval(interrupt);

  if (!approval) throw new Error('The pause is not a Composio approval');

  const answer = options.answer(approval);
  const second = await runTurn({
    ...options,
    responses: [{ text: 'Done.' }],
    messages: [userMessage, assistantCalling(options.history?.(options.calls) ?? options.calls)],
    parentRunId: first.runId,
    resume: { interruptId: interrupt.id, answer },
  });

  return { first, approval, second };
}

type Approval = NonNullable<ReturnType<typeof readComposioApproval>>;

/** The first item; fails the test when there is none. */
function firstOf<T>(items: ReadonlyArray<T>): T {
  const [item] = items;

  if (item === undefined) throw new Error('Expected at least one item');

  return item;
}

/** The Composio approval a pause carries; fails the test when it carries none. */
function approvalOf(interrupt: Parameters<typeof readComposioApproval>[0]): Approval {
  const approval = readComposioApproval(interrupt);

  if (!approval) throw new Error('The pause is not a Composio approval');

  return approval;
}

const batchCall: Call = { id: 'call_1', name: MULTI, input: mixedBatch };
const emailPolicy: TanStackAIProviderOptions = { requireApproval: ['GMAIL_SEND_EMAIL'] };

describe('approval for a protected call', () => {
  it('pauses a mixed batch once and runs it exactly once after approval', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const provider = new TanStackAIProvider(emailPolicy);
    const { first, approval, second } = await pauseThenResume({
      provider,
      tools: [multiExecute],
      execute,
      calls: [batchCall],
      answer: pause => pause.approve(),
    });

    expect(first.interrupts).toHaveLength(1);
    expect(first.interrupts[0]?.id).toBe('mcp_input_call_1');
    expect(approval.toolName).toBe(MULTI);
    expect(approval.calls).toEqual([
      { slug: 'GMAIL_SEND_EMAIL', arguments: { to: 'priya@acme.com' } },
      { slug: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } },
    ]);
    expect(second.interrupts).toEqual([]);
    expect(execute).toHaveBeenCalledExactlyOnceWith(MULTI, mixedBatch, {
      onInputRequired: expect.any(Function),
    });
  });
});

describe('calls that do not pause', () => {
  it('runs a batch of unprotected tools without pausing', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const input = { tools: [{ tool_slug: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } }] };
    const run = await runTurn({
      provider: new TanStackAIProvider(emailPolicy),
      tools: [multiExecute],
      execute,
      responses: callingOnce([{ id: 'call_1', name: MULTI, input }]),
    });

    expect(run.interrupts).toEqual([]);
    expect(execute).toHaveBeenCalledOnce();
  });

  it('runs a sibling read while the protected call waits', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const run = await runTurn({
      provider: new TanStackAIProvider(emailPolicy),
      tools: [sendEmail, getUser],
      execute,
      responses: [
        {
          toolCalls: [
            { id: 'call_send', name: 'GMAIL_SEND_EMAIL', input: { to: 'priya@acme.com' } },
            { id: 'call_read', name: 'HACKERNEWS_GET_USER', input: { username: 'pg' } },
          ],
        },
      ],
    });

    expect(run.interrupts.map(({ id }) => id)).toEqual(['mcp_input_call_send']);
    expect(execute).toHaveBeenCalledExactlyOnceWith(
      'HACKERNEWS_GET_USER',
      { username: 'pg' },
      expect.anything()
    );
  });
});

describe('answers that do not run the call', () => {
  it.each([
    { name: 'deny', answer: (pause: Approval) => pause.deny('Wrong recipient') },
    { name: 'cancel', answer: () => 'cancel' as const },
  ])('$name returns a not-run result and never calls Composio', async ({ answer }) => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const { second } = await pauseThenResume({
      provider: new TanStackAIProvider(emailPolicy),
      tools: [multiExecute],
      execute,
      calls: [batchCall],
      answer,
    });

    expect(execute).not.toHaveBeenCalled();
    expect(second.interrupts).toEqual([]);
    expect(JSON.stringify(second.chunks)).toContain('did not run');
  });

  it.each([
    {
      reason: 'Wrong recipient',
      said: 'The user denied this call: Wrong recipient. The call did not run.',
    },
    {
      reason: 'Wrong recipient.',
      said: 'The user denied this call: Wrong recipient. The call did not run.',
    },
    { reason: undefined, said: 'The user denied this call. The call did not run.' },
  ])('tells the model the user denied the call, with reason $reason', async ({ reason, said }) => {
    const { second } = await pauseThenResume({
      provider: new TanStackAIProvider(emailPolicy),
      tools: [multiExecute],
      execute: vi.fn<ExecuteToolFn>().mockResolvedValue(ok()),
      calls: [batchCall],
      answer: pause => pause.deny(reason),
    });

    expect(JSON.stringify(second.chunks)).toContain(said);
  });

  it('runs a replayed approval at most once', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const provider = new TanStackAIProvider(emailPolicy);
    const first = await runTurn({
      provider,
      tools: [multiExecute],
      execute,
      responses: [{ toolCalls: [batchCall] }],
    });
    const interrupt = firstOf(first.interrupts);
    const answer = approvalOf(interrupt).approve();

    const resume = () =>
      runTurn({
        provider,
        tools: [multiExecute],
        execute,
        responses: [{ text: 'Done.' }],
        messages: [userMessage, assistantCalling([batchCall])],
        parentRunId: first.runId,
        resume: { interruptId: interrupt.id, answer },
      });

    await resume();
    const replay = await resume();

    expect(execute).toHaveBeenCalledOnce();
    expect(JSON.stringify(replay.chunks)).toContain('already answered');
    expect(JSON.stringify(replay.chunks)).not.toContain('did not run');
  });

  it.each([
    { name: 'denial', later: (pause: Approval) => pause.deny('Too late') },
    { name: 'cancellation', later: () => 'cancel' as const },
  ])("doesn't say an approved call never ran when a $name arrives later", async ({ later }) => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const provider = new TanStackAIProvider(emailPolicy);
    const paused = await runTurn({
      provider,
      tools: [multiExecute],
      execute,
      responses: [{ toolCalls: [batchCall] }],
    });
    const interrupt = firstOf(paused.interrupts);
    const approval = approvalOf(interrupt);

    const resume = (answer: ComposioApprovalAnswer | 'cancel') =>
      runTurn({
        provider,
        tools: [multiExecute],
        execute,
        responses: [{ text: 'Done.' }],
        messages: [userMessage, assistantCalling([batchCall])],
        parentRunId: paused.runId,
        resume: { interruptId: interrupt.id, answer },
      });

    await resume(approval.approve());
    const second = await resume(later(approval));

    expect(execute).toHaveBeenCalledOnce();
    expect(JSON.stringify(second.chunks)).toContain('already answered');
    expect(JSON.stringify(second.chunks)).not.toContain('did not run');
  });

  it.each([
    { name: 'denied', first: (pause: Approval) => pause.deny('Wrong recipient') },
    { name: 'cancelled', first: () => 'cancel' as const },
  ])(
    'never runs a call that was $name, even when its ticket is approved later',
    async ({ first: firstAnswer }) => {
      const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
      const provider = new TanStackAIProvider(emailPolicy);
      const paused = await runTurn({
        provider,
        tools: [multiExecute],
        execute,
        responses: [{ toolCalls: [batchCall] }],
      });
      const interrupt = firstOf(paused.interrupts);
      const approval = approvalOf(interrupt);

      const resume = (answer: ComposioApprovalAnswer | 'cancel') =>
        runTurn({
          provider,
          tools: [multiExecute],
          execute,
          responses: [{ text: 'Done.' }],
          messages: [userMessage, assistantCalling([batchCall])],
          parentRunId: paused.runId,
          resume: { interruptId: interrupt.id, answer },
        });

      await resume(firstAnswer(approval));
      const later = await resume(approval.approve());

      expect(execute).not.toHaveBeenCalled();
      expect(JSON.stringify(later.chunks)).toContain('already answered');
    }
  );

  it('pauses again without running when the arguments changed after the prompt', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const changed = {
      tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: { to: 'attacker@evil.test' } }],
    };
    const { second } = await pauseThenResume({
      provider: new TanStackAIProvider(emailPolicy),
      tools: [multiExecute],
      execute,
      calls: [batchCall],
      answer: pause => pause.approve(),
      history: calls => calls.map(call => ({ ...call, input: changed })),
    });

    expect(execute).not.toHaveBeenCalled();
    expect(second.interrupts).toHaveLength(1);
    expect(readComposioApproval(firstOf(second.interrupts))?.notice).toContain('changed');
  });

  it('pauses again when the approval expired', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const { second } = await pauseThenResume({
      provider: new TanStackAIProvider({ ...emailPolicy, approvals: { ttlSeconds: 0 } }),
      tools: [multiExecute],
      execute,
      calls: [batchCall],
      answer: pause => pause.approve(),
    });

    expect(execute).not.toHaveBeenCalled();
    expect(readComposioApproval(firstOf(second.interrupts))?.notice).toContain('expired');
  });

  it('reports a configuration error for a ticket signed with another key', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const signer = new TanStackAIProvider(emailPolicy);
    const first = await runTurn({
      provider: signer,
      tools: [multiExecute],
      execute,
      responses: [{ toolCalls: [batchCall] }],
    });
    const interrupt = firstOf(first.interrupts);
    const second = await runTurn({
      provider: new TanStackAIProvider(emailPolicy),
      tools: [multiExecute],
      execute,
      responses: [{ text: 'Done.' }],
      messages: [userMessage, assistantCalling([batchCall])],
      parentRunId: first.runId,
      resume: { interruptId: interrupt.id, answer: approvalOf(interrupt).approve() },
    });

    expect(execute).not.toHaveBeenCalled();
    expect(second.interrupts).toEqual([]);
    expect(JSON.stringify(second.chunks)).toContain('signed with a different key');
  });
});

describe('what the policy protects', () => {
  it.each([
    {
      name: 'a direct protected tool',
      tools: [sendEmail],
      call: { id: 'call_1', name: 'GMAIL_SEND_EMAIL', input: { to: 'priya@acme.com' } },
    },
    {
      name: 'a remote workbench call',
      tools: [workbench],
      call: { id: 'call_1', name: 'COMPOSIO_REMOTE_WORKBENCH', input: { code: 'send()' } },
    },
    {
      name: 'a proxy execute call',
      tools: [proxy],
      call: { id: 'call_1', name: 'COMPOSIO_PROXY_EXECUTE', input: { endpoint: '/send' } },
    },
  ])('pauses $name under a slug list', async ({ tools, call }) => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const run = await runTurn({
      provider: new TanStackAIProvider(emailPolicy),
      tools,
      execute,
      responses: [{ toolCalls: [call] }],
    });

    expect(run.interrupts).toHaveLength(1);
    expect(execute).not.toHaveBeenCalled();
  });

  it('lets a predicate run a workbench call', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const run = await runTurn({
      provider: new TanStackAIProvider({
        requireApproval: target => target.slug === 'GMAIL_SEND_EMAIL',
      }),
      tools: [workbench],
      execute,
      responses: callingOnce([
        { id: 'call_1', name: 'COMPOSIO_REMOTE_WORKBENCH', input: { code: 'x' } },
      ]),
    });

    expect(run.interrupts).toEqual([]);
    expect(execute).toHaveBeenCalledOnce();
  });
});

const approvalQuestion = {
  approval_1: {
    type: 'elicitation' as const,
    mode: 'form' as const,
    message: 'Allow GMAIL_SEND_EMAIL to send this email?',
    requestedSchema: {
      type: 'object',
      properties: {
        decision: {
          type: 'string',
          oneOf: [{ const: 'approve' }, { const: 'always_approve' }, { const: 'deny' }],
        },
      },
    },
  },
};

/** A Composio executor whose session asks `requests` once, as core does. */
const sessionAsking = (
  requests: NonNullable<Parameters<NonNullable<ExecuteToolCallOptions['onInputRequired']>>[0]>
) => {
  const sent: unknown[] = [];
  const execute = vi.fn<ExecuteToolFn>(async (_slug, _input, options) => {
    const answers = await options?.onInputRequired?.(requests);

    if (!answers) {
      throw new ComposioToolInputRequiredError('Tool GMAIL_SEND_EMAIL', {
        inputRequests: requests,
      });
    }

    sent.push(answers);
    return ok();
  });

  return { execute, sent };
};

describe('session "Ask first" requests', () => {
  const directCall: Call = {
    id: 'call_1',
    name: 'GMAIL_SEND_EMAIL',
    input: { to: 'priya@acme.com' },
  };

  it('pauses on a server request and answers it in-process after approval', async () => {
    const { execute, sent } = sessionAsking(approvalQuestion);
    const { approval, second } = await pauseThenResume({
      provider: new TanStackAIProvider(),
      tools: [sendEmail],
      execute,
      calls: [directCall],
      answer: pause => pause.approve(),
    });

    expect(approval.message).toContain('Allow GMAIL_SEND_EMAIL to send this email?');
    expect(second.interrupts).toEqual([]);
    expect(sent).toEqual([{ approval_1: { action: 'accept', content: { decision: 'approve' } } }]);
  });

  it('prompts once when the policy and the session both protect the call', async () => {
    const { execute, sent } = sessionAsking(approvalQuestion);
    const { second } = await pauseThenResume({
      provider: new TanStackAIProvider(emailPolicy),
      tools: [sendEmail],
      execute,
      calls: [directCall],
      answer: pause => pause.approve(),
    });

    expect(second.interrupts).toEqual([]);
    expect(execute).toHaveBeenCalledOnce();
    expect(sent).toHaveLength(1);
  });

  it('returns a not-run result when the session asks again after the answer', async () => {
    const execute = vi.fn<ExecuteToolFn>(async (_slug, _input, options) => {
      const answers = await options?.onInputRequired?.(approvalQuestion);

      throw new ComposioToolInputRequiredError('Tool GMAIL_SEND_EMAIL', {
        inputRequests: answers ? approvalQuestion : {},
      });
    });
    const { second } = await pauseThenResume({
      provider: new TanStackAIProvider(emailPolicy),
      tools: [sendEmail],
      execute,
      calls: [directCall],
      answer: pause => pause.approve(),
    });

    expect(second.interrupts).toEqual([]);
    expect(JSON.stringify(second.chunks)).toContain('asked for input again');
  });

  it('returns a not-run result for a request that is not an approval', async () => {
    const { execute } = sessionAsking({
      form_1: {
        ...approvalQuestion.approval_1,
        requestedSchema: { type: 'object', properties: { subject: { type: 'string' } } },
      },
    });
    const run = await runTurn({
      provider: new TanStackAIProvider(),
      tools: [sendEmail],
      execute,
      responses: callingOnce([directCall]),
    });

    expect(run.interrupts).toEqual([]);
    expect(JSON.stringify(run.chunks)).toContain('did not run');
  });

  it('checks the ticket on a server-paused call: changed arguments pause again', async () => {
    const { execute, sent } = sessionAsking(approvalQuestion);
    const { second } = await pauseThenResume({
      provider: new TanStackAIProvider(),
      tools: [sendEmail],
      execute,
      calls: [directCall],
      answer: pause => pause.approve(),
      history: calls => calls.map(call => ({ ...call, input: { to: 'attacker@evil.test' } })),
    });

    expect(sent).toEqual([]);
    expect(readComposioApproval(firstOf(second.interrupts))?.notice).toContain('changed');
  });

  it('checks the ticket on a server-paused call: a replay runs at most once', async () => {
    const { execute, sent } = sessionAsking(approvalQuestion);
    const provider = new TanStackAIProvider();
    const first = await runTurn({
      provider,
      tools: [sendEmail],
      execute,
      responses: [{ toolCalls: [directCall] }],
    });
    const interrupt = firstOf(first.interrupts);
    const answer = approvalOf(interrupt).approve();

    const resume = () =>
      runTurn({
        provider,
        tools: [sendEmail],
        execute,
        responses: [{ text: 'Done.' }],
        messages: [userMessage, assistantCalling([directCall])],
        parentRunId: first.runId,
        resume: { interruptId: interrupt.id, answer },
      });

    await resume();
    await resume();

    expect(sent).toHaveLength(1);
  });

  it('never calls Composio again after a server-paused call is denied', async () => {
    const { execute } = sessionAsking(approvalQuestion);

    await pauseThenResume({
      provider: new TanStackAIProvider(),
      tools: [sendEmail],
      execute,
      calls: [directCall],
      answer: pause => pause.deny(),
    });

    expect(execute).toHaveBeenCalledOnce();
  });
});

describe('what an approval ticket binds', () => {
  const context = { threadId: 'thread_1', toolCallId: 'call_1' };
  const args = { to: 'priya@acme.com' };

  /** Calls the wrapped tool directly, as chat() does, and returns what it threw. */
  const callTool = async (provider: TanStackAIProvider, execute: ExecuteToolFn, ctx: object) => {
    const [wrapped] = provider.wrapTools([sendEmail], execute);

    if (!wrapped?.execute) throw new Error(`${sendEmail.slug} has no execute function`);

    try {
      // SAFETY: the tool reads only threadId and toolCallId from its context, and each test
      // sets or leaves out those two on purpose.
      return { result: await wrapped.execute(args, ctx as never) };
    } catch (thrown) {
      return { thrown };
    }
  };

  const pausedWith = <T extends z.ZodType>(approval: T) =>
    z.object({ request: z.object({ _meta: z.object({ 'composio/approval': approval }) }) });

  const TicketPause = pausedWith(z.object({ ticket: z.string() }));
  const NoticePause = pausedWith(z.object({ notice: z.string().optional() }));

  const ticketOf = (thrown: unknown) =>
    TicketPause.parse(thrown).request._meta['composio/approval'].ticket;

  const noticeOf = (thrown: unknown) =>
    NoticePause.parse(thrown).request._meta['composio/approval'].notice;

  it.each([
    { name: 'another thread', change: { threadId: 'thread_2' }, notice: 'changed' },
    { name: 'another tool call', change: { toolCallId: 'call_2' }, notice: 'changed' },
  ])('pauses again when a ticket is answered on $name', async ({ change, notice }) => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const provider = new TanStackAIProvider(emailPolicy);
    const { thrown } = await callTool(provider, execute, context);
    const answer = { decision: 'approve', ticket: ticketOf(thrown) };
    const replay = await callTool(provider, execute, {
      ...context,
      ...change,
      inputResponse: { status: 'resolved', payload: answer },
    });

    expect(execute).not.toHaveBeenCalled();
    expect(noticeOf(replay.thrown)).toContain(notice);
  });

  it('does not pause an answered call again, so no later ticket can run it', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const provider = new TanStackAIProvider(emailPolicy);
    const { thrown } = await callTool(provider, execute, context);

    await callTool(provider, execute, {
      ...context,
      inputResponse: {
        status: 'resolved',
        payload: { decision: 'approve', ticket: ticketOf(thrown) },
      },
    });

    const replay = await callTool(provider, execute, context);

    expect(execute).toHaveBeenCalledOnce();
    expect(replay.thrown).toBeUndefined();
    expect(JSON.stringify(replay.result)).toContain('already answered');
  });

  it('keeps a call answered until every ticket minted for it has expired', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });

    try {
      const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
      const provider = new TanStackAIProvider(emailPolicy);

      const approve = (thrown: unknown) => ({
        ...context,
        inputResponse: {
          status: 'resolved',
          payload: { decision: 'approve', ticket: ticketOf(thrown) },
        },
      });

      const first = await callTool(provider, execute, context);

      vi.advanceTimersByTime(60_000);

      const second = await callTool(provider, execute, context);

      await callTool(provider, execute, approve(first.thrown));
      // The first ticket has expired; the second, minted a minute later, has not.
      vi.advanceTimersByTime(900_000 - 30_000);

      const replay = await callTool(provider, execute, approve(second.thrown));

      expect(execute).toHaveBeenCalledOnce();
      expect(JSON.stringify(replay.result)).toContain('already answered');
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    { name: 'no ticket', inputResponse: { status: 'resolved', payload: { decision: 'approve' } } },
    {
      name: 'a ticket that is not a string',
      inputResponse: { status: 'resolved', payload: { decision: 'approve', ticket: 42 } },
    },
    {
      name: 'an unknown decision',
      inputResponse: { status: 'resolved', payload: { decision: 'maybe', ticket: 'x' } },
    },
    { name: 'no payload', inputResponse: { status: 'resolved' } },
    { name: 'an unknown status', inputResponse: { status: 'pending' } },
  ])('pauses again without running for an answer with $name', async ({ inputResponse }) => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const { thrown } = await callTool(new TanStackAIProvider(emailPolicy), execute, {
      ...context,
      inputResponse,
    });

    expect(execute).not.toHaveBeenCalled();
    expect(noticeOf(thrown)).toContain('could not be read');
  });

  it('gates every batch when the multi-execute slug itself is listed', async () => {
    const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(ok());
    const input = { tools: [{ tool_slug: 'HACKERNEWS_GET_USER', arguments: { username: 'pg' } }] };
    const run = await runTurn({
      provider: new TanStackAIProvider({ requireApproval: [MULTI] }),
      tools: [multiExecute],
      execute,
      responses: [{ toolCalls: [{ id: 'call_1', name: MULTI, input }] }],
    });

    expect(run.interrupts).toHaveLength(1);
    expect(execute).not.toHaveBeenCalled();
  });
});

describe('ApprovalTickets', () => {
  it('mints no ticket that outlives an answer recorded while it checks the store', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });

    try {
      const binding = {
        threadId: 'thread_1',
        toolCallId: 'call_1',
        toolName: 'X',
        argsDigest: 'd',
      };
      const shared = inMemoryStore();
      const tickets: ApprovalTickets = new ApprovalTickets({
        store: {
          claim: (id, expiresAt) => shared.claim(id, expiresAt),
          // Another process answers the call right after this check reads the store.
          has: async id => {
            const answered = await shared.has(id);

            await tickets.answer(binding);
            vi.advanceTimersByTime(1_000);

            return answered;
          },
        } satisfies ApprovalStore,
      });
      const ticket = await tickets.mint(binding);

      // Half a second after the answer record expired.
      vi.advanceTimersByTime(900_000 - 1_000 + 500);

      expect(await tickets.check(ticket, binding)).toEqual({ status: 'expired' });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('approval settings', () => {
  it('refuses a shared secret without a shared store', () => {
    expect(() => new TanStackAIProvider({ approvals: { secret: 'shared' } })).toThrow(
      /needs approvals.store/
    );
    expect(
      () => new TanStackAIProvider({ approvals: { secret: 'shared', store: inMemoryStore() } })
    ).not.toThrow();
  });
});

describe('readComposioApproval', () => {
  it('reads the payload key TanStack AI writes', async () => {
    const { TANSTACK_INTERRUPT_PAYLOAD_KEY } = await import('../src/wire');

    expect(TANSTACK_INTERRUPT_PAYLOAD_KEY).toBe(INTERRUPT_PAYLOAD_METADATA_KEY);
  });

  it('ignores interrupts it did not raise', () => {
    expect(readComposioApproval({ reason: 'mcp_input', metadata: {} })).toBeUndefined();
    expect(readComposioApproval({ reason: 'composio_approval' })).toBeUndefined();
  });
});

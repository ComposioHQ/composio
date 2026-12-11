import { describe, expect, it, vi } from 'vitest';
import type { ExecuteToolFn, Tool } from '@composio/core';
import { convertSchemaToJsonSchema } from '@tanstack/ai';
import { TanStackAIProvider, type TanStackAITool } from '../src';

const tool: Tool = {
  slug: 'GITHUB_LIST_ISSUES',
  name: 'List issues',
  description: 'List issues in a repository',
  inputParameters: {
    type: 'object',
    properties: { owner: { type: 'string' } },
    required: ['owner'],
  },
  tags: [],
};

const success = { data: { issues: [] }, error: null, successful: true };

function executor() {
  return vi.fn<ExecuteToolFn>().mockResolvedValue(success);
}

function wrap(inputParameters: Tool['inputParameters'], execute: ExecuteToolFn = executor()) {
  return new TanStackAIProvider().wrapTool({ ...tool, inputParameters }, execute);
}

/** The JSON Schema the model adapter receives for the tool. */
const declared = (wrapped: TanStackAITool) => convertSchemaToJsonSchema(wrapped.inputSchema);

function call(wrapped: TanStackAITool, args: unknown) {
  if (!wrapped.execute) throw new Error(`${wrapped.name} has no execute function`);

  // SAFETY: the model can send anything, so the tests pass arguments of any shape.
  return wrapped.execute(args as Record<string, unknown>, {
    toolCallId: 'call_1',
    emitCustomEvent: () => {},
  });
}

describe('TanStackAIProvider', () => {
  it('is an agentic provider named tanstack-ai', () => {
    const provider = new TanStackAIProvider();

    expect(provider.name).toBe('tanstack-ai');
    expect(provider._isAgentic).toBe(true);
  });

  describe('declaration', () => {
    it('is a server tool named after the slug and described by the tool description', () => {
      const wrapped = new TanStackAIProvider().wrapTool(tool, executor());

      expect(wrapped).toMatchObject({
        __toolSide: 'server',
        name: 'GITHUB_LIST_ISSUES',
        description: 'List issues in a repository',
      });
      expect(wrapped.execute).toBeTypeOf('function');
    });

    it('does not ask for approval, declares no output schema, and is never replayed', () => {
      const wrapped = new TanStackAIProvider().wrapTool(tool, executor());

      expect(wrapped.needsApproval).toBeUndefined();
      expect(wrapped.outputSchema).toBeUndefined();
      expect(wrapped.replay).toBe('never');
    });

    it('declares the input schema as JSON Schema, keeping its keywords', () => {
      const wrapped = wrap({
        type: 'object',
        properties: {
          owner: { type: 'string', description: 'Repository owner' },
          state: { type: 'string', enum: ['open', 'closed'], default: 'open' },
          labels: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
          filters: { properties: { since: { type: 'string', format: 'date-time' } } },
          metadata: { type: 'object', additionalProperties: true },
          channel: { const: 'email', examples: ['email'] },
        },
        required: ['owner', 'owner'],
      });

      expect(declared(wrapped)).toEqual({
        type: 'object',
        properties: {
          owner: { type: 'string', description: 'Repository owner' },
          state: { type: 'string', enum: ['open', 'closed'], default: 'open' },
          labels: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
          filters: {
            properties: { since: { type: 'string', format: 'date-time' } },
            additionalProperties: false,
          },
          metadata: { type: 'object', additionalProperties: true },
          channel: { const: 'email', examples: ['email'] },
        },
        required: ['owner'],
        additionalProperties: false,
      });
    });

    it('keeps bundled $defs and their $ref pointers', () => {
      const wrapped = wrap({
        type: 'object',
        properties: { address: { $ref: '#/$defs/Address' } },
        required: ['address'],
        $defs: {
          Address: {
            type: 'object',
            properties: { city: { type: 'string' } },
            required: ['city'],
          },
        },
      });

      expect(declared(wrapped)).toEqual({
        type: 'object',
        properties: { address: { $ref: '#/$defs/Address' } },
        required: ['address'],
        additionalProperties: false,
        $defs: {
          Address: {
            type: 'object',
            properties: { city: { type: 'string' } },
            required: ['city'],
            additionalProperties: false,
          },
        },
      });
    });

    it('declares an empty object for a tool without input parameters', () => {
      expect(declared(wrap(undefined))).toEqual({ type: 'object', properties: {}, required: [] });
    });
  });

  // Each call carries the handler that answers a session's approval request.
  const inputHandler = { onInputRequired: expect.any(Function) };

  describe('execution', () => {
    it('executes the tool through Composio once and returns its response', async () => {
      const execute = executor();
      const wrapped = new TanStackAIProvider().wrapTool(tool, execute);

      await expect(call(wrapped, { owner: 'composiohq' })).resolves.toEqual(success);
      expect(execute).toHaveBeenCalledExactlyOnceWith(
        'GITHUB_LIST_ISSUES',
        { owner: 'composiohq' },
        inputHandler
      );
    });

    it('returns a failed Composio response as the tool result instead of throwing', async () => {
      const failure = { data: {}, error: 'Repository not found', successful: false };
      const execute = vi.fn<ExecuteToolFn>().mockResolvedValue(failure);
      const wrapped = new TanStackAIProvider().wrapTool(tool, execute);

      await expect(call(wrapped, { owner: 'nobody' })).resolves.toEqual(failure);
    });

    it('forwards free-form keys a root additionalProperties schema allows', async () => {
      const execute = executor();
      const wrapped = wrap(
        {
          type: 'object',
          properties: { owner: { type: 'string' } },
          required: ['owner'],
          additionalProperties: true,
        },
        execute
      );

      await call(wrapped, { owner: 'composiohq', label: 'bug' });
      expect(execute).toHaveBeenCalledWith(
        'GITHUB_LIST_ISSUES',
        { owner: 'composiohq', label: 'bug' },
        inputHandler
      );
    });

    it('rejects arguments the input schema does not allow without executing the tool', async () => {
      const execute = executor();
      const wrapped = new TanStackAIProvider().wrapTool(tool, execute);

      await expect(call(wrapped, { owner: 42 })).rejects.toThrow();
      await expect(call(wrapped, {})).rejects.toThrow();
      expect(execute).not.toHaveBeenCalled();
    });

    it('parses arguments the model sent as a JSON string (issue #2406)', async () => {
      const execute = executor();
      const wrapped = new TanStackAIProvider().wrapTool(tool, execute);

      await call(wrapped, '{"owner":"composiohq"}');
      expect(execute).toHaveBeenCalledExactlyOnceWith(
        'GITHUB_LIST_ISSUES',
        { owner: 'composiohq' },
        inputHandler
      );
    });

    it('keeps each wrapTools call bound to its own executor', async () => {
      const provider = new TanStackAIProvider();
      const direct = executor();
      const session = executor();
      const [directTool] = provider.wrapTools([tool], direct);
      const [sessionTool] = provider.wrapTools([tool], session);

      await call(sessionTool, { owner: 'session' });
      await call(directTool, { owner: 'direct' });

      expect(session).toHaveBeenCalledExactlyOnceWith(
        'GITHUB_LIST_ISSUES',
        { owner: 'session' },
        inputHandler
      );
      expect(direct).toHaveBeenCalledExactlyOnceWith(
        'GITHUB_LIST_ISSUES',
        { owner: 'direct' },
        inputHandler
      );
    });
  });

  it('wraps every tool in order', () => {
    const wrapped = new TanStackAIProvider().wrapTools(
      [tool, { ...tool, slug: 'GITHUB_CREATE_ISSUE' }],
      executor()
    );

    expect(wrapped.map(entry => entry.name)).toEqual(['GITHUB_LIST_ISSUES', 'GITHUB_CREATE_ISSUE']);
  });
});

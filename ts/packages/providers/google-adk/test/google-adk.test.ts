import { describe, expect, it, vi } from 'vitest';
import type { ExecuteToolFn, Tool } from '@composio/core';
import { isFunctionTool, type Context, type FunctionTool } from '@google/adk';
import { GoogleAdkProvider } from '../src';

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
  return new GoogleAdkProvider().wrapTool({ ...tool, inputParameters }, execute);
}

// FunctionTool reads the context only for tools that require confirmation.
const toolContext = {} as Context;

function call(wrapped: FunctionTool, args: unknown) {
  return wrapped.runAsync({ args: args as Record<string, unknown>, toolContext });
}

describe('GoogleAdkProvider', () => {
  it('is an agentic provider named google-adk', () => {
    const provider = new GoogleAdkProvider();

    expect(provider.name).toBe('google-adk');
    expect(provider._isAgentic).toBe(true);
  });

  describe('declaration', () => {
    it('names the tool after its slug and describes it with the tool description', () => {
      const wrapped = new GoogleAdkProvider().wrapTool(tool, executor());

      expect(isFunctionTool(wrapped)).toBe(true);
      expect(wrapped.name).toBe('GITHUB_LIST_ISSUES');
      expect(wrapped._getDeclaration()).toMatchObject({
        name: 'GITHUB_LIST_ISSUES',
        description: 'List issues in a repository',
      });
    });

    it('declares the input schema as JSON Schema, keeping keywords the OpenAPI subset rejects', () => {
      const declaration = wrap({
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
      })._getDeclaration();

      expect(declaration.parameters).toBeUndefined();
      expect(declaration.parametersJsonSchema).toEqual({
        type: 'object',
        properties: {
          owner: { type: 'string', description: 'Repository owner' },
          state: { type: 'string', enum: ['open', 'closed'], default: 'open' },
          labels: { type: 'array', items: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
          filters: {
            type: 'object',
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
      const declaration = wrap({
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
      })._getDeclaration();

      expect(declaration.parametersJsonSchema).toEqual({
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
      expect(wrap(undefined)._getDeclaration().parametersJsonSchema).toEqual({
        type: 'object',
        properties: {},
        required: [],
      });
    });
  });

  describe('execution', () => {
    it('executes the tool through Composio and returns its response', async () => {
      const execute = executor();
      const wrapped = new GoogleAdkProvider().wrapTool(tool, execute);

      await expect(call(wrapped, { owner: 'composiohq' })).resolves.toEqual(success);
      expect(execute).toHaveBeenCalledExactlyOnceWith('GITHUB_LIST_ISSUES', {
        owner: 'composiohq',
      });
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

      expect(wrapped._getDeclaration().parametersJsonSchema).toMatchObject({
        additionalProperties: true,
      });
      await call(wrapped, { owner: 'composiohq', label: 'bug' });
      expect(execute).toHaveBeenCalledWith('GITHUB_LIST_ISSUES', {
        owner: 'composiohq',
        label: 'bug',
      });
    });

    it('rejects arguments the source schema does not allow without executing the tool', async () => {
      const execute = executor();
      const wrapped = new GoogleAdkProvider().wrapTool(tool, execute);

      await expect(call(wrapped, { owner: 42 })).rejects.toThrow(/GITHUB_LIST_ISSUES/);
      expect(execute).not.toHaveBeenCalled();
    });

    it('parses arguments the model sent as a JSON string (issue #2406)', async () => {
      const execute = executor();
      const wrapped = new GoogleAdkProvider().wrapTool(tool, execute);

      await call(wrapped, '{"owner":"composiohq"}');
      expect(execute).toHaveBeenCalledWith('GITHUB_LIST_ISSUES', { owner: 'composiohq' });
    });

    it('keeps each wrapTools call bound to its own executor', async () => {
      const provider = new GoogleAdkProvider();
      const direct = executor();
      const session = executor();
      const [directTool] = provider.wrapTools([tool], direct);
      const [sessionTool] = provider.wrapTools([tool], session);

      await call(sessionTool, { owner: 'session' });
      await call(directTool, { owner: 'direct' });

      expect(session).toHaveBeenCalledExactlyOnceWith('GITHUB_LIST_ISSUES', { owner: 'session' });
      expect(direct).toHaveBeenCalledExactlyOnceWith('GITHUB_LIST_ISSUES', { owner: 'direct' });
    });
  });

  it('wraps every tool in order', () => {
    const wrapped = new GoogleAdkProvider().wrapTools(
      [tool, { ...tool, slug: 'GITHUB_CREATE_ISSUE' }],
      executor()
    );

    expect(wrapped.map(entry => entry.name)).toEqual(['GITHUB_LIST_ISSUES', 'GITHUB_CREATE_ISSUE']);
  });
});

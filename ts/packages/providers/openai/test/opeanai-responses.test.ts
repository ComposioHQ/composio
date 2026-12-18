import { describe, it, expect, vi, beforeEach } from 'vitest';
import { OpenAIResponsesProvider } from '../src';
import { Tool } from '@composio/core';
import { OpenAI } from 'openai';

// Mock the openai modules
vi.mock('openai', () => {
  return {
    OpenAI: vi.fn().mockImplementation(() => ({
      beta: {
        threads: {
          runs: {
            retrieve: vi.fn().mockImplementation((threadId, runId) => {
              return { id: runId, status: 'completed' };
            }),
            submitToolOutputs: vi.fn().mockImplementation((threadId, runId, options) => {
              return { id: runId, status: 'completed' };
            }),
          },
        },
      },
    })),
  };
});

// Define interfaces for our OpenAI mocked types
interface MockedOpenAITool {
  type: 'function';
  name: string;
  description?: string;
  parameters?: unknown;
  strict?: boolean;
}

describe('OpenAIResponsesProvider', () => {
  let provider: OpenAIResponsesProvider;
  let mockTool: Tool;
  let mockExecuteToolFn: unknown;

  beforeEach(() => {
    provider = new OpenAIResponsesProvider();

    // Mock the global execute tool function
    mockExecuteToolFn = vi.fn().mockResolvedValue({
      data: { result: 'success' },
      error: null,
      successful: true,
    });
    provider._setExecuteToolFn(mockExecuteToolFn);

    // Create a mock Composio tool
    mockTool = {
      slug: 'test-tool',
      name: 'Test Tool',
      description: 'A tool for testing',
      inputParameters: {
        type: 'object',
        properties: {
          input: {
            type: 'string',
            description: 'Test input',
          },
        },
        required: ['input'],
      },
      tags: [],
    };

    // Reset mocks before each test
    vi.clearAllMocks();
  });

  describe('name property', () => {
    it('should have the correct name', () => {
      expect(provider.name).toBe('openai');
    });
  });

  describe('wrapTool', () => {
    it('should wrap a tool in OpenAI function format', () => {
      const wrapped = provider.wrapTool(mockTool) as MockedOpenAITool;

      expect(wrapped).toEqual({
        type: 'function',
        name: mockTool.slug,
        description: mockTool.description,
        parameters: { ...mockTool.inputParameters, additionalProperties: false },
        strict: false,
      });
    });

    it('should handle tools without input parameters', () => {
      const toolWithoutParams: Tool = {
        ...mockTool,
        inputParameters: undefined,
      };
      const wrapped = provider.wrapTool(toolWithoutParams) as MockedOpenAITool;

      expect(wrapped).toEqual({
        type: 'function',
        name: toolWithoutParams.slug,
        description: toolWithoutParams.description,
        parameters: {},
        strict: false,
      });
    });

    it('should respect strict mode when wrapping tools', () => {
      const strictProvider = new OpenAIResponsesProvider({ strict: true });
      const wrapped = strictProvider.wrapTool(mockTool) as MockedOpenAITool;

      expect(wrapped.strict).toBe(true);
      expect(wrapped.parameters).toEqual({
        ...mockTool.inputParameters,
        additionalProperties: false,
      });
      expect(mockTool.inputParameters).not.toHaveProperty('additionalProperties');
    });

    it('deduplicates required entries for directly wrapped tools', () => {
      const wrapped = provider.wrapTool({
        ...mockTool,
        inputParameters: {
          ...mockTool.inputParameters!,
          required: ['input', 'input'],
        },
      }) as MockedOpenAITool;

      expect(wrapped.parameters.required).toEqual(['input']);
    });

    it('keeps optional parameters as required-nullable under strict mode', () => {
      const strictProvider = new OpenAIResponsesProvider({ strict: true });
      const wrapped = strictProvider.wrapTool({
        ...mockTool,
        inputParameters: {
          type: 'object',
          properties: {
            cfg: {
              type: 'object',
              properties: {
                url: { type: 'string' },
                note: { type: 'string' },
              },
              required: ['url'],
            },
            id: { type: ['string', 'null'] },
            payload: {
              anyOf: [
                {
                  type: 'object',
                  properties: { inner: { type: 'string' }, extra: { type: 'string' } },
                  required: ['inner'],
                },
                { type: 'null' },
              ],
            },
            label: { type: 'string', default: 'x' },
          },
          required: ['cfg', 'id', 'payload'],
        },
      }) as MockedOpenAITool;

      expect(wrapped.strict).toBe(true);
      expect(wrapped.parameters).toEqual({
        type: 'object',
        properties: {
          cfg: {
            type: 'object',
            properties: { url: { type: 'string' }, note: { type: ['string', 'null'] } },
            required: ['url', 'note'],
            additionalProperties: false,
          },
          id: { type: ['string', 'null'] },
          payload: {
            anyOf: [
              {
                type: 'object',
                properties: { inner: { type: 'string' }, extra: { type: ['string', 'null'] } },
                required: ['inner', 'extra'],
                additionalProperties: false,
              },
              { type: 'null' },
            ],
          },
          label: { type: ['string', 'null'] },
        },
        required: ['cfg', 'id', 'payload', 'label'],
        additionalProperties: false,
      });
    });

    it('keeps nullable nested objects nullable and $defs referenced under strict mode', () => {
      const strictProvider = new OpenAIResponsesProvider({ strict: true });
      const wrapped = strictProvider.wrapTool({
        ...mockTool,
        inputParameters: {
          type: 'object',
          properties: {
            cfg: { $ref: '#/$defs/Config' },
          },
          required: ['cfg'],
          $defs: {
            Config: {
              type: ['object', 'null'],
              properties: { url: { type: 'string' }, opt: { type: 'string' } },
              required: ['url'],
            },
          },
        },
      }) as MockedOpenAITool;

      expect(wrapped.strict).toBe(true);
      expect(wrapped.parameters).toEqual({
        type: 'object',
        properties: {
          cfg: { $ref: '#/$defs/Config' },
        },
        required: ['cfg'],
        additionalProperties: false,
        $defs: {
          Config: {
            type: ['object', 'null'],
            properties: { url: { type: 'string' }, opt: { type: ['string', 'null'] } },
            required: ['url', 'opt'],
            additionalProperties: false,
          },
        },
      });
    });

    it('sends tools strict mode cannot express without strict, keeping their schema', () => {
      const strictProvider = new OpenAIResponsesProvider({ strict: true });
      const inputParameters = {
        type: 'object',
        properties: {
          headers: { type: 'object', additionalProperties: { type: 'string' } },
          name: { type: 'string' },
        },
        required: ['headers', 'name', 'name'],
      };
      const wrapped = strictProvider.wrapTool({ ...mockTool, inputParameters }) as MockedOpenAITool;

      expect(wrapped.strict).toBe(false);
      expect(wrapped.parameters).toEqual({
        ...inputParameters,
        required: ['headers', 'name'],
        additionalProperties: false,
      });
    });

    it('emits an empty closed object for tools without parameters in strict mode', () => {
      const strictProvider = new OpenAIResponsesProvider({ strict: true });
      const wrapped = strictProvider.wrapTool({
        ...mockTool,
        inputParameters: undefined,
      }) as MockedOpenAITool;

      expect(wrapped.strict).toBe(true);
      expect(wrapped.parameters).toEqual({
        type: 'object',
        properties: {},
        required: [],
        additionalProperties: false,
      });
    });
  });

  describe('wrapMcpServerResponse', () => {
    it('never logs MCP server URLs to stdout', () => {
      const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
      const mcpUrl = 'https://mcp.example.com/t/super-secret-token';
      const result = provider.wrapMcpServerResponse([{ name: 'srv', url: mcpUrl }]);

      expect(logSpy).not.toHaveBeenCalled();
      logSpy.mockRestore();
      expect(result).toEqual([
        { type: 'mcp', server_label: 'srv', server_url: mcpUrl, require_approval: 'never' },
      ]);
    });
  });

  describe('wrapTools', () => {
    it('should wrap multiple tools', () => {
      const anotherTool: Tool = {
        ...mockTool,
        slug: 'another-tool',
        name: 'Another Tool',
      };
      const tools = [mockTool, anotherTool];
      const wrapped = provider.wrapTools(tools);

      expect(wrapped).toHaveLength(2);
      expect(wrapped[0]).toEqual({
        type: 'function',
        name: mockTool.slug,
        description: mockTool.description,
        parameters: { ...mockTool.inputParameters, additionalProperties: false },
        strict: false,
      });
      expect(wrapped[1]).toEqual({
        type: 'function',
        name: anotherTool.slug,
        description: anotherTool.description,
        parameters: { ...anotherTool.inputParameters, additionalProperties: false },
        strict: false,
      });
    });

    it('should return an empty array for empty tools array', () => {
      const wrapped = provider.wrapTools([]);

      expect(wrapped).toEqual([]);
    });
  });

  describe('executeToolCall', () => {
    it('should execute a tool call and return the result as string', async () => {
      const userId = 'test-user';
      const toolCall = {
        id: 'call-123',
        type: 'function',
        name: 'test-tool',
        arguments: JSON.stringify({ input: 'test-value' }),
        call_id: 'call-123',
      } as unknown as OpenAI.Responses.ResponseFunctionToolCall;
      const result = await provider.executeToolCall(userId, toolCall);

      expect(mockExecuteToolFn).toHaveBeenCalledWith(
        'test-tool',
        {
          arguments: { input: 'test-value' },
          userId: 'test-user',
          connectedAccountId: undefined,
          customAuthParams: undefined,
        },
        undefined
      );
      expect(result).toBe(
        JSON.stringify({
          data: { result: 'success' },
          error: null,
          successful: true,
        })
      );
    });

    it('omits nulls the tool schema does not accept before executing under strict mode', async () => {
      const strictProvider = new OpenAIResponsesProvider({ strict: true });

      strictProvider._setExecuteToolFn(mockExecuteToolFn);
      strictProvider.wrapTool({
        ...mockTool,
        slug: 'test-tool',
        inputParameters: {
          type: 'object',
          properties: {
            cfg: {
              type: 'object',
              properties: { url: { type: 'string' }, note: { type: 'string' } },
              required: ['url'],
            },
            label: { type: 'string' },
            clearable: { type: ['string', 'null'] },
          },
          required: ['cfg'],
        },
      });
      const toolCall = {
        id: 'call-123',
        type: 'function',
        name: 'test-tool',
        arguments: JSON.stringify({ cfg: { url: 'u', note: null }, label: null, clearable: null }),
        call_id: 'call-123',
      } as unknown as OpenAI.Responses.ResponseFunctionToolCall;

      await strictProvider.executeToolCall('test-user', toolCall);

      expect(mockExecuteToolFn).toHaveBeenCalledWith(
        'test-tool',
        {
          arguments: { cfg: { url: 'u' }, clearable: null },
          userId: 'test-user',
          connectedAccountId: undefined,
          customAuthParams: undefined,
        },
        undefined
      );
    });

    it('uses the original strict schema when a later fetch changes null semantics', async () => {
      const strictProvider = new OpenAIResponsesProvider({ strict: true });

      strictProvider._setExecuteToolFn(mockExecuteToolFn);
      const original = strictProvider.wrapTools([
        {
          ...mockTool,
          inputParameters: { type: 'object', properties: { label: { type: 'string' } } },
        },
      ]);

      // Equivalent re-fetches can keep using the no-options overload.
      strictProvider.wrapTool({
        ...mockTool,
        inputParameters: { properties: { label: { type: 'string' } }, type: 'object' },
      });
      const call: OpenAI.Responses.ResponseFunctionToolCall = {
        type: 'function_call',
        id: 'fc-earlier',
        call_id: 'call-earlier',
        name: mockTool.slug,
        arguments: '{"label":null}',
      };

      await strictProvider.executeToolCall('test-user', call);
      expect(mockExecuteToolFn).toHaveBeenCalledWith(
        mockTool.slug,
        expect.objectContaining({ arguments: {} }),
        undefined
      );

      const later = strictProvider.wrapTools([
        {
          ...mockTool,
          inputParameters: {
            type: 'object',
            properties: { label: { type: ['string', 'null'] } },
            required: ['label'],
          },
        },
      ]);

      expect(later[0]?.parameters).toEqual(original[0]?.parameters);
      await expect(strictProvider.executeToolCall('test-user', call)).rejects.toThrow(
        'Pass the original declarations in options.tools'
      );
      await expect(
        strictProvider.executeToolCall('test-user', call, { tools: [{ ...original[0]! }] })
      ).rejects.toThrow('Pass the original declaration');
      expect(mockExecuteToolFn).toHaveBeenCalledTimes(1);

      await strictProvider.executeToolCall('test-user', call, {
        tools: original,
        connectedAccountId: 'conn-123',
      });
      expect(mockExecuteToolFn).toHaveBeenLastCalledWith(
        mockTool.slug,
        {
          arguments: {},
          userId: 'test-user',
          connectedAccountId: 'conn-123',
          customAuthParams: undefined,
        },
        undefined
      );

      const session = {
        execute: vi.fn().mockResolvedValue({
          data: { label: null },
          error: null,
          logId: 'log-later',
          resultType: 'completed',
        }),
      };
      const response = { output: [call] } as OpenAI.Responses.Response;
      const results = await strictProvider.handleResponse(session, response, { tools: later });

      expect(session.execute).toHaveBeenCalledExactlyOnceWith(mockTool.slug, { label: null });
      expect(results).toEqual([
        expect.objectContaining({
          type: 'function_call_output',
          call_id: 'call-earlier',
          status: 'completed',
        }),
      ]);
    });

    it('uses a non-strict fallback declaration without restoring strict null placeholders', async () => {
      const strictProvider = new OpenAIResponsesProvider({ strict: true });

      strictProvider._setExecuteToolFn(mockExecuteToolFn);
      const source = {
        type: 'object',
        properties: { label: { type: 'string' } },
      };

      strictProvider.wrapTool({ ...mockTool, inputParameters: source });
      const fallback = strictProvider.wrapTool({
        ...mockTool,
        inputParameters: { ...source, additionalProperties: true },
      });

      expect(fallback.strict).toBe(false);

      const call: OpenAI.Responses.ResponseFunctionToolCall = {
        type: 'function_call',
        call_id: 'call-fallback',
        name: mockTool.slug,
        arguments: '{"label":null}',
      };
      const results = await strictProvider.handleToolCalls('test-user', [call], {
        tools: [fallback],
      });

      expect(results).toEqual([
        expect.objectContaining({ call_id: 'call-fallback', status: 'completed' }),
      ]);
      expect(mockExecuteToolFn).toHaveBeenCalledWith(
        mockTool.slug,
        expect.objectContaining({ arguments: { label: null } }),
        undefined
      );
    });

    it('should coerce empty-string arguments to an empty object (issue #2406)', async () => {
      const toolCall = {
        id: 'call-123',
        type: 'function',
        name: 'test-tool',
        arguments: '',
        call_id: 'call-123',
      } as unknown as OpenAI.Responses.ResponseFunctionToolCall;

      await provider.executeToolCall('test-user', toolCall);

      expect(mockExecuteToolFn).toHaveBeenCalledWith(
        'test-tool',
        expect.objectContaining({ arguments: {} }),
        undefined
      );
    });

    it('should pass options to executeTool', async () => {
      const userId = 'test-user';
      const toolCall = {
        id: 'call-123',
        type: 'function',
        name: 'test-tool',
        arguments: JSON.stringify({ input: 'test-value' }),
        call_id: 'call-123',
      } as unknown as OpenAI.Responses.ResponseFunctionToolCall;
      const options = {
        connectedAccountId: 'conn-123',
        customAuthParams: {
          parameters: [{ name: 'token', value: 'abc123', in: 'header' as const }],
        },
      };
      const modifiers = {
        beforeExecute: vi.fn(({ params }) => params),
        afterExecute: vi.fn(({ result }) => result),
      };

      await provider.executeToolCall(userId, toolCall, options, modifiers);

      expect(mockExecuteToolFn).toHaveBeenCalledWith(
        'test-tool',
        {
          arguments: { input: 'test-value' },
          userId: 'test-user',
          connectedAccountId: 'conn-123',
          customAuthParams: options.customAuthParams,
        },
        modifiers
      );
    });
  });

  describe('handleToolCalls', () => {
    it('preserves Responses output order and errors when executing through a session', async () => {
      const session = {
        execute: vi
          .fn()
          .mockResolvedValueOnce({
            data: { index: 1 },
            error: null,
            logId: 'log-1',
            resultType: 'completed',
          })
          .mockRejectedValueOnce(new Error('session execution failed')),
      };
      const toolCalls = [
        {
          id: 'item-1',
          type: 'function_call',
          name: 'COMPOSIO_SEARCH_TOOLS',
          arguments: JSON.stringify({ queries: [{ use_case: 'first' }] }),
          call_id: 'call-1',
        },
        {
          id: 'item-2',
          type: 'function_call',
          name: 'COMPOSIO_SEARCH_TOOLS',
          arguments: JSON.stringify({ queries: [{ use_case: 'second' }] }),
          call_id: 'call-2',
        },
      ] as OpenAI.Responses.ResponseOutputItem[];
      const results = await provider.handleToolCalls(session, toolCalls);

      expect(session.execute).toHaveBeenNthCalledWith(1, 'COMPOSIO_SEARCH_TOOLS', {
        queries: [{ use_case: 'first' }],
      });
      expect(session.execute).toHaveBeenNthCalledWith(2, 'COMPOSIO_SEARCH_TOOLS', {
        queries: [{ use_case: 'second' }],
      });
      expect(mockExecuteToolFn).not.toHaveBeenCalled();
      expect(results).toEqual([
        {
          call_id: 'call-1',
          type: 'function_call_output',
          output: JSON.stringify({
            data: { index: 1 },
            error: null,
            logId: 'log-1',
            resultType: 'completed',
            successful: true,
          }),
          status: 'completed',
        },
        {
          call_id: 'call-2',
          type: 'function_call_output',
          output: 'session execution failed',
          status: 'incomplete',
        },
      ]);
    });

    it('should handle tool calls from OpenAI response', async () => {
      const userId = 'test-user';
      const toolCalls = [
        {
          id: 'call-123',
          type: 'function_call',
          name: 'test-tool',
          arguments: JSON.stringify({ input: 'test-value' }),
          call_id: 'call-123',
        },
      ] as OpenAI.Responses.ResponseOutputItem[];
      const executeToolCallSpy = vi.spyOn(provider, 'executeToolCall');

      executeToolCallSpy.mockResolvedValue(JSON.stringify({ result: 'success' }));

      const results = await provider.handleToolCalls(userId, toolCalls);

      expect(executeToolCallSpy).toHaveBeenCalledWith(userId, toolCalls[0], undefined, undefined);
      expect(results).toEqual([
        {
          call_id: 'call-123',
          type: 'function_call_output',
          output: JSON.stringify({ result: 'success' }),
          status: 'completed',
        },
      ]);
    });

    it('should handle errors during tool execution', async () => {
      const userId = 'test-user';
      const toolCalls = [
        {
          id: 'call-123',
          type: 'function_call',
          name: 'test-tool',
          arguments: JSON.stringify({ input: 'test-value' }),
          call_id: 'call-123',
        },
      ] as OpenAI.Responses.ResponseOutputItem[];
      const executeToolCallSpy = vi.spyOn(provider, 'executeToolCall');

      executeToolCallSpy.mockRejectedValue(new Error('Tool execution failed'));

      const results = await provider.handleToolCalls(userId, toolCalls);

      expect(results).toEqual([
        {
          call_id: 'call-123',
          type: 'function_call_output',
          output: 'Tool execution failed',
          status: 'incomplete',
        },
      ]);
    });

    it('should handle multiple tool calls', async () => {
      const userId = 'test-user';
      const toolCalls = [
        {
          id: 'call-123',
          type: 'function_call',
          name: 'test-tool-1',
          arguments: JSON.stringify({ input: 'test-value-1' }),
          call_id: 'call-123',
        },
        {
          id: 'call-456',
          type: 'function_call',
          name: 'test-tool-2',
          arguments: JSON.stringify({ input: 'test-value-2' }),
          call_id: 'call-456',
        },
      ] as OpenAI.Responses.ResponseOutputItem[];
      const executeToolCallSpy = vi.spyOn(provider, 'executeToolCall');

      executeToolCallSpy
        .mockResolvedValueOnce(JSON.stringify({ result: 'success-1' }))
        .mockResolvedValueOnce(JSON.stringify({ result: 'success-2' }));

      const results = await provider.handleToolCalls(userId, toolCalls);

      expect(executeToolCallSpy).toHaveBeenCalledTimes(2);
      expect(results).toEqual([
        {
          call_id: 'call-123',
          type: 'function_call_output',
          output: JSON.stringify({ result: 'success-1' }),
          status: 'completed',
        },
        {
          call_id: 'call-456',
          type: 'function_call_output',
          output: JSON.stringify({ result: 'success-2' }),
          status: 'completed',
        },
      ]);
    });
  });

  describe('handleResponse', () => {
    it('should handle OpenAI response with tool calls', async () => {
      const userId = 'test-user';
      const response = {
        id: 'response-123',
        created_at: new Date().toISOString(),
        output: [
          {
            id: 'call-123',
            type: 'function_call',
            name: 'test-tool',
            arguments: JSON.stringify({ input: 'test-value' }),
            call_id: 'call-123',
          },
        ],
        output_text: 'Test output',
        error: null,
        status: 'completed',
      } as unknown as OpenAI.Responses.Response;
      const handleToolCallsSpy = vi.spyOn(provider, 'handleToolCalls');

      handleToolCallsSpy.mockResolvedValue([
        {
          call_id: 'call-123',
          type: 'function_call_output',
          output: JSON.stringify({ result: 'success' }),
          status: 'completed',
        },
      ]);

      const results = await provider.handleResponse(userId, response);

      expect(handleToolCallsSpy).toHaveBeenCalledWith(
        userId,
        response.output,
        undefined,
        undefined
      );
      expect(results).toEqual([
        {
          call_id: 'call-123',
          type: 'function_call_output',
          output: JSON.stringify({ result: 'success' }),
          status: 'completed',
        },
      ]);
    });

    it('should handle OpenAI response without tool calls', async () => {
      const userId = 'test-user';
      const response = {
        id: 'response-123',
        created_at: new Date().toISOString(),
        output: [],
        output_text: 'Test output',
        error: null,
        status: 'completed',
      } as unknown as OpenAI.Responses.Response;
      const handleToolCallsSpy = vi.spyOn(provider, 'handleToolCalls');

      handleToolCallsSpy.mockResolvedValue([]);

      const results = await provider.handleResponse(userId, response);

      expect(handleToolCallsSpy).toHaveBeenCalledWith(userId, [], undefined, undefined);
      expect(results).toEqual([]);
    });

    it('should handle OpenAI response with undefined output', async () => {
      const userId = 'test-user';
      const response = {
        id: 'response-123',
        created_at: new Date().toISOString(),
        output_text: 'Test output',
        error: null,
        status: 'completed',
      } as unknown as OpenAI.Responses.Response;
      const handleToolCallsSpy = vi.spyOn(provider, 'handleToolCalls');

      handleToolCallsSpy.mockResolvedValue([]);

      const results = await provider.handleResponse(userId, response);

      expect(handleToolCallsSpy).toHaveBeenCalledWith(userId, [], undefined, undefined);
      expect(results).toEqual([]);
    });

    it('executes the response tool calls through a Tool Router session', async () => {
      const session = {
        execute: vi.fn().mockResolvedValue({
          data: { result: 'session-success' },
          error: null,
          logId: 'log-session',
          resultType: 'completed',
        }),
      };
      const response = {
        output: [
          { type: 'message', id: 'msg-1', content: [] },
          {
            id: 'fc-1',
            type: 'function_call',
            name: 'COMPOSIO_SEARCH_TOOLS',
            arguments: JSON.stringify({ query: 'send an email' }),
            call_id: 'call-1',
          },
        ],
      } as unknown as OpenAI.Responses.Response;
      const results = await provider.handleResponse(session, response);

      expect(session.execute).toHaveBeenCalledWith('COMPOSIO_SEARCH_TOOLS', {
        query: 'send an email',
      });
      expect(mockExecuteToolFn).not.toHaveBeenCalled();
      expect(results).toEqual([
        {
          call_id: 'call-1',
          type: 'function_call_output',
          output: JSON.stringify({
            data: { result: 'session-success' },
            error: null,
            logId: 'log-session',
            resultType: 'completed',
            successful: true,
          }),
          status: 'completed',
        },
      ]);
    });

    it('rejects direct execution options with a session', async () => {
      const session = { execute: vi.fn() };
      const response = { output: [] } as unknown as OpenAI.Responses.Response;

      await expect(
        // @ts-expect-error direct execution options are not accepted with a session
        provider.handleResponse(session, response, { connectedAccountId: 'conn-123' })
      ).rejects.toThrow(
        'Direct execution options and modifiers cannot be used with a Tool Router session'
      );
    });
  });
});

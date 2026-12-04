import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AnthropicProvider, AnthropicToolUseBlock } from '../src';
import type { AnthropicTool } from '../src/types';
import type { Tool } from '@composio/core';
import Anthropic from '@anthropic-ai/sdk';

vi.mock('@anthropic-ai/sdk', () => {
  return {
    default: vi.fn().mockImplementation(() => ({
      messages: {
        create: vi.fn().mockResolvedValue({
          id: 'msg_123',
          content: [
            { type: 'text', text: 'Hello' },
            {
              type: 'tool_use',
              id: 'tu_123',
              name: 'test-tool',
              input: { input: 'test-value' },
            },
          ],
        }),
      },
    })),
  };
});

describe('AnthropicProvider', () => {
  let provider: AnthropicProvider;
  let mockTool: Tool;
  let mockExecuteToolFn: unknown;

  beforeEach(() => {
    provider = new AnthropicProvider();

    mockExecuteToolFn = vi.fn().mockResolvedValue({
      data: { result: 'success' },
      error: null,
      successful: true,
    });
    provider._setExecuteToolFn(mockExecuteToolFn);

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

    vi.clearAllMocks();
  });

  describe('name property', () => {
    it('should have the correct name', () => {
      expect(provider.name).toBe('anthropic');
    });
  });

  describe('_isAgentic property', () => {
    it('should be non-agentic', () => {
      expect(provider._isAgentic).toBe(false);
    });
  });

  describe('wrapTool', () => {
    it('should wrap a tool in Anthropic format', () => {
      const wrapped = provider.wrapTool(mockTool) as AnthropicTool;

      expect(wrapped).toEqual({
        name: mockTool.slug,
        description: mockTool.description,
        input_schema: {
          type: 'object',
          properties: mockTool.inputParameters?.properties,
          required: mockTool.inputParameters?.required,
          additionalProperties: false,
        },
      });
    });

    it('should handle tools without input parameters', () => {
      const toolWithoutParams: Tool = {
        ...mockTool,
        inputParameters: undefined,
      };

      const wrapped = provider.wrapTool(toolWithoutParams) as AnthropicTool;

      expect(wrapped).toEqual({
        name: toolWithoutParams.slug,
        description: toolWithoutParams.description,
        input_schema: {
          type: 'object',
          properties: {} as Record<string, unknown>,
          required: [] as string[],
        },
      });
    });

    it('deduplicates required entries at every object-schema level', () => {
      const toolWithDuplicateRequired: Tool = {
        ...mockTool,
        inputParameters: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
            options: {
              type: 'object',
              properties: {
                name: { type: 'string' },
              },
              required: ['name', 'name'],
            },
          },
          required: ['owner', 'options', 'owner'],
        },
      };

      const wrapped = provider.wrapTool(toolWithDuplicateRequired) as AnthropicTool;
      const properties = wrapped.input_schema.properties as Record<
        string,
        {
          required?: string[];
        }
      >;

      expect(wrapped.input_schema.required).toEqual(['owner', 'options']);
      expect(properties.options?.required).toEqual(['name']);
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
        name: mockTool.slug,
        description: mockTool.description,
        input_schema: {
          type: 'object',
          properties: mockTool.inputParameters?.properties,
          required: mockTool.inputParameters?.required,
          additionalProperties: false,
        },
      });

      expect(wrapped[1]).toEqual({
        name: anotherTool.slug,
        description: anotherTool.description,
        input_schema: {
          type: 'object',
          properties: anotherTool.inputParameters?.properties,
          required: anotherTool.inputParameters?.required,
          additionalProperties: false,
        },
      });
    });

    it('should return an empty array for empty tools array', () => {
      const wrapped = provider.wrapTools([]);
      expect(wrapped).toEqual([]);
    });

    it('should place a single cache_control breakpoint on the last tool when caching is enabled', () => {
      const cachingProvider = new AnthropicProvider({ cacheTools: true });
      const tools: Tool[] = [
        { ...mockTool, slug: 'tool-a' },
        { ...mockTool, slug: 'tool-b' },
        { ...mockTool, slug: 'tool-c' },
      ];

      const wrapped = cachingProvider.wrapTools(tools);

      expect(wrapped[0]).not.toHaveProperty('cache_control');
      expect(wrapped[1]).not.toHaveProperty('cache_control');
      expect(wrapped[2].cache_control).toEqual({ type: 'ephemeral' });
    });

    it('should still cache a single-tool batch', () => {
      const cachingProvider = new AnthropicProvider({ cacheTools: true });

      const wrapped = cachingProvider.wrapTools([mockTool]);

      expect(wrapped[0].cache_control).toEqual({ type: 'ephemeral' });
    });

    it('should omit cache_control from every tool when caching is disabled', () => {
      const tools: Tool[] = [
        { ...mockTool, slug: 'tool-a' },
        { ...mockTool, slug: 'tool-b' },
      ];

      const wrapped = provider.wrapTools(tools);

      for (const tool of wrapped) {
        expect(tool).not.toHaveProperty('cache_control');
      }
    });
  });

  describe('executeToolCall', () => {
    it('should execute a tool call and return the result as string', async () => {
      const userId = 'test-user';
      const toolUse: AnthropicToolUseBlock = {
        type: 'tool_use',
        id: 'tu_123',
        name: 'test-tool',
        input: { input: 'test-value' },
      };

      const result = await provider.executeToolCall(userId, toolUse);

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
      expect(result).toBe(JSON.stringify({ result: 'success' }));
    });

    it('should expose session execution errors without changing successful results', async () => {
      const toolUse: AnthropicToolUseBlock = {
        type: 'tool_use',
        id: 'tu_123',
        name: 'test-tool',
        input: { input: 'test-value' },
      };
      const session = {
        execute: vi
          .fn()
          .mockResolvedValueOnce({
            data: { result: 'success' },
            error: null,
            logId: 'log-success',
            resultType: 'completed',
          })
          .mockResolvedValueOnce({
            data: {},
            error: 'Tool execution failed',
            logId: 'log-failure',
            resultType: 'failed',
          }),
      };

      const successfulResult = await provider.executeToolCall(session, toolUse);
      const failedResult = await provider.executeToolCall(session, toolUse);

      expect(successfulResult).toBe(JSON.stringify({ result: 'success' }));
      expect(failedResult).toBe(JSON.stringify({ error: 'Tool execution failed' }));
    });

    it('should normalize a stringified-JSON input to an object before executing (issue #2406)', async () => {
      const params = { input: 'test-value' };
      const toolUse: AnthropicToolUseBlock = {
        type: 'tool_use',
        id: 'tu_123',
        name: 'test-tool',
        input: JSON.stringify(params) as unknown as Record<string, unknown>,
      };

      await provider.executeToolCall('test-user', toolUse);

      expect(mockExecuteToolFn).toHaveBeenCalledWith(
        'test-tool',
        expect.objectContaining({ arguments: params }),
        undefined
      );
    });

    it('should throw a typed error for a malformed-JSON string input (issue #2406)', async () => {
      const toolUse: AnthropicToolUseBlock = {
        type: 'tool_use',
        id: 'tu_123',
        name: 'test-tool',
        input: '{"input":' as unknown as Record<string, unknown>,
      };

      await expect(provider.executeToolCall('test-user', toolUse)).rejects.toThrow(
        /not valid JSON/
      );
    });

    it('should pass options to executeTool', async () => {
      const userId = 'test-user';
      const toolUse: AnthropicToolUseBlock = {
        type: 'tool_use',
        id: 'tu_123',
        name: 'test-tool',
        input: { input: 'test-value' },
      };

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

      await provider.executeToolCall(userId, toolUse, options, modifiers);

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
    it('should handle tool calls from Anthropic message', async () => {
      const userId = 'test-user';
      const message = {
        id: 'msg_123',
        content: [
          { type: 'text', text: 'Hello' },
          {
            type: 'tool_use',
            id: 'tu_123',
            name: 'test-tool',
            input: { input: 'test-value' },
          },
        ],
      } as Anthropic.Message;

      const executeToolCallSpy = vi.spyOn(provider, 'executeToolCall');
      executeToolCallSpy.mockResolvedValue(JSON.stringify({ result: 'success' }));

      const results = await provider.handleToolCalls(userId, message);

      expect(executeToolCallSpy).toHaveBeenCalledWith(
        userId,
        expect.objectContaining({
          type: 'tool_use',
          id: 'tu_123',
          name: 'test-tool',
          input: { input: 'test-value' },
        }),
        undefined,
        undefined
      );
      expect(results).toEqual([
        {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'tu_123',
              content: JSON.stringify({ result: 'success' }),
              cache_control: undefined,
            },
          ],
        },
      ]);
    });

    it('should handle multiple tool calls', async () => {
      const userId = 'test-user';
      const message = {
        id: 'msg_123',
        content: [
          { type: 'text', text: 'Hello' },
          {
            type: 'tool_use',
            id: 'tu_123',
            name: 'test-tool-1',
            input: { input: 'test-value-1' },
          },
          {
            type: 'tool_use',
            id: 'tu_456',
            name: 'test-tool-2',
            input: { input: 'test-value-2' },
          },
        ],
      } as Anthropic.Message;

      const executeToolCallSpy = vi.spyOn(provider, 'executeToolCall');
      executeToolCallSpy
        .mockResolvedValueOnce(JSON.stringify({ result: 'success-1' }))
        .mockResolvedValueOnce(JSON.stringify({ result: 'success-2' }));

      const results = await provider.handleToolCalls(userId, message);

      expect(executeToolCallSpy).toHaveBeenCalledTimes(2);
      expect(executeToolCallSpy).toHaveBeenNthCalledWith(
        1,
        userId,
        expect.objectContaining({
          type: 'tool_use',
          id: 'tu_123',
          name: 'test-tool-1',
          input: { input: 'test-value-1' },
        }),
        undefined,
        undefined
      );
      expect(executeToolCallSpy).toHaveBeenNthCalledWith(
        2,
        userId,
        expect.objectContaining({
          type: 'tool_use',
          id: 'tu_456',
          name: 'test-tool-2',
          input: { input: 'test-value-2' },
        }),
        undefined,
        undefined
      );
      expect(results).toEqual([
        {
          role: 'user',
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'tu_123',
              content: JSON.stringify({ result: 'success-1' }),
              cache_control: undefined,
            },
            {
              type: 'tool_result',
              tool_use_id: 'tu_456',
              content: JSON.stringify({ result: 'success-2' }),
              cache_control: undefined,
            },
          ],
        },
      ]);
    });

    it('should not place cache_control on any tool_result when caching is enabled', async () => {
      const cachingProvider = new AnthropicProvider({ cacheTools: true });
      cachingProvider._setExecuteToolFn(mockExecuteToolFn);
      const userId = 'test-user';
      const message = {
        id: 'msg_123',
        content: [
          { type: 'text', text: 'Hello' },
          { type: 'tool_use', id: 'tu_123', name: 'test-tool-1', input: {} },
          { type: 'tool_use', id: 'tu_456', name: 'test-tool-2', input: {} },
          { type: 'tool_use', id: 'tu_789', name: 'test-tool-3', input: {} },
        ],
      } as Anthropic.Message;

      const executeToolCallSpy = vi.spyOn(cachingProvider, 'executeToolCall');
      executeToolCallSpy
        .mockResolvedValueOnce(JSON.stringify({ result: 'success-1' }))
        .mockResolvedValueOnce(JSON.stringify({ result: 'success-2' }))
        .mockResolvedValueOnce(JSON.stringify({ result: 'success-3' }));

      const results = await cachingProvider.handleToolCalls(userId, message);

      // Results are appended to the message history every turn, so a breakpoint on them would
      // pile up across turns and exceed Anthropic's 4-breakpoint limit.
      const outputs = results[0].content as Anthropic.Messages.ToolResultBlockParam[];
      expect(outputs).toHaveLength(3);
      for (const output of outputs) {
        expect(output).not.toHaveProperty('cache_control');
      }
    });

    it('should handle messages without tool calls', async () => {
      const userId = 'test-user';
      const message = {
        id: 'msg_123',
        content: [{ type: 'text', text: 'Hello' }],
      } as Anthropic.Message;

      const executeToolCallSpy = vi.spyOn(provider, 'executeToolCall');

      const results = await provider.handleToolCalls(userId, message);

      expect(executeToolCallSpy).not.toHaveBeenCalled();
      expect(results).toEqual([]);
    });
  });

  describe('MCP functionality', () => {
    describe('wrapMcpServerResponse', () => {
      it('should transform McpUrlResponse to AnthropicMcpServerGetResponse format', () => {
        const mcpResponse = [
          { name: 'server-1', url: 'https://mcp1.example.com' },
          { name: 'server-2', url: 'https://mcp2.example.com' },
          { name: 'server-3', url: 'https://mcp3.example.com' },
        ];

        const result = provider.wrapMcpServerResponse(mcpResponse);

        expect(Array.isArray(result)).toBe(true);
        expect(result).toHaveLength(3);
        expect(result[0]).toEqual({
          url: 'https://mcp1.example.com',
          name: 'server-1',
          type: 'url',
        });
        expect(result[1]).toEqual({
          url: 'https://mcp2.example.com',
          name: 'server-2',
          type: 'url',
        });
        expect(result[2]).toEqual({
          url: 'https://mcp3.example.com',
          name: 'server-3',
          type: 'url',
        });
      });

      it('should handle empty array', () => {
        const mcpResponse: Array<{ name: string; url: string }> = [];

        const result = provider.wrapMcpServerResponse(mcpResponse);

        expect(Array.isArray(result)).toBe(true);
        expect(result).toHaveLength(0);
      });

      it('should preserve URL strings exactly', () => {
        const mcpResponse = [
          { name: 'http-server', url: 'http://insecure.example.com' },
          { name: 'https-server', url: 'https://secure.example.com' },
          { name: 'port-server', url: 'https://example.com:8080/path' },
          { name: 'query-server', url: 'https://example.com?param=value' },
          { name: 'fragment-server', url: 'https://example.com#section' },
        ];

        const result = provider.wrapMcpServerResponse(mcpResponse);

        expect(result).toHaveLength(5);

        // Verify URLs are preserved as strings exactly
        expect(result[0].url).toBe('http://insecure.example.com');
        expect(result[1].url).toBe('https://secure.example.com');
        expect(result[2].url).toBe('https://example.com:8080/path');
        expect(result[3].url).toBe('https://example.com?param=value');
        expect(result[4].url).toBe('https://example.com#section');

        // All should have type 'url'
        result.forEach(item => {
          expect(item.type).toBe('url');
        });
      });
    });
  });
});

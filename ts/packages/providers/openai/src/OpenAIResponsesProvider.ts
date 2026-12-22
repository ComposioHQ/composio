import { prepareJsonSchemaObjectPolicy } from '@composio/json-schema-to-zod/schema-policy';
import { jsonSchemaToZod, type JsonSchema } from '@composio/json-schema-to-zod';
/**
 * OpenAI Toolset
 *
 * Author: Musthaq Ahamad <musthaq@composio.dev>
 * Legacy Reference: https://github.com/ComposioHQ/composio/blob/master/js/src/toolsets/openai.ts
 *
 * This provider provides a set of tools for interacting with OpenAI's ChatCompletions API.
 *
 * @packageDocumentation
 * @module providers/openai
 */
import { dequal } from 'dequal/lite';
import { OpenAI } from 'openai';
import {
  BaseNonAgenticProvider,
  Tool,
  ExecuteToolModifiers,
  ExecuteToolFnOptions,
  ToolCallExecutionTarget,
  ToolCallSession,
  McpUrlResponse,
  normalizeToolArguments,
  deduplicateJsonSchemaRequiredArrays,
  omitNullToolArguments,
  toStrictJsonSchema,
  logger,
} from '@composio/core';
import type { StrictJsonSchemaResult } from '@composio/core';

export type OpenAiTool = OpenAI.Responses.FunctionTool;

/** Parameters emitted for a tool without input parameters under strict mode. */
const EMPTY_OBJECT_SCHEMA = {
  type: 'object',
  properties: {},
  required: [],
  additionalProperties: false,
} as const;
export type OpenAiMcpTool = OpenAI.Responses.Tool.Mcp;
export type OpenAiToolCollection = Array<OpenAiTool>;
/** Options for binding tool calls to the declarations sent to OpenAI. */
export type OpenAIResponsesToolOptions = {
  /** The original declarations passed as `tools` in the Responses request. */
  tools?: readonly OpenAI.Responses.Tool[];
};

export type OpenAIResponsesExecutionOptions = ExecuteToolFnOptions & OpenAIResponsesToolOptions;
type OpenAIResponsesSessionOptions = OpenAIResponsesToolOptions & {
  [Key in keyof ExecuteToolFnOptions]?: never;
};

type StrictInputSchema = Pick<StrictJsonSchemaResult, 'source' | 'placeholders'> & {
  validator: ReturnType<typeof jsonSchemaToZod>;
};
const AMBIGUOUS_BINDING = Symbol('ambiguous tool schema binding');

const directExecutionOptions = (
  options?: OpenAIResponsesExecutionOptions
): ExecuteToolFnOptions | undefined => {
  if (!options) return undefined;

  const { tools: _, ...direct } = options;

  return Object.keys(direct).length ? direct : undefined;
};

export type OpenAIResponsesProviderOptions = {
  /**
   * Whether to use strict mode for function calls
   * @default false
   */
  strict?: boolean;
};

/**
 * OpenAI-specific MCP server response format
 */
export class OpenAIResponsesProvider extends BaseNonAgenticProvider<
  OpenAiToolCollection,
  OpenAiTool,
  OpenAiMcpTool[]
> {
  readonly name = 'openai';
  private strict: boolean | null;
  private readonly bindings = new WeakMap<OpenAiTool, StrictInputSchema | null>();
  /** Support calls without `tools` while a slug has one effective binding. */
  private readonly bindingsBySlug = new Map<
    string,
    StrictInputSchema | null | typeof AMBIGUOUS_BINDING
  >();

  /**
   * Creates a new instance of the OpenAIProvider.
   *
   * This is the default provider for the Composio SDK and is automatically
   * available without additional installation.
   *
   * @param {OpenAIResponsesProviderOptions} [options] - Optional provider options
   * @returns {OpenAIResponsesProvider} The OpenAIResponsesProvider instance
   *
   * @example
   * ```typescript
   * // The OpenAIProvider is used by default when initializing Composio
   * const composio = new Composio({
   *   apiKey: 'your-api-key'
   * });
   *
   * // You can also explicitly specify it
   * const composio = new Composio({
   *   apiKey: 'your-api-key',
   *   provider: new OpenAIResponsesProvider({
   *     strict: true // Optional, default is false
   *   })
   * });
   * ```
   */
  constructor(options?: OpenAIResponsesProviderOptions) {
    super();
    this.strict = options?.strict ?? false;
  }

  private bindTool(
    tool: Tool,
    parameters: OpenAiTool['parameters'],
    binding: StrictInputSchema | null = null
  ): OpenAiTool {
    const declaration: OpenAiTool = {
      name: tool.slug,
      description: tool.description,
      parameters,
      strict: binding !== null,
      type: 'function',
    };

    this.bindings.set(declaration, binding);

    if (!this.strict) return declaration;

    const current = this.bindingsBySlug.get(declaration.name);

    if (current === undefined) {
      this.bindingsBySlug.set(declaration.name, binding);
    } else if (current !== AMBIGUOUS_BINDING && !dequal(current?.source, binding?.source)) {
      this.bindingsBySlug.set(declaration.name, AMBIGUOUS_BINDING);
    }

    return declaration;
  }

  private strictInputSchema(
    name: string,
    tools?: readonly OpenAI.Responses.Tool[]
  ): StrictInputSchema | undefined {
    if (tools !== undefined) {
      const [declaration, duplicate] = tools.filter(
        (declaration): declaration is OpenAiTool =>
          declaration.type === 'function' && declaration.name === name
      );

      if (!declaration || duplicate) {
        throw new Error(`Expected one original declaration for tool "${name}" in options.tools.`);
      }

      const binding = this.bindings.get(declaration);

      if (binding === undefined) {
        throw new Error(`Pass the original declaration for tool "${name}" in options.tools.`);
      }

      return binding ?? undefined;
    }

    const binding = this.bindingsBySlug.get(name);

    if (binding === AMBIGUOUS_BINDING) {
      throw new Error(
        `Tool "${name}" was fetched with different schemas. Pass the original declarations in options.tools.`
      );
    }

    return binding ?? undefined;
  }

  /**
   * Transform MCP URL response into OpenAI Responses-specific format.
   * OpenAI Responses uses a custom format with type, server_label, server_url, and require_approval fields.
   *
   * @param data - The MCP URL response data
   * @param serverName - Name of the MCP server
   * @returns OpenAI-specific MCP server response format
   */
  override wrapMcpServerResponse(data: McpUrlResponse): OpenAiMcpTool[] {
    logger.debug(
      `Wrapping MCP server response for ${data.length} server(s): ${data.map(server => server.name).join(', ')}`
    );
    return data.map(item => ({
      type: 'mcp',
      server_label: item.name,
      server_url: item.url,
      require_approval: 'never',
    }));
  }

  /**
   * Wraps a Composio tool in the OpenAI function calling format.
   *
   * This method transforms a Composio tool definition into the format
   * expected by OpenAI's function calling API.
   *
   * @param tool - The Composio tool to wrap
   * @returns The wrapped tool in OpenAI format
   *
   * @example
   * ```typescript
   * // Wrap a single tool for use with OpenAI
   * const composioTool = {
   *   slug: 'SEARCH_TOOL',
   *   description: 'Search for information',
   *   inputParameters: {
   *     type: 'object',
   *     properties: {
   *       query: { type: 'string' }
   *     },
   *     required: ['query']
   *   }
   * };
   *
   * const openAITool = provider.wrapTool(composioTool);
   * ```
   */
  override wrapTool(tool: Tool): OpenAiTool {
    const inputParams = tool.inputParameters
      ? prepareJsonSchemaObjectPolicy(tool.inputParameters)
      : undefined;

    if (!this.strict) {
      return this.bindTool(
        tool,
        // Canonicalize required arrays at the vendor-schema emission boundary.
        deduplicateJsonSchemaRequiredArrays((inputParams ?? {}) as Record<string, unknown>)
      );
    }

    // Structured outputs enforce their contract at every depth: all
    // properties required, closed objects, no annotation keywords. The strict
    // rewrite keeps every parameter (optional ones become nullable) and
    // reports constructs it cannot express; such a tool is sent without
    // strict mode rather than with a narrower schema.
    const source = (inputParams ?? EMPTY_OBJECT_SCHEMA) as Record<string, unknown>;
    const strict = toStrictJsonSchema(tool.inputParameters ?? EMPTY_OBJECT_SCHEMA);

    if (strict.unsupported.length > 0) {
      const reasons = strict.unsupported
        .map(entry => `${entry.path || '<root>'}: ${entry.keyword} (${entry.detail})`)
        .join('; ');

      logger.warn(
        `OpenAIResponsesProvider: tool "${tool.slug}" is sent without strict mode because its schema cannot be expressed as strict structured outputs: ${reasons}`
      );
      return this.bindTool(tool, deduplicateJsonSchemaRequiredArrays(source));
    }

    if (strict.totalChanges > 0) {
      logger.debug(
        `OpenAIResponsesProvider: strict mode rewrote ${strict.totalChanges} node(s) of tool "${tool.slug}": ${strict.changes
          .map(change => `${change.path}: ${change.reason}`)
          .join('; ')}`
      );
    }

    return this.bindTool(tool, strict.schema, {
      source: structuredClone(strict.source),
      placeholders: strict.placeholders,
      // SAFETY: a tool's input parameters are a JSON Schema object.
      validator: jsonSchemaToZod(source as JsonSchema),
    });
  }

  /**
   * Wraps multiple Composio tools in the OpenAI function calling format.
   *
   * This method transforms a list of Composio tools into the format
   * expected by OpenAI's function calling API.
   *
   * @param tools - Array of Composio tools to wrap
   * @returns Array of wrapped tools in OpenAI format
   *
   * @example
   * ```typescript
   * // Wrap multiple tools for use with OpenAI
   * const composioTools = [
   *   {
   *     slug: 'SEARCH_TOOL',
   *     description: 'Search for information',
   *     inputParameters: {
   *       type: 'object',
   *       properties: {
   *         query: { type: 'string' }
   *       }
   *     }
   *   },
   *   {
   *     slug: 'WEATHER_TOOL',
   *     description: 'Get weather information',
   *     inputParameters: {
   *       type: 'object',
   *       properties: {
   *         location: { type: 'string' }
   *       }
   *     }
   *   }
   * ];
   *
   * const openAITools = provider.wrapTools(composioTools);
   * ```
   */
  override wrapTools = (tools: Tool[]): OpenAiToolCollection => {
    return tools.map(tool => this.wrapTool(tool));
  };

  /**
   * Executes a tool call from OpenAI's chat completion.
   *
   * This method processes a tool call from OpenAI's chat completion API,
   * executes the corresponding Composio tool, and returns the result.
   *
   * @param {string | ToolCallSession} executionTarget - A user ID for direct tools or the session that produced session tools
   * @param {OpenAI.ChatCompletionMessageToolCall} tool - The tool call from OpenAI
   * @param {OpenAIResponsesExecutionOptions} [options] - Optional execution options, including the declarations sent to OpenAI
   * @param {ExecuteToolModifiers} [modifiers] - Optional execution modifiers
   * @returns {Promise<string>} The result of the tool call as a JSON string
   *
   * @example
   * ```typescript
   * // Execute a tool call from OpenAI
   * const toolCall = {
   *   id: 'call_abc123',
   *   type: 'function',
   *   function: {
   *     name: 'SEARCH_TOOL',
   *     arguments: '{"query":"composio documentation"}'
   *   }
   * };
   *
   * const result = await provider.executeToolCall(
   *   'user123',
   *   toolCall,
   *   { connectedAccountId: 'conn_xyz456' }
   * );
   * console.log(JSON.parse(result));
   * ```
   */
  async executeToolCall(
    session: ToolCallSession,
    tool: OpenAI.Responses.ResponseFunctionToolCall,
    options?: OpenAIResponsesSessionOptions
  ): Promise<string>;
  async executeToolCall(
    userId: string,
    tool: OpenAI.Responses.ResponseFunctionToolCall,
    options?: OpenAIResponsesExecutionOptions,
    modifiers?: ExecuteToolModifiers
  ): Promise<string>;
  async executeToolCall(
    executionTarget: ToolCallExecutionTarget,
    tool: OpenAI.Responses.ResponseFunctionToolCall,
    options?: OpenAIResponsesExecutionOptions,
    modifiers?: ExecuteToolModifiers
  ): Promise<string> {
    // OpenAI always serializes tool arguments as a JSON string; normalize tolerates
    // empty / object-shaped payloads too (issue #2406).
    const normalizedArguments = normalizeToolArguments(tool.arguments, tool.name);
    // Under strict mode optional parameters are emitted as required-nullable,
    // so a `null` the tool's own schema does not accept means "omitted".
    const strictSchema = this.strictInputSchema(tool.name, options?.tools);
    const arguments_ = strictSchema
      ? normalizeToolArguments(
          await strictSchema.validator.parseAsync(
            omitNullToolArguments(
              normalizedArguments,
              strictSchema.source,
              strictSchema.placeholders
            )
          ),
          tool.name
        )
      : normalizedArguments;
    const result = await this.executeToolForTarget(
      executionTarget,
      tool.name,
      arguments_,
      directExecutionOptions(options),
      modifiers
    );

    return JSON.stringify(result);
  }

  /**
   * Handles tool calls from OpenAI's response.
   *
   * This method processes tool calls from an OpenAI response,
   * executes each tool call, and returns the results.
   *
   * @param {string | ToolCallSession} executionTarget - A user ID for direct tools or the session that produced session tools
   * @param {OpenAI.ChatCompletion} chatCompletion - The response from OpenAI
   * @param {OpenAIResponsesExecutionOptions} [options] - Optional execution options, including the declarations sent to OpenAI
   * @param {ExecuteToolModifiers} [modifiers] - Optional execution modifiers
   * @returns {Promise<string[]>} Array of tool execution results as JSON strings
   *
   * @example
   * ```typescript
   * // Handle tool calls from a response
   * const response = await openai.responses.create({
   *   model: 'gpt-4o-2024-11-20',
   *   input: 'What is the capital of France?',
   *   tools: await composio.tools.get(composioTools)
   * });
   *
   * const inputItems = await composio.provider.handleToolCalls(
   *   'user123',
   *   response.output
   * );
   * console.log(inputItems); // Array of tool execution results
   *
   * // Submit tool outputs back to OpenAI
   * const response = await openai.responses.create({
   *   model: 'gpt-4o-2024-11-20',
   *   input: inputItems,
   *   tools: await composio.tools.get(composioTools),
   * });
   * ```
   * ```
   */
  async handleToolCalls(
    session: ToolCallSession,
    toolCalls: OpenAI.Responses.ResponseOutputItem[],
    options?: OpenAIResponsesSessionOptions
  ): Promise<OpenAI.Responses.ResponseInputItem.FunctionCallOutput[]>;
  async handleToolCalls(
    userId: string,
    toolCalls: OpenAI.Responses.ResponseOutputItem[],
    options?: OpenAIResponsesExecutionOptions,
    modifiers?: ExecuteToolModifiers
  ): Promise<OpenAI.Responses.ResponseInputItem.FunctionCallOutput[]>;
  async handleToolCalls(
    executionTarget: ToolCallExecutionTarget,
    toolCalls: OpenAI.Responses.ResponseOutputItem[],
    options?: OpenAIResponsesExecutionOptions,
    modifiers?: ExecuteToolModifiers
  ): Promise<OpenAI.Responses.ResponseInputItem.FunctionCallOutput[]> {
    this.assertToolCallExecutionOptions(
      executionTarget,
      directExecutionOptions(options),
      modifiers
    );
    const toolOutputs: OpenAI.Responses.ResponseInputItem.FunctionCallOutput[] = [];

    for (const output of toolCalls) {
      if (output.type === 'function_call') {
        try {
          const toolOutput =
            typeof executionTarget === 'string'
              ? await this.executeToolCall(executionTarget, output, options, modifiers)
              : await this.executeToolCall(executionTarget, output, { tools: options?.tools });

          toolOutputs.push({
            call_id: output.call_id ?? '',
            type: 'function_call_output',
            output: toolOutput,
            // id: output.id ?? '',
            status: 'completed',
          });
        } catch (error) {
          toolOutputs.push({
            call_id: output.call_id ?? '',
            type: 'function_call_output',
            output: error instanceof Error ? error.message : 'Unknown error',
            // id: output.id ?? '',
            status: 'incomplete',
          });
        }
      }
    }

    return toolOutputs;
  }

  /**
   * Handles all the tool calls from the OpenAI Responses API.
   *
   * This method processes tool calls from an OpenAI Responses request,
   * executes each tool call, and returns the tool outputs for submission.
   *
   * @param {string | ToolCallSession} executionTarget - A user ID for direct tools or the session that produced session tools
   * @param {OpenAI.Responses.Response} response - The Responses request object containing tool calls
   * @param {OpenAIResponsesExecutionOptions} [options] - Optional execution options, including the declarations sent to OpenAI
   * @param {ExecuteToolModifiers} [modifiers] - Optional execution modifiers
   * @returns {Promise<OpenAI.Responses.ResponseInputItem.FunctionCallOutput[]>} Tool outputs to send back as Responses input items
   *
   * @example
   * ```typescript
   * // Handle tool calls from an OpenAI response
   * const response = await openai.responses.create({
   *   model: 'gpt-4o-2024-11-20',
   *   input: 'What is the capital of France?',
   *   tools: await composio.tools.get(composioTools),
   *   tool_choice: 'auto',
   * });
   *
   * const inputItems = await composio.provider.handleResponse('default', response);
   *
   * // Submit tool outputs back to OpenAI
   * const response = await openai.responses.create({
   *   model: 'gpt-4o-2024-11-20',
   *   input: inputItems,
   *   tools: await composio.tools.get(composioTools),
   * });
   * ```
   */
  async handleResponse(
    session: ToolCallSession,
    response: OpenAI.Responses.Response,
    options?: OpenAIResponsesSessionOptions
  ): Promise<OpenAI.Responses.ResponseInputItem.FunctionCallOutput[]>;
  async handleResponse(
    userId: string,
    response: OpenAI.Responses.Response,
    options?: OpenAIResponsesExecutionOptions,
    modifiers?: ExecuteToolModifiers
  ): Promise<OpenAI.Responses.ResponseInputItem.FunctionCallOutput[]>;
  async handleResponse(
    executionTarget: ToolCallExecutionTarget,
    response: OpenAI.Responses.Response,
    options?: OpenAIResponsesExecutionOptions,
    modifiers?: ExecuteToolModifiers
  ): Promise<OpenAI.Responses.ResponseInputItem.FunctionCallOutput[]> {
    const tool_calls = response.output?.filter(output => output.type === 'function_call') || [];

    if (typeof executionTarget === 'string') {
      return this.handleToolCalls(executionTarget, tool_calls, options, modifiers);
    }

    this.assertToolCallExecutionOptions(
      executionTarget,
      directExecutionOptions(options),
      modifiers
    );
    return this.handleToolCalls(executionTarget, tool_calls, { tools: options?.tools });
  }
}

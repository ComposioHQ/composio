import { prepareJsonSchemaObjectPolicy } from '@composio/json-schema-to-zod/schema-policy';
import { jsonSchemaToZod, type JsonSchema } from '@composio/json-schema-to-zod';
import {
  BaseAgenticProvider,
  type ExecuteToolFn,
  type McpServerGetResponse,
  type Tool,
  type ToolExecuteResponse,
  deduplicateJsonSchemaRequiredArrays,
  normalizeToolArguments,
} from '@composio/core';
import {
  toolDefinition,
  type JSONSchema,
  type ServerTool,
  type ToolExecutionContext,
} from '@tanstack/ai';

/** A Composio tool wrapped as a TanStack AI server tool. */
export type TanStackAITool = ServerTool<JSONSchema, undefined>;

/** The tools a `TanStackAIProvider` returns, ready for `chat({ tools })`. */
export type TanStackAIToolCollection = TanStackAITool[];

/** Runs a model's tool call: the arguments the model sent and the TanStack call context. */
type ToolCallHandler = (
  args: unknown,
  context?: ToolExecutionContext
) => Promise<ToolExecuteResponse>;

const EMPTY_OBJECT_SCHEMA = { type: 'object', properties: {}, required: [] };

export class TanStackAIProvider extends BaseAgenticProvider<
  TanStackAIToolCollection,
  TanStackAITool,
  McpServerGetResponse
> {
  readonly name = 'tanstack-ai';

  /**
   * Creates a provider that wraps Composio tools as TanStack AI server tools.
   *
   * @example
   * ```typescript
   * import { Composio } from '@composio/core';
   * import { TanStackAIProvider } from '@composio/tanstack-ai';
   * import { chat } from '@tanstack/ai';
   * import { openaiText } from '@tanstack/ai-openai';
   *
   * const composio = new Composio({ provider: new TanStackAIProvider() });
   * const session = await composio.create('user_123');
   *
   * const stream = chat({
   *   adapter: openaiText('gpt-5.5'),
   *   messages: [{ role: 'user', content: 'Star composiohq/composio on GitHub' }],
   *   threadId: 'thread_1',
   *   tools: await session.tools(),
   * });
   * ```
   */
  constructor() {
    super();
  }

  /**
   * Wraps a Composio tool as a TanStack AI server tool.
   *
   * The tool keeps its slug as its name and declares its input schema as JSON
   * Schema. When the model calls it, the arguments are validated against that
   * schema and run through Composio for the user or session that produced the
   * tool. The Composio response is the tool result the model sees.
   *
   * @param tool - The Composio tool to wrap
   * @param executeTool - Executes the tool through Composio
   * @returns The wrapped TanStack AI tool
   */
  wrapTool(tool: Tool, executeTool: ExecuteToolFn): TanStackAITool {
    const source = prepareJsonSchemaObjectPolicy(tool.inputParameters ?? EMPTY_OBJECT_SCHEMA);
    const validator = jsonSchemaToZod(source as JsonSchema);
    // Invalid arguments throw here, before anything reaches Composio. Models
    // occasionally emit tool input as a JSON string rather than an object (issue #2406).
    const parseArguments = async (args: unknown) =>
      (await validator.parseAsync(normalizeToolArguments(args, tool.slug))) as Record<
        string,
        unknown
      >;

    return this.serverTool(tool, source, async args =>
      executeTool(tool.slug, await parseArguments(args))
    );
  }

  /**
   * Wraps Composio tools as TanStack AI server tools.
   *
   * @param tools - The Composio tools to wrap
   * @param executeTool - Executes the tools through Composio
   * @returns The wrapped tools, in the same order
   */
  wrapTools(tools: Tool[], executeTool: ExecuteToolFn): TanStackAIToolCollection {
    return tools.map(tool => this.wrapTool(tool, executeTool));
  }

  /**
   * Builds the TanStack server tool for a Composio tool around the function
   * that handles each call.
   *
   * The declared schema passes to TanStack as plain JSON Schema, so it reaches
   * the model adapter unchanged. A Composio call can write to an external
   * system, so hosts must not run it again after a crash cut the run between
   * the call and its result.
   */
  private serverTool(
    tool: Tool,
    source: Record<string, unknown>,
    handleCall: ToolCallHandler
  ): TanStackAITool {
    return toolDefinition({
      name: tool.slug,
      description: tool.description ?? '',
      inputSchema: deduplicateJsonSchemaRequiredArrays(source) as JSONSchema,
      replay: 'never',
    }).server(handleCall);
  }
}

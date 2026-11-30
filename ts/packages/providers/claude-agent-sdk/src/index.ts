import {
  prepareJsonSchemaObjectPolicy,
  schemaChildPosition,
  type SchemaPosition,
} from '@composio/json-schema-to-zod/schema-policy';
/**
 * Claude Agents Provider
 * To be used with the Claude Agent SDK (@anthropic-ai/claude-agent-sdk)
 *
 * This provider enables integration with Claude Code Agents SDK,
 * allowing Composio tools to be used as MCP tools within Claude agents.
 *
 * @packageDocumentation
 * @module providers/claude-agents
 */
import {
  BaseAgenticProvider,
  Tool,
  ExecuteToolFn,
  McpUrlResponse,
  McpServerGetResponse,
  normalizeToolArguments,
  JsonSchemaToZodError,
} from '@composio/core';
import { jsonSchemaToZod, type JsonSchema } from '@composio/json-schema-to-zod/v4';
import { z, type ZodType } from 'zod/v4';
import {
  tool as sdkTool,
  type Options as ClaudeAgentOptions,
} from '@anthropic-ai/claude-agent-sdk';

// MCP's schema document permits only object schemas in property slots.
// These equivalent object forms preserve boolean assertions on the wire.
const mcpSchemaDocument = (value: unknown, position: SchemaPosition = 'schema'): unknown => {
  if (position === 'schema' && typeof value === 'boolean') return value ? {} : { not: {} };
  if (typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value))
    return value.map(entry =>
      mcpSchemaDocument(entry, position === 'schema-array' ? 'schema' : 'value')
    );
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      key === 'additionalProperties' && typeof entry === 'boolean'
        ? entry
        : mcpSchemaDocument(entry, schemaChildPosition(position, key, entry)),
    ])
  );
};

/**
 * Builds the Zod v4 schema the SDK registers. The SDK renders it as the tool's
 * JSON Schema with `z.toJSONSchema`, and the v4 builder forwards `format`,
 * `contentEncoding`, `contentMediaType`, and `type: "integer"` into the
 * schema's metadata, so those keywords reach the model. It accepts and rejects
 * the same values as the v3 builder behind `jsonSchemaToZodSchema`.
 */
const toInputSchema = (schema: Record<string, unknown>): { model: ZodType; validator: ZodType } => {
  try {
    const document = mcpSchemaDocument(schema) as Record<string, unknown>;
    // Older bundled Zod exporters read registry metadata rather than the
    // source hook. Attach the final declaration after structural conversion.
    const validator = jsonSchemaToZod(document as JsonSchema);
    // MCP requires an object model even when the source combines object
    // assertions through an intersection. Keep that native object boundary
    // and validate the complete document before the handler receives it.
    const model = z
      .object({})
      .catchall(z.unknown())
      .superRefine((value, context) => {
        const result = validator.safeParse(value);
        if (!result.success) {
          for (const issue of result.error.issues)
            context.addIssue({ code: 'custom', message: issue.message, path: issue.path });
        }
      })
      // The catchall preserves arguments at runtime. Its emitted empty schema
      // must not mark every key evaluated when the source omits this keyword.
      .meta({ additionalProperties: undefined, ...document });
    return { model, validator };
  } catch (error) {
    const detail = error instanceof Error ? `: ${error.message}` : '';
    throw new JsonSchemaToZodError(`Failed to convert JSON Schema to Zod Schema${detail}`, {
      cause: error,
    });
  }
};

/**
 * Type for a single Claude Agent SDK MCP tool definition
 */
export type ClaudeAgentTool = ReturnType<typeof sdkTool>;

/**
 * Type for a collection of Claude Agent SDK MCP tools
 */
export type ClaudeAgentToolCollection = ClaudeAgentTool[];

/**
 * Provider for integrating Composio tools with Claude Code Agents SDK.
 *
 * This provider wraps Composio tools as MCP tools that can be used with
 * the Claude Agent SDK's `query()` function via the `mcpServers` option.
 *
 * @example
 * ```typescript
 * import { Composio } from '@composio/core';
 * import { ClaudeAgentSDKProvider } from '@composio/claude-agent-sdk';
 * import { query, createSdkMcpServer } from '@anthropic-ai/claude-agent-sdk';
 *
 * const composio = new Composio({
 *   apiKey: process.env.COMPOSIO_API_KEY,
 *   provider: new ClaudeAgentSDKProvider(),
 * });
 *
 * // Get tools and create MCP server config using claude-agent-sdk's `createSdkMcpServer`
 * const tools = await composio.tools.get('default', 'GMAIL_SEND_EMAIL');
 * const mcpServer = createSdkMcpServer({
 *   name: 'composio',
 *   version: '1.0.0',
 *   tools,
 * });
 *
 * // Use with Claude Agent SDK
 * for await (const message of query({
 *   prompt: 'Send an email',
 *   options: {
 *     mcpServers: { composio: mcpServer },
 *   },
 * })) {
 *   console.log(message);
 * }
 * ```
 */
export class ClaudeAgentSDKProvider extends BaseAgenticProvider<
  ClaudeAgentToolCollection,
  ClaudeAgentTool,
  McpServerGetResponse
> {
  readonly name = 'claude-agent-sdk';

  /**
   * Wraps a Composio tool as a Claude Agent SDK MCP tool.
   *
   * @param composioTool - The Composio tool to wrap
   * @param executeTool - Function to execute the tool
   * @returns A Claude Agent SDK MCP tool definition
   *
   * @example
   * ```typescript
   * const composioTool = {
   *   slug: 'GMAIL_SEND_EMAIL',
   *   description: 'Send an email via Gmail',
   *   inputParameters: {
   *     type: 'object',
   *     properties: {
   *       to: { type: 'string', description: 'Recipient email' },
   *       subject: { type: 'string', description: 'Email subject' },
   *       body: { type: 'string', description: 'Email body' },
   *     },
   *     required: ['to', 'subject', 'body'],
   *   },
   * };
   *
   * const mcpTool = provider.wrapTool(composioTool, executeFn);
   * ```
   */
  wrapTool(composioTool: Tool, executeTool: ExecuteToolFn): ClaudeAgentTool {
    // Register the complete object schema rather than its raw property shape. A raw shape is only
    // the per-property map, so every root-level constraint — `additionalProperties`, whether
    // boolean or schema-valued, and `patternProperties` — is structurally unrepresentable and gets
    // dropped at registration. The SDK then silently strips unknown keys instead of rejecting them,
    // and free-form roots lose the content they exist to carry.
    //
    // A tool with no input parameters stays closed: the fallback spells out
    // `additionalProperties: false`, because a bare `properties: {}` is now an open object.
    const { model: inputZodSchema, validator } = toInputSchema(
      prepareJsonSchemaObjectPolicy(
        composioTool.inputParameters ?? {
          type: 'object',
          properties: {},
          additionalProperties: false,
        }
      )
    );

    // The SDK runtime accepts a complete schema, but `tool()` only exposes the raw-shape type, and
    // that generic signature also makes the handler argument instantiate excessively deep (TS2589).
    // Narrow it to a concrete, monomorphic signature once, instead of scattering casts at the call.
    const defineTool = sdkTool as unknown as (
      name: string,
      description: string,
      inputSchema: ZodType,
      handler: (
        args: Record<string, unknown>
      ) => Promise<{ content: Array<{ type: 'text'; text: string }> }>
    ) => ClaudeAgentTool;

    return defineTool(
      composioTool.slug,
      composioTool.description ?? `Execute ${composioTool.slug}`,
      inputZodSchema,
      async args => {
        try {
          // Models occasionally emit tool input as a JSON string rather than an object (issue #2406).
          const result = await executeTool(
            composioTool.slug,
            (await validator.parseAsync(normalizeToolArguments(args, composioTool.slug))) as Record<
              string,
              unknown
            >
          );
          return {
            content: [
              {
                type: 'text' as const,
                text: typeof result === 'string' ? result : (JSON.stringify(result) ?? ''),
              },
            ],
          };
        } catch (error) {
          return {
            content: [
              {
                type: 'text' as const,
                text: JSON.stringify({
                  successful: false,
                  error: error instanceof Error ? error.message : String(error),
                  data: null,
                }),
              },
            ],
          };
        }
      }
    );
  }

  /**
   * Wraps multiple Composio tools as Claude Agent SDK MCP tools.
   *
   * @param tools - Array of Composio tools to wrap
   * @param executeTool - Function to execute the tools
   * @returns Array of Claude Agent SDK MCP tool definitions
   *
   * @example
   * ```typescript
   * const tools = await composio.tools.get('default', ['GMAIL_SEND_EMAIL', 'SLACK_POST_MESSAGE']);
   * const mcpTools = provider.wrapTools(tools, composio.tools.execute);
   * ```
   */
  wrapTools(tools: Tool[], executeTool: ExecuteToolFn): ClaudeAgentToolCollection {
    return tools.map(tool => this.wrapTool(tool, executeTool));
  }

  /**
   * Transform MCP URL response into standard format.
   *
   * @param data - The MCP URL response data
   * @returns Standard MCP server response format
   */
  wrapMcpServerResponse(data: McpUrlResponse): McpServerGetResponse {
    return data.map(item => ({
      url: new URL(item.url),
      name: item.name,
    })) as McpServerGetResponse;
  }
}

/**
 * Re-export useful types from Claude Agent SDK for convenience
 */
export type { ClaudeAgentOptions };

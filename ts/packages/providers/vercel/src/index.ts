import { prepareJsonSchemaObjectPolicy } from '@composio/json-schema-to-zod/schema-policy';
import { jsonSchemaToZod, type JsonSchema } from '@composio/json-schema-to-zod';
/**
 * Vercel AI Provider
 * To be used with the Vercel AI SDK
 *
 * Author: Musthaq Ahamad <musthaq@composio.dev>
 * Legacy Reference: https://github.com/ComposioHQ/composio/blob/master/js/src/frameworks/vercel.ts
 *
 * This provider provides a set of tools for interacting with Vercel AI SDK.
 *
 * @packageDocumentation
 * @module providers/vercel
 */
import {
  BaseAgenticProvider,
  Tool,
  ExecuteToolFn,
  McpUrlResponse,
  McpServerGetResponse,
  deduplicateJsonSchemaRequiredArrays,
  toStrictJsonSchema,
  logger,
  normalizeToolArguments,
  omitNullToolArguments,
} from '@composio/core';
import type { StrictJsonSchemaResult } from '@composio/core';
import type { ToolSet as VercelToolSet, Tool as VercelTool } from 'ai';
import { jsonSchema, tool } from 'ai';

type AiJsonSchema = Parameters<typeof jsonSchema>[0];

/**
 * The AI SDK schema for a tool input: the model is shown `schema` itself, and
 * tool-call arguments are validated with the Zod schema built from it.
 */
const toolInputSchema = (schema: Record<string, unknown>) => {
  const validator = jsonSchemaToZod(schema as JsonSchema);

  return jsonSchema(schema as AiJsonSchema, {
    validate: async value => {
      const result = await validator.safeParseAsync(value);

      return result.success
        ? { success: true, value: result.data }
        : { success: false, error: result.error };
    },
  });
};

export type VercelToolCollection = VercelToolSet;
export class VercelProvider extends BaseAgenticProvider<
  VercelToolCollection,
  VercelTool,
  McpServerGetResponse
> {
  readonly name = 'vercel';
  private strict: boolean | null;
  /**
   * Creates a new instance of the VercelProvider.
   *
   * This provider enables integration with the Vercel AI SDK,
   * allowing Composio tools to be used with Vercel AI applications.
   *
   * @example
   * ```typescript
   * // Initialize the Vercel provider
   * const provider = new VercelProvider();
   *
   * // Use with Composio
   * const composio = new Composio({
   *   apiKey: 'your-api-key',
   *   provider: new VercelProvider()
   * });
   *
   * // Use the provider to wrap tools for Vercel AI SDK
   * const vercelTools = provider.wrapTools(composioTools, composio.tools.execute);
   * ```
   *
   * @param options.strict - Rewrites each tool's input schema into the form
   * OpenAI strict mode accepts, and validates tool-call arguments against it.
   * It does not set the AI SDK's per-tool `strict` flag, so the model provider
   * does not enforce the schema. Anthropic strict mode rejects requests with
   * typical sets of rewritten tools; see the README.
   */
  constructor({ strict = false }: { strict?: boolean } = {}) {
    super();
    this.strict = strict;
  }

  /**
   * Wraps a Composio tool in a Vercel AI SDK tool format.
   *
   * This method transforms a Composio tool definition into the format
   * expected by Vercel's AI SDK for function calling.
   *
   * @param {ComposioTool} composioTool - The Composio tool to wrap
   * @param {ExecuteToolFn} executeTool - Function to execute the tool
   * @returns {VercelTool} The wrapped Vercel tool
   *
   * @example
   * ```typescript
   * // Wrap a single tool for use with Vercel AI SDK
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
   * // Create a Vercel tool using the provider
   * const vercelTool = provider.wrapTool(
   *   composioTool,
   *   composio.tools.execute
   * );
   *
   * // Use with Vercel AI SDK
   * import { StreamingTextResponse, Message } from 'ai';
   * import { OpenAI } from 'openai';
   *
   * export async function POST(req: Request) {
   *   const { messages } = await req.json();
   *   const openai = new OpenAI();
   *
   *   const response = await openai.chat.completions.create({
   *     model: 'gpt-4',
   *     messages,
   *     tools: [vercelTool]
   *   });
   *
   *   return new StreamingTextResponse(response.choices[0].message);
   * }
   * ```
   */
  wrapTool(composioTool: Tool, executeTool: ExecuteToolFn): VercelTool {
    const inputParams = composioTool.inputParameters
      ? prepareJsonSchemaObjectPolicy(composioTool.inputParameters)
      : undefined;

    // Canonicalize required arrays at the vendor-schema emission boundary.
    let parameters: Record<string, unknown> = deduplicateJsonSchemaRequiredArrays(
      (inputParams ?? {}) as Record<string, unknown>
    );
    // Under strict mode optional parameters are emitted as required-nullable,
    // so a `null` the tool's own schema does not accept means "omitted".
    let strictResult: StrictJsonSchemaResult | undefined;

    if (this.strict && inputParams) {
      // Structured outputs enforce their contract at every depth: all
      // properties required, closed objects, no annotation keywords. The
      // strict rewrite keeps every parameter (optional ones become nullable)
      // and reports constructs it cannot express; such a tool keeps its
      // original schema rather than a narrower one.
      const strict = toStrictJsonSchema(composioTool.inputParameters!);

      if (strict.unsupported.length > 0) {
        const reasons = strict.unsupported
          .map(entry => `${entry.path || '<root>'}: ${entry.keyword} (${entry.detail})`)
          .join('; ');

        logger.warn(
          `VercelProvider: tool "${composioTool.slug}" keeps its non-strict schema because it cannot be expressed as strict structured outputs: ${reasons}`
        );
      } else {
        if (strict.totalChanges > 0) {
          logger.debug(
            `VercelProvider: strict mode rewrote ${strict.totalChanges} node(s) of tool "${composioTool.slug}": ${strict.changes
              .map(change => `${change.path}: ${change.reason}`)
              .join('; ')}`
          );
        }

        parameters = strict.schema;
        strictResult = strict;
      }
    }

    // Keep the declaration intact; the owned validator resolves references
    // without changing the schema the model receives.
    const inputSchema = toolInputSchema(parameters);
    const sourceValidator = jsonSchemaToZod((inputParams ?? {}) as JsonSchema);

    return tool({
      description: composioTool.description,
      inputSchema,

      execute: async params => {
        // Models occasionally emit tool input as a JSON string rather than an object (issue #2406).
        const normalized = normalizeToolArguments(params, composioTool.slug);

        return await executeTool(
          composioTool.slug,
          await sourceValidator.parseAsync(
            strictResult
              ? omitNullToolArguments(normalized, strictResult.source, strictResult.placeholders)
              : normalized
          )
        );
      },
    });
  }

  /**
   * Wraps a list of Composio tools as a Vercel AI SDK tool collection.
   *
   * This method transforms multiple Composio tool definitions into the format
   * expected by Vercel's AI SDK for function calling, organizing them
   * into a dictionary keyed by tool slug.
   *
   * @param {ComposioTool[]} tools - Array of Composio tools to wrap
   * @param {ExecuteToolFn} executeTool - Function to execute the tools
   * @returns {VercelToolCollection} Dictionary of wrapped tools in Vercel AI SDK format
   *
   * @example
   * ```typescript
   * // Wrap multiple tools for use with Vercel AI SDK
   * const composioTools = [
   *   {
   *     slug: 'SEARCH_TOOL',
   *     description: 'Search for information',
   *     inputParameters: {
   *       type: 'object',
   *       properties: {
   *         query: { type: 'string' }
   *       },
   *       required: ['query']
   *     }
   *   },
   *   {
   *     slug: 'WEATHER_TOOL',
   *     description: 'Get weather information',
   *     inputParameters: {
   *       type: 'object',
   *       properties: {
   *         location: { type: 'string' }
   *       },
   *       required: ['location']
   *     }
   *   }
   * ];
   *
   * // Create Vercel tools using the provider
   * const vercelTools = provider.wrapTools(
   *   composioTools,
   *   composio.tools.execute
   * );
   *
   * // Use with Vercel AI SDK in a Next.js API route
   * import { StreamingTextResponse } from 'ai';
   * import { OpenAI } from 'openai';
   *
   * export async function POST(req: Request) {
   *   const { messages } = await req.json();
   *   const openai = new OpenAI();
   *
   *   const response = await openai.chat.completions.create({
   *     model: 'gpt-4',
   *     messages,
   *     tools: Object.values(vercelTools)
   *   });
   *
   *   return new StreamingTextResponse(response.choices[0].message);
   * }
   * ```
   */
  wrapTools(tools: Tool[], executeTool: ExecuteToolFn): VercelToolCollection {
    return tools.reduce((acc, tool) => {
      acc[tool.slug] = this.wrapTool(tool, executeTool);
      return acc;
    }, {} as VercelToolCollection);
  }

  /**
   * Transform an MCP URL response into the Vercel provider's format.
   * Vercel uses the standard MCP server response shape, mapping each
   * entry to an object with a `URL` instance and its name.
   *
   * @param data - The MCP URL response data
   * @returns Standard MCP server response format
   */
  wrapMcpServerResponse(data: McpUrlResponse): McpServerGetResponse {
    // Vercel uses the standard format
    return data.map(item => ({
      url: new URL(item.url),
      name: item.name,
    })) as McpServerGetResponse;
  }
}

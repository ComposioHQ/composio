import { prepareJsonSchemaObjectPolicy } from '@composio/json-schema-to-zod/schema-policy';
import { jsonSchemaToZod, type JsonSchema } from '@composio/json-schema-to-zod';
import {
  BaseAgenticProvider,
  type ExecuteToolFn,
  type McpServerGetResponse,
  type McpUrlResponse,
  deduplicateJsonSchemaRequiredArrays,
  logger,
  normalizeToolArguments,
  omitNullToolArguments,
  toStrictJsonSchema,
  type StrictJsonSchemaResult,
  toolCallTargets,
  type Tool,
  type ToolExecuteResponse,
} from '@composio/core';
import type { JsonObject } from 'eve/events';
import { type ToolDefinition, defineTool } from 'eve/tools';
import { type ApprovalContext, steered } from 'eve/tools/approval';
import { applyHooks, type EveProviderHooks } from './hooks';

export type EveTool = ToolDefinition<Record<string, unknown>, ToolExecuteResponse>;
export type EveToolCollection = Record<string, EveTool>;
export type EveNeedsApproval = (
  tool: Tool,
  context: ApprovalContext<Record<string, unknown>>
) => boolean;

// Composio tools run on the session's connected accounts, not on eve
// connections, so eve cannot tell on its own that a steered turn reaches the
// caller's credentials.
const askCallerWhenSteered = steered<Record<string, unknown>>();

type EveInputContract = {
  schema: JsonObject;
  /** Set when `schema` is a strict projection, whose null placeholders must be dropped. */
  projection?: StrictJsonSchemaResult;
};

const toEveInputSchema = (tool: Tool, strict?: boolean): EveInputContract => {
  const params = deduplicateJsonSchemaRequiredArrays(
    prepareJsonSchemaObjectPolicy(
      tool.inputParameters ?? { type: 'object', properties: {}, additionalProperties: false }
    )
  );

  if (!strict) return { schema: params as JsonObject };

  const result = toStrictJsonSchema(tool.inputParameters ?? params);

  if (result.unsupported.length > 0) {
    const reasons = result.unsupported
      .map(entry => `${entry.path || '<root>'}: ${entry.keyword} (${entry.detail})`)
      .join('; ');

    logger.warn(
      `EveProvider: tool ${JSON.stringify(tool.slug)} keeps its non-strict schema because its schema cannot be expressed as strict structured outputs: ${reasons}`
    );
    return { schema: params as JsonObject };
  }

  // SAFETY: the projection only rewrites the tool's JSON Schema, so it is still a JSON object.
  return { schema: result.schema as JsonObject, projection: result };
};

/** Require approval for direct calls and matching entries inside a multi-execute call. */
export const requireApprovalForTools = (...toolSlugs: string[]): EveNeedsApproval => {
  const protectedSlugs = new Set(toolSlugs.map(slug => slug.toUpperCase()));

  return (tool, context) =>
    protectedSlugs.has(tool.slug.toUpperCase()) ||
    toolCallTargets(tool.slug, context.toolInput ?? {}).some(
      // Only the listed slugs need approval, so unreadable batch entries do not.
      target => target.kind !== 'malformed' && protectedSlugs.has(target.slug)
    );
};

export interface EveProviderOptions {
  strict?: boolean;
  hooks?: EveProviderHooks;
  needsApproval?: EveNeedsApproval;
}

export class EveProvider extends BaseAgenticProvider<
  EveToolCollection,
  EveTool,
  McpServerGetResponse
> {
  readonly name = 'eve';

  constructor(private readonly options: EveProviderOptions = {}) {
    super();
  }

  wrapTool(tool: Tool, executeTool: ExecuteToolFn): EveTool {
    return this.wrapTools([tool], executeTool)[tool.slug];
  }

  wrapTools(tools: Tool[], executeTool: ExecuteToolFn): EveToolCollection {
    return Object.fromEntries(
      tools.map(tool => [tool.slug, this.defineEveTool(tool, executeTool)])
    );
  }

  wrapMcpServerResponse(data: McpUrlResponse): McpServerGetResponse {
    return data.map(item => ({ url: new URL(item.url), name: item.name })) as McpServerGetResponse;
  }

  private defineEveTool(tool: Tool, executeTool: ExecuteToolFn): EveTool {
    const { hooks = {}, needsApproval, strict } = this.options;
    const inputContract = toEveInputSchema(tool, strict);
    const validator = jsonSchemaToZod(
      prepareJsonSchemaObjectPolicy(tool.inputParameters ?? inputContract.schema) as JsonSchema
    );

    return defineTool<Record<string, unknown>, ToolExecuteResponse>({
      description: tool.description ?? tool.name,
      inputSchema: inputContract.schema,
      approval: async context =>
        (await askCallerWhenSteered(context)) ?? needsApproval?.(tool, context),
      execute: async (input, context) =>
        applyHooks(
          hooks,
          tool.slug,
          // SAFETY: the arguments are a record, and validation only fills in its defaults.
          (await validator.parseAsync(
            inputContract.projection
              ? omitNullToolArguments(
                  normalizeToolArguments(input, tool.slug),
                  inputContract.projection.source,
                  inputContract.projection.plan
                )
              : normalizeToolArguments(input, tool.slug)
          )) as Record<string, unknown>,
          executeTool,
          context
        ),
    });
  }
}

import { prepareJsonSchemaObjectPolicy } from '@composio/json-schema-to-zod/schema-policy';
import { jsonSchemaToZod, type JsonSchema } from '@composio/json-schema-to-zod';
/**
 * Mastra Provider
 *
 * This provider provides a set of tools for interacting with Mastra.ai
 *
 * @packageDocumentation
 * @module providers/mastra
 */
import {
  BaseAgenticProvider,
  Tool,
  ExecuteToolFn,
  McpUrlResponse,
  dereferenceJsonSchema,
  logger,
  omitNullToolArguments,
  toStrictJsonSchema,
  telemetry,
  type UnresolvedRefReason,
  normalizeToolArguments,
  deduplicateJsonSchemaRequiredArrays,
} from '@composio/core';
import type { StrictJsonSchemaResult } from '@composio/core';
import { applyCompatLayer, type StandardSchemaWithJSON } from '@mastra/schema-compat';
import { createTool } from '@mastra/core/tools';
import { relaxOutputSchema } from './relax-output-schema';

/** Use Mastra's public Standard Schema boundary to retain the complete declaration. */
const inputContract = (schema: Record<string, unknown>): StandardSchemaWithJSON => {
  const validator = jsonSchemaToZod(schema as JsonSchema);

  return {
    '~standard': {
      version: 1,
      vendor: 'composio',
      validate: value => {
        const result = validator.safeParse(value);

        return result.success
          ? { value: result.data }
          : { issues: result.error.issues.map(({ message, path }) => ({ message, path })) };
      },
      jsonSchema: {
        input: () => structuredClone(schema),
        output: () => structuredClone(schema),
      },
    },
  };
};

export type MastraTool = ReturnType<typeof createTool>;

export interface MastraToolCollection {
  [key: string]: MastraTool;
}

export interface MastraUrlMap {
  [name: string]: { url: string };
}

export class MastraProvider extends BaseAgenticProvider<
  MastraToolCollection,
  MastraTool,
  MastraUrlMap
> {
  readonly name = 'mastra';
  private strict: boolean | null;
  // Tracks the (toolSlug, ref) pairs we've already warned about, so wrapping
  // the same tool many times during a single SDK session does not flood the
  // logs. Reset is only via constructing a new provider.
  private warnedDanglingRefs = new Set<string>();

  /**
   * Creates a new instance of the MastraProvider.
   *
   * This provider enables integration with the Mastra AI SDK,
   * allowing Composio tools to be used with Mastra AI applications.
   *
   * @param param0
   * @param param0.strict - Whether to use strict mode for tool execution
   * @returns A new instance of the MastraProvider
   *
   * @example
   * ```typescript
   * import { Composio } from '@composio/core';
   * import { MastraProvider } from '@composio/mastra';
   *
   * const composio = new Composio({
   *   apiKey: 'your-composio-api-key',
   *   provider: new MastraProvider(),
   * });
   * ```
   */
  constructor({ strict = false }: { strict?: boolean } = {}) {
    super();
    this.strict = strict;
  }

  /**
   * Transform an MCP URL response into the Mastra provider's format.
   * Mastra expects a URL map keyed by server name, so each entry is
   * reduced into an object of `{ [name]: { url } }`.
   *
   * @param data - The MCP URL response data
   * @returns The MCP servers as a Mastra URL map
   */
  wrapMcpServerResponse(data: McpUrlResponse): MastraUrlMap {
    // Transform to Mastra's URL map format
    return data.reduce((acc: MastraUrlMap, item) => {
      acc[item.name] = { url: item.url };
      return acc;
    }, {});
  }

  wrapTool(tool: Tool, executeTool: ExecuteToolFn): MastraTool {
    const inputParams = tool.inputParameters
      ? prepareJsonSchemaObjectPolicy(tool.inputParameters)
      : undefined;

    // Strict mode applies OpenAI's structured-output contract at every
    // depth: all properties required, closed objects, optional properties
    // widened to accept null instead of being dropped. Tools whose schema
    // strict mode cannot express keep their original schema.
    let parameters: Record<string, unknown> | undefined = inputParams as
      Record<string, unknown> | undefined;
    let strictResult: StrictJsonSchemaResult | undefined;

    if (this.strict && inputParams) {
      const strict = toStrictJsonSchema(tool.inputParameters!);

      if (strict.unsupported.length > 0) {
        const reasons = strict.unsupported
          .map(entry => `${entry.path || '<root>'}: ${entry.keyword} (${entry.detail})`)
          .join('; ');

        logger.warn(
          `[composio/mastra] Tool ${JSON.stringify(tool.slug)} keeps its non-strict schema because it cannot be expressed as strict structured outputs: ${reasons}`
        );
      } else {
        parameters = strict.schema;
        strictResult = strict;
      }
    }

    const onReplace = (ref: string, reason: UnresolvedRefReason) =>
      this.warnDanglingRefOnce(tool, ref, reason);

    const declaration = deduplicateJsonSchemaRequiredArrays(parameters ?? {});
    const inputSchema = inputContract(declaration);
    const sourceValidator = jsonSchemaToZod((inputParams ?? {}) as JsonSchema);
    // Relax the output schema before compiling it: Composio's API-supplied
    // output schemas are strict (non-nullable primitives, additionalProperties
    // false), but third-party APIs return `null` for unset optional fields and
    // sometimes extra keys. Mastra validates results against this schema and
    // drops mismatching data, so without this every such response is truncated.
    // See https://github.com/ComposioHQ/composio/issues/3047.
    const outputSchema = applyCompatLayer({
      schema: relaxOutputSchema(
        dereferenceJsonSchema(tool.outputParameters ?? {}, {
          onUnresolved: 'sentinel',
          onReplace,
        })
      ),
      compatLayers: [],
      mode: 'jsonSchema',
    });
    const mastraTool = createTool({
      id: tool.slug,
      description: tool.description ?? '',
      inputSchema,
      outputSchema,
      execute: async (inputData, _context) => {
        // Models occasionally emit tool input as a JSON string rather than an object (issue #2406).
        const normalized = normalizeToolArguments(inputData, tool.slug);
        // Under strict mode optional parameters are emitted as required-nullable,
        // so a null the tool's own schema does not accept means "omitted".
        const result = await executeTool(
          tool.slug,
          // SAFETY: the schema describes an object, so a value that passes it is a record.
          (await sourceValidator.parseAsync(
            strictResult
              ? omitNullToolArguments(normalized, strictResult.source, strictResult.placeholders)
              : normalized
          )) as Record<string, unknown>
        );

        return result;
      },
    });
    // Mastra retries failed validation after deleting null-valued arguments.
    // Validate the original call before that retry can erase a rejected value.
    const invoke = mastraTool.execute!;

    mastraTool.execute = async (input, context) => {
      const normalized = normalizeToolArguments(input, tool.slug);

      await sourceValidator.parseAsync(
        strictResult
          ? omitNullToolArguments(normalized, strictResult.source, strictResult.placeholders)
          : normalized
      );
      return invoke(input, context);
    };
    return mastraTool;
  }

  wrapTools(tools: Tool[], executeTool: ExecuteToolFn): MastraToolCollection {
    return tools.reduce((acc, tool) => {
      acc[tool.slug] = this.wrapTool(tool, executeTool);
      return acc;
    }, {} as MastraToolCollection);
  }

  private warnDanglingRefOnce(tool: Tool, ref: string, reason: UnresolvedRefReason): void {
    const key = `${tool.slug}::${ref}`;

    if (this.warnedDanglingRefs.has(key)) return;

    this.warnedDanglingRefs.add(key);
    const toolkitSlug = tool.toolkit?.slug ?? 'unknown';

    // `tool.slug`, `toolkitSlug`, and `ref` originate from the upstream API
    // schema. Quoting via `JSON.stringify` neutralizes embedded newlines /
    // ANSI escape sequences / control bytes that would otherwise forge log
    // lines or corrupt terminals (CWE-117).
    logger.warn(
      `[composio/mastra] Tool ${JSON.stringify(tool.slug)} ` +
        `(toolkit ${JSON.stringify(toolkitSlug)}) declares ` +
        `$ref ${JSON.stringify(ref)} but no matching $defs/definitions entry ` +
        `(${reason}). Falling back to a permissive object schema for this ` +
        `branch — the wrapped Mastra tool will validate this property loosely. ` +
        `Tracked in https://github.com/ComposioHQ/composio/issues/3307.`
    );
    // Fire-and-forget aggregate signal so the Composio team can prioritize the
    // upstream API fix from real data. `telemetry.sendMetric` short-circuits
    // when `COMPOSIO_DISABLE_TELEMETRY=true` and swallows network errors.
    void telemetry.sendMetric([
      {
        functionName: 'composio.mastra.wrapTool.danglingRef',
        timestamp: Date.now() / 1000,
        props: { toolSlug: tool.slug, toolkitSlug, ref, reason },
        metadata: { provider: 'mastra' },
      },
    ]);
  }
}

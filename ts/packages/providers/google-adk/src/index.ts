/**
 * Google ADK Provider
 *
 * Wraps Composio tools as `FunctionTool`s for the Agent Development Kit for
 * TypeScript (`@google/adk`).
 *
 * Reference: https://google.github.io/adk-docs/
 *
 * @packageDocumentation
 * @module providers/google-adk
 */
import { prepareJsonSchemaObjectPolicy } from '@composio/json-schema-to-zod/schema-policy';
import { jsonSchemaToZod, type JsonSchema } from '@composio/json-schema-to-zod';
import {
  BaseAgenticProvider,
  type ExecuteToolFn,
  type McpServerGetResponse,
  type Tool,
  deduplicateJsonSchemaRequiredArrays,
  ensureObjectTypeOnProperties,
  normalizeToolArguments,
} from '@composio/core';
import { FunctionTool } from '@google/adk';

/** A Composio tool wrapped for Google ADK. */
export type GoogleAdkTool = FunctionTool;

/** The tools a `GoogleAdkProvider` returns, ready for an ADK agent's `tools` list. */
export type GoogleAdkToolCollection = GoogleAdkTool[];

type FunctionDeclaration = ReturnType<FunctionTool['_getDeclaration']>;

const EMPTY_OBJECT_SCHEMA = { type: 'object', properties: {}, required: [] };

/**
 * A `FunctionTool` that declares its parameters as JSON Schema.
 *
 * `FunctionTool` only declares `parameters`, the OpenAPI subset Gemini
 * validates strictly, which rejects keywords Composio schemas carry such as
 * `const` and `examples`. `parametersJsonSchema` accepts them. ADK applies no
 * schema of its own to the arguments, so every key the model sends, including
 * the free-form keys an `additionalProperties` schema allows, reaches Composio.
 */
class ComposioFunctionTool extends FunctionTool {
  private readonly declaration: FunctionDeclaration;

  constructor(
    declaration: FunctionDeclaration & { name: string },
    execute: (input: unknown) => Promise<unknown>
  ) {
    super({ name: declaration.name, description: declaration.description ?? '', execute });
    this.declaration = declaration;
  }

  override _getDeclaration(): FunctionDeclaration {
    return this.declaration;
  }
}

export class GoogleAdkProvider extends BaseAgenticProvider<
  GoogleAdkToolCollection,
  GoogleAdkTool,
  McpServerGetResponse
> {
  readonly name = 'google-adk';

  /**
   * Creates a provider that wraps Composio tools for Google ADK agents.
   *
   * @example
   * ```typescript
   * import { Composio } from '@composio/core';
   * import { GoogleAdkProvider } from '@composio/google-adk';
   * import { LlmAgent } from '@google/adk';
   *
   * const composio = new Composio({ provider: new GoogleAdkProvider() });
   * const session = await composio.create('user_123');
   *
   * const agent = new LlmAgent({
   *   name: 'assistant',
   *   model: 'gemini-4-neon',
   *   instruction: 'Use Composio tools to take action.',
   *   tools: await session.tools(),
   * });
   * ```
   */
  constructor() {
    super();
  }

  /**
   * Wraps a Composio tool as an ADK `FunctionTool`.
   *
   * The tool keeps its slug as its name and declares its input schema as JSON
   * Schema. When the agent calls it, the arguments go to `executeTool`, which
   * runs the tool for the user or session that produced it, and the Composio
   * response becomes the function response the model sees.
   *
   * @param tool - The Composio tool to wrap
   * @param executeTool - Executes the tool through Composio
   * @returns The wrapped ADK tool
   */
  wrapTool(tool: Tool, executeTool: ExecuteToolFn): GoogleAdkTool {
    const source = prepareJsonSchemaObjectPolicy(tool.inputParameters ?? EMPTY_OBJECT_SCHEMA);
    const parametersJsonSchema = ensureObjectTypeOnProperties(
      deduplicateJsonSchemaRequiredArrays(source)
    );
    const validator = jsonSchemaToZod(source as JsonSchema);

    return new ComposioFunctionTool(
      {
        name: tool.slug,
        description: tool.description ?? '',
        parametersJsonSchema: { ...parametersJsonSchema, type: 'object' },
      },
      // Models occasionally emit tool input as a JSON string rather than an object (issue #2406).
      async input =>
        executeTool(
          tool.slug,
          (await validator.parseAsync(normalizeToolArguments(input, tool.slug))) as Record<
            string,
            unknown
          >
        )
    );
  }

  /**
   * Wraps Composio tools as ADK `FunctionTool`s.
   *
   * @param tools - The Composio tools to wrap
   * @param executeTool - Executes the tools through Composio
   * @returns The wrapped tools, in the same order
   */
  wrapTools(tools: Tool[], executeTool: ExecuteToolFn): GoogleAdkToolCollection {
    return tools.map(tool => this.wrapTool(tool, executeTool));
  }
}

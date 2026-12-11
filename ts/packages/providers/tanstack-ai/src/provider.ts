import { prepareJsonSchemaObjectPolicy } from '@composio/json-schema-to-zod/schema-policy';
import { jsonSchemaToZod, type JsonSchema } from '@composio/json-schema-to-zod';
import {
  BaseAgenticProvider,
  ComposioToolInputRequiredError,
  type ExecuteToolCallOptions,
  type ExecuteToolFn,
  type McpServerGetResponse,
  type Tool,
  type ToolApprovalPolicy,
  type ToolCallTarget,
  type ToolExecuteResponse,
  answerInputRequests,
  deduplicateJsonSchemaRequiredArrays,
  normalizeToolArguments,
  targetsRequiringApproval,
  toolCallTargets,
} from '@composio/core';
import {
  toolDefinition,
  type JSONSchema,
  type ServerTool,
  type StandardJSONSchemaV1,
  type StandardSchemaV1,
  type ToolExecutionContext,
} from '@tanstack/ai';
import {
  type ApprovalSettings,
  ApprovalTickets,
  type TicketBinding,
  approvalRequest,
  digestArguments,
  readApprovalAnswer,
} from './approval';
import { COMPOSIO_APPROVAL_REASON } from './wire';

/**
 * A Composio tool's input schema in the form TanStack AI reads: a Standard
 * JSON Schema whose `jsonSchema.input()` returns the tool's JSON Schema.
 */
export type ComposioToolInputSchema = StandardJSONSchemaV1<Record<string, unknown>> &
  StandardSchemaV1<Record<string, unknown>>;

/** A Composio tool wrapped as a TanStack AI server tool. */
export type TanStackAITool = ServerTool<ComposioToolInputSchema, undefined>;

/** The tools a `TanStackAIProvider` returns, ready for `chat({ tools })`. */
export type TanStackAIToolCollection = TanStackAITool[];

/** Runs a model's tool call: the arguments the model sent and the TanStack call context. */
type ToolCallHandler = (
  args: unknown,
  context?: ToolExecutionContext
) => Promise<ToolExecuteResponse>;

const EMPTY_OBJECT_SCHEMA = { type: 'object', properties: {}, required: [] };

/** Options for {@link TanStackAIProvider}. */
export interface TanStackAIProviderOptions {
  /**
   * Tool calls that wait for a person's approval before they run: a list of
   * tool slugs, or a predicate over each tool a call would run. Slugs are
   * checked on the tools nested in `COMPOSIO_MULTI_EXECUTE_TOOL` too, so reads
   * in the same batch only wait when the batch also holds a listed tool. With
   * a list, remote workbench, remote bash and proxy execute calls always wait,
   * because they can reach any connected app. A predicate decides for them.
   */
  requireApproval?: ToolApprovalPolicy;
  /** Signing and single-use settings for approval tickets. */
  approvals?: ApprovalSettings;
}

const NOTICES = {
  unreadable: 'The answer to the earlier prompt could not be read, so the call is asking again.',
  expired: 'The earlier approval expired, so the call is asking again.',
  mismatch: 'The call changed after it was shown for approval, so it is asking again.',
} as const;

const notRun = (reason: string): ToolExecuteResponse => ({
  data: {},
  error: `${reason} The call did not run. Do not retry it as it is.`,
  successful: false,
});

// An earlier answer may have run the call, so this result can't say it didn't.
const alreadyAnswered = (): ToolExecuteResponse => ({
  data: {},
  error: 'This call was already answered, so this answer was not used.',
  successful: false,
});

class UnsupportedInputRequest extends Error {}

// Thrown instead of a pause when the call was already answered.
class AlreadyAnswered extends Error {}

const approveAll = (
  requests: Parameters<NonNullable<ExecuteToolCallOptions['onInputRequired']>>[0]
) => {
  const answers = answerInputRequests(requests, 'approve');

  if (!answers) throw new UnsupportedInputRequest();

  return answers;
};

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
  constructor(options: TanStackAIProviderOptions = {}) {
    super();
    this.requireApproval = options.requireApproval;
    this.tickets = new ApprovalTickets(options.approvals);
  }

  private readonly requireApproval?: ToolApprovalPolicy;
  private readonly tickets: ApprovalTickets;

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
    // SAFETY: prepareJsonSchemaObjectPolicy returns a JSON Schema object.
    const validator = jsonSchemaToZod(source as JsonSchema);

    // Invalid arguments throw here, before anything reaches Composio. Models
    // occasionally emit tool input as a JSON string rather than an object (issue #2406).
    // SAFETY: the schema describes an object, so a value that passes it is a record.
    const parseArguments = async (args: unknown) =>
      (await validator.parseAsync(normalizeToolArguments(args, tool.slug))) as Record<
        string,
        unknown
      >;

    return this.serverTool(tool, source, async (args, context) =>
      this.runCall(tool.slug, await parseArguments(args), context, executeTool).catch(
        (error: unknown) => {
          if (error instanceof AlreadyAnswered) return alreadyAnswered();

          throw error;
        }
      )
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
   * Runs one tool call, pausing it for approval when the policy or the session
   * asks for one. An answer runs the call only when its signed ticket matches
   * this thread, call and arguments and has not been used.
   */
  private async runCall(
    toolName: string,
    input: Record<string, unknown>,
    context: ToolExecutionContext | undefined,
    executeTool: ExecuteToolFn
  ): Promise<ToolExecuteResponse> {
    const targets = toolCallTargets(toolName, input);
    const call = {
      threadId: context?.threadId ?? '',
      toolCallId: context?.toolCallId ?? '',
      toolName,
    };

    // Hashing the arguments is only needed when a ticket is minted or checked.
    let binding: Promise<TicketBinding> | undefined;

    const getBinding = () =>
      (binding ??= digestArguments(input).then(argsDigest => ({ ...call, argsDigest })));

    const pause = async (notice?: string, serverMessages?: string[]): Promise<never> => {
      const ticket = await this.tickets.mint(await getBinding());

      if (ticket === undefined) throw new AlreadyAnswered();

      throw {
        name: 'MCPInputRequiredError',
        kind: 'form',
        reason: COMPOSIO_APPROVAL_REASON,
        request: approvalRequest({
          toolName,
          targets,
          ticket,
          ...(notice && { notice }),
          ...(serverMessages && { serverMessages }),
        }),
      };
    };

    const answer = readApprovalAnswer(context?.inputResponse);

    switch (answer.kind) {
      case 'declined':
        // Record the denial, so a later approval of this call can't run it.
        if (!(await this.tickets.answer(call))) return alreadyAnswered();

        return notRun(
          answer.reason
            ? `The user denied this call: ${answer.reason.replace(/[.!?]+$/, '')}.`
            : 'The user denied this call.'
        );
      case 'unreadable':
        return pause(NOTICES.unreadable);
      case 'none': {
        if (this.callNeedsApproval(toolName, targets)) return pause();

        return this.execute(
          executeTool,
          toolName,
          input,
          requests => {
            approveAll(requests);
            return pause(
              undefined,
              Object.values(requests).map(request => request.message)
            );
          },
          'A tool this call runs asked for approval that could not be shown, so it did not run.'
        );
      }
      case 'approved': {
        const ticket = await this.tickets.check(answer.ticket, await getBinding());

        if (ticket.status === 'foreign') {
          throw new Error(
            'TanStackAIProvider: the approval ticket was signed with a different key. ' +
              'Set the same approvals.secret, with a shared approvals.claim, on every process that serves this conversation.'
          );
        }

        if (ticket.status !== 'valid') return pause(NOTICES[ticket.status]);

        if (!(await this.tickets.answer(call))) return alreadyAnswered();

        return this.execute(
          executeTool,
          toolName,
          input,
          approveAll,
          'The session asked for input again after the approval was sent.'
        );
      }
    }
  }

  // A listed slug also gates the call itself, so listing
  // COMPOSIO_MULTI_EXECUTE_TOOL gates every batch, as it does in other providers.
  private callNeedsApproval(toolName: string, targets: readonly ToolCallTarget[]): boolean {
    const policy = this.requireApproval;

    if (!policy) return false;

    if (
      typeof policy !== 'function' &&
      policy.some(slug => slug.toUpperCase() === toolName.toUpperCase())
    ) {
      return true;
    }

    return targetsRequiringApproval(targets, policy).length > 0;
  }

  private async execute(
    executeTool: ExecuteToolFn,
    toolName: string,
    input: Record<string, unknown>,
    onInputRequired: NonNullable<ExecuteToolCallOptions['onInputRequired']>,
    unansweredRequest: string
  ): Promise<ToolExecuteResponse> {
    try {
      return await executeTool(toolName, input, { onInputRequired });
    } catch (error) {
      if (error instanceof UnsupportedInputRequest) {
        return notRun('The session asked for input that only an approval prompt can collect.');
      }

      if (error instanceof ComposioToolInputRequiredError) return notRun(unansweredRequest);

      throw error;
    }
  }

  // A Composio call can write to an external system, so hosts must not run it
  // again after a crash cut the run between the call and its result.
  private serverTool(
    tool: Tool,
    source: Record<string, unknown>,
    handleCall: ToolCallHandler
  ): TanStackAITool {
    return toolDefinition({
      name: tool.slug,
      description: tool.description ?? '',
      // SAFETY: removing duplicate required entries keeps the JSON Schema shape of source.
      inputSchema: toolInputSchema(deduplicateJsonSchemaRequiredArrays(source) as JSONSchema),
      replay: 'never',
    }).server(handleCall);
  }
}

/**
 * Declares the JSON Schema to the model adapter, and leaves the argument check
 * to the provider. Given a plain JSON Schema, chat() checks the arguments with
 * its own validator first. That validator rejects valid arguments for some
 * schemas Composio tools use, such as patterns with inline flags like `(?i)`,
 * and rewrites others, such as "5" to 5, so the call would run with arguments
 * the model never sent. The provider checks them against the tool's schema
 * before the call runs.
 */
function toolInputSchema(jsonSchema: JSONSchema): ComposioToolInputSchema {
  return {
    '~standard': {
      version: 1,
      vendor: 'composio',
      // SAFETY: wrapTool checks the arguments against the tool's schema before the call runs.
      validate: value => ({ value: value as Record<string, unknown> }),
      jsonSchema: { input: () => jsonSchema, output: () => jsonSchema },
    },
  };
}

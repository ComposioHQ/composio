import type { SessionExecuteParams } from '@composio/client';
import type { GenericActionCtx, GenericDataModel } from 'convex/server';
import { z } from 'zod';
import type { ComponentApi } from '../component/_generated/component.js';
import type { SessionConfig, SessionToolResult } from '../component/validators.js';

export type RunActionCtx = Pick<
  GenericActionCtx<GenericDataModel>,
  'runQuery' | 'runMutation' | 'runAction'
>;

/** A JSON Schema object, as parsed from the Composio API. */
export type JsonSchemaObject = Record<string, unknown>;

/**
 * An AI SDK tool definition. It is a plain object, so it fits an AI SDK
 * `ToolSet` (v6 or v7) without this package importing `ai`.
 */
export type ComposioAiTool<TSchema> = {
  description: string;
  inputSchema: TSchema;
  execute: (input: unknown) => Promise<unknown>;
};

/** A paused execution to store in your app's server-side approval flow. */
export type PendingSessionToolCall = {
  userId: string;
  sessionId: string;
  toolSlug: string;
  argumentsJson: string;
  request: Extract<SessionToolResult, { resultType: 'input_required' }>;
};

export type SessionToolInputResponses = NonNullable<SessionExecuteParams['input_responses']>;

export type GetToolsOptions<TSchema> = {
  /** The user the tools act for. Derive it on the server, never from client input. */
  userId: string;
  /**
   * `jsonSchema` from the `ai` package. Passing it in keeps `ai` an optional
   * peer: apps that never build agent tools do not need it installed.
   */
  jsonSchema: (schema: JsonSchemaObject) => TSchema;
  /**
   * Tool Router session config. Omit it for the default Tool Router session:
   * a few meta tools that find tools, run them, and send in-chat connect links.
   * Pass `toolkits`, `tools`, `manageConnections`, or `sessionPreset:
   * 'direct_tools'` to scope the session.
   */
  config?: SessionConfig;
  /** Reuse a known session id instead of the cached one for `config`. */
  sessionId?: string;
  /** Create a new session even when one is cached. */
  forceNewSession?: boolean;
  /** Cap for each tool result, in characters. Defaults to the client option, then 200,000. */
  maxOutputChars?: number;
  /** Receives the paused call on the server, including its opaque continuation state. */
  onInputRequired?: (call: PendingSessionToolCall) => Promise<void> | void;
};

const JsonObject = z.record(z.string(), z.unknown());

/** Parses JSON the component produced; malformed text stays a string. */
export const parseComponentJson = (text: string): unknown => {
  try {
    const parsed: unknown = JSON.parse(text);

    return parsed;
  } catch {
    return text;
  }
};

const toInputSchema = (inputParametersJson: string): JsonSchemaObject => {
  const parsed = JsonObject.safeParse(parseComponentJson(inputParametersJson));

  return parsed.success ? parsed.data : { type: 'object', properties: {} };
};

/** Shapes a Tool Router result for the model. Truncated output is passed as a preview. */
export const toModelOutput = (result: SessionToolResult) => {
  switch (result.resultType) {
    case 'completed':
    case 'failed':
      return result.truncated
        ? {
            successful: result.successful,
            error: result.error,
            truncated: true,
            preview: result.dataJson,
            logId: result.logId,
          }
        : {
            successful: result.successful,
            error: result.error,
            data: parseComponentJson(result.dataJson),
            logId: result.logId,
          };
    case 'blocked':
      return {
        successful: false,
        blocked: true,
        reason: result.reason,
        message: result.message,
        logId: result.logId,
      };
    case 'input_required':
      return {
        successful: false,
        inputRequired: true,
        ...(result.truncated
          ? { truncated: true, preview: result.inputRequestsJson }
          : { inputRequests: parseComponentJson(result.inputRequestsJson) }),
      };
    default: {
      const unexpected: never = result;

      throw new Error(`Unexpected Tool Router result: ${JSON.stringify(unexpected)}`);
    }
  }
};

/**
 * Builds an AI SDK `ToolSet` for a user's Tool Router session.
 *
 * The tool objects live in the app's action: only the session id, tool
 * metadata, and capped results cross the component boundary.
 */
export const buildToolSet = async <TSchema>(
  ctx: RunActionCtx,
  component: ComponentApi,
  credentials: { apiKey: string; baseURL?: string },
  options: GetToolsOptions<TSchema>
): Promise<Record<string, ComposioAiTool<TSchema>>> => {
  const sessionId =
    options.sessionId ??
    (
      await ctx.runAction(component.sessions.getOrCreateSession, {
        ...credentials,
        userId: options.userId,
        ...(options.config !== undefined && { config: options.config }),
        ...(options.forceNewSession !== undefined && { forceNew: options.forceNewSession }),
      })
    ).sessionId;
  const tools = await ctx.runAction(component.sessions.listSessionTools, {
    ...credentials,
    sessionId,
    userId: options.userId,
  });
  const toolSet: Record<string, ComposioAiTool<TSchema>> = {};

  for (const info of tools) {
    toolSet[info.slug] = {
      description: info.description,
      inputSchema: options.jsonSchema(toInputSchema(info.inputParametersJson)),
      execute: async (input: unknown) => {
        const call = {
          sessionId,
          userId: options.userId,
          toolSlug: info.slug,
          argumentsJson: JSON.stringify(input ?? {}),
        };
        const result = await ctx.runAction(component.sessions.executeSessionTool, {
          ...credentials,
          ...call,
          ...(options.maxOutputChars !== undefined && { maxOutputChars: options.maxOutputChars }),
        });

        if (result.resultType === 'input_required') {
          await options.onInputRequired?.({ ...call, request: result });
        }

        return toModelOutput(result);
      },
    };
  }

  return toolSet;
};

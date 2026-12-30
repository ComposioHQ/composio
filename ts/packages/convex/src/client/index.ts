import {
  actionGeneric,
  queryGeneric,
  type FunctionArgs,
  type FunctionReference,
  type FunctionReturnType,
  type GenericActionCtx,
  type GenericDataModel,
  type GenericQueryCtx,
  type HttpRouter,
} from 'convex/server';
import { ConvexError, v } from 'convex/values';
import type { ComponentApi } from '../component/_generated/component.js';
import {
  connectLink,
  connection,
  connectionStatus,
  triggerEvent,
  type Connection,
  type SessionConfig,
  type SessionToolResult,
} from '../component/validators.js';
import {
  buildToolSet,
  parseComponentJson,
  type GetToolsOptions,
  type PendingSessionToolCall,
  type RunActionCtx,
  type SessionToolInputResponses,
} from './tools.js';
import { registerWebhookRoutes, type RegisterRoutesOptions } from './webhook.js';

export type { ComponentApi } from '../component/_generated/component.js';
export type {
  ActiveTrigger,
  Connection,
  ConnectionStatus,
  SessionConfig,
  SessionToolResult,
  ToolDetails,
  ToolInfo,
  ToolOutput,
  TriggerEvent,
  TriggerType,
} from '../component/validators.js';
export type {
  ComposioAiTool,
  GetToolsOptions,
  JsonSchemaObject,
  PendingSessionToolCall,
  RunActionCtx,
  SessionToolInputResponses,
} from './tools.js';
export {
  ComposioWebhookEventSchema,
  verifyWebhookSignature,
  type ComposioWebhookEvent,
  type ComposioWebhookEventType,
  type RegisterRoutesOptions,
  type WebhookEventHandlers,
} from './webhook.js';

export type RunQueryCtx = Pick<GenericQueryCtx<GenericDataModel>, 'runQuery'>;
export type RunMutationCtx = Pick<GenericActionCtx<GenericDataModel>, 'runQuery' | 'runMutation'>;

/** The context `identify` receives: a query or action context with `auth`. */
export type IdentifyCtx = GenericQueryCtx<GenericDataModel> | GenericActionCtx<GenericDataModel>;

export type ComposioConvexOptions = {
  /** Composio project API key. Defaults to `process.env.COMPOSIO_API_KEY`. */
  apiKey?: string;
  /** Webhook signing secret. Defaults to `process.env.COMPOSIO_WEBHOOK_SECRET`. */
  webhookSecret?: string;
  /** Composio API base URL override. */
  baseURL?: string;
  /**
   * Resolves the signed-in user from the request context, for example from
   * `ctx.auth.getUserIdentity()`. Required by `api()`; return `null` to reject.
   */
  identify?: (ctx: IdentifyCtx) => Promise<{ userId: string } | null> | { userId: string } | null;
  /** Default cap for tool results, in characters. Defaults to 200,000. */
  maxToolOutputChars?: number;
  /**
   * HTTP(S) origins (e.g. `['https://app.example.com']`) accepted for
   * `callbackUrl` in the browser-callable `api().createConnectLink`.
   * Leave unset to require browser callers to omit `callbackUrl`.
   */
  allowedCallbackOrigins?: readonly string[];
};

type WithoutCredentials<
  Ref extends FunctionReference<'query' | 'mutation' | 'action', 'internal'>,
> = Omit<FunctionArgs<Ref>, 'apiKey' | 'baseURL'>;

export type CreateConnectLinkArgs = {
  userId: string;
  callbackUrl?: string;
  alias?: string;
} & (
  | { authConfigId: string; toolkit?: undefined }
  | { toolkit: string; authConfigId?: undefined; sessionId?: string; config?: SessionConfig }
);

export type ExecuteToolArgs = {
  toolSlug: string;
  arguments?: Record<string, unknown>;
  text?: string;
  version?: string;
  maxOutputChars?: number;
} & (
  | { userId: string; connectedAccountId?: string }
  | { userId?: undefined; connectedAccountId?: undefined }
);

export type CreateTriggerArgs = {
  slug: string;
  userId: string;
  connectedAccountId?: string;
  triggerConfig?: Record<string, unknown>;
  version?: string;
};

export type TriggerInstanceArgs = { userId: string; triggerId: string };

type Api = ComponentApi;

/**
 * App-side entry point for the Composio component.
 *
 * Server methods take the user id from your code, so call them only from
 * functions that already established who the user is. For functions the
 * browser calls directly, export `api()`, which derives the user with
 * `identify` and never accepts a user id from the caller.
 *
 * ```ts
 * import { Composio } from '@composio/convex';
 * import { components } from './_generated/api';
 *
 * export const composio = new Composio(components.composio, {
 *   identify: async ctx => {
 *     const identity = await ctx.auth.getUserIdentity();
 *     return identity ? { userId: identity.subject } : null;
 *   },
 * });
 * ```
 */
export class Composio {
  constructor(
    public readonly component: ComponentApi,
    private readonly options: ComposioConvexOptions = {}
  ) {}

  private credentials(): { apiKey: string; baseURL?: string } {
    const apiKey = this.options.apiKey ?? process.env.COMPOSIO_API_KEY;

    if (!apiKey) {
      throw new Error(
        '@composio/convex: set the COMPOSIO_API_KEY environment variable or pass `apiKey` to new Composio().'
      );
    }

    return {
      apiKey,
      ...(this.options.baseURL !== undefined && { baseURL: this.options.baseURL }),
    };
  }

  private webhookSecret(): string | undefined {
    return this.options.webhookSecret ?? process.env.COMPOSIO_WEBHOOK_SECRET;
  }

  private async requireUser(ctx: IdentifyCtx): Promise<string> {
    const identify = this.options.identify;

    if (!identify) {
      throw new Error('@composio/convex: pass `identify` to new Composio() to use api().');
    }

    const identity = await identify(ctx);

    if (!identity) {
      throw new ConvexError({
        code: 'UNAUTHENTICATED',
        message: '@composio/convex: not authenticated',
      });
    }

    return identity.userId;
  }

  private validateCallbackUrl(callbackUrl: string): void {
    let parsed: URL;

    try {
      parsed = new URL(callbackUrl);
    } catch {
      throw new ConvexError({
        code: 'INVALID_ARGUMENT',
        message: '@composio/convex: callbackUrl must be a valid HTTP(S) URL',
      });
    }

    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new ConvexError({
        code: 'INVALID_ARGUMENT',
        message: '@composio/convex: callbackUrl must use http: or https:',
      });
    }

    const { origin } = parsed;
    const allowed = this.options.allowedCallbackOrigins?.some(
      entry => entry === origin || entry === `${origin}/`
    );

    if (!allowed) {
      throw new ConvexError({
        code: 'INVALID_ARGUMENT',
        message: '@composio/convex: callbackUrl origin is not in allowedCallbackOrigins',
      });
    }
  }

  // Connections

  /** Starts a connect flow for `userId` and returns the saved account status. */
  async createConnectLink(ctx: RunActionCtx, args: CreateConnectLinkArgs) {
    const target =
      args.authConfigId !== undefined
        ? { kind: 'authConfig' as const, authConfigId: args.authConfigId }
        : {
            kind: 'toolkit' as const,
            toolkit: args.toolkit,
            ...(args.sessionId !== undefined && { sessionId: args.sessionId }),
            ...(args.config !== undefined && { config: args.config }),
          };

    return ctx.runAction(this.component.connections.createConnectLink, {
      ...this.credentials(),
      userId: args.userId,
      ...(args.callbackUrl !== undefined && { callbackUrl: args.callbackUrl }),
      ...(args.alias !== undefined && { alias: args.alias }),
      target,
    });
  }

  /** Refreshes one connection from the Composio API, rejecting other users' accounts. */
  async syncConnection(ctx: RunActionCtx, args: { userId: string; connectedAccountId: string }) {
    return ctx.runAction(this.component.connections.syncConnection, {
      ...this.credentials(),
      ...args,
    });
  }

  /** Reconciles all of a user's connections with the Composio API. */
  async syncUserConnections(
    ctx: RunActionCtx,
    args: WithoutCredentials<Api['connections']['syncUserConnections']>
  ) {
    return ctx.runAction(this.component.connections.syncUserConnections, {
      ...this.credentials(),
      ...args,
    });
  }

  /** Lists a user's stored connections. Reactive when called from a query. */
  async listConnections(
    ctx: RunQueryCtx,
    args: FunctionArgs<Api['connections']['listConnections']>
  ): Promise<Connection[]> {
    return ctx.runQuery(this.component.connections.listConnections, args);
  }

  /** Deletes a user's connected account at Composio after an ownership check. */
  async disconnectAccount(
    ctx: RunActionCtx,
    args: WithoutCredentials<Api['connections']['disconnectAccount']>
  ) {
    return ctx.runAction(this.component.connections.disconnectAccount, {
      ...this.credentials(),
      ...args,
    });
  }

  /** Marks connect flows pending longer than `maxAgeMs` (default 10 minutes) as `EXPIRED`. */
  async expireStaleConnections(
    ctx: RunMutationCtx,
    args: FunctionArgs<Api['connections']['expireStaleConnections']> = {}
  ) {
    return ctx.runMutation(this.component.connections.expireStaleConnections, args);
  }

  // Tool Router sessions

  /** Returns the cached Tool Router session for a user and config, creating one if needed. */
  async getOrCreateSession(
    ctx: RunActionCtx,
    args: WithoutCredentials<Api['sessions']['getOrCreateSession']>
  ) {
    return ctx.runAction(this.component.sessions.getOrCreateSession, {
      ...this.credentials(),
      ...args,
    });
  }

  /** Forgets cached sessions so the next call creates a fresh one. */
  async invalidateSession(
    ctx: RunMutationCtx,
    args: FunctionArgs<Api['sessions']['invalidateSession']>
  ) {
    return ctx.runMutation(this.component.sessions.invalidateSession, args);
  }

  /**
   * Builds AI SDK tools for a user's Tool Router session, ready for
   * `@convex-dev/agent` or `generateText`:
   *
   * ```ts
   * import { jsonSchema } from 'ai';
   * const tools = await composio.getTools(ctx, { userId, jsonSchema });
   * ```
   */
  async getTools<TSchema>(ctx: RunActionCtx, options: GetToolsOptions<TSchema>) {
    const maxOutputChars = options.maxOutputChars ?? this.options.maxToolOutputChars;

    return buildToolSet(ctx, this.component, this.credentials(), {
      ...options,
      ...(maxOutputChars !== undefined && { maxOutputChars }),
    });
  }

  /**
   * Resumes a stored tool call after its owner answers the input request.
   * Load the call on the server and verify the signed-in user owns it before calling this method.
   */
  async resumeSessionTool(
    ctx: RunActionCtx,
    call: PendingSessionToolCall,
    inputResponses: SessionToolInputResponses
  ): Promise<SessionToolResult> {
    const { userId, sessionId, toolSlug, argumentsJson, request } = call;
    const maxOutputChars = this.options.maxToolOutputChars;

    return ctx.runAction(this.component.sessions.executeSessionTool, {
      ...this.credentials(),
      userId,
      sessionId,
      toolSlug,
      argumentsJson,
      inputResponsesJson: JSON.stringify(inputResponses),
      ...(request.requestState !== null && { requestState: request.requestState }),
      ...(maxOutputChars !== undefined && { maxOutputChars }),
    });
  }

  // Direct tools

  /** Lists catalog tools, one page at a time. */
  async listTools(ctx: RunActionCtx, args: WithoutCredentials<Api['tools']['listTools']> = {}) {
    return ctx.runAction(this.component.tools.listTools, { ...this.credentials(), ...args });
  }

  /** Fetches one tool's details and schemas. */
  async getTool(ctx: RunActionCtx, args: WithoutCredentials<Api['tools']['getTool']>) {
    return ctx.runAction(this.component.tools.getTool, { ...this.credentials(), ...args });
  }

  /**
   * Executes one tool directly. `data` holds the parsed output, or is
   * `undefined` when the output was truncated (see `dataJson`).
   */
  async executeTool(ctx: RunActionCtx, args: ExecuteToolArgs) {
    const { arguments: toolArguments, ...rest } = args;
    const maxOutputChars = args.maxOutputChars ?? this.options.maxToolOutputChars;
    const result: FunctionReturnType<Api['tools']['executeTool']> = await ctx.runAction(
      this.component.tools.executeTool,
      {
        ...this.credentials(),
        ...rest,
        ...(toolArguments !== undefined && { argumentsJson: JSON.stringify(toolArguments) }),
        ...(maxOutputChars !== undefined && { maxOutputChars }),
      }
    );

    return {
      ...result,
      data: result.truncated ? undefined : parseComponentJson(result.dataJson),
    };
  }

  // Triggers

  /** Lists trigger types, one page at a time. */
  async listTriggerTypes(
    ctx: RunActionCtx,
    args: WithoutCredentials<Api['triggers']['listTriggerTypes']> = {}
  ) {
    return ctx.runAction(this.component.triggers.listTriggerTypes, {
      ...this.credentials(),
      ...args,
    });
  }

  /** Creates or updates a trigger instance for `userId`, checking account ownership. */
  async createTrigger(ctx: RunActionCtx, args: CreateTriggerArgs) {
    const { triggerConfig, ...rest } = args;

    return ctx.runAction(this.component.triggers.createTrigger, {
      ...this.credentials(),
      ...rest,
      ...(triggerConfig !== undefined && { triggerConfigJson: JSON.stringify(triggerConfig) }),
    });
  }

  /** Lists trigger instances, one page at a time. */
  async listActiveTriggers(
    ctx: RunActionCtx,
    args: WithoutCredentials<Api['triggers']['listActiveTriggers']> = {}
  ) {
    return ctx.runAction(this.component.triggers.listActiveTriggers, {
      ...this.credentials(),
      ...args,
    });
  }

  /** Turns one of `userId`'s trigger instances back on. */
  async enableTrigger(ctx: RunActionCtx, args: TriggerInstanceArgs) {
    return ctx.runAction(this.component.triggers.enableTrigger, {
      ...this.credentials(),
      ...args,
    });
  }

  /** Pauses one of `userId`'s trigger instances. */
  async disableTrigger(ctx: RunActionCtx, args: TriggerInstanceArgs) {
    return ctx.runAction(this.component.triggers.disableTrigger, {
      ...this.credentials(),
      ...args,
    });
  }

  /** Deletes one of `userId`'s trigger instances. */
  async deleteTrigger(ctx: RunActionCtx, args: TriggerInstanceArgs) {
    return ctx.runAction(this.component.triggers.deleteTrigger, {
      ...this.credentials(),
      ...args,
    });
  }

  // Webhook events

  /** Lists a user's stored webhook events, newest first. Reactive in queries. */
  async listTriggerEvents(
    ctx: RunQueryCtx,
    args: FunctionArgs<Api['webhooks']['listTriggerEvents']>
  ) {
    return ctx.runQuery(this.component.webhooks.listTriggerEvents, args);
  }

  /** Deletes old webhook events in bounded batches. */
  async pruneTriggerEvents(
    ctx: RunMutationCtx,
    args: FunctionArgs<Api['webhooks']['pruneTriggerEvents']> = {}
  ) {
    return ctx.runMutation(this.component.webhooks.pruneTriggerEvents, args);
  }

  /**
   * Mounts the signed V3 webhook endpoint (default `POST /composio/webhook`).
   * Verified events are stored once per `webhook-id`; handlers run only for
   * new events.
   */
  registerRoutes(http: HttpRouter, options: RegisterRoutesOptions = {}) {
    registerWebhookRoutes(http, this.component, () => this.webhookSecret(), options);
  }

  /**
   * Public functions for the browser. Each one resolves the user with
   * `identify`, so a caller can only act on their own connections.
   *
   * ```ts
   * export const { createConnectLink, syncConnection, listConnections } = composio.api();
   * ```
   */
  api() {
    return {
      createConnectLink: actionGeneric({
        args: {
          target: v.union(
            v.object({ kind: v.literal('authConfig'), authConfigId: v.string() }),
            v.object({ kind: v.literal('toolkit'), toolkit: v.string() })
          ),
          callbackUrl: v.optional(v.string()),
          alias: v.optional(v.string()),
        },
        returns: connectLink,
        handler: async (ctx, args) => {
          const userId = await this.requireUser(ctx);

          if (args.callbackUrl !== undefined) {
            this.validateCallbackUrl(args.callbackUrl);
          }

          const optional = {
            ...(args.callbackUrl !== undefined && { callbackUrl: args.callbackUrl }),
            ...(args.alias !== undefined && { alias: args.alias }),
          };
          const target = args.target;

          switch (target.kind) {
            case 'authConfig':
              return this.createConnectLink(ctx, {
                userId,
                authConfigId: target.authConfigId,
                ...optional,
              });
            case 'toolkit':
              return this.createConnectLink(ctx, { userId, toolkit: target.toolkit, ...optional });
            default: {
              const unexpected: never = target;

              throw new Error(`Unexpected connect target: ${JSON.stringify(unexpected)}`);
            }
          }
        },
      }),
      syncConnection: actionGeneric({
        args: { connectedAccountId: v.string() },
        returns: connection,
        handler: async (ctx, args): Promise<Connection> =>
          this.syncConnection(ctx, {
            userId: await this.requireUser(ctx),
            connectedAccountId: args.connectedAccountId,
          }),
      }),
      syncUserConnections: actionGeneric({
        args: {
          toolkitSlugs: v.optional(v.array(v.string())),
          statuses: v.optional(v.array(connectionStatus)),
        },
        returns: v.object({ connections: v.array(connection), removedCount: v.number() }),
        handler: async (ctx, args) =>
          this.syncUserConnections(ctx, { userId: await this.requireUser(ctx), ...args }),
      }),
      listConnections: queryGeneric({
        args: { toolkitSlug: v.optional(v.string()), status: v.optional(connectionStatus) },
        returns: v.array(connection),
        handler: async (ctx, args) =>
          this.listConnections(ctx, { userId: await this.requireUser(ctx), ...args }),
      }),
      disconnectAccount: actionGeneric({
        args: { connectedAccountId: v.string(), revokeOnDelete: v.optional(v.boolean()) },
        returns: v.object({ success: v.boolean(), revokeJobId: v.union(v.string(), v.null()) }),
        handler: async (ctx, args) =>
          this.disconnectAccount(ctx, { userId: await this.requireUser(ctx), ...args }),
      }),
      listTriggerEvents: queryGeneric({
        args: { limit: v.optional(v.number()) },
        returns: v.array(triggerEvent),
        handler: async (ctx, args) =>
          this.listTriggerEvents(ctx, { userId: await this.requireUser(ctx), ...args }),
      }),
    };
  }
}

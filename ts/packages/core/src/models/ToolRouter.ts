/**
 * ToolRouter class for managing tool router sessions.
 *
 * @description Allows you to create an isolated toolRouter MCP session for a user
 * @example
 * ```typescript
 * import { Composio } from '@composio/core';
 *
 * const composio = new Composio();
 * const userId = 'user_123';
 *
 * const session = await composio.sessions.create(userId, {
 *   toolkits: ['gmail'],
 *   manageConnections: true
 * });
 *
 * console.log(session.mcp.url);
 * ```
 */
import { Composio as ComposioClient } from '@composio/client';
import { telemetry } from '../telemetry/Telemetry';
import type { BaseComposioProvider } from '../provider/BaseProvider';
import type { ComposioConfig } from '../composio';
import {
  ToolRouterCreateSessionConfig,
  Session,
  SessionWithoutMcp,
  MCPServerType,
  ToolRouterMCPServerConfig,
  ToolRouterSessionMetadata,
  SessionPreset,
  type ToolRouterSessionDeleteResponse,
} from '../types/toolRouter.types';
import { ToolRouterCreateSessionConfigSchema } from '../types/toolRouter.types';
import {
  SessionAttachResponse,
  SessionCreateParams,
  SessionCreateResponse,
  SessionRetrieveResponse,
} from '@composio/client/resources/tool-router/session';
import type {
  LocalTool,
  LocalToolkit,
  InlineCustomToolsWirePayload,
} from '../types/customTool.types';
import {
  transformToolRouterTagsParams,
  transformToolRouterToolsParams,
  transformToolRouterManageConnectionsParams,
  transformToolRouterSandboxParams,
  transformToolRouterToolkitsParams,
  transformToolRouterMultiAccountParams,
  transformToolRouterInstantParams,
  transformToolRouterProxyExecuteParams,
  transformToolRouterHooksParams,
  resolveToolRouterSandboxConfig,
  resolveLocalToolsOptions,
  type LocalToolsOptions,
  type SessionCreateBody,
} from '../lib/toolRouterParams';
import { PRELOAD_TOOLS_ALL } from '../lib/toolRouterConstants';
import { buildMCPServerConfig } from '../lib/toolRouterMcp';
import { parseSessionConfigInput } from '../lib/sessionConfigConflict';
import { getSourceSessionConfig } from '../lib/toolRouterSourceSessionConfig';
import { ToolRouterSession } from './ToolRouterSession';
import { SessionWebhooks } from './SessionWebhooks';
import { ComposioRequestOptions } from '../types/requestOptions.types';
import { withCancellation } from '../utils/cancellation';
import { deleteToolRouterSession } from '../lib/toolRouterSessionDelete';
import {
  assertNoCustomToolSlugsInPreload,
  buildCustomToolsMap,
  buildCustomToolsMapFromResponse,
  getPreloadedCustomToolSlugs,
  serializeCustomTools,
  serializeCustomToolkits,
} from './CustomTool';
import type { CustomToolsMap } from '../types/customTool.types';

function getSessionMetadata(
  session: SessionCreateResponse | SessionRetrieveResponse | SessionAttachResponse
) {
  const metadata: ToolRouterSessionMetadata = {
    config: session.config,
    preload: session.config.preload,
    workbench: session.config.workbench,
    configVersion: session.config_version,
    warnings: 'warnings' in session ? (session.warnings ?? []) : [],
  };

  return metadata;
}

function preloadsAllCustomTools(preload?: { tools?: readonly string[] | string }): boolean {
  return preload?.tools === PRELOAD_TOOLS_ALL;
}

function prepareInlineCustomTools(options: {
  customTools?: LocalTool[];
  customToolkits?: LocalToolkit[];
  defaultPreload?: boolean;
  preloadTools?: readonly string[] | typeof PRELOAD_TOOLS_ALL;
}): InlineCustomToolsWirePayload | undefined {
  const { customTools, customToolkits, defaultPreload = false, preloadTools } = options;
  const hasCustoms = !!(customTools?.length || customToolkits?.length);
  const localCustomToolsMap = hasCustoms
    ? buildCustomToolsMap(customTools ?? [], customToolkits)
    : undefined;

  // Top-level preload.tools is for Composio-managed slugs only. Custom tools
  // use their own preload flag, so reject LOCAL/custom slugs there before
  // serializing the inline custom definitions.
  assertNoCustomToolSlugsInPreload(preloadTools, localCustomToolsMap);

  const serializedTools = customTools?.length
    ? serializeCustomTools(customTools, { defaultPreload })
    : undefined;
  const serializedToolkits = customToolkits?.length
    ? serializeCustomToolkits(customToolkits, { defaultPreload })
    : undefined;
  const inlineCustomToolsPayload =
    serializedTools || serializedToolkits
      ? {
          ...(serializedTools ? { custom_tools: serializedTools } : {}),
          ...(serializedToolkits ? { custom_toolkits: serializedToolkits } : {}),
        }
      : undefined;

  return inlineCustomToolsPayload;
}

export class ToolRouter<
  TToolCollection,
  TTool,
  TProvider extends BaseComposioProvider<TToolCollection, TTool, unknown>,
> {
  /**
   * Read the events Composio sends to the project's session webhook URL, for
   * session hooks with a `webhook` handler.
   */
  webhooks: SessionWebhooks;

  constructor(
    private client: ComposioClient,
    private config?: ComposioConfig<TProvider>
  ) {
    this.webhooks = new SessionWebhooks();
    telemetry.instrument(this, 'ToolRouter');
  }

  /**
   * Derives the MCP config for a session from the auth context the session
   * request was made with: the project key when one is configured, otherwise
   * the resolved user API key, otherwise the organization API key, plus the
   * org/project scope when configured.
   * Headers are only attached when the MCP URL shares the client's API
   * origin. Any other destination throws when the caller passed `mcp: true`
   * and otherwise yields empty headers plus a warning; see
   * `buildMCPServerConfig`.
   */
  private createMCPServerConfig(
    { type, url }: { type: MCPServerType; url: string },
    mcpRequested: boolean
  ): ToolRouterMCPServerConfig {
    return buildMCPServerConfig({
      type,
      url,
      apiBaseURL: this.client.baseURL,
      apiKey: this.config?.apiKey,
      userApiKey: this.config?.userApiKey,
      orgApiKey: this.config?.orgApiKey,
      defaultHeaders: this.config?.defaultHeaders,
      orgId: this.config?.orgId,
      projectId: this.config?.projectId,
      mcpRequested,
    });
  }

  /**
   * Creates a new tool router session for a user.
   * Use `sessionPreset: SessionPreset.DIRECT_TOOLS` when all needed tools
   * should be exposed directly; see `ToolRouterCreateSessionConfig`.
   *
   * The session's MCP config carries the session credential only when the
   * MCP URL shares the origin of the configured API base URL. When it does
   * not, `mcp: true` makes the call throw `ComposioMCPDestinationError`
   * (naming both origins, never a key); without `mcp: true` the session is
   * returned with `session.mcp.headers` empty and a warning naming both
   * origins is logged, so native tools keep working.
   *
   * @param userId {string} The user id to create the session for
   * @param config {ToolRouterCreateSessionConfig} The config for the tool router session
   * @returns {Promise<Session<TToolCollection, TTool, TProvider>>} The tool router session
   * @throws {ComposioMCPDestinationError} When `mcp: true` is passed and the MCP URL is not on the API origin
   * @throws {ValidationError} When a local tools option and its deprecated `custom*` alias are both passed
   *
   * @example
   * ```typescript
   * import { Composio, experimental_createTool, experimental_createToolkit } from '@composio/core';
   * import { z } from 'zod';
   *
   * const composio = new Composio();
   *
   * const myLocalTool = experimental_createTool('GET_WEATHER', {
   *   name: 'Get Weather',
   *   description: 'Get the weather for a city',
   *   inputParams: z.object({ city: z.string() }),
   *   execute: async ({ city }) => ({ city, forecast: 'sunny' }),
   * });
   * const myLocalToolkit = experimental_createToolkit('DEV_TOOLS', {
   *   name: 'Dev Tools',
   *   description: 'Local developer utilities',
   *   tools: [
   *     experimental_createTool('ECHO', {
   *       name: 'Echo',
   *       description: 'Return the input text',
   *       inputParams: z.object({ text: z.string() }),
   *       execute: async ({ text }) => ({ text }),
   *     }),
   *   ],
   * });
   *
   * const session = await composio.sessions.create('user_123', {
   *   toolkits: ['gmail'],
   *   manageConnections: true,
   *   experimental: {
   *     localTools: [myLocalTool],
   *     localToolkits: [myLocalToolkit],
   *   },
   * });
   *
   * // Linked configs allow additional toolkit, tool and tag filters. Copied configs reject them.
   * const configured = await composio.sessions.create('user_123', {
   *   authConfigs: { github: 'ac_123' },
   *   experimental: { sessionConfigId: 'sc_123' },
   * });
   * ```
   */
  // Overloads: passing `{ mcp: true }` surfaces `session.mcp` in the returned
  // type. Otherwise the MCP endpoint is omitted from the type (it still exists
  // at runtime). See https://docs.composio.dev/docs/sessions-via-mcp
  async create(
    userId: string,
    config: ToolRouterCreateSessionConfig & { mcp: true },
    requestOptions?: ComposioRequestOptions
  ): Promise<Session<TToolCollection, TTool, TProvider>>;
  async create(
    userId: string,
    config?: ToolRouterCreateSessionConfig,
    requestOptions?: ComposioRequestOptions
  ): Promise<SessionWithoutMcp<TToolCollection, TTool, TProvider>>;
  async create(
    userId: string,
    config?: ToolRouterCreateSessionConfig,
    requestOptions?: ComposioRequestOptions
  ): Promise<Session<TToolCollection, TTool, TProvider>> {
    const routerConfig = parseSessionConfigInput(ToolRouterCreateSessionConfigSchema, config ?? {});
    const isDirectToolsPreset = routerConfig.sessionPreset === SessionPreset.DIRECT_TOOLS;
    const { tools: customTools, toolkits: customToolkits } = resolveLocalToolsOptions(
      routerConfig.experimental,
      'create'
    );
    const defaultCustomPreload = preloadsAllCustomTools(routerConfig.preload);
    const inlineCustomToolsPayload = prepareInlineCustomTools({
      customTools,
      customToolkits,
      defaultPreload: defaultCustomPreload,
      preloadTools: routerConfig.preload?.tools,
    });
    // Build the typed experimental payload for the backend
    const experimentalPayload: SessionCreateParams['experimental'] = {};

    if (routerConfig.experimental?.sessionConfigId !== undefined) {
      experimentalPayload.session_config_id = routerConfig.experimental.sessionConfigId;
    }

    if (routerConfig.experimental?.noElicitationSupportFallback !== undefined) {
      experimentalPayload.no_elicitation_support_fallback =
        routerConfig.experimental.noElicitationSupportFallback;
    }

    if (routerConfig.experimental?.assistivePrompt?.userTimezone) {
      experimentalPayload.assistive_prompt_config = {
        user_timezone: routerConfig.experimental.assistivePrompt.userTimezone,
      };
    }

    if (inlineCustomToolsPayload?.custom_tools) {
      experimentalPayload.custom_tools = inlineCustomToolsPayload.custom_tools;
    }

    if (inlineCustomToolsPayload?.custom_toolkits) {
      experimentalPayload.custom_toolkits = inlineCustomToolsPayload.custom_toolkits;
    }

    const multiAccountPayload = transformToolRouterMultiAccountParams(routerConfig.multiAccount);
    const sandboxPayload = transformToolRouterSandboxParams(
      resolveToolRouterSandboxConfig(routerConfig)
    );
    const connectedAccountsPayload =
      routerConfig.connectedAccounts === undefined
        ? undefined
        : Object.fromEntries(
            Object.entries(routerConfig.connectedAccounts).map(([toolkit, ids]) => [
              toolkit,
              typeof ids === 'string' ? [ids] : ids,
            ])
          );
    const payload: SessionCreateBody = {
      user_id: userId,
      auth_configs: routerConfig.authConfigs,
      connected_accounts: connectedAccountsPayload,
      toolkits: transformToolRouterToolkitsParams(routerConfig.toolkits),
      ...(routerConfig.instant !== undefined && {
        instant: transformToolRouterInstantParams(routerConfig.instant),
      }),
      tools: transformToolRouterToolsParams(routerConfig.tools),
      tags: transformToolRouterTagsParams(routerConfig.tags),
      manage_connections: transformToolRouterManageConnectionsParams(
        routerConfig.manageConnections
      ),
      workbench: sandboxPayload,
      multi_account: multiAccountPayload,
      ...(routerConfig.proxyExecute !== undefined && {
        proxy_execute: transformToolRouterProxyExecuteParams(routerConfig.proxyExecute),
      }),
      ...(routerConfig.hooks !== undefined && {
        hooks: transformToolRouterHooksParams(routerConfig.hooks),
      }),
      preload: routerConfig.preload,
      ...(isDirectToolsPreset && {
        search: { enable: false },
        execute: { enable_multi_execute: false },
      }),
      experimental: Object.keys(experimentalPayload).length > 0 ? experimentalPayload : undefined,
    };
    const session = await withCancellation(
      () =>
        this.client.toolRouter.session.create(
          // The `webhook` hook handler is not in `@composio/client` until it
          // picks up ComposioHQ/platform#15328; the body is serialized as-is.
          payload as SessionCreateParams,
          requestOptions
        ),
      requestOptions?.signal
    );

    // Build custom tools map from the response's slug/original_slug mapping
    // instead of computing LOCAL_ prefix client-side
    let customToolsMap: CustomToolsMap | undefined;

    if (customTools?.length || customToolkits?.length) {
      customToolsMap = buildCustomToolsMapFromResponse(
        customTools ?? [],
        customToolkits,
        session.experimental
      );
    }

    const metadata = {
      ...getSessionMetadata(session),
      preloadedCustomToolSlugs: getPreloadedCustomToolSlugs(customToolsMap, defaultCustomPreload),
      inlineCustomToolsPayload,
    };
    const assistivePrompt = session.experimental?.assistive_prompt;

    return new ToolRouterSession<TToolCollection, TTool, TProvider>(
      this.client,
      this.config,
      session.session_id,
      this.createMCPServerConfig(session.mcp, routerConfig.mcp === true),
      { assistivePrompt, sourceSessionConfig: getSourceSessionConfig(session) },
      customToolsMap,
      userId,
      metadata
    );
  }

  /**
   * Use an existing session
   *
   * The session's MCP config carries the session credential only when the
   * MCP URL shares the origin of the configured API base URL. When it does
   * not, `mcp: true` makes the call throw `ComposioMCPDestinationError`
   * (naming both origins, never a key); without `mcp: true` the session is
   * returned with `session.mcp.headers` empty and a warning naming both
   * origins is logged, so native tools keep working.
   *
   * @param id {string} The id of the session to use
   * @param options {object} Optional session reuse options
   * @param options.localTools Local tools to attach to the session; `customTools` is a deprecated alias.
   * @param options.localToolkits Toolkits of local tools to attach; `customToolkits` is a deprecated alias.
   * @returns {Promise<Session<TToolCollection, TTool, TProvider>>} The tool router session
   * @throws {ComposioMCPDestinationError} When `mcp: true` is passed and the MCP URL is not on the API origin
   * @throws {ValidationError} When a local tools option and its deprecated `custom*` alias are both passed
   *
   * @example
   * ```typescript
   * import { Composio } from '@composio/core';
   *
   * const composio = new Composio();
   * const id = 'session_123';
   * const session = await composio.sessions.use(id, { mcp: true });
   *
   * console.log(session.mcp.url);
   * console.log(session.mcp.headers);
   * ```
   */
  // Overloads mirror `create()`: pass `{ mcp: true }` to surface `session.mcp`
  // in the returned type. See https://docs.composio.dev/docs/sessions-via-mcp
  async use(
    id: string,
    options: LocalToolsOptions & { mcp: true },
    requestOptions?: ComposioRequestOptions
  ): Promise<Session<TToolCollection, TTool, TProvider>>;
  async use(
    id: string,
    options?: LocalToolsOptions & { mcp?: boolean },
    requestOptions?: ComposioRequestOptions
  ): Promise<SessionWithoutMcp<TToolCollection, TTool, TProvider>>;
  async use(
    id: string,
    options?: LocalToolsOptions & { mcp?: boolean },
    requestOptions?: ComposioRequestOptions
  ): Promise<Session<TToolCollection, TTool, TProvider>> {
    const { tools: customTools, toolkits: customToolkits } = resolveLocalToolsOptions(
      options,
      'use'
    );
    const hasCustoms = !!(customTools?.length || customToolkits?.length);

    let session: SessionRetrieveResponse | SessionAttachResponse;
    const attachInlineCustomToolsPayload = prepareInlineCustomTools({
      customTools,
      customToolkits,
    });

    let inlineCustomToolsPayload = attachInlineCustomToolsPayload;

    if (hasCustoms) {
      const attachBody = { experimental: attachInlineCustomToolsPayload };

      session = await withCancellation(
        () => this.client.toolRouter.session.attach(id, attachBody, requestOptions),
        requestOptions?.signal
      );
    } else {
      session = await withCancellation(
        () => this.client.toolRouter.session.retrieve(id, requestOptions),
        requestOptions?.signal
      );
    }

    const defaultCustomPreload = preloadsAllCustomTools(session.config.preload);

    if (hasCustoms && defaultCustomPreload) {
      // preload.tools = "all" on the existing session is server-authoritative:
      // the backend exposes every custom tool regardless of per-definition
      // preload flags, so the initial attach above (which used the caller's
      // explicit hints) doesn't need re-sending. We only rebuild the in-memory
      // payload so future search/execute calls re-inject with preload=true and
      // session.tools() locally mirrors what the server returns.
      inlineCustomToolsPayload = prepareInlineCustomTools({
        customTools,
        customToolkits,
        defaultPreload: true,
      });
    }

    let customToolsMap: CustomToolsMap | undefined;
    let userId: string | undefined;

    if (hasCustoms) {
      customToolsMap = buildCustomToolsMapFromResponse(
        customTools ?? [],
        customToolkits,
        session.experimental
      );
      userId = session.config.user_id;
    }

    const metadata = {
      ...getSessionMetadata(session),
      preloadedCustomToolSlugs: getPreloadedCustomToolSlugs(customToolsMap, defaultCustomPreload),
      inlineCustomToolsPayload,
    };

    return new ToolRouterSession<TToolCollection, TTool, TProvider>(
      this.client,
      this.config,
      session.session_id,
      this.createMCPServerConfig(session.mcp, options?.mcp === true),
      { sourceSessionConfig: getSourceSessionConfig(session) },
      customToolsMap,
      userId,
      metadata
    );
  }

  /**
   * Delete a tool router session by ID.
   *
   * Deleted sessions immediately stop being retrievable or executable. Deleting
   * a missing or already-deleted session surfaces the backend 404.
   */
  async delete(
    id: string,
    requestOptions?: ComposioRequestOptions
  ): Promise<ToolRouterSessionDeleteResponse> {
    return deleteToolRouterSession(this.client, id, requestOptions);
  }
}

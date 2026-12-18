import { telemetry } from '../telemetry/Telemetry';
import { Composio as ComposioClient, BadRequestError, ConflictError } from '@composio/client';
import type { BaseComposioProvider } from '../provider/BaseProvider';
import type { ComposioConfig } from '../composio';
import type { ComposioRequestOptions } from '../types/requestOptions.types';
import { withCancellation } from '../utils/cancellation';
import { withoutRetries } from '../utils/retries';
import { executeWithSessionModifiers } from '../utils/sessionExecuteModifiers';
import { ComposioRequestCancelledError } from '../errors/SDKErrors';
import { handleToolExecutionError } from '../errors/ToolErrors';
import {
  ComposioSessionConfigConflictError,
  ComposioToolInputRequiredError,
} from '../errors/ToolRouterErrors';
import {
  ToolRouterMCPServerConfig,
  SessionExperimental,
  ToolRouterToolkitsOptions,
  ToolRouterToolkitsOptionsSchema,
  ToolRouterSessionSearchResponse,
  ToolRouterSessionSearchResponseSchema,
  ToolRouterSessionExecuteResponse,
  ToolRouterSessionExecuteResponseSchema,
  ToolRouterSessionProxyExecuteResponse,
  ToolRouterSessionExecuteOptions,
  ToolRouterSessionExecuteMetaOptions,
  ToolRouterSessionMetaToolSlug,
  ToolRouterSessionConfig,
  ToolRouterSessionMetadata,
  ToolRouterSessionPreloadConfig,
  ToolRouterSessionWorkbenchConfig,
  ToolRouterSessionWarning,
  ToolRouterUpdateSessionConfig,
  ToolRouterUpdateSessionConfigSchema,
  ToolRouterSessionEnsureConnectedOptions,
  ToolRouterSessionEnsureConnectedOptionsSchema,
  ToolRouterSessionEnsureConnectedResult,
  ToolRouterSessionListConfigHistoryOptions,
  ToolRouterSessionListConfigHistoryOptionsSchema,
  type ToolRouterSessionListConfigHistoryResponse,
  type ToolRouterSessionDeleteResponse,
} from '../types/toolRouter.types';
import {
  transformSearchResponse,
  transformExecuteResponse,
  transformProxyExecuteResponse,
} from '../utils/transformers/toolRouterResponseTransform';
import { SessionMetaToolOptions } from '../types/modifiers.types';
import { ConnectionRequest } from '../types/connectionRequest.types';
import { createConnectionRequest } from './ConnectionRequest';
import {
  ConnectedAccountExperimentalSchema,
  ConnectedAccountStatuses,
  ConnectedAccountType,
  ConnectedAccountAclConfig,
} from '../types/connectedAccounts.types';
import { ACL_ONLY_FOR_SHARED_ERROR_FRAGMENT, serializeExperimentalForWire } from './Experimental';
import { z } from 'zod/v3';
import { transform } from '../utils/transform';
import { ToolkitConnectionStateSchema } from '../types/toolRouter.types';
import {
  ComposioAclOnlyForSharedError,
  ComposioInvalidModifierError,
  ValidationError,
} from '../errors';
import { Tools } from './Tools';
import { ToolRouterSessionFilesMount } from './ToolRouterSessionFileMount';
import type {
  CustomToolsMap,
  CustomToolsMapEntry,
  SessionContext,
  RegisteredLocalTool,
  RegisteredLocalToolkit,
} from '../types/customTool.types';
import { ToolSchema, type Tool, type ToolExecuteResponse } from '../types/tool.types';
import type { ExecuteToolCallOptions } from '../types/provider.types';
import type { SessionProxyExecuteParams } from '../types/toolRouter.types';
import type {
  SessionExecuteMetaParams,
  SessionExecuteParams,
  SessionLinkParams,
  SessionPatchParams,
  SessionPatchResponse,
} from '@composio/client/resources/tool-router/session';
import { SessionProxyExecuteParamsSchema } from '../types/toolRouter.types';
import { SessionContextImpl } from './SessionContext';
import {
  assertUnambiguousCustomToolSlug,
  findCustomTool,
  executeCustomTool,
} from './customToolExecution';
import {
  findCustomToolMapEntryByFinalSlug,
  findCustomToolMapEntryByToolkitAndOriginalSlug,
} from './CustomTool';
import { transformProxyParams } from './proxyParamsTransform';
import { transformToolRouterUpdateParams } from '../lib/toolRouterParams';
import { parseSessionConfigInput } from '../lib/sessionConfigConflict';
import { getSourceSessionConfig } from '../lib/toolRouterSourceSessionConfig';
import { deleteToolRouterSession } from '../lib/toolRouterSessionDelete';

const COMPOSIO_MULTI_EXECUTE_TOOL = 'COMPOSIO_MULTI_EXECUTE_TOOL';

/** The request fields that carry the user's answers to an earlier `input_required` call. */
function inputResponseParams(
  options: ToolRouterSessionExecuteMetaOptions | undefined
): Pick<SessionExecuteParams, 'input_responses' | 'request_state'> {
  return {
    ...(options?.inputResponses !== undefined && { input_responses: options.inputResponses }),
    ...(options?.requestState !== undefined && { request_state: options.requestState }),
  };
}

export const DIRECT_CUSTOM_TOOL_DESCRIPTION_PREFIX =
  '[Direct tool - call directly, no search needed beforehand.]';

/**
 * Options accepted by {@link ToolRouterSession.authorize}.
 *
 * Validated at the SDK boundary so callers get clear `ValidationError`s for
 * oversized ACL lists or invalid `userId`s — same caps as the equivalent
 * `composio.connectedAccounts.link()` path (≤1000 entries per list, each
 * `userId` 1..256 characters).
 */
const AuthorizeOptionsSchema = z.object({
  callbackUrl: z.string().optional(),
  alias: z.string().optional(),
  experimental: ConnectedAccountExperimentalSchema.optional(),
});

/**
 * A Composio session — the object returned by `composio.sessions.create(...)`
 * and `composio.sessions.use(...)` (also reachable via the top-level
 * `composio.create(...)` / `composio.use(...)` aliases).
 *
 * This is the canonical session surface. Use it to fetch session-scoped tools,
 * authorize toolkits, search, and execute tools. The public return type is
 * `Session` (with `mcp` surfaced, returned when `{ mcp: true }` is passed) or
 * `SessionWithoutMcp` (the default, with `mcp` omitted from the type); this
 * class is the concrete runtime form behind both.
 *
 * @see {@link Sessions} for the `composio.sessions` factory.
 */
export class ToolRouterSession<
  TToolCollection,
  TTool,
  TProvider extends BaseComposioProvider<TToolCollection, TTool, unknown>,
> {
  public readonly sessionId: string;
  /** Hosted MCP endpoint (`session.mcp.url` / `session.mcp.headers`). Exists on every session at runtime, but only surfaced in the type when the session is created with `{ mcp: true }` (which returns `Session`); the default `SessionWithoutMcp` omits `mcp`, so MCP is an explicit opt-in. See https://docs.composio.dev/docs/sessions-via-mcp */
  public readonly mcp: ToolRouterMCPServerConfig;
  public readonly experimental: SessionExperimental;
  /**
   * The session's current configuration (policy snapshot and runtime
   * settings). Refreshed in place by `update()`. For saved, reusable Session
   * configs, see `composio.sessionConfigs`.
   */
  public config: ToolRouterSessionConfig;
  public preload: ToolRouterSessionPreloadConfig;
  /** Resolved sandbox (code-execution) config returned by the API. `enable` defaults to `true` server-side. */
  public sandbox?: ToolRouterSessionWorkbenchConfig;
  /**
   * Version of the server-side configuration this object last observed.
   * Refreshed in place by `update()`. Pass it as `expectedConfigVersion` to
   * make an update conditional.
   */
  public configVersion?: number;
  public warnings: ToolRouterSessionWarning[];
  private readonly preloadedCustomToolSlugs: string[];
  private readonly inlineCustomToolsPayload: ToolRouterSessionMetadata['inlineCustomToolsPayload'];

  /** Singleton session context — shared across all custom tool executions */
  private readonly sessionContext?: SessionContext;

  constructor(
    private readonly client: ComposioClient,
    private readonly sdkConfig: ComposioConfig<TProvider> | undefined,
    sessionId: string,
    mcp: ToolRouterMCPServerConfig,
    experimentalOverrides?: Pick<SessionExperimental, 'assistivePrompt' | 'sourceSessionConfig'>,
    private readonly customToolsMap?: CustomToolsMap,
    private readonly userId?: string,
    metadata?: ToolRouterSessionMetadata
  ) {
    const config: ToolRouterSessionConfig = metadata?.config ?? {
      user_id: userId ?? '',
      execute: {},
      search: {},
      preload: { tools: [] },
      instant: false,
    };

    if (customToolsMap && !userId) {
      throw new Error('userId is required when custom tools are bound to a session.');
    }

    this.sessionId = sessionId;
    this.mcp = mcp;
    this.experimental = {
      assistivePrompt: experimentalOverrides?.assistivePrompt,
      files: new ToolRouterSessionFilesMount(client, sessionId),
      sourceSessionConfig: experimentalOverrides?.sourceSessionConfig,
    };
    this.config = config;
    this.preload = metadata?.preload ?? config.preload;
    this.sandbox = metadata?.workbench ?? config.workbench;
    this.configVersion = metadata?.configVersion;
    this.warnings = metadata?.warnings ?? [];
    this.preloadedCustomToolSlugs = metadata?.preloadedCustomToolSlugs ?? [];
    this.inlineCustomToolsPayload = metadata?.inlineCustomToolsPayload;

    // Create singleton session context if custom tools are bound
    if (customToolsMap && userId) {
      this.sessionContext = new SessionContextImpl(
        client,
        userId,
        sessionId,
        customToolsMap,
        this.inlineCustomToolsPayload
      );
    }

    telemetry.instrument(this, 'ToolRouterSession');
  }

  /**
   * Resolved sandbox config for the session.
   *
   * @deprecated Use `session.sandbox` instead. `workbench` is a backwards-compatible alias and will be removed in a future release.
   */
  public get workbench(): ToolRouterSessionWorkbenchConfig | undefined {
    return this.sandbox;
  }

  public set workbench(value: ToolRouterSessionWorkbenchConfig | undefined) {
    this.sandbox = value;
  }

  /**
   * Get the tools available in the session, formatted for your AI framework.
   * Requires a provider to be configured in the Composio constructor.
   *
   * When custom tools are bound to the session, execution of COMPOSIO_MULTI_EXECUTE_TOOL
   * is intercepted: local tools are executed in-process, remote tools are sent to the backend.
   */
  async tools(
    modifiers?: SessionMetaToolOptions,
    requestOptions?: ComposioRequestOptions
  ): Promise<ReturnType<TProvider['wrapTools']>> {
    const ToolsModel = new Tools<TToolCollection, TTool, TProvider>(this.client, this.sdkConfig);
    const rawTools = await ToolsModel.getRawToolRouterSessionTools(
      this.sessionId,
      undefined,
      requestOptions
    );
    const tools = await this.applySchemaModifier(rawTools, modifiers?.modifySchema);
    const sessionTools = await this.addPreloadedCustomTools(tools, modifiers);
    const rawToolBySlug = new Map(rawTools.map(tool => [tool.slug.toUpperCase(), tool]));

    if (this.hasCustomTools()) {
      // Create an execute function that splits local/remote tools in COMPOSIO_MULTI_EXECUTE_TOOL
      const routingExecuteFn = async (
        toolSlug: string,
        input: Record<string, unknown>,
        callOptions?: ExecuteToolCallOptions
      ): Promise<ToolExecuteResponse> => {
        if (toolSlug === COMPOSIO_MULTI_EXECUTE_TOOL) {
          const multiExecuteTool = rawTools.find(tool => tool.slug === toolSlug);
          // What the provider's hook throws (a pause, say) must stop the whole
          // batch, so routeMultiExecute rethrows it instead of reporting a
          // remote failure and running the local tools.

          let hookFailure: { error: unknown } | undefined;
          const onInputRequired = callOptions?.onInputRequired;
          const remoteCallOptions: ExecuteToolCallOptions | undefined = onInputRequired && {
            onInputRequired: async requests => {
              try {
                return await onInputRequired(requests);
              } catch (error) {
                hookFailure = { error };
                throw error;
              }
            },
          };

          return executeWithSessionModifiers(
            modifiers,
            {
              toolSlug,
              toolkitSlug: multiExecuteTool?.toolkit?.slug ?? 'composio',
              sessionId: this.sessionId,
            },
            input,
            params =>
              this.routeMultiExecute(
                params,
                remoteInput =>
                  this.executeBackendSessionTool(
                    ToolsModel,
                    toolSlug,
                    remoteInput,
                    undefined,
                    multiExecuteTool,
                    remoteCallOptions
                  ),
                error => hookFailure !== undefined && hookFailure.error === error
              )
          );
        }

        const customTool = findCustomTool(this.customToolsMap, toolSlug);

        if (customTool) {
          // The canonical bound slug and the toolkit the emitted schema advertises,
          // so a hook matches the tool whatever spelling the caller used.
          return executeWithSessionModifiers(
            modifiers,
            {
              toolSlug: customTool.finalSlug,
              toolkitSlug: customTool.toolkit ?? 'custom',
              sessionId: this.sessionId,
            },
            input,
            params => executeCustomTool(customTool, params, this.sessionContext!)
          );
        }

        assertUnambiguousCustomToolSlug(this.customToolsMap, toolSlug);
        return this.executeBackendSessionTool(
          ToolsModel,
          toolSlug,
          input,
          modifiers,
          rawToolBySlug.get(toolSlug.toUpperCase()),
          callOptions
        );
      };

      if (!this.sdkConfig?.provider) {
        throw new Error(
          'A provider is required when using custom tools with session.tools(). ' +
            'Pass a provider in the Composio constructor.'
        );
      }

      return this.sdkConfig.provider.wrapTools(sessionTools, routingExecuteFn) as ReturnType<
        TProvider['wrapTools']
      >;
    }

    // Standard path (no local tools)
    const wrappedTools = modifiers?.modifySchema
      ? ToolsModel.wrapToolsForToolRouter(this.sessionId, sessionTools, modifiers, rawTools)
      : ToolsModel.wrapToolsForToolRouter(this.sessionId, sessionTools, modifiers);

    return wrappedTools as ReturnType<TProvider['wrapTools']>;
  }

  private async applySchemaModifier(
    tools: Tool[],
    modifier?: SessionMetaToolOptions['modifySchema']
  ): Promise<Tool[]> {
    if (!modifier) {
      return tools;
    }

    if (typeof modifier !== 'function') {
      throw new ComposioInvalidModifierError('Invalid schema modifier. Not a function.');
    }

    return Promise.all(
      tools.map(tool =>
        modifier({
          toolSlug: tool.slug,
          toolkitSlug: tool.toolkit?.slug ?? 'unknown',
          schema: ToolSchema.parse(tool),
        })
      )
    );
  }

  private async addPreloadedCustomTools(
    tools: Tool[],
    modifiers?: SessionMetaToolOptions
  ): Promise<Tool[]> {
    const customTools = await this.getPreloadedCustomToolSchemas(modifiers);

    if (!customTools.length) {
      return tools;
    }

    const existingSlugs = new Set(tools.map(tool => tool.slug.toUpperCase()));
    const appendedTools = customTools.filter(tool => !existingSlugs.has(tool.slug.toUpperCase()));

    if (!appendedTools.length) {
      return tools;
    }

    return [...tools, ...appendedTools];
  }

  private async getPreloadedCustomToolSchemas(modifiers?: SessionMetaToolOptions): Promise<Tool[]> {
    if (!this.customToolsMap || !this.preloadedCustomToolSlugs.length) {
      return [];
    }

    const tools: Tool[] = [];

    for (const slug of this.preloadedCustomToolSlugs) {
      const entry = findCustomToolMapEntryByFinalSlug(this.customToolsMap, slug);

      if (!entry) {
        continue;
      }

      let tool = this.customToolEntryToTool(entry);

      if (modifiers?.modifySchema) {
        tool = await modifiers.modifySchema({
          toolSlug: tool.slug,
          toolkitSlug: tool.toolkit?.slug ?? 'custom',
          schema: tool,
        });
      }

      tools.push(tool);
    }

    return tools;
  }

  private customToolEntryToTool(entry: CustomToolsMapEntry): Tool {
    const toolkitSlug = entry.toolkit ?? 'custom';
    const customToolkit = this.customToolsMap?.toolkits?.find(
      toolkit => toolkit.slug.toLowerCase() === toolkitSlug.toLowerCase()
    );
    const toolkitName = customToolkit?.name ?? entry.toolkit ?? 'Custom';

    return {
      slug: entry.finalSlug,
      name: entry.handle.name,
      description: `${DIRECT_CUSTOM_TOOL_DESCRIPTION_PREFIX}\n${entry.handle.description}`,
      inputParameters: entry.handle.inputSchema as Tool['inputParameters'],
      outputParameters: entry.handle.outputSchema as Tool['outputParameters'],
      tags: [],
      toolkit: {
        slug: toolkitSlug,
        name: toolkitName,
      },
      isDeprecated: false,
      availableVersions: [],
      scopes: [],
      isNoAuth: !entry.handle.extendsToolkit,
    };
  }

  /**
   * List all local tools registered in this session.
   * Returns tools with their final slugs, schemas, and resolved toolkit.
   *
   * @param options.toolkit - Filter by toolkit slug (e.g. 'gmail', 'DEV_TOOLS')
   * @returns Array of registered local tools
   */
  localTools(options?: { toolkit?: string }): RegisteredLocalTool[] {
    if (!this.customToolsMap) return [];

    const entries = Array.from(this.customToolsMap.byFinalSlug.values());
    const filtered = options?.toolkit
      ? entries.filter(e => e.toolkit?.toLowerCase() === options.toolkit!.toLowerCase())
      : entries;

    return filtered.map(entry => ({
      slug: entry.finalSlug,
      name: entry.handle.name,
      description: entry.handle.description,
      toolkit: entry.toolkit,
      inputSchema: entry.handle.inputSchema,
      outputSchema: entry.handle.outputSchema,
    }));
  }

  /**
   * @deprecated Use `localTools()` instead.
   */
  customTools(options?: { toolkit?: string }): RegisteredLocalTool[] {
    return this.localTools(options);
  }

  /**
   * List all toolkits of local tools registered in this session.
   * Returns toolkits with their tools showing final slugs.
   *
   * @returns Array of registered toolkits of local tools
   */
  localToolkits(): RegisteredLocalToolkit[] {
    const toolkits = this.customToolsMap?.toolkits;

    if (!toolkits?.length) return [];

    return toolkits.map(tk => ({
      slug: tk.slug,
      name: tk.name,
      description: tk.description,
      tools: tk.tools.map(tool => {
        // Look up by toolkit + original slug so toolkits can safely reuse common names
        // like VERSION, CLICK, or SEARCH without losing the backend-assigned final slug.
        // Only trust a bare alias that belongs to this toolkit.
        const bare = this.customToolsMap!.byOriginalSlug.get(tool.slug.toUpperCase());
        const entry =
          findCustomToolMapEntryByToolkitAndOriginalSlug(this.customToolsMap, tk.slug, tool.slug) ??
          (bare?.toolkit && bare.toolkit.toLowerCase() === tk.slug.toLowerCase()
            ? bare
            : undefined);

        return {
          slug: entry?.finalSlug ?? tool.slug,
          name: tool.name,
          description: tool.description,
          toolkit: tk.slug,
          inputSchema: tool.inputSchema,
          outputSchema: tool.outputSchema,
        };
      }),
    }));
  }

  /**
   * @deprecated Use `localToolkits()` instead.
   */
  customToolkits(): RegisteredLocalToolkit[] {
    return this.localToolkits();
  }

  /**
   * Initiate an authorization flow for a toolkit.
   * Returns a ConnectionRequest with a redirect URL for the user.
   *
   * Pass `experimental: { accountType: 'SHARED', aclConfigForShared }` to
   * create a SHARED connection with a per-user ACL in one flow. Default
   * behaviour (omit the block) creates a PRIVATE connection.
   *
   * Experimental — shape may change in future releases.
   *
   * `aclConfigForShared` is validated against the same caps as
   * `composio.connectedAccounts.link()` (≤1000 entries per list, each
   * `userId` 1..256 characters). Invalid input throws `ValidationError`
   * at the SDK boundary.
   */
  async authorize(
    toolkit: string,
    options?: {
      callbackUrl?: string;
      alias?: string;
      experimental?: {
        accountType?: ConnectedAccountType;
        aclConfigForShared?: ConnectedAccountAclConfig;
      };
    },
    requestOptions?: ComposioRequestOptions
  ): Promise<ConnectionRequest> {
    const parsedAuthorizeOptions = AuthorizeOptionsSchema.safeParse(options ?? {});

    if (!parsedAuthorizeOptions.success) {
      throw new ValidationError('Failed to parse tool router authorize options', {
        cause: parsedAuthorizeOptions.error,
      });
    }

    const opts = parsedAuthorizeOptions.data;
    const experimentalWire = serializeExperimentalForWire(opts.experimental);
    const body: SessionLinkParams = {
      toolkit,
      ...(opts.callbackUrl !== undefined && { callback_url: opts.callbackUrl }),
      ...(opts.alias !== undefined && { alias: opts.alias }),
      ...(experimentalWire !== undefined && {
        experimental: experimentalWire as NonNullable<SessionLinkParams['experimental']>,
      }),
    };

    let response;

    try {
      response = await withCancellation(
        () => this.client.toolRouter.session.link(this.sessionId, body, requestOptions),
        requestOptions?.signal
      );
    } catch (error) {
      // Caller-initiated cancellation must surface as the typed error,
      // not get remapped to a domain error below.
      if (error instanceof ComposioRequestCancelledError) {
        throw error;
      }

      // The server rejects ACL on PRIVATE connections — surface that as a
      // typed error mirroring `composio.connectedAccounts.link()`.
      if (
        error instanceof BadRequestError &&
        typeof error.message === 'string' &&
        error.message.includes(ACL_ONLY_FOR_SHARED_ERROR_FRAGMENT)
      ) {
        throw new ComposioAclOnlyForSharedError(error.message, { cause: error });
      }

      throw error;
    }

    return createConnectionRequest(
      this.client,
      response.connected_account_id,
      ConnectedAccountStatuses.INITIATED,
      response.redirect_url
    );
  }

  /**
   * Ensure a toolkit has an active connection in this session, reconciling
   * `authorize()`/`session.link` with the session's active connection state.
   *
   * If the session already resolves an ACTIVE connection (or the toolkit is
   * no-auth), this returns immediately without creating a link — unlike
   * `authorize()`, which always starts a new link flow, even when one is
   * already connected. Otherwise it starts the authorization flow and waits
   * for the new connection to become ACTIVE.
   *
   * For interactive flows that should surface the redirect URL instead of
   * blocking, use `authorize()` and its `waitForConnection()` directly.
   *
   * @param toolkit - The toolkit slug to ensure a connection for (e.g. 'github')
   * @param options - Optional authorization options plus `timeout` (ms to wait
   *   for a newly-initiated connection, default 60000)
   * @returns The toolkit's canonical slug, whether it was already connected,
   *   and the active connected account (omitted for no-auth toolkits)
   * @throws {ValidationError} If the options fail validation
   * @throws {ConnectionRequestTimeoutError} If a newly-initiated connection does
   *   not become active within `timeout`
   * @throws {ConnectionRequestFailedError} If the new connection enters a failed,
   *   expired, or revoked state
   *
   * @example
   * ```typescript
   * const session = await composio.sessions.create('user_123', { toolkits: ['github'] });
   * const { wasConnected, connectedAccount } = await session.ensureConnected('github');
   * if (!wasConnected) console.log('Newly linked:', connectedAccount?.id);
   * ```
   */
  async ensureConnected(
    toolkit: string,
    options?: ToolRouterSessionEnsureConnectedOptions,
    requestOptions?: ComposioRequestOptions
  ): Promise<ToolRouterSessionEnsureConnectedResult> {
    const parsedOptions = ToolRouterSessionEnsureConnectedOptionsSchema.safeParse(options ?? {});

    if (!parsedOptions.success) {
      throw new ValidationError('Failed to parse tool router ensureConnected options', {
        cause: parsedOptions.error,
      });
    }

    const { callbackUrl, alias, experimental, timeout } = parsedOptions.data;
    const state = await this.toolkits({ toolkits: [toolkit] }, requestOptions);
    const existing = state.items.find(item => item.slug.toLowerCase() === toolkit.toLowerCase());

    if (existing?.isNoAuth) {
      return { toolkit: existing.slug, wasConnected: true };
    }

    const activeAccount = existing?.connection?.connectedAccount;

    if (existing?.connection?.isActive && activeAccount) {
      return {
        toolkit: existing.slug,
        wasConnected: true,
        connectedAccount: { id: activeAccount.id, status: activeAccount.status },
      };
    }

    const request = await this.authorize(
      toolkit,
      {
        ...(callbackUrl !== undefined && { callbackUrl }),
        ...(alias !== undefined && { alias }),
        ...(experimental !== undefined && { experimental }),
      },
      requestOptions
    );
    const account = await request.waitForConnection(timeout);

    return {
      toolkit: existing?.slug ?? toolkit,
      wasConnected: false,
      connectedAccount: { id: account.id, status: account.status },
    };
  }

  /**
   * Query the connection state of toolkits in the session.
   * Supports pagination and filtering by toolkit slugs.
   */
  async toolkits(options?: ToolRouterToolkitsOptions, requestOptions?: ComposioRequestOptions) {
    const toolkitOptions = ToolRouterToolkitsOptionsSchema.safeParse(options ?? {});

    if (!toolkitOptions.success) {
      throw new ValidationError('Failed to parse toolkits options', {
        cause: toolkitOptions.error,
      });
    }

    const toolkitsParams = {
      cursor: toolkitOptions.data.cursor,
      limit: toolkitOptions.data.limit,
      toolkits: toolkitOptions.data.toolkits,
      is_connected: toolkitOptions.data.isConnected,
      search: toolkitOptions.data.search,
    };
    const result = await withCancellation(
      () => this.client.toolRouter.session.toolkits(this.sessionId, toolkitsParams, requestOptions),
      requestOptions?.signal
    );
    const toolkitConnectedStates = result.items.map(item => {
      const connectedState = transform(item)
        .with(ToolkitConnectionStateSchema)
        .using(item => ({
          slug: item.slug,
          name: item.name,
          logo: item.meta?.logo,
          isNoAuth: item.is_no_auth,
          connection: item.is_no_auth
            ? undefined
            : {
                isActive: item.connected_account?.status === 'ACTIVE',
                authConfig: item.connected_account && {
                  id: item.connected_account?.auth_config.id,
                  mode: item.connected_account?.auth_config.auth_scheme,
                  isComposioManaged: item.connected_account?.auth_config.is_composio_managed,
                },
                connectedAccount: item.connected_account
                  ? {
                      id: item.connected_account.id,
                      status: item.connected_account.status,
                    }
                  : undefined,
              },
        }));

      return connectedState;
    });

    return {
      items: toolkitConnectedStates,
      cursor: result.next_cursor ?? undefined,
      totalPages: result.total_pages,
    };
  }

  /**
   * Search for tools by semantic use case.
   * Returns relevant tools for the given query with schemas and guidance.
   */
  async search(
    params: {
      query: string;
      toolkits?: string[];
    },
    requestOptions?: ComposioRequestOptions
  ): Promise<ToolRouterSessionSearchResponse> {
    const searchParams = {
      queries: [{ use_case: params.query }],
      ...(params.toolkits?.length ? { toolkits: params.toolkits } : {}),
      ...(this.inlineCustomToolsPayload && { experimental: this.inlineCustomToolsPayload }),
    };
    const response = await withCancellation(
      () => this.client.toolRouter.session.search(this.sessionId, searchParams, requestOptions),
      requestOptions?.signal
    );
    const transformed = transformSearchResponse(response);

    return ToolRouterSessionSearchResponseSchema.parse(transformed);
  }

  /**
   * Execute a tool within the session.
   *
   * For custom tools, accepts the full slug (e.g. "LOCAL_GREP") or the
   * original slug (e.g. "GREP") when that original slug is unique across
   * the session's custom tools and toolkits. Custom tools are executed
   * in-process; remote tools are sent to the Composio backend.
   *
   * @param toolSlug - The tool slug to execute
   * @param arguments_ - Optional tool arguments
   * @param options - Optional execution options
   * @param options.account - Account identifier for direct app tool execution. Accepted on every project: in multi-account sessions it picks the account; on single-account projects it must match one of the session's active connections for the toolkit. Helper/meta tools either ignore this top-level field or define their own account-selection fields.
   * @param options.inputResponses - Experimental. The user's answers to an earlier `ComposioToolInputRequiredError`, keyed by the IDs in its `inputRequests`. Repeat the same call with them.
   * @param options.requestState - Experimental. The `requestState` of that error, sent back unchanged.
   * @returns The tool execution result. `resultType: 'blocked'` means a session hook blocked the call; `error` then holds the hook's message
   * @throws {ComposioToolInputRequiredError} If the tool needs input from the user (for example an approval) before it can run
   */
  async execute(
    toolSlug: string,
    arguments_?: Record<string, unknown>,
    options?: ToolRouterSessionExecuteOptions,
    requestOptions?: ComposioRequestOptions
  ): Promise<ToolRouterSessionExecuteResponse> {
    // Check if this is a local tool (by original or final slug)
    const entry = findCustomTool(this.customToolsMap, toolSlug);

    if (entry) {
      // Bail before invoking user code if the caller has already aborted.
      // Custom-tool execution is *cooperative*: long-running user code
      // won't observe later aborts unless the user wires the signal into
      // their own fetch/work — we pass it through via the executeCustomTool
      // session context so they can.
      if (requestOptions?.signal?.aborted) {
        throw new ComposioRequestCancelledError();
      }

      const result = await executeCustomTool(entry, arguments_ ?? {}, this.sessionContext!, {
        signal: requestOptions?.signal,
      });

      return {
        data: result.data,
        error: result.error,
        logId: '',
        resultType: result.successful ? 'completed' : 'failed',
      };
    }

    assertUnambiguousCustomToolSlug(this.customToolsMap, toolSlug);

    // Remote execution
    const executeParams: SessionExecuteParams = {
      tool_slug: toolSlug,
      arguments: arguments_ ?? {},
      ...inputResponseParams(options),
    };

    if (options?.account) {
      executeParams.account = options.account;
    }

    if (this.inlineCustomToolsPayload) {
      executeParams.experimental = this.inlineCustomToolsPayload;
    }

    const response = await withCancellation(
      () =>
        this.client.toolRouter.session.execute(
          this.sessionId,
          executeParams,
          withoutRetries(requestOptions)
        ),
      requestOptions?.signal
    ).catch((error: unknown) => {
      throw handleToolExecutionError(toolSlug, error as Error);
    });
    const transformed = transformExecuteResponse(response, toolSlug);

    return ToolRouterSessionExecuteResponseSchema.parse(transformed);
  }

  /**
   * Execute a Composio meta tool (`COMPOSIO_*`) within the session.
   *
   * `session.execute()` also runs meta tools. This method only accepts meta
   * tool slugs, so a typo is a type error instead of a failed request. The call
   * is sent to the Composio backend as is: custom tools named in a
   * `COMPOSIO_MULTI_EXECUTE_TOOL` call are not run in-process here.
   *
   * @param slug - The meta tool slug to execute
   * @param arguments_ - Optional meta tool arguments
   * @param options - Experimental. The user's answers to an earlier `ComposioToolInputRequiredError` (`inputResponses`) and its `requestState`, as in `session.execute()`
   * @returns The tool execution result, in the same shape as `session.execute()`
   * @throws {ComposioToolInputRequiredError} If the tool needs input from the user (for example an approval) before it can run
   *
   * @example
   * ```typescript
   * const { data, resultType } = await session.executeMeta('COMPOSIO_SEARCH_TOOLS', {
   *   queries: [{ use_case: 'send an email' }],
   * });
   * ```
   */
  async executeMeta(
    slug: ToolRouterSessionMetaToolSlug,
    arguments_?: Record<string, unknown>,
    options?: ToolRouterSessionExecuteMetaOptions,
    requestOptions?: ComposioRequestOptions
  ): Promise<ToolRouterSessionExecuteResponse> {
    const executeMetaParams: SessionExecuteMetaParams = {
      slug,
      arguments: arguments_ ?? {},
      ...inputResponseParams(options),
    };

    if (this.inlineCustomToolsPayload) {
      executeMetaParams.experimental = this.inlineCustomToolsPayload;
    }

    const response = await withCancellation(
      () =>
        this.client.toolRouter.session.executeMeta(
          this.sessionId,
          executeMetaParams,
          withoutRetries(requestOptions)
        ),
      requestOptions?.signal
    ).catch((error: unknown) => {
      throw handleToolExecutionError(slug, error as Error);
    });
    const transformed = transformExecuteResponse(response, slug);

    return ToolRouterSessionExecuteResponseSchema.parse(transformed);
  }

  /**
   * Proxy an API call through Composio's auth layer using the session's connected account.
   * The backend resolves the connected account from the toolkit within the session.
   *
   * @param params - Proxy request parameters (toolkit, endpoint, method, body, headers/query params)
   * @returns The proxied API response with status, data and headers (`resultType: 'completed'`), or `resultType: 'blocked'` with the hook's message when a session hook blocked the request
   * @throws {ComposioToolInputRequiredError} If the call needs input from the user before it can run
   */
  async proxyExecute(
    params: SessionProxyExecuteParams,
    requestOptions?: ComposioRequestOptions
  ): Promise<ToolRouterSessionProxyExecuteResponse> {
    const validated = SessionProxyExecuteParamsSchema.safeParse(params);

    if (!validated.success) {
      throw new ValidationError('Invalid proxy execute parameters', { cause: validated.error });
    }

    const clientParams = transformProxyParams(validated.data);
    const response = await withCancellation(
      () =>
        this.client.toolRouter.session.proxyExecute(
          this.sessionId,
          clientParams,
          withoutRetries(requestOptions)
        ),
      requestOptions?.signal
    );

    return transformProxyExecuteResponse(
      response,
      `${validated.data.method} proxy call for toolkit ${validated.data.toolkit}`
    );
  }

  /**
   * Partially update the session configuration.
   *
   * Only the fields provided are changed; omitted fields are preserved. For
   * each policy block `null` removes the stored override (which can increase
   * access: `toolkits: null` restores the unrestricted default, while
   * `toolkits: []` denies every app toolkit and is sent as-is). Supplied
   * `tools`, `authConfigs` and `connectedAccounts` maps replace the stored
   * map entirely. `manageConnections.callbackUrl: null` removes only the
   * stored callback URL.
   *
   * By default the request carries no precondition: the last writer wins.
   * Pass `expectedConfigVersion` (for example `session.configVersion`) to make
   * the update conditional: the API then applies it only when the stored
   * version still matches, and a concurrent change surfaces as
   * {@link ComposioSessionConfigConflictError} (HTTP 409) instead of being
   * overwritten. The API must support the `expected_config_version` field;
   * otherwise it rejects the request with a 400. `expectedConfigVersion: false`
   * is the same as omitting it. The PATCH is never retried by the transport,
   * so a 409 is reported exactly once. On conflict this object is left
   * unchanged: re-fetch the session with `sessions.use(sessionId)` and retry
   * against the fresh `configVersion`.
   *
   * Set `experimental.sessionConfigId` to apply a saved Session config.
   * A linked config restricts access alongside the session's own filters.
   * A copied config replaces them and rejects `toolkits`, `tools` or `tags`
   * in the same request. Set the ID to `null` to detach the config. This
   * keeps the session's own filters and leaves the saved config intact.
   * Combining a config ID with `hooks` throws a `ValidationError`
   * before any request. A 409 while applying a config means the session or the
   * config changed; re-fetch the session and retry. Backend 400, 403 and 404
   * errors, for example for an archived or missing config, surface unchanged.
   *
   * `config`, `configVersion`, `preload`, `sandbox`, `warnings` and
   * `experimental.sourceSessionConfig` are refreshed in place only after a
   * successful response, and the updated `config` is returned.
   */
  async update(
    config: ToolRouterUpdateSessionConfig,
    requestOptions?: ComposioRequestOptions
  ): Promise<ToolRouterSessionConfig> {
    const parsed = parseSessionConfigInput(ToolRouterUpdateSessionConfigSchema, config);
    const body = transformToolRouterUpdateParams(parsed);
    const expectedConfigVersion =
      parsed.expectedConfigVersion === false ? undefined : parsed.expectedConfigVersion;

    if (expectedConfigVersion !== undefined) {
      body.expected_config_version = expectedConfigVersion;
    }

    let response: SessionPatchResponse;

    try {
      response = await withCancellation(
        () =>
          this.client.toolRouter.session.patch(
            this.sessionId,
            // `expected_config_version` and the nullable policy blocks are not in
            // the spec until ComposioHQ/platform#13157 lands; the body is
            // serialized as-is.
            body as SessionPatchParams,
            { ...requestOptions, maxRetries: 0 }
          ),
        requestOptions?.signal
      );
    } catch (error) {
      if (error instanceof ConflictError) {
        const sessionConfigId = parsed.experimental?.sessionConfigId;

        if (typeof sessionConfigId === 'string') {
          throw new ComposioSessionConfigConflictError(
            `Session ${this.sessionId} or Session config ${sessionConfigId} changed while the config was being applied; re-fetch the session and retry the update`,
            {
              cause: error,
              meta: { sessionId: this.sessionId, sessionConfigId, expectedConfigVersion },
            }
          );
        }

        throw new ComposioSessionConfigConflictError(
          expectedConfigVersion === undefined
            ? `Session ${this.sessionId} configuration changed while this update was in flight; re-fetch the session and retry the update`
            : `Session ${this.sessionId} configuration is no longer at version ${expectedConfigVersion}; re-fetch the session and retry the update`,
          {
            cause: error,
            meta: { sessionId: this.sessionId, expectedConfigVersion },
          }
        );
      }

      throw error;
    }

    this.configVersion = response.config_version;
    this.config = response.config;
    this.preload = response.config.preload;
    this.sandbox = response.config.workbench;
    this.warnings = response.warnings ?? [];
    this.experimental.sourceSessionConfig = getSourceSessionConfig(response);
    return this.config;
  }

  /**
   * Delete this session.
   *
   * Deleted sessions immediately stop being retrievable or executable. Deleting
   * an already-deleted session surfaces the backend 404.
   */
  async delete(requestOptions?: ComposioRequestOptions): Promise<ToolRouterSessionDeleteResponse> {
    return deleteToolRouterSession(this.client, this.sessionId, requestOptions);
  }

  /**
   * Page through this session's configuration history, newest first. The
   * first page starts with the live config (`isCurrent: true`); every
   * `session.update()` archives the previous version as a history row.
   *
   * @param options - Optional `cursor` and `limit` (max 100)
   * @returns The config versions on this page plus pagination info
   * @throws {ValidationError} If the options fail validation
   *
   * @example
   * ```typescript
   * const { items, nextCursor } = await session.listConfigHistory({ limit: 10 });
   * console.log(items[0].version, items[0].isCurrent); // e.g. 3, true
   * console.log(items[1].config.toolkits);
   * ```
   */
  async listConfigHistory(
    options?: ToolRouterSessionListConfigHistoryOptions,
    requestOptions?: ComposioRequestOptions
  ): Promise<ToolRouterSessionListConfigHistoryResponse> {
    const parsedOptions = ToolRouterSessionListConfigHistoryOptionsSchema.safeParse(options ?? {});

    if (!parsedOptions.success) {
      throw new ValidationError('Failed to parse config history options', {
        cause: parsedOptions.error,
      });
    }

    const query = {
      cursor: parsedOptions.data.cursor,
      limit: parsedOptions.data.limit,
    };
    const response = await withCancellation(
      () => this.client.toolRouter.session.configHistory(this.sessionId, query, requestOptions),
      requestOptions?.signal
    );

    return {
      items: response.items.map(item => ({
        version: item.version,
        createdAt: item.created_at,
        isCurrent: item.is_current,
        config: item.config,
      })),
      nextCursor: response.next_cursor ?? null,
      totalPages: response.total_pages,
      currentPage: response.current_page,
      totalItems: response.total_items,
    };
  }

  // ── Private helpers ──────────────────────────────────────────

  /** Check if this session has any custom tools bound. */
  private hasCustomTools(): boolean {
    return (this.customToolsMap?.byFinalSlug.size ?? 0) > 0;
  }

  private executeBackendSessionTool(
    ToolsModel: Tools<TToolCollection, TTool, TProvider>,
    toolSlug: string,
    input: Record<string, unknown>,
    modifiers?: SessionMetaToolOptions,
    tool?: Tool,
    callOptions?: ExecuteToolCallOptions
  ): Promise<ToolExecuteResponse> {
    const body = { sessionId: this.sessionId, arguments: input };
    const options = {
      ...(this.inlineCustomToolsPayload && { experimental: this.inlineCustomToolsPayload }),
      ...(callOptions?.onInputRequired && { onInputRequired: callOptions.onInputRequired }),
    };

    return Object.keys(options).length > 0
      ? ToolsModel.executeSessionTool(toolSlug, body, modifiers, tool, options)
      : ToolsModel.executeSessionTool(toolSlug, body, modifiers, tool);
  }

  /** Parse an individual tool item from COMPOSIO_MULTI_EXECUTE_TOOL's tools array */
  private parseToolItem(item: unknown): { tool_slug: string; arguments: Record<string, unknown> } {
    if (typeof item !== 'object' || item === null) {
      return { tool_slug: '', arguments: {} };
    }

    const obj = item as Record<string, unknown>;

    return {
      tool_slug: typeof obj.tool_slug === 'string' ? obj.tool_slug : '',
      arguments: (obj.arguments as Record<string, unknown> | undefined) ?? {},
    };
  }

  /**
   * Route a COMPOSIO_MULTI_EXECUTE_TOOL call.
   * Splits the tools[] array into local and remote, executes each appropriately,
   * and merges results preserving original order.
   */
  private async routeMultiExecute(
    input: Record<string, unknown>,
    executeRemoteBatch: (input: Record<string, unknown>) => Promise<ToolExecuteResponse>,
    isCallerHookError: (error: unknown) => boolean = () => false
  ): Promise<ToolExecuteResponse> {
    const toolItems = input.tools as unknown[];

    if (!Array.isArray(toolItems) || toolItems.length === 0) {
      // Fallback: send to backend as-is
      return executeRemoteBatch(input);
    }

    const parsed = toolItems.map(item => this.parseToolItem(item));
    // Partition into local (with resolved entry) and remote
    const localItems: Array<{ index: number; entry: CustomToolsMapEntry }> = [];
    const remoteIndices: number[] = [];

    for (let i = 0; i < parsed.length; i++) {
      const entry = findCustomTool(this.customToolsMap, parsed[i].tool_slug);

      if (entry) {
        localItems.push({ index: i, entry });
      } else {
        assertUnambiguousCustomToolSlug(this.customToolsMap, parsed[i].tool_slug);
        remoteIndices.push(i);
      }
    }

    // All remote — just forward entire payload
    if (localItems.length === 0) {
      return executeRemoteBatch(input);
    }

    // A remote input request must reach the caller before any local handler runs.
    const ctx = this.sessionContext!;

    let remoteResult: ToolExecuteResponse | undefined;
    let remoteErrorMessage: string | null = null;

    if (remoteIndices.length > 0) {
      const remoteToolItems = remoteIndices.map(i => toolItems[i]);
      const remoteInput = { ...input, tools: remoteToolItems };

      try {
        remoteResult = await executeRemoteBatch(remoteInput);
      } catch (error) {
        if (error instanceof ComposioToolInputRequiredError || isCallerHookError(error)) {
          throw error;
        }

        remoteErrorMessage =
          (error instanceof Error ? error.message : String(error)) ||
          'Remote tool execution failed';
      }
    }

    const localResults = await Promise.all(
      localItems.map(async ({ index, entry }) => ({
        index,
        result: await executeCustomTool(entry, parsed[index].arguments, ctx),
      }))
    );

    // If only local tools, return the single/first result unwrapped
    if (remoteIndices.length === 0 && localResults.length === 1) {
      return localResults[0].result;
    }

    // Merge results into the backend's results[] format.
    const remoteData = (
      remoteResult?.data &&
      typeof remoteResult.data === 'object' &&
      !Array.isArray(remoteResult.data)
        ? remoteResult.data
        : {}
    ) as Record<string, unknown>;
    const remoteResults = remoteErrorMessage
      ? remoteIndices.map(index => ({
          response: { successful: false, data: {}, error: remoteErrorMessage },
          tool_slug: parsed[index].tool_slug,
          error: remoteErrorMessage,
        }))
      : ((Array.isArray(remoteData.results) ? remoteData.results : []) as Array<
          Record<string, unknown>
        >);
    // Build local result entries matching backend format
    const localEntries = localResults.map(({ index, result }) => ({
      response: {
        successful: result.successful,
        data: result.data,
        ...(result.error ? { error: result.error } : {}),
      },
      tool_slug: parsed[index].tool_slug,
      index,
      ...(result.error ? { error: result.error } : {}),
    }));
    // Restore original request order, then re-index sequentially so there are no collisions.
    const merged: Array<Record<string, unknown>> = [
      ...remoteResults.map((entry, remotePosition) => ({
        ...entry,
        index: remoteIndices[remotePosition] ?? remotePosition,
      })),
      ...localEntries,
    ].sort((a, b) => Number(a.index) - Number(b.index));
    const allResults = merged.map((entry, i): Record<string, unknown> => ({
      ...entry,
      index: i,
    }));
    const failedCount = allResults.filter(r => r.error).length;
    const mergedData: Record<string, unknown> = {
      ...remoteData,
      results: allResults,
    };

    if (
      localEntries.length > 0 &&
      (remoteErrorMessage ||
        ['total_count', 'success_count', 'error_count'].some(key => key in remoteData))
    ) {
      mergedData.total_count = allResults.length;
      mergedData.success_count = allResults.length - failedCount;
      mergedData.error_count = failedCount;
    }

    const remoteError =
      remoteErrorMessage ?? (typeof remoteResult?.error === 'string' ? remoteResult.error : null);
    // A failed execution can carry no error text, so success is read from each
    // result's own verdict and not from the absence of an error message.
    const hasAnyFailure =
      localResults.some(r => !r.result.successful) ||
      remoteResult?.successful === false ||
      !!remoteError;

    return {
      data: mergedData,
      error: hasAnyFailure
        ? failedCount > 0
          ? `${failedCount} out of ${allResults.length} tools failed`
          : remoteError
        : null,
      successful: !hasAnyFailure,
      ...(remoteResult?.instantCharge !== undefined && {
        instantCharge: remoteResult.instantCharge,
      }),
    };
  }
}

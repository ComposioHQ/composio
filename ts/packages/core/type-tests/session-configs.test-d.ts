/**
 * Type-level tests for saved Session configs.
 *
 * These tests fail the build (tsconfig.type-tests.json) if the public read
 * types drift from the generated client.
 */
import type {
  SessionConfigsListResponse,
  SessionConfigsRetrieveResponse,
} from '@composio/client/resources/session-configs';
import {
  Composio,
  experimental_createTool,
  experimental_createToolkit,
  SessionPreset,
  type SessionConfig,
  type SessionConfigListResponse,
  type SessionConfigPolicy,
  type SessionConfigSummary,
} from '../src';

declare const composio: Composio;

async function reads(): Promise<void> {
  const page: SessionConfigListResponse = await composio.sessionConfigs.list();
  const nextCursor: string | null = page.nextCursor;

  void nextCursor;
  await composio.sessionConfigs.list({ archived: true, limit: 50, cursor: 'c1' });
  // Deprecated and ignored, but still accepted so existing callers compile.
  await composio.sessionConfigs.list({ search: 'Daily' });
  // @ts-expect-error limit is a number
  await composio.sessionConfigs.list({ limit: '10' });

  const sessionConfig: SessionConfig = await composio.sessionConfigs.get('sc_1', {
    signal: new AbortController().signal,
  });
  const description: string | null = sessionConfig.description;

  void description;
}

// The SDK policy and the client policy are mutually assignable.
function policyMatchesClient(
  clientPolicy: SessionConfigsRetrieveResponse['config'],
  sdkPolicy: SessionConfigPolicy
): void {
  const _fromClient: SessionConfigPolicy = clientPolicy;
  const _toClient: SessionConfigsRetrieveResponse['config'] = sdkPolicy;

  void _fromClient;
  void _toClient;
}

// Every client list item field has a camelCased SDK counterpart.
function summaryMatchesClient(
  item: SessionConfigsListResponse['items'][number]
): SessionConfigSummary {
  return {
    id: item.id,
    name: item.name,
    archived: item.archived,
    createdAt: item.created_at,
    updatedAt: item.updated_at,
  };
}

declare const localTool: ReturnType<typeof experimental_createTool>;
declare const localToolkit: ReturnType<typeof experimental_createToolkit>;

async function createAcceptsMixedInputs(): Promise<void> {
  const experimental = { sessionConfigId: 'sc_1' };

  await composio.create('u', { toolkits: ['github'], experimental });
  await composio.create('u', { tools: { github: ['GITHUB_GET_REPO'] }, experimental });
  await composio.create('u', { tags: ['readOnlyHint'], experimental });
  await composio.sessions.create('u', {
    // @ts-expect-error localTools cannot be combined with sessionConfigId
    experimental: { ...experimental, localTools: [localTool] },
  });
  await composio.sessions.create('u', {
    // @ts-expect-error localToolkits cannot be combined with sessionConfigId
    experimental: { ...experimental, localToolkits: [localToolkit] },
  });
  await composio.sessions.create('u', {
    // @ts-expect-error customTools cannot be combined with sessionConfigId
    experimental: { ...experimental, customTools: [localTool] },
  });
  await composio.sessions.create('u', {
    // @ts-expect-error customToolkits cannot be combined with sessionConfigId
    experimental: { ...experimental, customToolkits: [localToolkit] },
  });
  await composio.create('u', { mcp: true, tags: ['readOnlyHint'], experimental });

  // @ts-expect-error hooks cannot be combined with sessionConfigId
  await composio.create('u', { hooks: [], experimental });
  // @ts-expect-error hooks cannot be combined with sessionConfigId
  await composio.sessions.create('u', { hooks: [], experimental });
}

async function createFromSavedConfig(): Promise<void> {
  // `{ mcp: true }` still surfaces `session.mcp`.
  const mcpSession = await composio.create('u', {
    mcp: true,
    authConfigs: { github: 'ac_1' },
    experimental: { sessionConfigId: 'sc_1' },
  });
  const _url: string = mcpSession.mcp.url;

  void _url;

  const session = await composio.sessions.create('u', {
    experimental: { sessionConfigId: 'sc_1' },
  });

  // @ts-expect-error mcp is hidden from the type unless `{ mcp: true }` is passed
  void session.mcp;

  // Every per-session field stays allowed, with a trailing requestOptions.
  await composio.sessions.create(
    'u',
    {
      authConfigs: { github: 'ac_1' },
      connectedAccounts: { github: 'ca_1' },
      manageConnections: false,
      sandbox: { enable: false },
      multiAccount: { enable: true },
      preload: { tools: ['GITHUB_GET_REPO'] },
      sessionPreset: SessionPreset.DIRECT_TOOLS,
      experimental: { sessionConfigId: 'sc_1', assistivePrompt: { userTimezone: 'UTC' } },
    },
    { signal: new AbortController().signal }
  );
  await composio.create('u', {
    workbench: { enable: true },
    experimental: { sessionConfigId: 'sc_1' },
  });

  // An explicit `undefined` counts as absent.
  await composio.create('u', { hooks: undefined, experimental: { sessionConfigId: 'sc_1' } });
}

async function createInline(): Promise<void> {
  await composio.create('u', {
    toolkits: ['github'],
    tools: { github: ['GITHUB_GET_REPO'] },
    tags: ['readOnlyHint'],
    experimental: { localTools: [localTool], localToolkits: [localToolkit] },
  });
  // Deprecated aliases still compile.
  await composio.create('u', {
    experimental: { customTools: [localTool], customToolkits: [localToolkit] },
  });
  await composio.create('u', { mcp: true, toolkits: { disable: ['gmail'] } });
}

// On update, inline access fields can be passed next to a saved Session
// config, and `null` clears it. Hooks can't be combined with a config id.
async function updateAcceptsMixedInputs(): Promise<void> {
  const session = await composio.use('session_123');
  const experimental = { sessionConfigId: 'sc_1' };

  await session.update({ toolkits: ['gmail'], experimental });
  await session.update({ toolkits: null, experimental });
  await session.update({ tools: { gmail: ['GMAIL_SEND_EMAIL'] }, experimental });
  await session.update({ tags: null, experimental });

  await session.update({ experimental: { sessionConfigId: null } });
  await session.update({ toolkits: ['gmail'], experimental: { sessionConfigId: null } });
  await session.update({ hooks: null, experimental: { sessionConfigId: null } });

  // @ts-expect-error hooks cannot be combined with sessionConfigId
  await session.update({ hooks: [], experimental });
  // @ts-expect-error hooks: null cannot be combined with sessionConfigId
  await session.update({ hooks: null, experimental });
}

async function updateWithSavedConfig(): Promise<void> {
  const session = await composio.use('session_123');

  await session.update({
    authConfigs: { github: 'ac_1' },
    preload: null,
    experimental: { sessionConfigId: 'sc_1', fastMode: true },
  });
  await session.update({ hooks: undefined, experimental: { sessionConfigId: 'sc_1' } });
  await session.update({ toolkits: ['gmail'], experimental: { fastMode: true } });
  await session.update({ toolkits: null, experimental: null });
}

void reads;
void policyMatchesClient;
void summaryMatchesClient;
void createAcceptsMixedInputs;
void createFromSavedConfig;
void createInline;
void updateAcceptsMixedInputs;
void updateWithSavedConfig;

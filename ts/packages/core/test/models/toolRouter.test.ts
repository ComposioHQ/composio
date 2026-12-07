import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';
import { z as zodV3 } from 'zod/v3';
import { ToolRouter } from '../../src/models/ToolRouter';
import ComposioClient, {
  APIError,
  BadRequestError,
  ConflictError,
  NotFoundError,
  PermissionDeniedError,
} from '@composio/client';
import { MockProvider } from '../utils/mocks/provider.mock';
import { Tools } from '../../src/models/Tools';
import { ConnectedAccountStatuses } from '../../src/types/connectedAccounts.types';
import {
  ToolRouterCreateSessionConfig,
  Session,
  SessionPreset,
  type ToolRouterSessionConfig,
} from '../../src/types/toolRouter.types';
import type { ConnectionRequest } from '../../src/types/connectionRequest.types';
import { createCustomTool } from '../../src/models/CustomTool';
import { DIRECT_CUSTOM_TOOL_DESCRIPTION_PREFIX } from '../../src/models/ToolRouterSession';
import { ValidationError } from '../../src/errors/ValidationErrors';
import { ComposioSessionConfigConflictError } from '../../src/errors/ToolRouterErrors';
import { ComposioToolExecutionError } from '../../src/errors/ToolErrors';

// Mock dependencies
const { instrument } = vi.hoisted(() => ({ instrument: vi.fn() }));

vi.mock('../../src/telemetry/Telemetry', () => ({
  telemetry: {
    instrument,
  },
}));

vi.mock('../../src/models/Tools', () => {
  return {
    Tools: vi.fn().mockImplementation(function () {
      return {
        getRawComposioTools: vi.fn().mockResolvedValue([{ slug: 'GMAIL_FETCH_EMAILS' }]),
        getRawToolRouterSessionTools: vi
          .fn()
          .mockResolvedValue([{ slug: 'COMPOSIO_SEARCH_TOOLS' }]),
        wrapToolsForToolRouter: vi.fn().mockReturnValue('mocked-wrapped-tools'),
      };
    }),
  };
});

// Create mock client with ToolRouter-related methods
const createMockClient = () => ({
  baseURL: 'https://api.composio.dev',
  apiKey: 'test-api-key',
  post: vi.fn(),
  toolRouter: {
    session: {
      create: vi.fn(),
      delete: vi.fn(),
      retrieve: vi.fn(),
      attach: vi.fn(),
      patch: vi.fn(),
      link: vi.fn(),
      toolkits: vi.fn(),
      search: vi.fn(),
      execute: vi.fn(),
      executeMeta: vi.fn(),
      configHistory: vi.fn(),
    },
  },
  tools: {
    list: vi.fn(),
    retrieve: vi.fn(),
    execute: vi.fn(),
  },
});

// Mock response data
const mockSessionCreateResponse = {
  session_id: 'session_123',
  mcp: {
    type: 'http',
    url: 'https://api.composio.dev/api/v3/tool_router/session/session_123',
  },
  tool_router_tools: ['GMAIL_FETCH_EMAILS', 'SLACK_SEND_MESSAGE', 'GITHUB_CREATE_ISSUE'],
  config: {
    preload: { tools: [] },
  },
  config_version: 1,
};

const mockLinkResponse = {
  connected_account_id: 'conn_456',
  redirect_url: 'https://composio.dev/auth/redirect',
};

const mockSessionRetrieveResponse = {
  session_id: 'session_123',
  mcp: {
    type: 'http',
    url: 'https://api.composio.dev/api/v3/tool_router/session/session_123',
  },
  tool_router_tools: ['GMAIL_FETCH_EMAILS', 'SLACK_SEND_MESSAGE', 'GITHUB_CREATE_ISSUE'],
  config: {
    user_id: 'user_123',
    toolkits: { enabled: ['gmail', 'slack', 'github'] },
    auth_configs: {},
    connected_accounts: {},
    manage_connections: {
      enable: true,
    },
    preload: { tools: ['GMAIL_FETCH_EMAILS'] },
  },
  config_version: 7,
};

const mockToolkitsResponse = {
  items: [
    {
      slug: 'gmail',
      name: 'Gmail',
      meta: {
        logo: 'https://example.com/gmail-logo.png',
      },
      is_no_auth: false,
      connected_account: {
        id: 'conn_123',
        status: 'ACTIVE',
        auth_config: {
          id: 'auth_config_123',
          auth_scheme: 'OAUTH2',
          is_composio_managed: true,
        },
      },
    },
    {
      slug: 'slack',
      name: 'Slack',
      meta: {
        logo: 'https://example.com/slack-logo.png',
      },
      is_no_auth: false,
      connected_account: {
        id: 'conn_456',
        status: 'INITIATED',
        auth_config: {
          id: 'auth_config_456',
          auth_scheme: 'OAUTH2',
          is_composio_managed: true,
        },
      },
    },
    {
      slug: 'github',
      name: 'GitHub',
      meta: {
        logo: 'https://example.com/github-logo.png',
      },
      is_no_auth: false,
      connected_account: null,
    },
  ],
  next_cursor: 'cursor_789',
  total_pages: 2,
};

describe('ToolRouter', () => {
  let toolRouter: ToolRouter<unknown, unknown, MockProvider>;
  let mockClient: ReturnType<typeof createMockClient>;
  let mockProvider: MockProvider;

  // Helper function to create expected manage_connections object
  const createExpectedManageConnections = (
    overrides: {
      enable?: boolean;
      callbackUrl?: string;
    } = {}
  ) => ({
    enable: overrides.enable ?? true,
    callback_url: overrides.callbackUrl ?? undefined,
  });

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = createMockClient();
    mockProvider = new MockProvider();
    toolRouter = new ToolRouter(mockClient as unknown as ComposioClient, {
      provider: mockProvider,
      apiKey: 'test-api-key',
    });
    mockClient.toolRouter.session.retrieve.mockResolvedValue(mockSessionRetrieveResponse);
    mockClient.toolRouter.session.attach.mockResolvedValue(mockSessionRetrieveResponse);
  });

  describe('constructor', () => {
    it('should create an instance successfully', () => {
      expect(toolRouter).toBeInstanceOf(ToolRouter);
      expect(instrument).toHaveBeenCalledWith(toolRouter, 'ToolRouter');
    });

    it('should store the config reference', () => {
      expect(toolRouter['config']).toEqual({ provider: mockProvider, apiKey: 'test-api-key' });
    });
  });

  describe('create method', () => {
    const userId = 'user_123';

    it('passes Instant usage only when requested', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      await toolRouter.create(userId, {
        instant: { toolkits: { enable: ['exa'] }, returnInstantCharge: true },
      });
      expect(mockClient.toolRouter.session.create.mock.calls[0]?.[0]).toMatchObject({
        instant: { toolkits: { enable: ['exa'] }, return_instant_charge: true },
      });

      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      await toolRouter.create(userId, { instant: false });
      expect(mockClient.toolRouter.session.create.mock.calls[1]?.[0]).toMatchObject({
        instant: false,
      });

      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      await toolRouter.create(userId);
      expect(mockClient.toolRouter.session.create.mock.calls[2]?.[0]).not.toHaveProperty('instant');
    });

    it('sends proxyExecute as given, expands the boolean shorthand, and omits the block otherwise', async () => {
      mockClient.toolRouter.session.create.mockResolvedValue(mockSessionCreateResponse);

      await toolRouter.create(userId, { proxyExecute: { enable: true } });
      await toolRouter.create(userId, { proxyExecute: { enable: false } });
      await toolRouter.create(userId, { proxyExecute: true });
      await toolRouter.create(userId, { proxyExecute: false });
      await toolRouter.create(userId);

      const bodies = mockClient.toolRouter.session.create.mock.calls.map(call => call[0]);
      expect(bodies[0]).toMatchObject({ proxy_execute: { enable: true } });
      expect(bodies[1]).toMatchObject({ proxy_execute: { enable: false } });
      expect(bodies[2]).toMatchObject({ proxy_execute: { enable: true } });
      expect(bodies[3]).toMatchObject({ proxy_execute: { enable: false } });
      expect(bodies[4]).not.toHaveProperty('proxy_execute');
    });

    it('sends hooks in snake_case, and omits them otherwise', async () => {
      mockClient.toolRouter.session.create.mockResolvedValue(mockSessionCreateResponse);

      await toolRouter.create(userId, {
        hooks: [
          {
            type: 'after_execute',
            id: 'block_injection',
            appliesTo: 'all',
            handler: { type: 'prompt_injection_check', action: 'block' },
          },
        ],
      });
      await toolRouter.create(userId);

      const bodies = mockClient.toolRouter.session.create.mock.calls.map(call => call[0]);
      expect(bodies[0]).toMatchObject({
        hooks: [
          {
            type: 'after_execute',
            id: 'block_injection',
            applies_to: 'all',
            handler: { type: 'prompt_injection_check', action: 'block' },
          },
        ],
      });
      expect(bodies[1]).not.toHaveProperty('hooks');
    });

    it('rejects a webhook handler with a misspelled field before calling the API', async () => {
      await expect(
        toolRouter.create(userId, {
          hooks: [
            {
              type: 'before_execute',
              id: 'check_outgoing_email',
              appliesTo: 'all',
              // @ts-expect-error the field is fallbackAction
              handler: { type: 'webhook', fallback_action: 'block' },
            },
          ],
        })
      ).rejects.toThrow();
      expect(mockClient.toolRouter.session.create).not.toHaveBeenCalled();
    });

    it('rejects a prompt injection check on a before_execute hook, as the API does', async () => {
      await expect(
        toolRouter.create(userId, {
          hooks: [
            {
              type: 'before_execute',
              id: 'block_injection',
              appliesTo: 'all',
              // @ts-expect-error a before_execute hook takes no prompt_injection_check handler
              handler: { type: 'prompt_injection_check', action: 'block' },
            },
          ],
        })
      ).rejects.toThrow();
      expect(mockClient.toolRouter.session.create).not.toHaveBeenCalled();
    });

    it('rejects hooks together with a saved session config', async () => {
      await expect(
        toolRouter.create(
          userId,
          // @ts-expect-error hooks cannot be combined with sessionConfigId
          {
            hooks: [
              {
                type: 'after_execute',
                id: 'block_injection',
                appliesTo: 'all',
                handler: { type: 'prompt_injection_check', action: 'block' },
              },
            ],
            experimental: { sessionConfigId: 'sc_1' },
          }
        )
      ).rejects.toThrow();
      expect(mockClient.toolRouter.session.create).not.toHaveBeenCalled();
    });

    it('rejects a proxyExecute block without enable', async () => {
      await expect(
        // @ts-expect-error enable is required
        toolRouter.create(userId, { proxyExecute: {} })
      ).rejects.toThrow();
      expect(mockClient.toolRouter.session.create).not.toHaveBeenCalled();
    });

    describe('basic session creation', () => {
      it('should create a session with minimal configuration', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const session = await toolRouter.create(userId);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );

        expect(session).toHaveProperty('sessionId', 'session_123');
        expect(session).toHaveProperty('mcp');
        expect(session.mcp).toEqual({
          type: 'http',
          url: 'https://api.composio.dev/api/v3/tool_router/session/session_123',
          headers: {
            'x-api-key': 'test-api-key',
          },
        });
        expect(session).toHaveProperty('tools');
        expect(session).toHaveProperty('authorize');
        expect(session).toHaveProperty('toolkits');
      });

      it('should create a session with empty config object', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const session = await toolRouter.create(userId, {});

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );

        expect(session.sessionId).toBe('session_123');
        expect(session.preload.tools).toEqual([]);
        expect(session.configVersion).toBe(1);
        expect(session.config).toEqual(mockSessionCreateResponse.config);
      });

      it('should create a session with preloaded tools', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce({
          ...mockSessionCreateResponse,
          config: {
            preload: { tools: ['GMAIL_FETCH_EMAILS'] },
          },
          config_version: 2,
        });

        const session = await toolRouter.create(userId, {
          toolkits: ['gmail'],
          preload: { tools: ['GMAIL_FETCH_EMAILS'] },
        });

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: {
              enable: ['gmail'],
            },
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
            preload: { tools: ['GMAIL_FETCH_EMAILS'] },
          },
          undefined
        );

        expect(session.preload.tools).toEqual(['GMAIL_FETCH_EMAILS']);
        expect(session.configVersion).toBe(2);
      });

      it('should create a session with preload all', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce({
          ...mockSessionCreateResponse,
          config: {
            preload: { tools: 'all' },
          },
          config_version: 2,
        });

        const session = await toolRouter.create(userId, {
          toolkits: ['github'],
          preload: { tools: 'all' },
        });

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: {
              enable: ['github'],
            },
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
            preload: { tools: 'all' },
          },
          undefined
        );

        expect(session.preload.tools).toBe('all');
      });

      it('should reject custom tool slugs in top-level preload', async () => {
        const grepTool = createCustomTool('GREP', {
          name: 'Grep',
          description: 'Search local text',
          inputParams: z.object({ pattern: z.string() }),
          execute: vi.fn(async () => ({ matches: [] })),
        });

        await expect(
          toolRouter.create(userId, {
            preload: { tools: ['GREP'] },
            experimental: { customTools: [grepTool] },
          })
        ).rejects.toThrow('Set preload: true on the SDK custom tool');
        expect(mockClient.toolRouter.session.create).not.toHaveBeenCalled();
      });

      it('should apply the direct_tools session preset defaults', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce({
          ...mockSessionCreateResponse,
          config: {
            preload: { tools: 'all' },
          },
        });

        const session = await toolRouter.create(userId, {
          sessionPreset: SessionPreset.DIRECT_TOOLS,
          toolkits: ['github'],
        });

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: {
              enable: ['github'],
            },
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: { enable: false },
            workbench: { enable: false },
            multi_account: undefined,
            preload: { tools: 'all' },
            search: { enable: false },
            execute: { enable_multi_execute: false },
            experimental: undefined,
          },
          undefined
        );
        expect(session.preload.tools).toBe('all');
      });

      it('should respect explicit overrides with the direct_tools session preset', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce({
          ...mockSessionCreateResponse,
          config: {
            preload: { tools: ['GITHUB_CREATE_ISSUE'] },
          },
        });

        const session = await toolRouter.create(userId, {
          sessionPreset: SessionPreset.DIRECT_TOOLS,
          toolkits: ['github'],
          manageConnections: true,
          workbench: { enable: true },
          preload: { tools: ['GITHUB_CREATE_ISSUE'] },
        });

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: {
              enable: ['github'],
            },
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: { enable: true },
            workbench: { enable: true },
            multi_account: undefined,
            preload: { tools: ['GITHUB_CREATE_ISSUE'] },
            search: { enable: false },
            execute: { enable_multi_execute: false },
            experimental: undefined,
          },
          undefined
        );
        expect(session.preload.tools).toEqual(['GITHUB_CREATE_ISSUE']);
      });

      it('should not apply direct_tools custom preload default when preload is explicitly overridden', async () => {
        const grepTool = createCustomTool('GREP', {
          name: 'Grep',
          description: 'Search local text',
          inputParams: z.object({ pattern: z.string() }),
          execute: vi.fn(async () => ({ matches: [] })),
        });

        mockClient.toolRouter.session.create.mockResolvedValueOnce({
          ...mockSessionCreateResponse,
          config: {
            preload: { tools: ['GITHUB_CREATE_ISSUE'] },
          },
          experimental: {
            custom_tools: [
              {
                slug: 'SERVER_GREP',
                original_slug: 'GREP',
                extends_toolkit: null,
              },
            ],
          },
        });

        await toolRouter.create(userId, {
          sessionPreset: SessionPreset.DIRECT_TOOLS,
          toolkits: ['github'],
          preload: { tools: ['GITHUB_CREATE_ISSUE'] },
          experimental: { customTools: [grepTool] },
        });

        const payload = mockClient.toolRouter.session.create.mock.calls[0][0];
        expect(payload.preload).toEqual({ tools: ['GITHUB_CREATE_ISSUE'] });
        expect(payload.experimental?.custom_tools?.[0]).not.toHaveProperty('preload');
      });

      it('should create a session with user ID only and verify MCP type transformation', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const session = await toolRouter.create(userId);

        expect(session.mcp.type).toBe('http');
        expect(mockClient.toolRouter.session.create).toHaveBeenCalledTimes(1);
      });
    });

    describe('toolkits configuration', () => {
      it('should create a session with toolkits as array (enable toolkits)', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          toolkits: ['gmail', 'slack', 'github'],
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: {
              enable: ['gmail', 'slack', 'github'],
            },
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with enable toolkits configuration', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          toolkits: {
            enable: ['gmail', 'slack'],
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: {
              enable: ['gmail', 'slack'],
            },
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with disable toolkits configuration', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          toolkits: {
            disable: ['notion', 'trello'],
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: {
              disable: ['notion', 'trello'],
            },
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });
    });

    describe('tags configuration', () => {
      it('should create a session with tags as array', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          tags: ['readOnlyHint', 'idempotentHint'],
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: {
              enable: ['readOnlyHint', 'idempotentHint'],
            },
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with tags object with enable property', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          tags: {
            enable: ['readOnlyHint', 'idempotentHint'],
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: {
              enable: ['readOnlyHint', 'idempotentHint'],
            },
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with tags object with disable property', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          tags: {
            disable: ['destructiveHint'],
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: {
              enable: undefined,
              disable: ['destructiveHint'],
            },
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with tags object with both enable and disable properties', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          tags: {
            enable: ['readOnlyHint', 'idempotentHint'],
            disable: ['destructiveHint'],
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: {
              enable: ['readOnlyHint', 'idempotentHint'],
              disable: ['destructiveHint'],
            },
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with single tag in array', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          tags: ['readOnlyHint'],
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: {
              enable: ['readOnlyHint'],
            },
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with all tag types', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          tags: ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'],
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: {
              enable: ['readOnlyHint', 'destructiveHint', 'idempotentHint', 'openWorldHint'],
            },
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with tags combined with toolkits', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          toolkits: ['gmail', 'slack'],
          tags: ['readOnlyHint'],
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: {
              enable: ['gmail', 'slack'],
            },
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: {
              enable: ['readOnlyHint'],
            },
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });
    });

    // describe('tools configuration', () => {
    //   it('should create a session with tools overrides as array', async () => {
    //     mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

    //     const config: ToolRouterCreateSessionConfig = {
    //       tools: {
    //         overrides: {
    //           gmail: ['GMAIL_FETCH_EMAILS', 'GMAIL_SEND_EMAIL'],
    //         },
    //       },
    //     };

    //     await toolRouter.create(userId, config);

    //     expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith({
    //       user_id: userId,
    //       toolkits: undefined,
    //       auth_configs: undefined,
    //       connected_accounts: undefined,
    //       tools: {
    //         overrides: {
    //           gmail: { enable: ['GMAIL_FETCH_EMAILS', 'GMAIL_SEND_EMAIL'] },
    //         },
    //         filters: undefined,
    //       },
    //       connections: createExpectedConnections(),
    //       execution: undefined,
    //     });
    //   });

    //   it('should create a session with tools overrides with enable tools', async () => {
    //     mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

    //     const config: ToolRouterCreateSessionConfig = {
    //       tools: {
    //         overrides: {
    //           gmail: { enable: ['GMAIL_FETCH_EMAILS', 'GMAIL_SEND_EMAIL'] },
    //         },
    //       },
    //     };

    //     await toolRouter.create(userId, config);

    //     expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith({
    //       user_id: userId,
    //       toolkits: undefined,
    //       auth_configs: undefined,
    //       connected_accounts: undefined,
    //       tools: {
    //         overrides: {
    //           gmail: { enable: ['GMAIL_FETCH_EMAILS', 'GMAIL_SEND_EMAIL'] },
    //         },
    //         filters: undefined,
    //       },
    //       connections: createExpectedConnections(),
    //       execution: undefined,
    //     });
    //   });

    //   it('should create a session with tools overrides with disable tools', async () => {
    //     mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

    //     const config: ToolRouterCreateSessionConfig = {
    //       tools: {
    //         overrides: {
    //           gmail: { disable: ['GMAIL_DELETE_EMAIL'] },
    //         },
    //       },
    //     };

    //     await toolRouter.create(userId, config);

    //     expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith({
    //       user_id: userId,
    //       toolkits: undefined,
    //       auth_configs: undefined,
    //       connected_accounts: undefined,
    //       tools: {
    //         overrides: {
    //           gmail: { disable: ['GMAIL_DELETE_EMAIL'] },
    //         },
    //         filters: undefined,
    //       },
    //       connections: createExpectedConnections(),
    //       execution: undefined,
    //     });
    //   });

    //   it('should create a session with tag filters as array', async () => {
    //     mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

    //     const config: ToolRouterCreateSessionConfig = {
    //       tools: {
    //         tags: ['important', 'email'],
    //       },
    //     };

    //     await toolRouter.create(userId, config);

    //     expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith({
    //       user_id: userId,
    //       toolkits: undefined,
    //       auth_configs: undefined,
    //       connected_accounts: undefined,
    //       tools: {
    //         overrides: undefined,
    //         filters: {
    //           tags: { include: ['important', 'email'] },
    //         },
    //       },
    //       connections: createExpectedConnections(),
    //       execution: undefined,
    //     });
    //   });

    //   it('should create a session with enable tag filters', async () => {
    //     mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

    //     const config: ToolRouterCreateSessionConfig = {
    //       tools: {
    //         tags: { enable: ['important', 'email'] },
    //       },
    //     };

    //     await toolRouter.create(userId, config);

    //     expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith({
    //       user_id: userId,
    //       toolkits: undefined,
    //       auth_configs: undefined,
    //       connected_accounts: undefined,
    //       tools: {
    //         overrides: undefined,
    //         filters: {
    //           tags: { include: ['important', 'email'] },
    //         },
    //       },
    //       connections: createExpectedConnections(),
    //       execution: undefined,
    //     });
    //   });

    //   it('should create a session with disable tag filters', async () => {
    //     mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

    //     const config: ToolRouterCreateSessionConfig = {
    //       tools: {
    //         tags: { disable: ['dangerous'] },
    //       },
    //     };

    //     await toolRouter.create(userId, config);

    //     expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith({
    //       user_id: userId,
    //       toolkits: undefined,
    //       auth_configs: undefined,
    //       connected_accounts: undefined,
    //       tools: {
    //         overrides: undefined,
    //         filters: {
    //           tags: { exclude: ['dangerous'] },
    //         },
    //       },
    //       connections: createExpectedConnections(),
    //       execution: undefined,
    //     });
    //   });

    //   it('should create a session with both overrides and tag filters', async () => {
    //     mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

    //     const config: ToolRouterCreateSessionConfig = {
    //       tools: {
    //         overrides: {
    //           gmail: ['GMAIL_FETCH_EMAILS'],
    //           slack: { disable: ['SLACK_DELETE_MESSAGE'] },
    //         },
    //         tags: ['important'],
    //       },
    //     };

    //     await toolRouter.create(userId, config);

    //     expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith({
    //       user_id: userId,
    //       toolkits: undefined,
    //       auth_configs: undefined,
    //       connected_accounts: undefined,
    //       tools: {
    //         overrides: {
    //           gmail: { enable: ['GMAIL_FETCH_EMAILS'] },
    //           slack: { disable: ['SLACK_DELETE_MESSAGE'] },
    //         },
    //         filters: {
    //           tags: { include: ['important'] },
    //         },
    //       },
    //       connections: createExpectedConnections(),
    //       execution: undefined,
    //     });
    //   });
    // });

    describe('manageConnections configuration', () => {
      it('should create a session with manageConnections as boolean (true)', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          manageConnections: true,
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections({ enable: true }),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with manageConnections as boolean (false)', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          manageConnections: false,
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections({ enable: false }),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with manageConnections as object with enable', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          manageConnections: {
            enable: true,
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections({ enable: true }),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with manageConnections object with callbackUrl', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          manageConnections: {
            enable: true,
            callbackUrl: 'https://myapp.com/callback',
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections({
              enable: true,
              callbackUrl: 'https://myapp.com/callback',
            }),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with full manageConnections configuration', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          manageConnections: {
            enable: true,
            callbackUrl: 'https://myapp.com/callback',
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections({
              enable: true,
              callbackUrl: 'https://myapp.com/callback',
            }),
            workbench: undefined,
          },
          undefined
        );
      });
    });

    describe('authConfigs and connectedAccounts configuration', () => {
      it('should create a session with authConfigs', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          authConfigs: {
            gmail: 'auth_config_123',
            slack: 'auth_config_456',
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: {
              gmail: 'auth_config_123',
              slack: 'auth_config_456',
            },
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with connectedAccounts (string coerced to array)', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          connectedAccounts: {
            gmail: 'conn_123',
            slack: ['conn_456'],
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: {
              gmail: ['conn_123'],
              slack: ['conn_456'],
            },
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });

      it('should create a session with both authConfigs and connectedAccounts', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          authConfigs: {
            gmail: 'auth_config_123',
          },
          connectedAccounts: {
            slack: 'conn_456',
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: {
              gmail: 'auth_config_123',
            },
            connected_accounts: {
              slack: ['conn_456'],
            },
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
          },
          undefined
        );
      });
    });

    describe('workbench configuration', () => {
      it('should create a session with enableProxyExecution only', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          workbench: {
            enableProxyExecution: true,
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: {
              enable: true,
              enable_proxy_execution: true,
              auto_offload_threshold: undefined,
            },
          },
          undefined
        );
      });

      it('should create a session with autoOffloadThreshold only', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          workbench: {
            autoOffloadThreshold: 1000,
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: {
              enable: true,
              enable_proxy_execution: undefined,
              auto_offload_threshold: 1000,
            },
          },
          undefined
        );
      });

      it('should create a session with full workbench configuration', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          workbench: {
            enableProxyExecution: true,
            autoOffloadThreshold: 500,
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: {
              enable: true,
              enable_proxy_execution: true,
              auto_offload_threshold: 500,
            },
          },
          undefined
        );
      });

      it('should create a session with workbench proxy and offload disabled', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          workbench: {
            enableProxyExecution: false,
            autoOffloadThreshold: 0,
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: {
              enable: true,
              enable_proxy_execution: false,
              auto_offload_threshold: 0,
            },
          },
          undefined
        );
      });

      it('should create a session with workbench entirely disabled', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          workbench: {
            enable: false,
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: {
              enable: false,
              enable_proxy_execution: undefined,
              auto_offload_threshold: undefined,
            },
          },
          undefined
        );
      });

      it('should create a session with workbench explicitly enabled', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          workbench: {
            enable: true,
            enableProxyExecution: true,
            autoOffloadThreshold: 20000,
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: {
              enable: true,
              enable_proxy_execution: true,
              auto_offload_threshold: 20000,
            },
          },
          undefined
        );
      });

      it('forwards sandbox config to the existing workbench wire field', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        await toolRouter.create(userId, {
          sandbox: { enableProxyExecution: false, autoOffloadThreshold: 300, sandboxSize: 'large' },
        });

        const payload = mockClient.toolRouter.session.create.mock.calls[0]?.[0];
        expect(payload?.workbench).toEqual({
          enable: true,
          enable_proxy_execution: false,
          auto_offload_threshold: 300,
          sandbox_size: 'large',
        });
      });

      it('forwards sandboxSize as snake_case sandbox_size on the wire', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        await toolRouter.create(userId, {
          workbench: { sandboxSize: 'large' },
        });

        const payload = mockClient.toolRouter.session.create.mock.calls[0]?.[0];
        expect(payload?.workbench?.sandbox_size).toBe('large');
      });

      it('rejects create config that passes both sandbox and workbench', async () => {
        await expect(
          toolRouter.create(userId, {
            sandbox: { enable: true },
            workbench: { enable: true },
          })
        ).rejects.toThrow('Pass either sandbox or workbench');
      });

      it('rejects an invalid sandboxSize value via the zod schema', async () => {
        await expect(
          toolRouter.create(userId, {
            workbench: { sandboxSize: 'huge' },
          } as unknown as ToolRouterCreateSessionConfig)
        ).rejects.toThrow();
      });
    });

    // describe('complex configuration combinations', () => {
    //   it('should create a session with all configuration options', async () => {
    //     mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

    //     const config: ToolRouterCreateSessionConfig = {
    //       toolkits: ['gmail', 'slack'],
    //       tools: {
    //         overrides: {
    //           gmail: ['GMAIL_FETCH_EMAILS'],
    //         },
    //         tags: ['important'],
    //       },
    //       authConfigs: {
    //         gmail: 'auth_config_123',
    //       },
    //       connectedAccounts: {
    //         slack: 'conn_456',
    //       },
    //       manageConnections: {
    //         enable: true,
    //         callbackUri: 'https://myapp.com/callback',
    //       },
    //       execution: {
    //         enableProxyExecution: true,
    //         autoOffloadThreshould: 30,
    //       },
    //     };

    //     await toolRouter.create(userId, config);

    //     expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith({
    //       user_id: userId,
    //       toolkits: {
    //         enable: ['gmail', 'slack'],
    //       },
    //       auth_configs: {
    //         gmail: 'auth_config_123',
    //       },
    //       connected_accounts: {
    //         slack: 'conn_456',
    //       },
    //       tools: {
    //         overrides: {
    //           gmail: { enable: ['GMAIL_FETCH_EMAILS'] },
    //         },
    //         filters: {
    //           tags: { include: ['important'] },
    //         },
    //       },
    //       connections: createExpectedConnections({
    //         manageConnections: true,
    //         callbackUri: 'https://myapp.com/callback',
    //       }),
    //       execution: {
    //         enable_proxy_execution: true,
    //         auto_offload_threshould: 30,
    //       },
    //     });
    //   });

    //   it('should create a session with toolkits and disable tools', async () => {
    //     mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

    //     const config: ToolRouterCreateSessionConfig = {
    //       toolkits: {
    //         enable: ['gmail', 'slack', 'github'],
    //       },
    //       tools: {
    //         overrides: {
    //           gmail: { disable: ['GMAIL_DELETE_EMAIL'] },
    //           slack: { disable: ['SLACK_DELETE_MESSAGE'] },
    //         },
    //       },
    //     };

    //     await toolRouter.create(userId, config);

    //     expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith({
    //       user_id: userId,
    //       toolkits: {
    //         enable: ['gmail', 'slack', 'github'],
    //       },
    //       auth_configs: undefined,
    //       connected_accounts: undefined,
    //       tools: {
    //         overrides: {
    //           gmail: { disable: ['GMAIL_DELETE_EMAIL'] },
    //           slack: { disable: ['SLACK_DELETE_MESSAGE'] },
    //         },
    //         filters: undefined,
    //       },
    //       connections: createExpectedConnections(),
    //       execution: undefined,
    //     });
    //   });

    //   it('should create a session with complex nested configuration', async () => {
    //     mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

    //     const config: ToolRouterCreateSessionConfig = {
    //       toolkits: {
    //         disable: ['notion'],
    //       },
    //       tools: {
    //         overrides: {
    //           gmail: { disable: ['GMAIL_DELETE_EMAIL'] },
    //         },
    //         tags: { disable: ['dangerous'] },
    //       },
    //       authConfigs: {
    //         gmail: 'auth_config_123',
    //         slack: 'auth_config_456',
    //         github: 'auth_config_789',
    //       },
    //       connectedAccounts: {},
    //       manageConnections: {
    //         enable: false,
    //       },
    //     };

    //     await toolRouter.create(userId, config);

    //     expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith({
    //       user_id: userId,
    //       toolkits: {
    //         disable: ['notion'],
    //       },
    //       auth_configs: {
    //         gmail: 'auth_config_123',
    //         slack: 'auth_config_456',
    //         github: 'auth_config_789',
    //       },
    //       connected_accounts: {},
    //       tools: {
    //         overrides: {
    //           gmail: { disable: ['GMAIL_DELETE_EMAIL'] },
    //         },
    //         filters: {
    //           tags: { exclude: ['dangerous'] },
    //         },
    //       },
    //       connections: createExpectedConnections({
    //         manageConnections: false,
    //       }),
    //       execution: undefined,
    //     });
    //   });
    // });

    describe('multiAccount configuration', () => {
      it('should create a session with multiAccount enable only', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          multiAccount: {
            enable: true,
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          expect.objectContaining({
            user_id: userId,
            multi_account: {
              enable: true,
              max_accounts_per_toolkit: undefined,
              require_explicit_selection: true,
            },
          }),
          undefined
        );
      });

      it('should create a session with full multiAccount configuration', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          multiAccount: {
            enable: true,
            maxAccountsPerToolkit: 3,
            requireExplicitSelection: true,
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          expect.objectContaining({
            user_id: userId,
            multi_account: {
              enable: true,
              max_accounts_per_toolkit: 3,
              require_explicit_selection: true,
            },
          }),
          undefined
        );
      });

      it('should not include multi_account when multiAccount is not provided', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        await toolRouter.create(userId, {});

        const callArgs = mockClient.toolRouter.session.create.mock.calls[0][0];
        expect(callArgs.multi_account).toBeUndefined();
      });

      it('should create a session with multiAccount combined with other options', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          toolkits: ['gmail', 'slack'],
          multiAccount: {
            enable: true,
            maxAccountsPerToolkit: 5,
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          expect.objectContaining({
            user_id: userId,
            toolkits: { enable: ['gmail', 'slack'] },
            multi_account: {
              enable: true,
              max_accounts_per_toolkit: 5,
              require_explicit_selection: true,
            },
          }),
          undefined
        );
      });
    });

    describe('experimental configuration', () => {
      it('should create a session with experimental assistivePrompt userTimezone', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          experimental: {
            assistivePrompt: {
              userTimezone: 'America/New_York',
            },
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
            experimental: {
              assistive_prompt_config: {
                user_timezone: 'America/New_York',
              },
            },
          },
          undefined
        );
      });

      it('should not include experimental in payload when assistivePrompt is not provided', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          experimental: {},
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
            experimental: undefined,
          },
          undefined
        );
      });

      it('should not include experimental in payload when userTimezone is not provided', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          experimental: {
            assistivePrompt: {},
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: undefined,
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
            experimental: undefined,
          },
          undefined
        );
      });

      it('should create a session with experimental config combined with other options', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const config: ToolRouterCreateSessionConfig = {
          toolkits: ['gmail', 'slack'],
          experimental: {
            assistivePrompt: {
              userTimezone: 'Europe/London',
            },
          },
        };

        await toolRouter.create(userId, config);

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          {
            user_id: userId,
            toolkits: {
              enable: ['gmail', 'slack'],
            },
            auth_configs: undefined,
            connected_accounts: undefined,
            tools: undefined,
            tags: undefined,
            manage_connections: createExpectedManageConnections(),
            workbench: undefined,
            experimental: {
              assistive_prompt_config: {
                user_timezone: 'Europe/London',
              },
            },
          },
          undefined
        );
      });

      it('should transform experimental assistive_prompt from API response to SDK format', async () => {
        const responseWithExperimental = {
          ...mockSessionCreateResponse,
          experimental: {
            assistive_prompt:
              'You are a helpful assistant working in the America/New_York timezone.',
          },
        };

        mockClient.toolRouter.session.create.mockResolvedValueOnce(responseWithExperimental);

        const session = await toolRouter.create(userId, {
          experimental: {
            assistivePrompt: {
              userTimezone: 'America/New_York',
            },
          },
        });

        expect(session.experimental.assistivePrompt).toEqual(
          'You are a helpful assistant working in the America/New_York timezone.'
        );
        expect(session.experimental.files).toBeDefined();
      });

      it('should handle API response without experimental field', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const session = await toolRouter.create(userId);

        expect(session.experimental).toBeDefined();
        expect(session.experimental.assistivePrompt).toBeUndefined();
        expect(session.experimental.files).toBeDefined();
      });
    });

    describe('approval rules', () => {
      const createPayload = () => mockClient.toolRouter.session.create.mock.calls[0][0];

      it('sends requireApproval lists as require_approval', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        await toolRouter.create(userId, {
          toolkits: { enable: ['gmail', 'github'], requireApproval: ['github'] },
          tools: {
            gmail: { requireApproval: ['GMAIL_SEND_EMAIL'] },
            slack: { tags: { requireApproval: ['destructiveHint'] } },
          },
          tags: { requireApproval: ['destructiveHint'] },
        });

        expect(createPayload()).toMatchObject({
          toolkits: { enable: ['gmail', 'github'], require_approval: ['github'] },
          tools: {
            gmail: { require_approval: ['GMAIL_SEND_EMAIL'] },
            slack: { tags: { require_approval: ['destructiveHint'] } },
          },
          tags: { require_approval: ['destructiveHint'] },
        });
      });

      it('sends noElicitationSupportFallback as experimental.no_elicitation_support_fallback', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        await toolRouter.create(userId, {
          toolkits: { requireApproval: ['gmail'] },
          experimental: { noElicitationSupportFallback: 'allow' },
        });

        expect(createPayload().toolkits).toEqual({ require_approval: ['gmail'] });
        expect(createPayload().experimental).toEqual({ no_elicitation_support_fallback: 'allow' });
      });
    });

    describe('session configs', () => {
      const createPayload = () => mockClient.toolRouter.session.create.mock.calls[0][0];

      it('sends sessionConfigId as experimental.session_config_id', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        await toolRouter.create(userId, { experimental: { sessionConfigId: 'sc_1' } });

        expect(createPayload().experimental).toEqual({ session_config_id: 'sc_1' });
      });

      it('sends the same payload as before when no sessionConfigId is set', async () => {
        mockClient.toolRouter.session.create.mockResolvedValue(mockSessionCreateResponse);

        await toolRouter.create(userId);
        await toolRouter.create(userId, { toolkits: ['gmail'] });

        const [[bare], [withToolkits]] = mockClient.toolRouter.session.create.mock.calls;
        expect(bare.experimental).toBeUndefined();
        expect(withToolkits.experimental).toBeUndefined();
        expect(JSON.stringify(bare)).toBe(
          JSON.stringify({ user_id: userId, manage_connections: { enable: true } })
        );
        expect(JSON.stringify(withToolkits)).toBe(
          JSON.stringify({
            user_id: userId,
            toolkits: { enable: ['gmail'] },
            manage_connections: { enable: true },
          })
        );
      });

      it('sends session_config_id together with assistive_prompt_config', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        await toolRouter.create(userId, {
          experimental: {
            sessionConfigId: 'sc_1',
            assistivePrompt: { userTimezone: 'Europe/Rome' },
          },
        });

        expect(createPayload().experimental).toEqual({
          session_config_id: 'sc_1',
          assistive_prompt_config: { user_timezone: 'Europe/Rome' },
        });
      });

      it('sends every per-session field unchanged next to sessionConfigId', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        await toolRouter.create(userId, {
          authConfigs: { github: 'ac_1' },
          connectedAccounts: { github: 'ca_1' },
          manageConnections: false,
          sandbox: { enable: false },
          multiAccount: { enable: true, maxAccountsPerToolkit: 3 },
          preload: { tools: ['GITHUB_GET_REPO'] },
          experimental: { sessionConfigId: 'sc_1' },
        });

        expect(createPayload()).toEqual({
          user_id: userId,
          auth_configs: { github: 'ac_1' },
          connected_accounts: { github: ['ca_1'] },
          manage_connections: { enable: false },
          workbench: { enable: false },
          multi_account: {
            enable: true,
            max_accounts_per_toolkit: 3,
            require_explicit_selection: true,
          },
          preload: { tools: ['GITHUB_GET_REPO'] },
          experimental: { session_config_id: 'sc_1' },
        });
      });

      it('rejects an empty sessionConfigId before any client call', async () => {
        await expect(
          toolRouter.create(userId, { experimental: { sessionConfigId: '' } })
        ).rejects.toThrow();
        expect(mockClient.toolRouter.session.create).not.toHaveBeenCalled();
      });

      // Plain JavaScript callers bypass the compile-time union, so these go
      // through `unknown`.
      const createUnchecked = (config: Record<string, unknown>) =>
        toolRouter.create(userId, config as unknown as ToolRouterCreateSessionConfig);

      it('sends toolkits, tools and tags next to sessionConfigId', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        await toolRouter.create(userId, {
          toolkits: { disable: ['gmail'] },
          tools: { github: { disable: ['GITHUB_DELETE_REPO'] } },
          tags: ['readOnlyHint'],
          experimental: { sessionConfigId: 'sc_1' },
        });

        expect(createPayload()).toMatchObject({
          toolkits: { disable: ['gmail'] },
          tools: { github: { disable: ['GITHUB_DELETE_REPO'] } },
          tags: { enable: ['readOnlyHint'] },
          experimental: { session_config_id: 'sc_1' },
        });
      });

      it('sends an empty toolkit allowlist next to sessionConfigId', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        await toolRouter.create(userId, {
          toolkits: [],
          experimental: { sessionConfigId: 'sc_1' },
        });

        expect(createPayload()).toMatchObject({
          toolkits: { enable: [] },
          experimental: { session_config_id: 'sc_1' },
        });
      });

      it('sends local tools next to sessionConfigId', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
        const grepTool = createCustomTool('GREP', {
          name: 'Grep',
          description: 'Search local text',
          inputParams: z.object({ pattern: z.string() }),
          execute: vi.fn(async () => ({ matches: [] })),
        });

        await toolRouter.create(userId, {
          experimental: { sessionConfigId: 'sc_1', localTools: [grepTool] },
        });

        const experimental = createPayload().experimental;
        expect(experimental.session_config_id).toBe('sc_1');
        expect(experimental.custom_tools).toEqual([expect.objectContaining({ slug: 'GREP' })]);
      });

      it('passes an API rejection of a mixed create through unchanged', async () => {
        const apiError = new BadRequestError(
          400,
          undefined,
          'Cannot combine session_config_id with inline access fields',
          {}
        );
        mockClient.toolRouter.session.create.mockRejectedValueOnce(apiError);

        const error = await createUnchecked({
          toolkits: ['github'],
          experimental: { sessionConfigId: 'sc_1' },
        }).catch(e => e);

        expect(error).toBe(apiError);
        expect(mockClient.toolRouter.session.create).toHaveBeenCalledTimes(1);
      });

      it('treats an explicit undefined inline field as absent', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        await toolRouter.create(userId, {
          toolkits: undefined,
          experimental: { sessionConfigId: 'sc_1' },
        });

        expect(createPayload().experimental).toEqual({ session_config_id: 'sc_1' });
      });

      it('keeps throwing ZodError for unrelated invalid input', async () => {
        const error = await createUnchecked({
          multiAccount: { maxAccountsPerToolkit: 1 },
        }).catch(e => e);

        expect(error).toBeInstanceOf(zodV3.ZodError);
        expect(error).not.toBeInstanceOf(ValidationError);
        expect(mockClient.toolRouter.session.create).not.toHaveBeenCalled();
      });

      it('allows the direct tools preset with a saved config and sends preload all', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        await toolRouter.create(userId, {
          sessionPreset: SessionPreset.DIRECT_TOOLS,
          experimental: { sessionConfigId: 'sc_1' },
        });

        expect(createPayload()).toMatchObject({
          preload: { tools: 'all' },
          experimental: { session_config_id: 'sc_1' },
        });
      });
    });

    describe('error handling', () => {
      it('should throw error if API call fails', async () => {
        const apiError = new Error('API error: Invalid session configuration');
        mockClient.toolRouter.session.create.mockRejectedValueOnce(apiError);

        await expect(toolRouter.create(userId)).rejects.toThrow(
          'API error: Invalid session configuration'
        );

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledTimes(1);
      });

      it('should throw error for invalid configuration', async () => {
        const invalidConfig = {
          toolkits: 'invalid-toolkits', // Should be array or object
        } as unknown;

        await expect(toolRouter.create(userId, invalidConfig)).rejects.toThrow();
      });

      it('should pass through empty userId', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        // The test validates that even empty userId is passed through
        // The API layer would handle the validation
        await toolRouter.create('');

        expect(mockClient.toolRouter.session.create).toHaveBeenCalledWith(
          expect.objectContaining({
            user_id: '',
          }),
          undefined
        );
      });
    });

    describe('response handling', () => {
      it('should handle MCP type correctly', async () => {
        const responseWithHttp = {
          ...mockSessionCreateResponse,
          mcp: {
            type: 'http',
            url: 'https://api.composio.dev/api/v3/tool_router/session/session_123',
          },
        };

        mockClient.toolRouter.session.create.mockResolvedValueOnce(responseWithHttp);

        const session = await toolRouter.create(userId);

        expect(session.mcp.type).toBe('http');
      });

      it('should handle SSE MCP type correctly', async () => {
        const sseResponse = {
          ...mockSessionCreateResponse,
          mcp: {
            type: 'sse',
            url: 'https://api.composio.dev/api/v3/tool_router/session/sse/session_123',
          },
        };

        mockClient.toolRouter.session.create.mockResolvedValueOnce(sseResponse);

        const session = await toolRouter.create(userId);

        expect(session.mcp.type).toBe('sse');
        expect(session.mcp.url).toBe(
          'https://api.composio.dev/api/v3/tool_router/session/sse/session_123'
        );
      });

      it('should return session with all required properties', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const session = await toolRouter.create(userId);

        expect(session).toHaveProperty('sessionId');
        expect(session).toHaveProperty('mcp');
        expect(session).toHaveProperty('tools');
        expect(session).toHaveProperty('authorize');
        expect(session).toHaveProperty('toolkits');

        expect(typeof session.tools).toBe('function');
        expect(typeof session.authorize).toBe('function');
        expect(typeof session.toolkits).toBe('function');
      });
    });
  });

  describe('authorize function', () => {
    const userId = 'user_123';
    const sessionId = 'session_123';
    const toolkit = 'gmail';

    beforeEach(async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
    });

    it('should authorize a toolkit without callbackUrl', async () => {
      mockClient.toolRouter.session.link.mockResolvedValueOnce(mockLinkResponse);

      const session = await toolRouter.create(userId);
      const connectionRequest = await session.authorize(toolkit);

      expect(mockClient.toolRouter.session.link).toHaveBeenCalledWith(
        sessionId,
        {
          toolkit,
        },
        undefined
      );

      expect(connectionRequest).toHaveProperty('id', 'conn_456');
      expect(connectionRequest).toHaveProperty('status', ConnectedAccountStatuses.INITIATED);
      expect(connectionRequest).toHaveProperty('redirectUrl', 'https://composio.dev/auth/redirect');
    });

    it('should authorize a toolkit with callbackUrl', async () => {
      mockClient.toolRouter.session.link.mockResolvedValueOnce(mockLinkResponse);

      const session = await toolRouter.create(userId);
      const connectionRequest = await session.authorize(toolkit, {
        callbackUrl: 'https://myapp.com/callback',
      });

      expect(mockClient.toolRouter.session.link).toHaveBeenCalledWith(
        sessionId,
        {
          toolkit,
          callback_url: 'https://myapp.com/callback',
        },
        undefined
      );

      expect(connectionRequest.id).toBe('conn_456');
      expect(connectionRequest.redirectUrl).toBe('https://composio.dev/auth/redirect');
    });

    it('should authorize multiple toolkits in sequence', async () => {
      const slackLinkResponse = {
        connected_account_id: 'conn_789',
        redirect_url: 'https://composio.dev/auth/slack/redirect',
      };

      mockClient.toolRouter.session.link
        .mockResolvedValueOnce(mockLinkResponse)
        .mockResolvedValueOnce(slackLinkResponse);

      const session = await toolRouter.create(userId);

      const gmailConnection = await session.authorize('gmail');
      const slackConnection = await session.authorize('slack');

      expect(mockClient.toolRouter.session.link).toHaveBeenCalledTimes(2);
      expect(gmailConnection.id).toBe('conn_456');
      expect(slackConnection.id).toBe('conn_789');
    });

    it('should handle authorization errors', async () => {
      const authError = new Error('Authorization failed: Invalid toolkit');
      mockClient.toolRouter.session.link.mockRejectedValueOnce(authError);

      const session = await toolRouter.create(userId);

      await expect(session.authorize(toolkit)).rejects.toThrow(
        'Authorization failed: Invalid toolkit'
      );

      expect(mockClient.toolRouter.session.link).toHaveBeenCalledWith(
        sessionId,
        {
          toolkit,
        },
        undefined
      );
    });

    it('should handle network errors during authorization', async () => {
      const networkError = new Error('Network error');
      mockClient.toolRouter.session.link.mockRejectedValueOnce(networkError);

      const session = await toolRouter.create(userId);

      await expect(session.authorize(toolkit)).rejects.toThrow('Network error');
    });

    it('should create ConnectionRequest with correct parameters', async () => {
      mockClient.toolRouter.session.link.mockResolvedValueOnce(mockLinkResponse);

      const session = await toolRouter.create(userId);
      const connectionRequest = await session.authorize(toolkit);

      // Verify the connection request has the expected methods
      expect(connectionRequest).toHaveProperty('waitForConnection');
      expect(connectionRequest).toHaveProperty('toJSON');
      expect(connectionRequest).toHaveProperty('toString');
      expect(typeof connectionRequest.waitForConnection).toBe('function');
    });

    // authorize() validates experimental.aclConfigForShared at the SDK
    // boundary — same caps as link() (1000-entry list, 256-char user_id).
    it('forwards the experimental block to the wire', async () => {
      mockClient.toolRouter.session.link.mockResolvedValueOnce(mockLinkResponse);

      const session = await toolRouter.create(userId);
      await session.authorize(toolkit, {
        experimental: {
          accountType: 'SHARED',
          aclConfigForShared: {
            allowAllUsers: true,
            notAllowedUserIds: ['user_bob'],
          },
        },
      });

      expect(mockClient.toolRouter.session.link).toHaveBeenCalledWith(
        sessionId,
        {
          toolkit,
          experimental: {
            account_type: 'SHARED',
            acl_config_for_shared: {
              allow_all_users: true,
              not_allowed_user_ids: ['user_bob'],
            },
          },
        },
        undefined
      );
    });

    it('omits the experimental block entirely when not provided', async () => {
      mockClient.toolRouter.session.link.mockResolvedValueOnce(mockLinkResponse);

      const session = await toolRouter.create(userId);
      await session.authorize(toolkit);

      const body = mockClient.toolRouter.session.link.mock.calls[0][1];
      expect('experimental' in body).toBe(false);
    });

    it('throws ValidationError when allowedUserIds exceeds the 1000-entry cap', async () => {
      const session = await toolRouter.create(userId);
      const oversizedList = Array.from({ length: 1001 }, (_, i) => `user_${i}`);

      await expect(
        session.authorize(toolkit, {
          experimental: {
            accountType: 'SHARED',
            aclConfigForShared: { allowedUserIds: oversizedList },
          },
        })
      ).rejects.toMatchObject({ name: 'ValidationError' });

      expect(mockClient.toolRouter.session.link).not.toHaveBeenCalled();
    });

    it('throws ValidationError when a user_id exceeds the 256-char length cap', async () => {
      const session = await toolRouter.create(userId);
      const tooLongUserId = 'u'.repeat(257);

      await expect(
        session.authorize(toolkit, {
          experimental: {
            accountType: 'SHARED',
            aclConfigForShared: { allowedUserIds: [tooLongUserId] },
          },
        })
      ).rejects.toMatchObject({ name: 'ValidationError' });

      expect(mockClient.toolRouter.session.link).not.toHaveBeenCalled();
    });

    it('throws ValidationError when a user_id is empty', async () => {
      const session = await toolRouter.create(userId);

      await expect(
        session.authorize(toolkit, {
          experimental: {
            accountType: 'SHARED',
            aclConfigForShared: { notAllowedUserIds: [''] },
          },
        })
      ).rejects.toMatchObject({ name: 'ValidationError' });

      expect(mockClient.toolRouter.session.link).not.toHaveBeenCalled();
    });
  });

  describe('ensureConnected function', () => {
    const userId = 'user_123';
    const sessionId = 'session_123';

    beforeEach(async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
    });

    it('returns the active connection without linking when the toolkit is already connected', async () => {
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.create(userId);
      const result = await session.ensureConnected('gmail');

      expect(mockClient.toolRouter.session.toolkits).toHaveBeenCalledWith(
        sessionId,
        expect.objectContaining({ toolkits: ['gmail'] }),
        undefined
      );
      expect(mockClient.toolRouter.session.link).not.toHaveBeenCalled();
      expect(result).toEqual({
        toolkit: 'gmail',
        wasConnected: true,
        connectedAccount: { id: 'conn_123', status: 'ACTIVE' },
      });
    });

    it('treats a no-auth toolkit as connected without linking', async () => {
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce({
        items: [{ slug: 'search', name: 'Search', is_no_auth: true, connected_account: null }],
        next_cursor: null,
        total_pages: 1,
      });

      const session = await toolRouter.create(userId);
      const result = await session.ensureConnected('search');

      expect(mockClient.toolRouter.session.link).not.toHaveBeenCalled();
      expect(result).toEqual({ toolkit: 'search', wasConnected: true });
    });

    it('links and waits for a connection when the toolkit has none', async () => {
      // github has connected_account: null in the shared mock response.
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.create(userId);
      const waitForConnection = vi.fn().mockResolvedValue({ id: 'conn_456', status: 'ACTIVE' });
      const authorizeSpy = vi.spyOn(session, 'authorize').mockResolvedValue({
        id: 'conn_456',
        status: ConnectedAccountStatuses.INITIATED,
        redirectUrl: 'https://composio.dev/auth/redirect',
        waitForConnection,
      } as unknown as ConnectionRequest);

      const result = await session.ensureConnected('github', { timeout: 5000 });

      expect(authorizeSpy).toHaveBeenCalledWith('github', {}, undefined);
      expect(waitForConnection).toHaveBeenCalledWith(5000);
      expect(result).toEqual({
        toolkit: 'github',
        wasConnected: false,
        connectedAccount: { id: 'conn_456', status: 'ACTIVE' },
      });
    });

    it('links a new connection when the only linked account is still pending', async () => {
      // slack has an INITIATED (non-active) connected_account in the shared mock.
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.create(userId);
      const waitForConnection = vi.fn().mockResolvedValue({ id: 'conn_789', status: 'ACTIVE' });
      const authorizeSpy = vi.spyOn(session, 'authorize').mockResolvedValue({
        id: 'conn_789',
        status: ConnectedAccountStatuses.INITIATED,
        redirectUrl: null,
        waitForConnection,
      } as unknown as ConnectionRequest);

      const result = await session.ensureConnected('slack');

      expect(authorizeSpy).toHaveBeenCalledWith('slack', {}, undefined);
      expect(waitForConnection).toHaveBeenCalledWith(undefined);
      expect(result).toEqual({
        toolkit: 'slack',
        wasConnected: false,
        connectedAccount: { id: 'conn_789', status: 'ACTIVE' },
      });
    });

    it('rejects invalid timeout options without calling the API', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      const session = await toolRouter.create(userId);

      await expect(session.ensureConnected('github', { timeout: -1 })).rejects.toMatchObject({
        name: 'ValidationError',
      });
      expect(mockClient.toolRouter.session.toolkits).not.toHaveBeenCalled();
      expect(mockClient.toolRouter.session.link).not.toHaveBeenCalled();
    });
  });

  describe('toolkits function', () => {
    const userId = 'user_123';
    const sessionId = 'session_123';

    beforeEach(async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
    });

    it('should fetch toolkits without options', async () => {
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.create(userId);
      const result = await session.toolkits();

      expect(mockClient.toolRouter.session.toolkits).toHaveBeenCalledWith(
        sessionId,
        {
          cursor: undefined,
          limit: undefined,
          toolkits: undefined,
          is_connected: undefined,
        },
        undefined
      );

      expect(result).toHaveProperty('items');
      expect(result).toHaveProperty('cursor', 'cursor_789');
      expect(result).toHaveProperty('totalPages', 2);
      expect(result.items).toHaveLength(3);
    });

    it('should fetch toolkits with pagination options', async () => {
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.create(userId);
      const result = await session.toolkits({
        limit: 10,
        cursor: 'cursor_abc',
      });

      expect(mockClient.toolRouter.session.toolkits).toHaveBeenCalledWith(
        sessionId,
        {
          cursor: 'cursor_abc',
          limit: 10,
          toolkits: undefined,
          is_connected: undefined,
        },
        undefined
      );

      expect(result.items).toHaveLength(3);
    });

    it('should fetch toolkits with toolkits filter option', async () => {
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.create(userId);
      const result = await session.toolkits({
        toolkits: ['gmail', 'slack'],
      });

      expect(mockClient.toolRouter.session.toolkits).toHaveBeenCalledWith(
        sessionId,
        {
          cursor: undefined,
          limit: undefined,
          toolkits: ['gmail', 'slack'],
          is_connected: undefined,
        },
        undefined
      );

      expect(result.items).toHaveLength(3);
    });

    it('should fetch toolkits with isConnected filter option', async () => {
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.create(userId);
      const result = await session.toolkits({
        isConnected: true,
      });

      expect(mockClient.toolRouter.session.toolkits).toHaveBeenCalledWith(
        sessionId,
        {
          cursor: undefined,
          limit: undefined,
          toolkits: undefined,
          is_connected: true,
        },
        undefined
      );

      expect(result.items).toHaveLength(3);
    });

    it('should fetch toolkits with both pagination and toolkits filter options', async () => {
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.create(userId);
      const result = await session.toolkits({
        limit: 5,
        cursor: 'cursor_xyz',
        toolkits: ['github'],
      });

      expect(mockClient.toolRouter.session.toolkits).toHaveBeenCalledWith(
        sessionId,
        {
          cursor: 'cursor_xyz',
          limit: 5,
          toolkits: ['github'],
          is_connected: undefined,
        },
        undefined
      );

      expect(result.items).toHaveLength(3);
    });

    it('should fetch toolkits with all options combined', async () => {
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.create(userId);
      const result = await session.toolkits({
        limit: 5,
        cursor: 'cursor_xyz',
        toolkits: ['github', 'gmail'],
        isConnected: false,
      });

      expect(mockClient.toolRouter.session.toolkits).toHaveBeenCalledWith(
        sessionId,
        {
          cursor: 'cursor_xyz',
          limit: 5,
          toolkits: ['github', 'gmail'],
          is_connected: false,
        },
        undefined
      );

      expect(result.items).toHaveLength(3);
    });

    it('should transform toolkit connection state correctly for active connection', async () => {
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.create(userId);
      const result = await session.toolkits();

      const gmailToolkit = result.items[0];
      expect(gmailToolkit.slug).toBe('gmail');
      expect(gmailToolkit.name).toBe('Gmail');
      expect(gmailToolkit.logo).toBe('https://example.com/gmail-logo.png');
      expect(gmailToolkit.isNoAuth).toBe(false);
      expect(gmailToolkit.connection?.isActive).toBe(true);
      expect(gmailToolkit.connection?.authConfig).toEqual({
        id: 'auth_config_123',
        mode: 'OAUTH2',
        isComposioManaged: true,
      });
      expect(gmailToolkit.connection?.connectedAccount).toEqual({
        id: 'conn_123',
        status: 'ACTIVE',
      });
    });

    it('should transform toolkit connection state correctly for initiated connection', async () => {
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.create(userId);
      const result = await session.toolkits();

      const slackToolkit = result.items[1];
      expect(slackToolkit.slug).toBe('slack');
      expect(slackToolkit.connection?.isActive).toBe(false);
      expect(slackToolkit.connection?.connectedAccount?.status).toBe('INITIATED');
    });

    it('should transform toolkit connection state correctly for no connection', async () => {
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.create(userId);
      const result = await session.toolkits();

      const githubToolkit = result.items[2];
      expect(githubToolkit.slug).toBe('github');
      expect(githubToolkit.connection?.isActive).toBe(false);
      expect(githubToolkit.connection?.authConfig).toBeNull();
      expect(githubToolkit.connection?.connectedAccount).toBeUndefined();
    });

    it('should transform toolkit connection state correctly for no-auth toolkit', async () => {
      const noAuthToolkitsResponse = {
        items: [
          {
            slug: 'codeinterpreter',
            name: 'Code Interpreter',
            meta: {
              logo: 'https://example.com/codeinterpreter-logo.png',
            },
            is_no_auth: true,
            connected_account: null,
          },
        ],
        next_cursor: undefined,
        total_pages: 1,
      };

      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(noAuthToolkitsResponse);

      const session = await toolRouter.create(userId);
      const result = await session.toolkits();

      const codeinterpreterToolkit = result.items[0];
      expect(codeinterpreterToolkit.slug).toBe('codeinterpreter');
      expect(codeinterpreterToolkit.name).toBe('Code Interpreter');
      expect(codeinterpreterToolkit.isNoAuth).toBe(true);
      expect(codeinterpreterToolkit.connection).toBeUndefined();
    });

    it('should handle empty toolkits response', async () => {
      const emptyResponse = {
        items: [],
        next_cursor: undefined,
        total_pages: 0,
      };

      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(emptyResponse);

      const session = await toolRouter.create(userId);
      const result = await session.toolkits();

      expect(result.items).toHaveLength(0);
      expect(result.cursor).toBeUndefined();
      expect(result.totalPages).toBe(0);
    });

    it('should handle pagination through multiple pages', async () => {
      const firstPageResponse = {
        items: mockToolkitsResponse.items.slice(0, 2),
        next_cursor: 'cursor_page2',
        total_pages: 2,
      };

      const secondPageResponse = {
        items: mockToolkitsResponse.items.slice(2),
        next_cursor: undefined,
        total_pages: 2,
      };

      mockClient.toolRouter.session.toolkits
        .mockResolvedValueOnce(firstPageResponse)
        .mockResolvedValueOnce(secondPageResponse);

      const session = await toolRouter.create(userId);

      // Fetch first page
      const page1 = await session.toolkits({ limit: 2 });
      expect(page1.items).toHaveLength(2);
      expect(page1.cursor).toBe('cursor_page2');

      // Fetch second page
      const page2 = await session.toolkits({
        limit: 2,
        cursor: page1.cursor,
      });
      expect(page2.items).toHaveLength(1);
      expect(page2.cursor).toBeUndefined();
    });

    it('should handle API errors', async () => {
      const apiError = new Error('Failed to fetch toolkits');
      mockClient.toolRouter.session.toolkits.mockRejectedValueOnce(apiError);

      const session = await toolRouter.create(userId);

      await expect(session.toolkits()).rejects.toThrow('Failed to fetch toolkits');
    });

    it('should handle malformed response data gracefully with undefined values', async () => {
      const malformedResponse = {
        items: [
          {
            slug: 'gmail',
            // Missing required fields like name, meta, is_no_auth
          },
        ],
        next_cursor: undefined,
        total_pages: 1,
      };

      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(malformedResponse);

      const session = await toolRouter.create(userId);

      // The code handles malformed data gracefully with undefined values
      const result = await session.toolkits();
      expect(result.items).toHaveLength(1);
      expect(result.items[0].slug).toBe('gmail');
      expect(result.items[0].name).toBeUndefined();
      expect(result.items[0].logo).toBeUndefined();
      expect(result.items[0].isNoAuth).toBeUndefined();
    });

    it('should throw validation error for invalid options', async () => {
      const session = await toolRouter.create(userId);

      // Invalid options should throw a validation error
      await expect(
        session.toolkits({
          limit: 'invalid' as unknown as number, // Invalid type
        })
      ).rejects.toThrow();
    });
  });

  describe('search function', () => {
    const userId = 'user_123';
    const sessionId = 'session_123';

    const mockSearchResponse = {
      success: true,
      error: null,
      results: [
        {
          index: 1,
          use_case: 'send emails',
          primary_tool_slugs: ['GMAIL_SEND_EMAIL'],
          related_tool_slugs: [],
          toolkits: ['gmail'],
        },
      ],
      tool_schemas: {
        GMAIL_SEND_EMAIL: {
          tool_slug: 'GMAIL_SEND_EMAIL',
          toolkit: 'gmail',
          description: 'Send an email',
          hasFullSchema: true,
          input_schema: {},
          output_schema: {},
        },
      },
      toolkit_connection_statuses: [
        {
          toolkit: 'gmail',
          description: 'Gmail',
          has_active_connection: false,
          status_message: 'No connection',
        },
      ],
      next_steps_guidance: ['Connect Gmail'],
      session: {
        id: 'trs_123',
        generate_id: false,
        instructions: 'Reuse session',
      },
      time_info: {
        current_time_utc: '2025-03-09T12:00:00.000Z',
        current_time_utc_epoch_seconds: 1741521600,
        message: 'UTC',
      },
    };

    it('should call search with correct params and return camelCase response', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.search.mockResolvedValueOnce(mockSearchResponse);

      const session = await toolRouter.create(userId);
      const result = await session.search({ query: 'send emails' });

      expect(mockClient.toolRouter.session.search).toHaveBeenCalledWith(
        sessionId,
        {
          queries: [{ use_case: 'send emails' }],
        },
        undefined
      );
      expect(result.success).toBe(true);
      expect(result.results[0].useCase).toBe('send emails');
      expect(result.results[0].primaryToolSlugs).toEqual(['GMAIL_SEND_EMAIL']);
      expect(result.toolSchemas.GMAIL_SEND_EMAIL.toolSlug).toBe('GMAIL_SEND_EMAIL');
      expect(result.nextStepsGuidance).toEqual(['Connect Gmail']);
      expect(result.session.generateId).toBe(false);
      expect(result.timeInfo.currentTimeUtcEpochSeconds).toBe(1741521600);
    });

    it('should pass toolkits filter when provided', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.search.mockResolvedValueOnce(mockSearchResponse);

      const session = await toolRouter.create(userId);
      await session.search({ query: 'send emails', toolkits: ['gmail', 'slack'] });

      expect(mockClient.toolRouter.session.search).toHaveBeenCalledWith(
        sessionId,
        {
          queries: [{ use_case: 'send emails' }],
          toolkits: ['gmail', 'slack'],
        },
        undefined
      );
    });

    it('should pass inline custom tools to search', async () => {
      const grepTool = createCustomTool('GREP', {
        name: 'Grep',
        description: 'Search local text',
        preload: true,
        inputParams: z.object({ pattern: z.string() }),
        execute: vi.fn(async () => ({ matches: [] })),
      });
      mockClient.toolRouter.session.create.mockResolvedValueOnce({
        ...mockSessionCreateResponse,
        experimental: {
          custom_tools: [
            {
              slug: 'LOCAL_GREP',
              original_slug: 'GREP',
              extends_toolkit: null,
            },
          ],
        },
      });
      mockClient.toolRouter.session.search.mockResolvedValueOnce(mockSearchResponse);

      const session = await toolRouter.create(userId, {
        experimental: { customTools: [grepTool] },
      });
      await session.search({ query: 'search local text' });

      expect(mockClient.toolRouter.session.search).toHaveBeenCalledWith(
        sessionId,
        {
          queries: [{ use_case: 'search local text' }],
          experimental: {
            custom_tools: [
              expect.objectContaining({
                slug: 'GREP',
                preload: true,
              }),
            ],
          },
        },
        undefined
      );
    });

    it('should return the Instant account allowlist on toolkit connection statuses', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.search.mockResolvedValueOnce({
        ...mockSearchResponse,
        toolkit_connection_statuses: [
          {
            toolkit: 'exa',
            description: 'Exa',
            has_active_connection: true,
            instant_account: { allowed_tool_slugs: ['EXA_SEARCH'] },
            status_message: 'Connected via the Composio Instant account.',
          },
        ],
      });

      const session = await toolRouter.create(userId);
      const result = await session.search({ query: 'search the web' });

      expect(result.toolkitConnectionStatuses[0].instantAccount).toEqual({
        allowedToolSlugs: ['EXA_SEARCH'],
      });
    });

    it('should propagate search API errors', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.search.mockRejectedValueOnce(new Error('Search failed'));

      const session = await toolRouter.create(userId);

      await expect(session.search({ query: 'send emails' })).rejects.toThrow('Search failed');
    });
  });

  describe('execute function', () => {
    const userId = 'user_123';
    const sessionId = 'session_123';

    const mockExecuteResponse = {
      result_type: 'completed',
      data: { tool_slug: 'GMAIL_SEND_EMAIL', id: 'msg_123' },
      error: null,
      log_id: 'log_abc',
    };

    it('should call execute with correct params and return camelCase response', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.execute.mockResolvedValueOnce(mockExecuteResponse);

      const session = await toolRouter.create(userId);
      const result = await session.execute('GMAIL_SEND_EMAIL', {
        to: 'user@example.com',
        subject: 'Hi',
        body: 'Hello',
      });

      expect(mockClient.toolRouter.session.execute).toHaveBeenCalledWith(
        sessionId,
        {
          tool_slug: 'GMAIL_SEND_EMAIL',
          arguments: { to: 'user@example.com', subject: 'Hi', body: 'Hello' },
        },
        { maxRetries: 0 }
      );
      expect(result.data).toEqual({ tool_slug: 'GMAIL_SEND_EMAIL', id: 'msg_123' });
      expect(result.error).toBeNull();
      expect(result.logId).toBe('log_abc');
    });

    it('returns the Instant charge when the API includes one', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.execute.mockResolvedValueOnce({
        ...mockExecuteResponse,
        instant_charge: { amount: '0.01', currency: 'USD' },
      });

      const session = await toolRouter.create(userId, {
        instant: { returnInstantCharge: true },
      });
      const result = await session.execute('GMAIL_SEND_EMAIL');

      expect(result.instantCharge).toEqual({ amount: '0.01', currency: 'USD' });
    });

    it('wraps execute API errors with the tool context', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      const cause = new Error('Execute failed');
      mockClient.toolRouter.session.execute.mockRejectedValueOnce(cause);

      const session = await toolRouter.create(userId);
      const error = await session.execute('GMAIL_SEND_EMAIL').catch(e => e);

      expect(error).toBeInstanceOf(ComposioToolExecutionError);
      expect(error.message).toBe('Error executing the tool GMAIL_SEND_EMAIL: Execute failed');
      expect(error.cause).toBe(cause);
    });

    it('surfaces the server details of a rejected execute', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.execute.mockRejectedValueOnce(
        new APIError(
          410,
          {
            error: {
              message: 'Toolkit version 20250101_00 is retired',
              code: 1410,
              slug: 'TOOLKIT_VERSION_RETIRED',
              status: 410,
              suggested_fix: 'Pin 20250909_00',
            },
          },
          undefined,
          new Headers({ 'x-request-id': 'req_router_410' })
        )
      );

      const session = await toolRouter.create(userId);
      const error = await session.execute('GMAIL_SEND_EMAIL').catch(e => e);

      expect(error).toBeInstanceOf(ComposioToolExecutionError);
      expect(error.message).toBe(
        'Error executing the tool GMAIL_SEND_EMAIL: Toolkit version 20250101_00 is retired'
      );
      expect(error.statusCode).toBe(410);
      expect(error.apiErrorCode).toBe(1410);
      expect(error.requestId).toBe('req_router_410');
      expect(error.possibleFixes).toEqual(['Pin 20250909_00']);
    });

    it('should default arguments to empty object when omitted', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.execute.mockResolvedValueOnce(mockExecuteResponse);

      const session = await toolRouter.create(userId);
      await session.execute('HACKERNEWS_GET_USER');

      expect(mockClient.toolRouter.session.execute).toHaveBeenCalledWith(
        sessionId,
        {
          tool_slug: 'HACKERNEWS_GET_USER',
          arguments: {},
        },
        { maxRetries: 0 }
      );
    });

    it('should pass account option to session execute', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.execute.mockResolvedValueOnce(mockExecuteResponse);

      const session = await toolRouter.create(userId);
      await session.execute('GMAIL_SEND_EMAIL', { to: 'user@example.com' }, { account: 'work' });

      expect(mockClient.toolRouter.session.execute).toHaveBeenCalledWith(
        sessionId,
        {
          tool_slug: 'GMAIL_SEND_EMAIL',
          arguments: { to: 'user@example.com' },
          account: 'work',
        },
        { maxRetries: 0 }
      );
    });

    it('should pass inline custom tools to remote execute when custom tools are bound', async () => {
      const grepTool = createCustomTool('GREP', {
        name: 'Grep',
        description: 'Search local text',
        inputParams: z.object({ pattern: z.string() }),
        execute: vi.fn(async () => ({ matches: [] })),
      });
      mockClient.toolRouter.session.create.mockResolvedValueOnce({
        ...mockSessionCreateResponse,
        experimental: {
          custom_tools: [
            {
              slug: 'LOCAL_GREP',
              original_slug: 'GREP',
              extends_toolkit: null,
            },
          ],
        },
      });
      mockClient.toolRouter.session.execute.mockResolvedValueOnce(mockExecuteResponse);

      const session = await toolRouter.create(userId, {
        experimental: { customTools: [grepTool] },
      });
      await session.execute('GMAIL_SEND_EMAIL', { to: 'user@example.com' });

      expect(mockClient.toolRouter.session.execute).toHaveBeenCalledWith(
        sessionId,
        {
          tool_slug: 'GMAIL_SEND_EMAIL',
          arguments: { to: 'user@example.com' },
          experimental: {
            custom_tools: [expect.objectContaining({ slug: 'GREP' })],
          },
        },
        { maxRetries: 0 }
      );
    });
  });

  describe('executeMeta function', () => {
    const userId = 'user_123';
    const sessionId = 'session_123';

    const mockExecuteMetaResponse = {
      result_type: 'completed',
      data: { results: [] },
      error: null,
      log_id: 'log_abc',
    };

    it('should call executeMeta with correct params and return camelCase response', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.executeMeta.mockResolvedValueOnce(mockExecuteMetaResponse);

      const session = await toolRouter.create(userId);
      const result = await session.executeMeta('COMPOSIO_SEARCH_TOOLS', {
        queries: [{ use_case: 'send an email' }],
      });

      expect(mockClient.toolRouter.session.executeMeta).toHaveBeenCalledWith(
        sessionId,
        {
          slug: 'COMPOSIO_SEARCH_TOOLS',
          arguments: { queries: [{ use_case: 'send an email' }] },
        },
        { maxRetries: 0 }
      );
      expect(mockClient.toolRouter.session.execute).not.toHaveBeenCalled();
      expect(result).toEqual({
        data: { results: [] },
        error: null,
        logId: 'log_abc',
        resultType: 'completed',
      });
    });

    it('should default arguments to empty object when omitted', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.executeMeta.mockResolvedValueOnce(mockExecuteMetaResponse);

      const session = await toolRouter.create(userId);
      await session.executeMeta('COMPOSIO_MANAGE_CONNECTIONS');

      expect(mockClient.toolRouter.session.executeMeta).toHaveBeenCalledWith(
        sessionId,
        { slug: 'COMPOSIO_MANAGE_CONNECTIONS', arguments: {} },
        { maxRetries: 0 }
      );
    });

    it('wraps executeMeta API errors with the tool context', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      const cause = new Error('Execute failed');
      mockClient.toolRouter.session.executeMeta.mockRejectedValueOnce(cause);

      const session = await toolRouter.create(userId);
      const error = await session.executeMeta('COMPOSIO_SEARCH_TOOLS').catch(e => e);

      expect(error).toBeInstanceOf(ComposioToolExecutionError);
      expect(error.message).toBe('Error executing the tool COMPOSIO_SEARCH_TOOLS: Execute failed');
      expect(error.cause).toBe(cause);
    });

    it('should pass inline custom tools to executeMeta when custom tools are bound', async () => {
      const grepTool = createCustomTool('GREP', {
        name: 'Grep',
        description: 'Search local text',
        inputParams: z.object({ pattern: z.string() }),
        execute: vi.fn(async () => ({ matches: [] })),
      });
      mockClient.toolRouter.session.create.mockResolvedValueOnce({
        ...mockSessionCreateResponse,
        experimental: {
          custom_tools: [
            {
              slug: 'LOCAL_GREP',
              original_slug: 'GREP',
              extends_toolkit: null,
            },
          ],
        },
      });
      mockClient.toolRouter.session.executeMeta.mockResolvedValueOnce(mockExecuteMetaResponse);

      const session = await toolRouter.create(userId, {
        experimental: { customTools: [grepTool] },
      });
      await session.executeMeta('COMPOSIO_SEARCH_TOOLS', { queries: [{ use_case: 'grep' }] });

      expect(mockClient.toolRouter.session.executeMeta).toHaveBeenCalledWith(
        sessionId,
        {
          slug: 'COMPOSIO_SEARCH_TOOLS',
          arguments: { queries: [{ use_case: 'grep' }] },
          experimental: {
            custom_tools: [expect.objectContaining({ slug: 'GREP' })],
          },
        },
        { maxRetries: 0 }
      );
    });
  });

  describe('tools function', () => {
    const userId = 'user_123';
    const sessionId = 'session_123';
    const validSessionTool = { slug: 'COMPOSIO_SEARCH_TOOLS', name: 'Search tools' };

    const mockToolsWithValidSessionTool = () => {
      vi.mocked(Tools).mockImplementationOnce(function () {
        return {
          getRawComposioTools: vi.fn().mockResolvedValue([{ slug: 'GMAIL_FETCH_EMAILS' }]),
          getRawToolRouterSessionTools: vi.fn().mockResolvedValue([validSessionTool]),
          wrapToolsForToolRouter: vi.fn().mockReturnValue('mocked-wrapped-tools'),
        };
      });
    };

    beforeEach(() => {
      // Reset the Tools mock before each test
      vi.clearAllMocks();
      vi.mocked(Tools).mockImplementation(function () {
        return {
          getRawComposioTools: vi.fn().mockResolvedValue([{ slug: 'GMAIL_FETCH_EMAILS' }]),
          getRawToolRouterSessionTools: vi
            .fn()
            .mockResolvedValue([{ slug: 'COMPOSIO_SEARCH_TOOLS' }]),
          wrapToolsForToolRouter: vi.fn().mockReturnValue('mocked-wrapped-tools'),
        };
      });
    });

    it('should fetch and wrap tools without modifiers', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

      const session = await toolRouter.create(userId);
      const tools = await session.tools();

      expect(Tools).toHaveBeenCalledWith(mockClient, {
        provider: mockProvider,
        apiKey: 'test-api-key',
      });

      const toolsInstance = vi.mocked(Tools).mock.results[0].value;
      expect(toolsInstance.getRawToolRouterSessionTools).toHaveBeenCalledWith(
        sessionId,
        undefined,
        undefined
      );
      expect(toolsInstance.wrapToolsForToolRouter).toHaveBeenCalledWith(
        sessionId,
        [{ slug: 'COMPOSIO_SEARCH_TOOLS' }],
        undefined
      );

      expect(tools).toBe('mocked-wrapped-tools');
    });

    it('should fetch and wrap tools with modifiers', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

      const modifiers = {
        modifySchema: vi.fn(({ schema }) => ({
          ...schema,
          description: 'Modified description',
        })),
        beforeExecute: vi.fn(),
      };
      mockToolsWithValidSessionTool();

      const session = await toolRouter.create(userId);
      const tools = await session.tools(modifiers);

      const toolsInstance = vi.mocked(Tools).mock.results[0].value;
      expect(toolsInstance.getRawToolRouterSessionTools).toHaveBeenCalledWith(
        sessionId,
        undefined,
        undefined
      );
      expect(toolsInstance.wrapToolsForToolRouter).toHaveBeenCalledWith(
        sessionId,
        [{ ...validSessionTool, description: 'Modified description' }],
        modifiers,
        [validSessionTool]
      );

      expect(tools).toBe('mocked-wrapped-tools');
    });

    it('should include preloaded tools returned by the session tools endpoint', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce({
        ...mockSessionCreateResponse,
        config: {
          preload: { tools: ['GMAIL_FETCH_EMAILS'] },
        },
      });

      vi.mocked(Tools).mockImplementation(function () {
        return {
          getRawComposioTools: vi.fn().mockResolvedValue([{ slug: 'GMAIL_FETCH_EMAILS' }]),
          getRawToolRouterSessionTools: vi
            .fn()
            .mockResolvedValue([
              { slug: 'COMPOSIO_SEARCH_TOOLS' },
              { slug: 'GMAIL_FETCH_EMAILS', toolkit: { slug: 'gmail', name: 'Gmail' } },
            ]),
          wrapToolsForToolRouter: vi.fn().mockReturnValue('mocked-wrapped-tools'),
        };
      });

      const session = await toolRouter.create(userId, {
        toolkits: ['gmail'],
        preload: { tools: ['GMAIL_FETCH_EMAILS'] },
      });
      const tools = await session.tools();

      const toolsInstance = vi.mocked(Tools).mock.results[0].value;
      expect(toolsInstance.wrapToolsForToolRouter).toHaveBeenCalledWith(
        sessionId,
        [
          { slug: 'COMPOSIO_SEARCH_TOOLS' },
          { slug: 'GMAIL_FETCH_EMAILS', toolkit: { slug: 'gmail', name: 'Gmail' } },
        ],
        undefined
      );
      expect(tools).toBe('mocked-wrapped-tools');
    });

    it('should include custom tools with preload enabled locally', async () => {
      const executeGrep = vi.fn(async ({ pattern }: { pattern: string }) => ({
        matches: [pattern],
      }));
      const grepTool = createCustomTool('GREP', {
        name: 'Grep',
        description: 'Search local text',
        preload: true,
        inputParams: z.object({
          pattern: z.string().describe('Pattern to search for'),
        }),
        execute: executeGrep,
      });

      mockClient.toolRouter.session.create.mockResolvedValueOnce({
        ...mockSessionCreateResponse,
        tool_router_tools: ['COMPOSIO_SEARCH_TOOLS'],
        experimental: {
          custom_tools: [
            {
              slug: 'SERVER_GREP',
              original_slug: 'GREP',
              extends_toolkit: null,
            },
          ],
        },
      });
      mockProvider.wrapTools.mockReturnValue('mocked-custom-tools');

      const session = await toolRouter.create(userId, {
        experimental: { customTools: [grepTool] },
      });
      const tools = await session.tools();

      expect(mockProvider.wrapTools).toHaveBeenCalledTimes(1);
      const wrappedTools = mockProvider.wrapTools.mock.calls[0][0] as Array<{
        slug: string;
        description?: string;
        toolkit?: { slug: string; name: string };
      }>;
      expect(wrappedTools.map(tool => tool.slug)).toEqual(['COMPOSIO_SEARCH_TOOLS', 'SERVER_GREP']);
      expect(wrappedTools[1].description).toContain(DIRECT_CUSTOM_TOOL_DESCRIPTION_PREFIX);
      expect(wrappedTools[1].toolkit).toEqual({ slug: 'custom', name: 'Custom' });
      expect(tools).toBe('mocked-custom-tools');

      const routingExecute = mockProvider.wrapTools.mock.calls[0][1] as (
        toolSlug: string,
        input: Record<string, unknown>
      ) => Promise<unknown>;
      const result = await routingExecute('SERVER_GREP', { pattern: 'needle' });
      expect(result).toEqual({
        data: { matches: ['needle'] },
        error: null,
        successful: true,
      });
      expect(executeGrep).toHaveBeenCalledWith({ pattern: 'needle' }, expect.anything());
      expect(mockClient.toolRouter.session.execute).not.toHaveBeenCalled();
    });

    it('should pass inline custom tools when routing remote provider executions', async () => {
      const grepTool = createCustomTool('GREP', {
        name: 'Grep',
        description: 'Search local text',
        inputParams: z.object({ pattern: z.string() }),
        execute: vi.fn(async () => ({ matches: [] })),
      });
      const executeSessionTool = vi.fn().mockResolvedValue({
        data: { ok: true },
        error: null,
        successful: true,
      });
      vi.mocked(Tools).mockImplementation(function () {
        return {
          getRawToolRouterSessionTools: vi
            .fn()
            .mockResolvedValue([
              { slug: 'COMPOSIO_SEARCH_TOOLS' },
              { slug: 'GMAIL_SEND_EMAIL', toolkit: { slug: 'gmail', name: 'Gmail' } },
            ]),
          executeSessionTool,
        };
      });
      mockClient.toolRouter.session.create.mockResolvedValueOnce({
        ...mockSessionCreateResponse,
        experimental: {
          custom_tools: [
            {
              slug: 'LOCAL_GREP',
              original_slug: 'GREP',
              extends_toolkit: null,
            },
          ],
        },
      });
      mockProvider.wrapTools.mockReturnValue('mocked-custom-tools');

      const session = await toolRouter.create(userId, {
        experimental: { customTools: [grepTool] },
      });
      await session.tools();
      const routingExecute = mockProvider.wrapTools.mock.calls[0][1] as (
        toolSlug: string,
        input: Record<string, unknown>
      ) => Promise<unknown>;
      await routingExecute('GMAIL_SEND_EMAIL', { to: 'user@example.com' });

      expect(executeSessionTool).toHaveBeenCalledWith(
        'GMAIL_SEND_EMAIL',
        { sessionId, arguments: { to: 'user@example.com' } },
        undefined,
        { slug: 'GMAIL_SEND_EMAIL', toolkit: { slug: 'gmail', name: 'Gmail' } },
        {
          experimental: {
            custom_tools: [expect.objectContaining({ slug: 'GREP' })],
          },
        }
      );
    });

    it('should pass inline custom tools when routing remote multi-execute batches', async () => {
      const grepTool = createCustomTool('GREP', {
        name: 'Grep',
        description: 'Search local text',
        inputParams: z.object({ pattern: z.string() }),
        execute: vi.fn(async () => ({ matches: [] })),
      });
      const executeSessionTool = vi.fn().mockResolvedValue({
        data: { results: [] },
        error: null,
        successful: true,
      });
      const multiExecuteTool = { slug: 'COMPOSIO_MULTI_EXECUTE_TOOL' };
      vi.mocked(Tools).mockImplementation(function () {
        return {
          getRawToolRouterSessionTools: vi
            .fn()
            .mockResolvedValue([{ slug: 'COMPOSIO_SEARCH_TOOLS' }, multiExecuteTool]),
          executeSessionTool,
        };
      });
      mockClient.toolRouter.session.create.mockResolvedValueOnce({
        ...mockSessionCreateResponse,
        experimental: {
          custom_tools: [
            {
              slug: 'LOCAL_GREP',
              original_slug: 'GREP',
              extends_toolkit: null,
            },
          ],
        },
      });
      mockProvider.wrapTools.mockReturnValue('mocked-custom-tools');

      const session = await toolRouter.create(userId, {
        experimental: { customTools: [grepTool] },
      });
      await session.tools();
      const routingExecute = mockProvider.wrapTools.mock.calls[0][1] as (
        toolSlug: string,
        input: Record<string, unknown>
      ) => Promise<unknown>;
      const input = { tools: [{ tool_slug: 'GMAIL_SEND_EMAIL', arguments: { to: 'a@b.com' } }] };
      await routingExecute('COMPOSIO_MULTI_EXECUTE_TOOL', input);

      expect(executeSessionTool).toHaveBeenCalledWith(
        'COMPOSIO_MULTI_EXECUTE_TOOL',
        { sessionId, arguments: input },
        undefined,
        multiExecuteTool,
        {
          experimental: {
            custom_tools: [expect.objectContaining({ slug: 'GREP' })],
          },
        }
      );
    });

    it('should not expose custom tools unless SDK preload selects them', async () => {
      const grepTool = createCustomTool('GREP', {
        name: 'Grep',
        description: 'Search local text',
        inputParams: z.object({
          pattern: z.string(),
        }),
        execute: vi.fn(async () => ({ matches: [] })),
      });

      mockClient.toolRouter.session.create.mockResolvedValueOnce({
        ...mockSessionCreateResponse,
        tool_router_tools: ['COMPOSIO_SEARCH_TOOLS'],
        experimental: {
          custom_tools: [
            {
              slug: 'LOCAL_GREP',
              original_slug: 'GREP',
              extends_toolkit: null,
            },
          ],
        },
      });
      mockProvider.wrapTools.mockReturnValue('mocked-custom-tools');

      const session = await toolRouter.create(userId, {
        experimental: { customTools: [grepTool] },
      });
      await session.tools();

      const wrappedTools = mockProvider.wrapTools.mock.calls[0][0] as Array<{ slug: string }>;
      expect(wrappedTools.map(tool => tool.slug)).toEqual(['COMPOSIO_SEARCH_TOOLS']);
    });

    it('should expose custom tools by default for preload all', async () => {
      const grepTool = createCustomTool('GREP', {
        name: 'Grep',
        description: 'Search local text',
        inputParams: z.object({
          pattern: z.string(),
        }),
        execute: vi.fn(async () => ({ matches: [] })),
      });

      mockClient.toolRouter.session.create.mockResolvedValueOnce({
        ...mockSessionCreateResponse,
        tool_router_tools: ['COMPOSIO_SEARCH_TOOLS'],
        experimental: {
          custom_tools: [
            {
              slug: 'LOCAL_GREP',
              original_slug: 'GREP',
              extends_toolkit: null,
            },
          ],
        },
      });
      mockProvider.wrapTools.mockReturnValue('mocked-custom-tools');

      const session = await toolRouter.create(userId, {
        preload: { tools: 'all' },
        experimental: { customTools: [grepTool] },
      });
      await session.tools();

      const wrappedTools = mockProvider.wrapTools.mock.calls[0][0] as Array<{ slug: string }>;
      expect(wrappedTools.map(tool => tool.slug)).toEqual(['COMPOSIO_SEARCH_TOOLS', 'LOCAL_GREP']);
    });

    it('should handle tools fetching errors', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

      vi.mocked(Tools).mockImplementation(function () {
        return {
          getRawComposioTools: vi.fn().mockRejectedValue(new Error('Failed to fetch tools')),
          getRawToolRouterSessionTools: vi
            .fn()
            .mockRejectedValue(new Error('Failed to fetch tools')),
          wrapToolsForToolRouter: vi.fn().mockReturnValue('mocked-wrapped-tools'),
        };
      });

      const session = await toolRouter.create(userId);

      await expect(session.tools()).rejects.toThrow('Failed to fetch tools');
    });

    it('should call tools function multiple times with different modifiers', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

      const modifier1 = { modifySchema: vi.fn(({ schema }) => schema) };
      const modifier2 = { modifySchema: vi.fn(({ schema }) => schema) };
      mockToolsWithValidSessionTool();
      mockToolsWithValidSessionTool();

      const session = await toolRouter.create(userId);

      // Each call to session.tools() creates a new Tools instance
      // So we need to check that Tools was called twice and each instance's methods were called
      await session.tools(modifier1);
      await session.tools(modifier2);

      expect(Tools).toHaveBeenCalledTimes(2);

      const firstToolsInstance = vi.mocked(Tools).mock.results[0].value;
      expect(firstToolsInstance.getRawToolRouterSessionTools).toHaveBeenCalledWith(
        sessionId,
        undefined,
        undefined
      );
      expect(firstToolsInstance.wrapToolsForToolRouter).toHaveBeenCalledWith(
        sessionId,
        [validSessionTool],
        modifier1,
        [validSessionTool]
      );

      const secondToolsInstance = vi.mocked(Tools).mock.results[1].value;
      expect(secondToolsInstance.getRawToolRouterSessionTools).toHaveBeenCalledWith(
        sessionId,
        undefined,
        undefined
      );
      expect(secondToolsInstance.wrapToolsForToolRouter).toHaveBeenCalledWith(
        sessionId,
        [validSessionTool],
        modifier2,
        [validSessionTool]
      );
    });

    it('should use tool slugs from session response', async () => {
      const customResponse = {
        ...mockSessionCreateResponse,
        session_id: 'custom_session_123',
        tool_router_tools: ['CUSTOM_TOOL_1', 'CUSTOM_TOOL_2'],
      };

      mockClient.toolRouter.session.create.mockResolvedValueOnce(customResponse);

      const newSession = await toolRouter.create(userId);
      await newSession.tools();

      expect(Tools).toHaveBeenCalledWith(mockClient, {
        provider: mockProvider,
        apiKey: 'test-api-key',
      });
      const toolsInstance = vi.mocked(Tools).mock.results[0].value;
      expect(toolsInstance.getRawToolRouterSessionTools).toHaveBeenCalledWith(
        'custom_session_123',
        undefined,
        undefined
      );
      expect(toolsInstance.wrapToolsForToolRouter).toHaveBeenCalledWith(
        'custom_session_123',
        [{ slug: 'COMPOSIO_SEARCH_TOOLS' }],
        undefined
      );
    });

    it('should handle empty tool router tools array', async () => {
      const emptyToolsResponse = {
        ...mockSessionCreateResponse,
        session_id: 'empty_session_123',
        tool_router_tools: [],
      };

      mockClient.toolRouter.session.create.mockResolvedValueOnce(emptyToolsResponse);

      const session = await toolRouter.create(userId);
      await session.tools();

      expect(Tools).toHaveBeenCalledWith(mockClient, {
        provider: mockProvider,
        apiKey: 'test-api-key',
      });
      const toolsInstance = vi.mocked(Tools).mock.results[0].value;
      expect(toolsInstance.getRawToolRouterSessionTools).toHaveBeenCalledWith(
        'empty_session_123',
        undefined,
        undefined
      );
      expect(toolsInstance.wrapToolsForToolRouter).toHaveBeenCalledWith(
        'empty_session_123',
        [{ slug: 'COMPOSIO_SEARCH_TOOLS' }],
        undefined
      );
    });
  });

  describe('integration tests', () => {
    const userId = 'user_123';

    it('should create a complete session and use all functions', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.link.mockResolvedValueOnce(mockLinkResponse);
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      // Create session
      const session = await toolRouter.create(userId, {
        toolkits: ['gmail', 'slack'],
        manageConnections: true,
      });

      expect(session.sessionId).toBe('session_123');
      expect(session.mcp.url).toBe(
        'https://api.composio.dev/api/v3/tool_router/session/session_123'
      );

      // Use authorize function
      const connection = await session.authorize('gmail');
      expect(connection.id).toBe('conn_456');

      // Use toolkits function
      const toolkits = await session.toolkits();
      expect(toolkits.items).toHaveLength(3);

      // Use tools function
      const tools = await session.tools();
      expect(tools).toBe('mocked-wrapped-tools');

      // Verify all API calls were made
      expect(mockClient.toolRouter.session.create).toHaveBeenCalledTimes(1);
      expect(mockClient.toolRouter.session.link).toHaveBeenCalledTimes(1);
      expect(mockClient.toolRouter.session.toolkits).toHaveBeenCalledTimes(1);
    });

    it('should handle multiple sessions independently', async () => {
      const session1Response = {
        ...mockSessionCreateResponse,
        session_id: 'session_1',
      };

      const session2Response = {
        ...mockSessionCreateResponse,
        session_id: 'session_2',
      };

      mockClient.toolRouter.session.create
        .mockResolvedValueOnce(session1Response)
        .mockResolvedValueOnce(session2Response);

      mockClient.toolRouter.session.toolkits.mockResolvedValue(mockToolkitsResponse);

      const session1 = await toolRouter.create('user_1');
      const session2 = await toolRouter.create('user_2');

      expect(session1.sessionId).toBe('session_1');
      expect(session2.sessionId).toBe('session_2');

      await session1.toolkits();
      await session2.toolkits();

      expect(mockClient.toolRouter.session.toolkits).toHaveBeenCalledWith(
        'session_1',
        {
          cursor: undefined,
          limit: undefined,
          toolkits: undefined,
          is_connected: undefined,
        },
        undefined
      );
      expect(mockClient.toolRouter.session.toolkits).toHaveBeenCalledWith(
        'session_2',
        {
          cursor: undefined,
          limit: undefined,
          toolkits: undefined,
          is_connected: undefined,
        },
        undefined
      );
    });

    it('should handle rapid successive calls', async () => {
      mockClient.toolRouter.session.create.mockResolvedValue(mockSessionCreateResponse);
      mockClient.toolRouter.session.toolkits.mockResolvedValue(mockToolkitsResponse);

      const session = await toolRouter.create(userId);

      // Make multiple rapid calls
      const promises = [session.toolkits(), session.toolkits(), session.toolkits()];

      const results = await Promise.all(promises);

      expect(results).toHaveLength(3);
      results.forEach(result => {
        expect(result.items).toHaveLength(3);
      });

      expect(mockClient.toolRouter.session.toolkits).toHaveBeenCalledTimes(3);
    });
  });

  describe('delete method', () => {
    it('should delete a session by ID and return a camelCase response', async () => {
      mockClient.toolRouter.session.delete.mockResolvedValueOnce({
        session_id: 'trs_delete_123',
        deleted: true,
      });

      const result = await toolRouter.delete('trs_delete_123');

      expect(mockClient.toolRouter.session.delete).toHaveBeenCalledWith(
        'trs_delete_123',
        undefined
      );
      expect(result).toEqual({
        sessionId: 'trs_delete_123',
        deleted: true,
      });
    });

    it('should forward request options when deleting by ID', async () => {
      const requestOptions = { signal: new AbortController().signal };
      mockClient.toolRouter.session.delete.mockResolvedValueOnce({
        session_id: 'trs_delete_123',
        deleted: true,
      });

      await toolRouter.delete('trs_delete_123', requestOptions);

      expect(mockClient.toolRouter.session.delete).toHaveBeenCalledWith(
        'trs_delete_123',
        requestOptions
      );
    });
  });

  describe('use method', () => {
    const sessionId = 'session_123';

    it('should retrieve an existing session by ID', async () => {
      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(mockSessionRetrieveResponse);

      const session = await toolRouter.use(sessionId);

      expect(mockClient.toolRouter.session.retrieve).toHaveBeenCalledWith(sessionId, undefined);
      expect(mockClient.toolRouter.session.attach).not.toHaveBeenCalled();
      expect(mockClient.post).not.toHaveBeenCalled();
      expect(session).toHaveProperty('sessionId', 'session_123');
      expect(session).toHaveProperty('mcp');
      expect(session.mcp).toEqual({
        type: 'http',
        url: 'https://api.composio.dev/api/v3/tool_router/session/session_123',
        headers: {
          'x-api-key': 'test-api-key',
        },
      });
      expect(session).toHaveProperty('tools');
      expect(session).toHaveProperty('authorize');
      expect(session).toHaveProperty('toolkits');
      expect(session).toHaveProperty('delete');
      expect(session.preload.tools).toEqual(['GMAIL_FETCH_EMAILS']);
      expect(session.configVersion).toBe(7);
      expect(session.config).toEqual(mockSessionRetrieveResponse.config);
      expect(session.config.toolkits).toEqual({ enabled: ['gmail', 'slack', 'github'] });
    });

    it('should attach custom tools when provided', async () => {
      const grepTool = createCustomTool('GREP', {
        name: 'Grep',
        description: 'Search local text',
        inputParams: z.object({ pattern: z.string() }),
        execute: vi.fn(async () => ({ matches: [] })),
      });

      mockClient.toolRouter.session.attach.mockResolvedValueOnce({
        ...mockSessionRetrieveResponse,
        experimental: {
          custom_tools: [
            {
              slug: 'SERVER_GREP',
              original_slug: 'GREP',
              extends_toolkit: null,
            },
          ],
        },
      });

      const session = await toolRouter.use(sessionId, { customTools: [grepTool] });

      expect(mockClient.toolRouter.session.attach).toHaveBeenCalledWith(
        sessionId,
        {
          experimental: {
            custom_tools: [expect.objectContaining({ slug: 'GREP' })],
          },
        },
        undefined
      );
      expect(mockClient.toolRouter.session.attach.mock.calls[0][1].experimental).not.toHaveProperty(
        'custom_toolkits'
      );
      expect(mockClient.post).not.toHaveBeenCalled();
      expect(mockClient.toolRouter.session.retrieve).not.toHaveBeenCalled();
      expect(session.customTools()).toEqual([
        expect.objectContaining({
          slug: 'SERVER_GREP',
          name: 'Grep',
        }),
      ]);
    });

    it('should attach local tools passed as localTools with the same wire payload', async () => {
      const grepTool = createCustomTool('GREP', {
        name: 'Grep',
        description: 'Search local text',
        inputParams: z.object({ pattern: z.string() }),
        execute: vi.fn(async () => ({ matches: [] })),
      });
      const attachResponse = {
        ...mockSessionRetrieveResponse,
        experimental: {
          custom_tools: [{ slug: 'LOCAL_GREP', original_slug: 'GREP', extends_toolkit: null }],
        },
      };
      mockClient.toolRouter.session.attach
        .mockResolvedValueOnce(attachResponse)
        .mockResolvedValueOnce(attachResponse);

      const session = await toolRouter.use(sessionId, { localTools: [grepTool] });
      await toolRouter.use(sessionId, { customTools: [grepTool] });

      const [[, localBody], [, customBody]] = mockClient.toolRouter.session.attach.mock.calls;
      expect(localBody).toEqual({
        experimental: { custom_tools: [expect.objectContaining({ slug: 'GREP' })] },
      });
      expect(customBody).toEqual(localBody);
      expect(mockClient.toolRouter.session.retrieve).not.toHaveBeenCalled();
      expect(session.localTools()).toEqual([expect.objectContaining({ slug: 'LOCAL_GREP' })]);
      expect(session.customTools()).toEqual(session.localTools());
    });

    it.each([
      ['localTools or customTools', { localTools: [], customTools: [] }],
      ['localToolkits or customToolkits', { localToolkits: [], customToolkits: [] }],
    ])(
      'should reject passing both %s to use() without calling the API',
      async (fields, options) => {
        const error = await toolRouter.use(sessionId, options).catch(e => e);

        expect(error).toBeInstanceOf(ValidationError);
        expect(error.message).toContain(`Pass either ${fields}, not both`);
        expect(mockClient.toolRouter.session.attach).not.toHaveBeenCalled();
        expect(mockClient.toolRouter.session.retrieve).not.toHaveBeenCalled();
      }
    );

    it('should return a session with correct session ID', async () => {
      const customResponse = {
        ...mockSessionRetrieveResponse,
        config: {
          ...mockSessionRetrieveResponse.config,
          user_id: 'custom_user_456',
        },
      };

      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(customResponse);

      const session = await toolRouter.use(sessionId);

      expect(session.sessionId).toBe('session_123');
      // The tools function should be created with the session ID
      expect(session.tools).toBeDefined();
    });

    it('should return a session with working tools function', async () => {
      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(mockSessionRetrieveResponse);

      const session = await toolRouter.use(sessionId);

      const tools = await session.tools();

      expect(tools).toBe('mocked-wrapped-tools');
      expect(Tools).toHaveBeenCalled();

      const toolsInstance = vi.mocked(Tools).mock.results[0].value;
      expect(toolsInstance.getRawToolRouterSessionTools).toHaveBeenCalledWith(
        sessionId,
        undefined,
        undefined
      );
      expect(toolsInstance.wrapToolsForToolRouter).toHaveBeenCalledWith(
        sessionId,
        [{ slug: 'COMPOSIO_SEARCH_TOOLS' }],
        undefined
      );
    });

    it('should return a session with working authorize function', async () => {
      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(mockSessionRetrieveResponse);
      mockClient.toolRouter.session.link.mockResolvedValueOnce(mockLinkResponse);

      const session = await toolRouter.use(sessionId);

      const connectionRequest = await session.authorize('github');

      expect(mockClient.toolRouter.session.link).toHaveBeenCalledWith(
        sessionId,
        {
          toolkit: 'github',
        },
        undefined
      );
      expect(connectionRequest).toHaveProperty('redirectUrl', 'https://composio.dev/auth/redirect');
      expect(connectionRequest).toHaveProperty('status', ConnectedAccountStatuses.INITIATED);
    });

    it('should return a session with working toolkits function', async () => {
      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(mockSessionRetrieveResponse);
      mockClient.toolRouter.session.toolkits.mockResolvedValueOnce(mockToolkitsResponse);

      const session = await toolRouter.use(sessionId);

      const toolkitsResult = await session.toolkits();

      expect(mockClient.toolRouter.session.toolkits).toHaveBeenCalledWith(
        sessionId,
        {
          cursor: undefined,
          limit: undefined,
          toolkits: undefined,
          is_connected: undefined,
        },
        undefined
      );
      expect(toolkitsResult.items).toHaveLength(3);
      expect(toolkitsResult.items[0].slug).toBe('gmail');
    });

    it('should return a session with working delete function', async () => {
      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(mockSessionRetrieveResponse);
      mockClient.toolRouter.session.delete.mockResolvedValueOnce({
        session_id: sessionId,
        deleted: true,
      });

      const session = await toolRouter.use(sessionId);
      const result = await session.delete();

      expect(mockClient.toolRouter.session.delete).toHaveBeenCalledWith(sessionId, undefined);
      expect(result).toEqual({
        sessionId,
        deleted: true,
      });
    });

    it('should attach custom tools and expose SDK-preloaded custom schemas', async () => {
      const grepTool = createCustomTool('GREP', {
        name: 'Grep',
        description: 'Search local text',
        preload: true,
        inputParams: z.object({ pattern: z.string() }),
        execute: vi.fn(async () => ({ matches: [] })),
      });
      mockClient.toolRouter.session.attach.mockResolvedValueOnce({
        ...mockSessionRetrieveResponse,
        tool_router_tools: ['COMPOSIO_SEARCH_TOOLS'],
        experimental: {
          custom_tools: [
            {
              slug: 'LOCAL_GREP',
              original_slug: 'GREP',
              extends_toolkit: null,
            },
          ],
        },
      });
      mockProvider.wrapTools.mockReturnValue('mocked-custom-tools');

      const session = await toolRouter.use(sessionId, { customTools: [grepTool] });
      await session.tools();

      expect(mockClient.toolRouter.session.attach).toHaveBeenCalledWith(
        sessionId,
        {
          experimental: {
            custom_tools: [expect.objectContaining({ slug: 'GREP', preload: true })],
          },
        },
        undefined
      );
      expect(mockClient.post).not.toHaveBeenCalled();
      expect(mockClient.toolRouter.session.retrieve).not.toHaveBeenCalled();
      const wrappedTools = mockProvider.wrapTools.mock.calls[0][0] as Array<{ slug: string }>;
      expect(wrappedTools.map(tool => tool.slug)).toEqual(['COMPOSIO_SEARCH_TOOLS', 'LOCAL_GREP']);
    });

    it('should apply preload all from an attached session to custom tools in use()', async () => {
      const grepTool = createCustomTool('GREP', {
        name: 'Grep',
        description: 'Search local text',
        inputParams: z.object({ pattern: z.string() }),
        execute: vi.fn(async () => ({ matches: [] })),
      });
      mockClient.toolRouter.session.attach.mockResolvedValueOnce({
        ...mockSessionRetrieveResponse,
        tool_router_tools: ['COMPOSIO_SEARCH_TOOLS'],
        config: {
          ...mockSessionRetrieveResponse.config,
          preload: { tools: 'all' },
        },
        experimental: {
          custom_tools: [
            {
              slug: 'LOCAL_GREP',
              original_slug: 'GREP',
              extends_toolkit: null,
            },
          ],
        },
      });
      mockProvider.wrapTools.mockReturnValue('mocked-custom-tools');
      mockClient.toolRouter.session.search.mockResolvedValueOnce({
        success: true,
        error: null,
        results: [],
        tool_schemas: {},
        toolkit_connection_statuses: [],
        next_steps_guidance: [],
        session: {
          id: sessionId,
          generate_id: false,
          instructions: 'Reuse session',
        },
        time_info: {
          current_time_utc: '2025-03-09T12:00:00.000Z',
          current_time_utc_epoch_seconds: 1741521600,
          message: 'UTC',
        },
      });

      const session = await toolRouter.use(sessionId, { customTools: [grepTool] });
      await session.tools();
      await session.search({ query: 'search local text' });

      const wrappedTools = mockProvider.wrapTools.mock.calls[0][0] as Array<{ slug: string }>;
      expect(wrappedTools.map(tool => tool.slug)).toEqual(['COMPOSIO_SEARCH_TOOLS', 'LOCAL_GREP']);
      expect(mockClient.toolRouter.session.search).toHaveBeenCalledWith(
        sessionId,
        {
          queries: [{ use_case: 'search local text' }],
          experimental: {
            custom_tools: [expect.objectContaining({ slug: 'GREP', preload: true })],
          },
        },
        undefined
      );
    });
    it('should handle different session IDs', async () => {
      const session1Response = {
        ...mockSessionRetrieveResponse,
        session_id: 'session_1',
      };

      const session2Response = {
        ...mockSessionRetrieveResponse,
        session_id: 'session_2',
      };

      mockClient.toolRouter.session.retrieve
        .mockResolvedValueOnce(session1Response)
        .mockResolvedValueOnce(session2Response);

      const session1 = await toolRouter.use('session_1');
      const session2 = await toolRouter.use('session_2');

      expect(session1.sessionId).toBe('session_1');
      expect(session2.sessionId).toBe('session_2');
      expect(mockClient.toolRouter.session.retrieve).toHaveBeenCalledTimes(2);
      expect(mockClient.toolRouter.session.retrieve).toHaveBeenNthCalledWith(
        1,
        'session_1',
        undefined
      );
      expect(mockClient.toolRouter.session.retrieve).toHaveBeenNthCalledWith(
        2,
        'session_2',
        undefined
      );
      expect(mockClient.post).not.toHaveBeenCalled();
    });

    it('should handle MCP server type correctly', async () => {
      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(mockSessionRetrieveResponse);

      const session = await toolRouter.use(sessionId);

      expect(session.mcp.type).toBe('http');
      expect(session.mcp.url).toBe(
        'https://api.composio.dev/api/v3/tool_router/session/session_123'
      );
    });

    it('should throw error if session retrieve fails', async () => {
      const error = new Error('Session not found');
      mockClient.toolRouter.session.retrieve.mockRejectedValueOnce(error);

      await expect(toolRouter.use(sessionId)).rejects.toThrow('Session not found');
      expect(mockClient.toolRouter.session.retrieve).toHaveBeenCalledWith(sessionId, undefined);
      expect(mockClient.post).not.toHaveBeenCalled();
    });

    it('should handle retrieve with different tool lists', async () => {
      const customResponse = {
        ...mockSessionRetrieveResponse,
        tool_router_tools: ['CUSTOM_TOOL_1', 'CUSTOM_TOOL_2'],
      };

      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(customResponse);

      const session = await toolRouter.use(sessionId);

      expect(session).toBeDefined();
      expect(session.sessionId).toBe('session_123');
    });

    it('should be independent from create method', async () => {
      mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);
      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(mockSessionRetrieveResponse);

      // Create a new session
      const createdSession = await toolRouter.create('user_123');
      expect(createdSession.sessionId).toBe('session_123');

      // Use an existing session
      const retrievedSession = await toolRouter.use('session_123');
      expect(retrievedSession.sessionId).toBe('session_123');

      // Both should have been called once
      expect(mockClient.toolRouter.session.create).toHaveBeenCalledTimes(1);
      expect(mockClient.toolRouter.session.retrieve).toHaveBeenCalledTimes(1);
      expect(mockClient.post).not.toHaveBeenCalled();
    });
  });

  describe('update method', () => {
    const sessionId = 'session_123';
    const patchedConfig: ToolRouterSessionConfig = {
      ...mockSessionRetrieveResponse.config,
      toolkits: { enabled: ['gmail'] },
      tags: { enabled: ['readOnlyHint'] },
      preload: { tools: ['GMAIL_FETCH_EMAILS', 'GMAIL_SEND_EMAIL'] },
      workbench: { enable: false },
    };

    beforeEach(() => {
      mockClient.toolRouter.session.patch.mockResolvedValue({
        session_id: sessionId,
        config: patchedConfig,
        config_version: 8,
        warnings: [{ code: 'TOOLKIT_NOT_CONNECTED', message: 'gmail is not connected' }],
      });
    });

    it('should resolve to the updated session config', async () => {
      const session = await toolRouter.use(sessionId);

      const config = await session.update({ toolkits: ['gmail'], tags: ['readOnlyHint'] });

      expect(mockClient.toolRouter.session.patch).toHaveBeenCalledWith(
        sessionId,
        expect.objectContaining({ toolkits: { enable: ['gmail'] } }),
        { maxRetries: 0 }
      );
      expect(config).toEqual(patchedConfig);
      expect(config.toolkits).toEqual({ enabled: ['gmail'] });
    });

    it('should refresh config, preload, sandbox, configVersion and warnings in place', async () => {
      const session = await toolRouter.use(sessionId);
      expect(session.config).toEqual(mockSessionRetrieveResponse.config);
      expect(session.configVersion).toBe(7);

      const config = await session.update({ toolkits: ['gmail'] });

      expect(session.config).toBe(config);
      expect(session.preload.tools).toEqual(['GMAIL_FETCH_EMAILS', 'GMAIL_SEND_EMAIL']);
      expect(session.sandbox).toEqual({ enable: false });
      expect(session.configVersion).toBe(8);
      expect(session.warnings).toEqual([
        { code: 'TOOLKIT_NOT_CONNECTED', message: 'gmail is not connected' },
      ]);
    });
  });

  describe('session.listConfigHistory', () => {
    const sessionId = 'session_123';
    const rawHistoryItem = {
      version: 2,
      created_at: '2026-01-02T00:00:00Z',
      is_current: true,
      config: {
        user_id: 'user_123',
        toolkits: { enabled: ['github'] },
        preload: { tools: [] },
        search: {},
        execute: {},
      },
    };

    it('should page through the session config history', async () => {
      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(mockSessionRetrieveResponse);
      mockClient.toolRouter.session.configHistory.mockResolvedValueOnce({
        items: [rawHistoryItem, { ...rawHistoryItem, version: 1, is_current: false }],
        next_cursor: 'cursor_2',
        total_pages: 2,
        current_page: 1,
        total_items: 3,
      });

      const session = await toolRouter.use(sessionId);
      const result = await session.listConfigHistory({ limit: 2 });

      expect(mockClient.toolRouter.session.configHistory).toHaveBeenCalledWith(
        sessionId,
        { cursor: undefined, limit: 2 },
        undefined
      );
      expect(result).toEqual({
        items: [
          {
            version: 2,
            createdAt: '2026-01-02T00:00:00Z',
            isCurrent: true,
            config: rawHistoryItem.config,
          },
          {
            version: 1,
            createdAt: '2026-01-02T00:00:00Z',
            isCurrent: false,
            config: rawHistoryItem.config,
          },
        ],
        nextCursor: 'cursor_2',
        totalPages: 2,
        currentPage: 1,
        totalItems: 3,
      });
    });

    it('should expose each historical Instant policy under instant', async () => {
      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(mockSessionRetrieveResponse);
      mockClient.toolRouter.session.configHistory.mockResolvedValueOnce({
        items: [
          {
            ...rawHistoryItem,
            config: {
              ...rawHistoryItem.config,
              instant: { toolkits: { enabled: ['exa'] }, return_instant_charge: true },
            },
          },
          {
            ...rawHistoryItem,
            version: 1,
            is_current: false,
            config: { ...rawHistoryItem.config, instant: false },
          },
        ],
        total_pages: 1,
        current_page: 1,
        total_items: 2,
      });

      const session = await toolRouter.use(sessionId);
      const { items } = await session.listConfigHistory();

      expect(items.map(item => item.config)).toEqual([
        {
          ...rawHistoryItem.config,
          instant: { toolkits: { enabled: ['exa'] }, return_instant_charge: true },
        },
        { ...rawHistoryItem.config, instant: false },
      ]);
    });

    it('should default nextCursor to null and forward request options', async () => {
      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(mockSessionRetrieveResponse);
      mockClient.toolRouter.session.configHistory.mockResolvedValueOnce({
        items: [],
        total_pages: 0,
        current_page: 1,
        total_items: 0,
      });
      const signal = new AbortController().signal;

      const session = await toolRouter.use(sessionId);
      const result = await session.listConfigHistory(undefined, { signal });

      expect(mockClient.toolRouter.session.configHistory).toHaveBeenCalledWith(
        sessionId,
        { cursor: undefined, limit: undefined },
        { signal }
      );
      expect(result.nextCursor).toBeNull();
    });

    it('should throw a ValidationError for invalid options', async () => {
      mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(mockSessionRetrieveResponse);

      const session = await toolRouter.use(sessionId);

      await expect(
        session.listConfigHistory({ limit: 'ten' as unknown as number })
      ).rejects.toThrow(ValidationError);
      expect(mockClient.toolRouter.session.configHistory).not.toHaveBeenCalled();
    });

    describe('update contract', () => {
      const patchResponse = (
        configVersion: number,
        preloadTools: string[] = ['SLACK_SEND_MESSAGE']
      ) => ({
        session_id: sessionId,
        config: {
          ...mockSessionRetrieveResponse.config,
          preload: { tools: preloadTools },
        },
        config_version: configVersion,
        warnings: [],
      });

      const patchCall = (callIndex = 0) => {
        const call = mockClient.toolRouter.session.patch.mock.calls[callIndex] as [
          string,
          Record<string, unknown>,
          Record<string, unknown> | undefined,
        ];
        return { body: call[1], options: call[2] };
      };

      const conflict = () =>
        new ConflictError(409, { error: 'version conflict' }, 'Conflict', new Headers());

      beforeEach(() => {
        mockClient.toolRouter.session.patch.mockResolvedValue(patchResponse(8));
      });

      it('sends no precondition by default, without retries', async () => {
        const session = await toolRouter.use(sessionId);
        expect(session.configVersion).toBe(7);

        await session.update({ toolkits: ['gmail'] });

        const { body, options } = patchCall();
        expect(body).not.toHaveProperty('expected_config_version');
        expect(body).not.toHaveProperty('expectedConfigVersion');
        expect(body.toolkits).toEqual({ enable: ['gmail'] });
        expect(options).toEqual({ maxRetries: 0 });
        expect(session.configVersion).toBe(8);
        expect(session.preload.tools).toEqual(['SLACK_SEND_MESSAGE']);
      });

      it('forwards the caller request options next to the retry opt-out', async () => {
        const session = await toolRouter.use(sessionId);
        const signal = new AbortController().signal;

        await session.update({ toolkits: ['gmail'] }, { signal });

        expect(patchCall().options).toEqual({ signal, maxRetries: 0 });
      });

      it('sends no precondition when the caller opts out with expectedConfigVersion: false', async () => {
        const session = await toolRouter.use(sessionId);

        await session.update({ toolkits: ['gmail'], expectedConfigVersion: false });

        expect(patchCall().body).not.toHaveProperty('expected_config_version');
      });

      it('sends an explicit expectedConfigVersion as the precondition', async () => {
        const session = await toolRouter.use(sessionId);

        await session.update({ toolkits: ['gmail'], expectedConfigVersion: 9 });

        expect(patchCall().body.expected_config_version).toBe(9);
      });

      it('rejects a non-positive expectedConfigVersion before calling the API', async () => {
        const session = await toolRouter.use(sessionId);

        await expect(session.update({ expectedConfigVersion: 0 })).rejects.toThrow();
        expect(mockClient.toolRouter.session.patch).not.toHaveBeenCalled();
      });

      it('sends an explicit null callback URL so the stored callback is removed', async () => {
        const session = await toolRouter.use(sessionId);

        await session.update({ manageConnections: { callbackUrl: null } });

        expect(patchCall().body.manage_connections).toEqual({ callback_url: null });
      });

      it('sends a null connection manager setting without overwriting sibling settings', async () => {
        const session = await toolRouter.use(sessionId);

        await session.update({ manageConnections: { enable: null } });

        expect(patchCall().body.manage_connections).toEqual({ enable: null });
      });

      it('sends proxyExecute as given, expands the boolean shorthand, and null removes the block', async () => {
        const session = await toolRouter.use(sessionId);

        await session.update({ proxyExecute: { enable: true } });
        await session.update({ proxyExecute: { enable: false } });
        await session.update({ proxyExecute: true });
        await session.update({ proxyExecute: false });
        await session.update({ proxyExecute: null });
        await session.update({ toolkits: ['gmail'] });

        expect(patchCall(0).body.proxy_execute).toEqual({ enable: true });
        expect(patchCall(1).body.proxy_execute).toEqual({ enable: false });
        expect(patchCall(2).body.proxy_execute).toEqual({ enable: true });
        expect(patchCall(3).body.proxy_execute).toEqual({ enable: false });
        expect(patchCall(4).body.proxy_execute).toBeNull();
        expect(patchCall(5).body).not.toHaveProperty('proxy_execute');
      });

      it('rejects a proxyExecute block without enable', async () => {
        const session = await toolRouter.use(sessionId);

        await expect(
          // @ts-expect-error enable is required
          session.update({ proxyExecute: {} })
        ).rejects.toThrow();
        expect(mockClient.toolRouter.session.patch).not.toHaveBeenCalled();
      });

      it('preserves an empty toolkit allowlist instead of omitting it', async () => {
        const session = await toolRouter.use(sessionId);

        await session.update({ toolkits: [] });
        await session.update({ toolkits: { enable: [] } });

        expect(patchCall(0).body.toolkits).toEqual({ enable: [] });
        expect(patchCall(1).body.toolkits).toEqual({ enable: [] });
      });

      it('sends null for policy blocks the caller clears', async () => {
        const session = await toolRouter.use(sessionId);

        await session.update({
          toolkits: null,
          tools: null,
          tags: null,
          authConfigs: null,
          connectedAccounts: null,
          preload: null,
          multiAccount: null,
          search: null,
          execute: null,
          experimental: null,
        });

        expect(patchCall().body).toEqual({
          toolkits: null,
          tools: null,
          tags: null,
          auth_configs: null,
          connected_accounts: null,
          preload: null,
          multi_account: null,
          search: null,
          execute: null,
          experimental: null,
        });
      });

      it('surfaces a 409 as a typed conflict error and leaves local state untouched', async () => {
        const session = await toolRouter.use(sessionId);
        const preloadBefore = session.preload;
        mockClient.toolRouter.session.patch.mockRejectedValueOnce(conflict());

        const failure = await session
          .update({ toolkits: ['gmail'], expectedConfigVersion: session.configVersion })
          .catch(e => e);

        expect(failure).toBeInstanceOf(ComposioSessionConfigConflictError);
        expect(failure.message).toMatch(/re-fetch/i);
        expect(failure.message).toMatch(/retry/i);
        expect(failure.statusCode).toBe(409);
        expect(failure.meta).toMatchObject({ sessionId, expectedConfigVersion: 7 });
        expect(session.configVersion).toBe(7);
        expect(session.preload).toBe(preloadBefore);
        expect(session.preload.tools).toEqual(['GMAIL_FETCH_EMAILS']);
      });

      it.each([
        ['by default', {}],
        ['with expectedConfigVersion: false', { expectedConfigVersion: false as const }],
      ])(
        'reports an in-flight change when a 409 arrives without a precondition (%s)',
        async (_label, optOut) => {
          const session = await toolRouter.use(sessionId);
          const configBefore = session.config;
          mockClient.toolRouter.session.patch.mockRejectedValueOnce(conflict());

          const failure = await session.update({ toolkits: ['gmail'], ...optOut }).catch(e => e);

          expect(failure).toBeInstanceOf(ComposioSessionConfigConflictError);
          expect(failure.message).toMatch(/changed while this update was in flight/);
          expect(failure.message).not.toMatch(/no longer at version/);
          expect(failure.meta?.expectedConfigVersion).toBeUndefined();
          expect(session.config).toBe(configBefore);
          expect(session.configVersion).toBe(7);
        }
      );

      it('lets the first of two handles at version N win and the stale one conflict until re-read', async () => {
        const first = await toolRouter.use(sessionId);
        const second = await toolRouter.use(sessionId);
        expect(first.configVersion).toBe(7);
        expect(second.configVersion).toBe(7);

        await first.update({ toolkits: ['gmail'], expectedConfigVersion: first.configVersion });
        expect(patchCall(0).body.expected_config_version).toBe(7);
        expect(first.configVersion).toBe(8);

        mockClient.toolRouter.session.patch.mockRejectedValueOnce(conflict());
        await expect(
          second.update({ toolkits: ['slack'], expectedConfigVersion: second.configVersion })
        ).rejects.toBeInstanceOf(ComposioSessionConfigConflictError);
        expect(patchCall(1).body.expected_config_version).toBe(7);
        expect(second.configVersion).toBe(7);
        expect(second.preload.tools).toEqual(['GMAIL_FETCH_EMAILS']);

        mockClient.toolRouter.session.retrieve.mockResolvedValueOnce({
          ...mockSessionRetrieveResponse,
          config_version: 8,
        });
        const reread = await toolRouter.use(sessionId);
        expect(reread.configVersion).toBe(8);
        mockClient.toolRouter.session.patch.mockResolvedValueOnce(patchResponse(9));
        await reread.update({ toolkits: ['slack'], expectedConfigVersion: reread.configVersion });
        expect(patchCall(2).body.expected_config_version).toBe(8);
        expect(reread.configVersion).toBe(9);
      });
    });
  });

  describe('saved Session configs on an existing session', () => {
    const sessionId = 'session_123';

    const patchResponse = (configVersion: number, experimental?: Record<string, unknown>) => ({
      session_id: sessionId,
      config: mockSessionRetrieveResponse.config,
      config_version: configVersion,
      warnings: [],
      ...(experimental && { experimental }),
    });

    const patchBody = (callIndex = 0) =>
      mockClient.toolRouter.session.patch.mock.calls[callIndex][1] as Record<string, unknown>;

    // Plain JavaScript callers bypass the compile-time union.
    type UpdateInput = Parameters<Session<unknown, unknown, MockProvider>['update']>[0];
    const unchecked = (config: Record<string, unknown>) => config as unknown as UpdateInput;

    beforeEach(() => {
      mockClient.toolRouter.session.patch.mockResolvedValue(patchResponse(8));
    });

    describe('sessionConfigId with other fields', () => {
      it.each([
        [{ toolkits: ['gmail'] }, { toolkits: { enable: ['gmail'] } }],
        [{ toolkits: null }, { toolkits: null }],
        [
          { tools: { gmail: ['GMAIL_SEND_EMAIL'] } },
          { tools: { gmail: { enable: ['GMAIL_SEND_EMAIL'] } } },
        ],
        [{ tags: null }, { tags: null }],
      ])('sends %j next to sessionConfigId', async (inline, expected) => {
        const session = await toolRouter.use(sessionId);

        await session.update(unchecked({ ...inline, experimental: { sessionConfigId: 'sc_1' } }));

        expect(patchBody()).toEqual({ ...expected, experimental: { session_config_id: 'sc_1' } });
      });

      it('sends sessionConfigId: null as session_config_id: null to unlink', async () => {
        const session = await toolRouter.use(sessionId);

        await session.update({ experimental: { sessionConfigId: null } });

        expect(patchBody()).toEqual({ experimental: { session_config_id: null } });
      });

      it('sends hooks next to sessionConfigId: null', async () => {
        const session = await toolRouter.use(sessionId);

        await session.update({ hooks: null, experimental: { sessionConfigId: null } });

        expect(patchBody()).toEqual({ hooks: null, experimental: { session_config_id: null } });
      });

      it.each([[[]], [null]])(
        'rejects hooks (%j) combined with a sessionConfigId without a PATCH',
        async hooks => {
          const session = await toolRouter.use(sessionId);

          const error = await session
            .update(unchecked({ hooks, experimental: { sessionConfigId: 'sc_1' } }))
            .catch(e => e);

          expect(error).toBeInstanceOf(ValidationError);
          expect(error.message).toContain(
            'experimental.sessionConfigId cannot be combined with hooks'
          );
          expect(mockClient.toolRouter.session.patch).not.toHaveBeenCalled();
        }
      );

      it('sends sessionConfigId next to per-session fields', async () => {
        const session = await toolRouter.use(sessionId);

        await session.update({
          authConfigs: { github: 'ac_1' },
          preload: null,
          experimental: { sessionConfigId: 'sc_1' },
        });

        expect(patchBody()).toEqual({
          auth_configs: { github: 'ac_1' },
          preload: null,
          experimental: { session_config_id: 'sc_1' },
        });
      });

      it('allows sessionConfigId with other experimental settings', async () => {
        const session = await toolRouter.use(sessionId);

        await session.update({ experimental: { sessionConfigId: 'sc_1', fastMode: true } });

        expect(patchBody().experimental).toEqual({ session_config_id: 'sc_1', fast_mode: true });
      });

      it('treats an explicit undefined toolkits as absent', async () => {
        const session = await toolRouter.use(sessionId);

        await session.update({ toolkits: undefined, experimental: { sessionConfigId: 'sc_1' } });

        expect(patchBody()).not.toHaveProperty('toolkits');
        expect(patchBody().experimental).toEqual({ session_config_id: 'sc_1' });
      });

      it('rejects an empty sessionConfigId before any PATCH', async () => {
        const session = await toolRouter.use(sessionId);

        await expect(session.update({ experimental: { sessionConfigId: '' } })).rejects.toThrow();
        expect(mockClient.toolRouter.session.patch).not.toHaveBeenCalled();
      });

      it('keeps throwing ZodError for unrelated invalid input', async () => {
        const session = await toolRouter.use(sessionId);

        const error = await session.update({ expectedConfigVersion: 0 }).catch(e => e);

        expect(error).toBeInstanceOf(zodV3.ZodError);
        expect(error).not.toBeInstanceOf(ValidationError);
        expect(mockClient.toolRouter.session.patch).not.toHaveBeenCalled();
      });
    });

    describe('sourceSessionConfig', () => {
      const withSource = <T extends object>(response: T, id: string) => ({
        ...response,
        experimental: { source_session_config: { id } },
      });

      it('is set from the create response', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(
          withSource(mockSessionCreateResponse, 'sc_1')
        );

        const session = await toolRouter.create('user_123', {
          experimental: { sessionConfigId: 'sc_1' },
        });

        expect(session.experimental.sourceSessionConfig).toEqual({ id: 'sc_1' });
      });

      it('is undefined when the create response has no experimental block', async () => {
        mockClient.toolRouter.session.create.mockResolvedValueOnce(mockSessionCreateResponse);

        const session = await toolRouter.create('user_123');

        expect(session.experimental.sourceSessionConfig).toBeUndefined();
      });

      it('is set from the retrieve response on use()', async () => {
        mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(
          withSource(mockSessionRetrieveResponse, 'sc_1')
        );

        const session = await toolRouter.use(sessionId);

        expect(session.experimental.sourceSessionConfig).toEqual({ id: 'sc_1' });
      });

      it('is set from the attach response on use() with custom tools', async () => {
        const customTool = createCustomTool('MY_TOOL', {
          name: 'My tool',
          description: 'Does a thing',
          inputParams: z.object({}),
          execute: async () => ({ ok: true }),
        });
        mockClient.toolRouter.session.attach.mockResolvedValueOnce(
          withSource(mockSessionRetrieveResponse, 'sc_1')
        );

        const session = await toolRouter.use(sessionId, { customTools: [customTool] });

        expect(mockClient.toolRouter.session.attach).toHaveBeenCalled();
        expect(session.experimental.sourceSessionConfig).toEqual({ id: 'sc_1' });
      });

      it('copies only the id', async () => {
        mockClient.toolRouter.session.retrieve.mockResolvedValueOnce({
          ...mockSessionRetrieveResponse,
          experimental: { source_session_config: { id: 'sc_1', name: 'Daily digest' } },
        });

        const session = await toolRouter.use(sessionId);

        expect(session.experimental.sourceSessionConfig).toStrictEqual({ id: 'sc_1' });
      });

      it('is replaced by the config the update response reports', async () => {
        mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(
          withSource(mockSessionRetrieveResponse, 'sc_1')
        );
        mockClient.toolRouter.session.patch.mockResolvedValueOnce(
          withSource(patchResponse(8), 'sc_2')
        );
        const session = await toolRouter.use(sessionId);

        await session.update({ experimental: { sessionConfigId: 'sc_2' } });

        expect(session.experimental.sourceSessionConfig).toEqual({ id: 'sc_2' });
      });

      it('survives an inline update whose response still carries it, then clears when omitted', async () => {
        mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(
          withSource(mockSessionRetrieveResponse, 'sc_1')
        );
        mockClient.toolRouter.session.patch
          .mockResolvedValueOnce(withSource(patchResponse(8), 'sc_1'))
          .mockResolvedValueOnce(patchResponse(9));
        const session = await toolRouter.use(sessionId);

        await session.update({ toolkits: ['gmail'] });
        expect(session.experimental.sourceSessionConfig).toEqual({ id: 'sc_1' });

        await session.update({ toolkits: ['slack'] });
        expect(session.experimental.sourceSessionConfig).toBeUndefined();
      });

      it('makes no extra lookups from tools(), search() or execute()', async () => {
        mockClient.toolRouter.session.retrieve.mockResolvedValueOnce(
          withSource(mockSessionRetrieveResponse, 'sc_1')
        );
        mockClient.toolRouter.session.search.mockResolvedValueOnce({
          success: true,
          error: null,
          results: [],
          tool_schemas: {},
          toolkit_connection_statuses: [],
          next_steps_guidance: [],
          session: { id: sessionId, generate_id: false, instructions: '' },
          time_info: {
            current_time_utc: '2026-01-01T00:00:00Z',
            current_time_utc_epoch_seconds: 0,
            message: '',
          },
        });
        mockClient.toolRouter.session.execute.mockResolvedValueOnce({
          result_type: 'completed',
          data: {},
          error: null,
          log_id: 'log_1',
        });
        const session = await toolRouter.use(sessionId);

        await session.tools();
        await session.search({ query: 'send an email' });
        await session.execute('GMAIL_SEND_EMAIL', {});

        // The mock client has no `sessionConfigs`, so any lookup would throw.
        expect(mockClient.toolRouter.session.retrieve).toHaveBeenCalledTimes(1);
      });
    });

    describe('fail closed', () => {
      it.each([
        [new BadRequestError(400, undefined, 'Bad request', {}), {}],
        [new PermissionDeniedError(403, undefined, 'Forbidden', {}), {}],
        [new NotFoundError(404, undefined, 'Not found', {}), {}],
        [new ConflictError(409, undefined, 'Conflict', {}), {}],
        [new ConflictError(409, undefined, 'Conflict', {}), { expectedConfigVersion: 7 }],
      ])('preserves state and does not retry after %s with %j', async (error, precondition) => {
        mockClient.toolRouter.session.retrieve.mockResolvedValueOnce({
          ...mockSessionRetrieveResponse,
          experimental: { source_session_config: { id: 'sc_1' } },
        });
        mockClient.toolRouter.session.patch.mockRejectedValueOnce(error);
        const session = await toolRouter.use(sessionId);
        const configBefore = session.config;

        const failure = await session
          .update({ experimental: { sessionConfigId: 'sc_2' }, ...precondition })
          .catch(e => e);

        if (error.status === 409) {
          expect(failure).toBeInstanceOf(ComposioSessionConfigConflictError);
          expect(failure.statusCode).toBe(409);
          expect(failure.message).toContain(sessionId);
          expect(failure.message).toContain('sc_2');
          expect(failure.message).toMatch(/re-fetch/i);
          expect(failure.message).toMatch(/retry/i);
          expect(failure.message).not.toMatch(/no longer at version/);
          expect(failure.meta).toMatchObject({ sessionId, sessionConfigId: 'sc_2' });
        } else {
          expect(failure).toBe(error);
        }
        expect(mockClient.toolRouter.session.patch).toHaveBeenCalledTimes(1);
        expect(session.config).toBe(configBefore);
        expect(session.configVersion).toBe(7);
        expect(session.experimental.sourceSessionConfig).toEqual({ id: 'sc_1' });
      });

      it.each([
        ['403', () => new PermissionDeniedError(403, undefined, 'Forbidden', {})],
        ['404', () => new NotFoundError(404, undefined, 'Not found', {})],
      ])(
        'surfaces a %s from create unchanged and never retries without the config',
        async (_status, makeError) => {
          const error = makeError();
          mockClient.toolRouter.session.create.mockRejectedValueOnce(error);

          await expect(
            toolRouter.create('user_123', { experimental: { sessionConfigId: 'sc_archived' } })
          ).rejects.toBe(error);

          expect(mockClient.toolRouter.session.create).toHaveBeenCalledTimes(1);
          expect(mockClient.toolRouter.session.create.mock.calls[0][0].experimental).toEqual({
            session_config_id: 'sc_archived',
          });
        }
      );
    });
  });
});

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Toolkits } from '../../src/models/Toolkits';
import ComposioClient from '@composio/client';
import { ComposioAuthConfigNotFoundError } from '../../src/errors/AuthConfigErrors';
import {
  ComposioToolkitFetchError,
  ComposioToolkitNotFoundError,
} from '../../src/errors/ToolkitErrors';
import { ValidationError } from '../../src/errors/ValidationErrors';
import { AuthSchemeTypes } from '../../src/types/authConfigs.types';
import { APIError } from '@composio/client';
import type { ToolkitListParams } from '../../src/types/toolkit.types';

// Mock dependencies
const { instrument } = vi.hoisted(() => ({ instrument: vi.fn() }));

vi.mock('../../src/telemetry/Telemetry', () => ({
  telemetry: {
    instrument,
  },
}));

// Minimal structural shape for overriding `Toolkits.prototype.getToolkitBySlug`
// (a protected method) with a mock implementation in tests.
type ToolkitsPrototypeOverride = {
  getToolkitBySlug: unknown;
};

// Create mock client with toolkit-related methods
const createMockClient = () => ({
  baseURL: 'https://api.composio.dev',
  apiKey: 'test-api-key',
  toolkits: {
    list: vi.fn(),
    retrieve: vi.fn(),
    retrieveCategories: vi.fn(),
    retrieveMulti: vi.fn(),
    retrieveChangelog: vi.fn(),
    listCategories: vi.fn(),
    authorize: vi.fn(),
    get: vi.fn(),
  },
  authConfigs: {
    list: vi.fn(),
    create: vi.fn(),
    retrieve: vi.fn(),
  },
  connectedAccounts: {
    initiate: vi.fn(),
    create: vi.fn(),
    list: vi.fn(),
  },
  link: {
    create: vi.fn(),
  },
});

// Mock response data
const mockToolkitListResponse = {
  items: [
    {
      name: 'GitHub',
      slug: 'github',
      meta: {
        created_at: '2024-01-01',
        updated_at: '2024-01-02',
        tools_count: 10,
        triggers_count: 5,
      },
      is_local_toolkit: false,
      auth_schemes: ['oauth2'],
      composio_managed_auth_schemes: ['oauth2'],
      no_auth: false,
    },
  ],
};

const mockToolkitRetrieveResponse = {
  name: 'GitHub',
  slug: 'github',
  meta: {
    created_at: '2024-01-01',
    updated_at: '2024-01-02',
    tools_count: 10,
    triggers_count: 5,
  },
  is_local_toolkit: false,
  composio_managed_auth_schemes: ['oauth2'],
  auth_config_details: [
    {
      name: 'oauth2',
      mode: 'oauth2',
      fields: {
        auth_config_creation: {
          optional: [],
          required: [],
        },
        connected_account_initiation: {
          optional: [],
          required: [],
        },
      },
      proxy: {
        base_url: 'https://api.github.com',
      },
    },
  ],
  get_current_user_endpoint: '/user',
  get_current_user_endpoint_method: 'GET',
};

describe('Toolkits', () => {
  let toolkits: Toolkits;
  let mockClient: ReturnType<typeof createMockClient>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockClient = createMockClient();
    toolkits = new Toolkits(mockClient as unknown as ComposioClient);
  });

  describe('constructor', () => {
    it('should create an instance successfully', () => {
      expect(toolkits).toBeInstanceOf(Toolkits);
      expect(instrument).toHaveBeenCalledWith(toolkits, 'Toolkits');
    });
  });

  describe('get', () => {
    it('should get a list of toolkits', async () => {
      mockClient.toolkits.list.mockResolvedValue(mockToolkitListResponse);

      const result = await toolkits.get({});

      expect(result).toEqual([
        {
          name: 'GitHub',
          slug: 'github',
          meta: {
            createdAt: '2024-01-01',
            updatedAt: '2024-01-02',
            toolsCount: 10,
            triggersCount: 5,
          },
          isLocalToolkit: false,
          authSchemes: ['oauth2'],
          composioManagedAuthSchemes: ['oauth2'],
          noAuth: false,
        },
      ]);
      expect(mockClient.toolkits.list).toHaveBeenCalledWith({}, undefined);
    });

    it('should get a single toolkit by slug', async () => {
      mockClient.toolkits.retrieve.mockResolvedValue(mockToolkitRetrieveResponse);

      const result = await toolkits.get('github');

      expect(result).toEqual({
        name: 'GitHub',
        slug: 'github',
        meta: {
          createdAt: '2024-01-01',
          updatedAt: '2024-01-02',
          toolsCount: 10,
          triggersCount: 5,
        },
        isLocalToolkit: false,
        composioManagedAuthSchemes: ['oauth2'],
        authConfigDetails: [
          {
            name: 'oauth2',
            mode: 'oauth2',
            fields: {
              authConfigCreation: {
                optional: [],
                required: [],
              },
              connectedAccountInitiation: {
                optional: [],
                required: [],
              },
            },
            proxy: {
              baseUrl: 'https://api.github.com',
            },
          },
        ],
        getCurrentUserEndpoint: '/user',
        getCurrentUserEndpointMethod: 'GET',
      });
      expect(mockClient.toolkits.retrieve).toHaveBeenCalledWith('github', undefined, undefined);
    });

    it('should handle toolkit without getCurrentUserEndpointMethod', async () => {
      const responseWithoutMethod = {
        ...mockToolkitRetrieveResponse,
        get_current_user_endpoint_method: undefined,
      };

      mockClient.toolkits.retrieve.mockResolvedValue(responseWithoutMethod);

      const result = await toolkits.get('github');

      expect(result).toEqual({
        name: 'GitHub',
        slug: 'github',
        meta: {
          createdAt: '2024-01-01',
          updatedAt: '2024-01-02',
          toolsCount: 10,
          triggersCount: 5,
        },
        isLocalToolkit: false,
        composioManagedAuthSchemes: ['oauth2'],
        authConfigDetails: [
          {
            name: 'oauth2',
            mode: 'oauth2',
            fields: {
              authConfigCreation: {
                optional: [],
                required: [],
              },
              connectedAccountInitiation: {
                optional: [],
                required: [],
              },
            },
            proxy: {
              baseUrl: 'https://api.github.com',
            },
          },
        ],
        getCurrentUserEndpoint: '/user',
        getCurrentUserEndpointMethod: undefined,
      });
    });

    it('should throw ValidationError for invalid list query', async () => {
      const promise = toolkits.get({ category: 123 } as unknown as ToolkitListParams);

      await expect(promise).rejects.toThrowError('Failed to fetch toolkits');
    });

    it('should throw ComposioToolkitNotFoundError when the API returns 404', async () => {
      const notFound = new ComposioClient.NotFoundError(404, undefined, undefined, new Headers());

      mockClient.toolkits.retrieve.mockRejectedValueOnce(notFound);

      const error = await toolkits.get('non-existent').catch(e => e);

      expect(error).toBeInstanceOf(ComposioToolkitNotFoundError);
      expect(error.cause).toBe(notFound);
    });

    it('should not report an invalid API key (401) as toolkit not found', async () => {
      const unauthorized = new ComposioClient.AuthenticationError(
        401,
        undefined,
        undefined,
        new Headers()
      );

      mockClient.toolkits.retrieve.mockRejectedValueOnce(unauthorized);

      const error = await toolkits.get('github').catch(e => e);

      expect(error).toBeInstanceOf(ComposioToolkitFetchError);
      expect(error.cause).toBe(unauthorized);
    });

    it('should throw ComposioToolkitFetchError for non-API failures', async () => {
      mockClient.toolkits.retrieve.mockRejectedValueOnce(new Error('socket hang up'));

      const promise = toolkits.get('non-existent');

      await expect(promise).rejects.toThrowError("Couldn't fetch Toolkit with slug: non-existent");
    });

    it('should throw ComposioToolkitFetchError for other errors', async () => {
      mockClient.toolkits.list.mockRejectedValue(new Error('Network error'));

      const promise = toolkits.get({});

      await expect(promise).rejects.toThrowError('Failed to fetch toolkits');
    });
  });

  describe('listCategories', () => {
    it('should list toolkit categories', async () => {
      const mockResponse = {
        items: [
          {
            id: 'cat-1',
            name: 'Category 1',
          },
        ],
        next_cursor: null,
        total_pages: 1,
      };

      mockClient.toolkits.retrieveCategories.mockResolvedValue(mockResponse);

      const result = await toolkits.listCategories();

      expect(result).toEqual({
        items: mockResponse.items,
        nextCursor: mockResponse.next_cursor,
        totalPages: mockResponse.total_pages,
      });
    });
  });

  describe('getMany', () => {
    it('should fetch toolkits by slug and return the list shape', async () => {
      mockClient.toolkits.retrieveMulti.mockResolvedValue(mockToolkitListResponse);

      const result = await toolkits.getMany(['github', 'slack']);

      expect(mockClient.toolkits.retrieveMulti).toHaveBeenCalledWith(
        {
          toolkits: ['github', 'slack'],
          category: undefined,
          managed_by: undefined,
          sort_by: undefined,
          cursor: undefined,
          limit: undefined,
        },
        undefined
      );
      expect(result).toEqual([
        {
          name: 'GitHub',
          slug: 'github',
          meta: {
            createdAt: '2024-01-01',
            updatedAt: '2024-01-02',
            toolsCount: 10,
            triggersCount: 5,
          },
          isLocalToolkit: false,
          authSchemes: ['oauth2'],
          composioManagedAuthSchemes: ['oauth2'],
          noAuth: false,
        },
      ]);
    });

    it('should forward filters and request options', async () => {
      mockClient.toolkits.retrieveMulti.mockResolvedValue({ items: [] });
      const signal = new AbortController().signal;

      await toolkits.getMany(
        ['github'],
        { managedBy: 'composio', sortBy: 'usage', limit: 5 },
        {
          signal,
        }
      );

      expect(mockClient.toolkits.retrieveMulti).toHaveBeenCalledWith(
        {
          toolkits: ['github'],
          category: undefined,
          managed_by: 'composio',
          sort_by: 'usage',
          cursor: undefined,
          limit: 5,
        },
        { signal }
      );
    });

    it('should throw a ValidationError for an empty slug list', async () => {
      await expect(toolkits.getMany([])).rejects.toThrow(ValidationError);
      expect(mockClient.toolkits.retrieveMulti).not.toHaveBeenCalled();
    });

    it('should wrap request failures in ComposioToolkitFetchError', async () => {
      mockClient.toolkits.retrieveMulti.mockRejectedValue(new Error('boom'));

      await expect(toolkits.getMany(['github'])).rejects.toThrow(ComposioToolkitFetchError);
    });
  });

  describe('changelog', () => {
    it('should return the toolkit changelog in camelCase', async () => {
      mockClient.toolkits.retrieveChangelog.mockResolvedValue({
        items: [
          {
            slug: 'github',
            name: 'github',
            display_name: 'GitHub',
            versions: [{ version: '20250909_00', changelog: 'Added issues tools' }],
          },
        ],
      });

      const result = await toolkits.changelog();

      expect(mockClient.toolkits.retrieveChangelog).toHaveBeenCalledWith(undefined);
      expect(result).toEqual({
        items: [
          {
            slug: 'github',
            name: 'github',
            displayName: 'GitHub',
            versions: [{ version: '20250909_00', changelog: 'Added issues tools' }],
          },
        ],
      });
    });
  });

  describe('authorize', () => {
    const userId = 'user_123';
    const toolkitSlug = 'test-toolkit';
    const mockToolkitResponse = {
      slug: toolkitSlug,
      name: 'Test Toolkit',
      meta: {
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        tools_count: 1,
        triggers_count: 0,
      },
      is_local_toolkit: false,
      auth_config_details: [
        {
          name: 'OAUTH2',
          mode: 'OAUTH2',
          fields: {
            auth_config_creation: {
              optional: [],
              required: [],
            },
            connected_account_initiation: {
              optional: [],
              required: [],
            },
          },
        },
      ],
    };

    it('should create auth config and start a link connection when no auth config exists', async () => {
      // Mock toolkit retrieval
      mockClient.toolkits.retrieve.mockResolvedValueOnce(mockToolkitResponse);

      // Mock empty auth config list
      mockClient.authConfigs.list.mockResolvedValueOnce({
        items: [],
        next_cursor: null,
        total_pages: 1,
      });

      // Mock auth config creation
      mockClient.authConfigs.create.mockResolvedValueOnce({
        auth_config: {
          id: 'auth_config_123',
          auth_scheme: 'OAUTH2',
          is_composio_managed: true,
          is_disabled: false,
          name: 'Test Toolkit Auth Config',
          tool_access_config: {
            tools_for_connected_account_creation: undefined,
          },
          no_of_connections: 0,
          status: 'ENABLED',
          uuid: 'uuid-1',
        },
        toolkit: {
          logo: 'https://example.com/logo.png',
          slug: toolkitSlug,
        },
      });

      // Mock connected accounts list
      mockClient.connectedAccounts.list.mockResolvedValueOnce({
        items: [],
        next_cursor: null,
        total_pages: 1,
      });

      mockClient.link.create.mockResolvedValueOnce({
        link_token: 'lt_123',
        redirect_url: 'https://auth.example.com/connect',
        expires_at: '2026-12-05T00:10:00Z',
        connected_account_id: 'conn_123',
      });

      const connectionRequest = await toolkits.authorize(userId, toolkitSlug);

      // Verify the flow
      expect(mockClient.toolkits.retrieve).toHaveBeenCalledWith(toolkitSlug, undefined, undefined);
      expect(mockClient.authConfigs.list).toHaveBeenCalledWith(
        {
          toolkit_slug: toolkitSlug,
        },
        undefined
      );
      expect(mockClient.authConfigs.create).toHaveBeenCalledWith(
        {
          toolkit: {
            slug: toolkitSlug,
          },
          auth_config: {
            type: 'use_composio_managed_auth',
            credentials: undefined,
            name: 'Test Toolkit Auth Config',
            tool_access_config: undefined,
          },
        },
        undefined
      );
      expect(mockClient.link.create).toHaveBeenCalledWith(
        {
          auth_config_id: 'auth_config_123',
          user_id: userId,
        },
        undefined
      );
      expect(mockClient.connectedAccounts.create).not.toHaveBeenCalled();
      expect(connectionRequest).toHaveProperty('id', 'conn_123');
      expect(connectionRequest).toHaveProperty('waitForConnection');
      expect(typeof connectionRequest.waitForConnection).toBe('function');
      expect(connectionRequest.redirectUrl).toBe('https://auth.example.com/connect');
    });

    it('should use existing auth config to start a link connection', async () => {
      // Mock toolkit retrieval
      mockClient.toolkits.retrieve.mockResolvedValueOnce(mockToolkitResponse);

      // Mock existing auth config
      mockClient.authConfigs.list.mockResolvedValueOnce({
        items: [
          {
            id: 'existing_auth_123',
            auth_scheme: 'OAUTH2',
            is_composio_managed: true,
            is_disabled: false,
            name: 'Existing Auth Config',
            no_of_connections: 1,
            status: 'ENABLED',
            uuid: 'uuid-1',
            toolkit: {
              logo: 'https://example.com/logo.png',
              slug: toolkitSlug,
            },
          },
        ],
        next_cursor: null,
        total_pages: 1,
      });

      // Mock connected accounts list
      mockClient.connectedAccounts.list.mockResolvedValueOnce({
        items: [
          {
            id: 'existing_connection',
            status: 'ACTIVE',
            status_reason: null,
            auth_config: { id: 'existing_auth_123', is_composio_managed: true, is_disabled: false },
            toolkit: { slug: toolkitSlug },
            is_disabled: false,
            created_at: '2026-01-01',
            updated_at: '2026-01-01',
          },
        ],
        next_cursor: null,
        total_pages: 1,
      });

      mockClient.link.create.mockResolvedValueOnce({
        link_token: 'lt_123',
        redirect_url: 'https://auth.example.com/connect',
        expires_at: '2026-12-05T00:10:00Z',
        connected_account_id: 'conn_123',
      });

      const connectionRequest = await toolkits.authorize(userId, toolkitSlug);

      // Verify the flow
      expect(mockClient.toolkits.retrieve).toHaveBeenCalledWith(toolkitSlug, undefined, undefined);
      expect(mockClient.authConfigs.list).toHaveBeenCalledWith(
        {
          toolkit_slug: toolkitSlug,
        },
        undefined
      );
      expect(mockClient.authConfigs.create).not.toHaveBeenCalled();
      expect(mockClient.link.create).toHaveBeenCalledWith(
        {
          auth_config_id: 'existing_auth_123',
          user_id: userId,
        },
        undefined
      );
      expect(mockClient.connectedAccounts.create).not.toHaveBeenCalled();
      expect(connectionRequest).toHaveProperty('id', 'conn_123');
      expect(connectionRequest).toHaveProperty('waitForConnection');
      expect(typeof connectionRequest.waitForConnection).toBe('function');
      expect(connectionRequest.redirectUrl).toBe('https://auth.example.com/connect');
    });

    it('uses direct initiation for an explicitly selected S2S config', async () => {
      mockClient.toolkits.retrieve.mockResolvedValueOnce(mockToolkitResponse);
      mockClient.authConfigs.retrieve.mockResolvedValueOnce({
        id: 's2s',
        name: 'S2S',
        no_of_connections: 0,
        status: 'ENABLED',
        auth_scheme: 'S2S_OAUTH2',
        is_composio_managed: false,
        toolkit: { logo: 'https://example.com/logo.png', slug: toolkitSlug },
      });
      mockClient.connectedAccounts.list.mockResolvedValueOnce({ items: [], total_pages: 1 });
      mockClient.connectedAccounts.create.mockResolvedValueOnce({
        id: 'ca_s2s',
        connectionData: { val: { status: 'ACTIVE' } },
      });
      const options = { signal: new AbortController().signal };
      const request = await toolkits.authorize(userId, toolkitSlug, 's2s', options);

      expect(mockClient.authConfigs.retrieve).toHaveBeenCalledWith('s2s', options);
      expect(request.status).toBe('ACTIVE');
      expect(request.redirectUrl).toBeNull();
      expect(mockClient.link.create).not.toHaveBeenCalled();
    });

    it('preserves the API error from managed link creation', async () => {
      mockClient.toolkits.retrieve.mockResolvedValueOnce(mockToolkitResponse);
      mockClient.authConfigs.retrieve.mockResolvedValueOnce({
        id: 'managed',
        name: 'Managed',
        no_of_connections: 0,
        status: 'ENABLED',
        auth_scheme: 'OAUTH2',
        is_composio_managed: true,
        toolkit: { logo: 'https://example.com/logo.png', slug: toolkitSlug },
      });
      mockClient.connectedAccounts.list.mockResolvedValueOnce({ items: [], total_pages: 1 });
      const error = new APIError(500, undefined, 'failure', new Headers());

      mockClient.link.create.mockRejectedValueOnce(error);
      await expect(toolkits.authorize(userId, toolkitSlug, 'managed')).rejects.toBe(error);
    });

    it('should throw ComposioAuthConfigNotFoundError when toolkit has no auth config details', async () => {
      // Mock toolkit retrieval with no auth config details
      mockClient.toolkits.retrieve.mockResolvedValueOnce({
        ...mockToolkitResponse,
        auth_config_details: [], // Empty auth config details
      });

      // Mock empty auth config list
      mockClient.authConfigs.list.mockResolvedValueOnce({
        items: [],
        next_cursor: null,
        total_pages: 1,
      });

      const promise = toolkits.authorize(userId, toolkitSlug);

      await expect(promise).rejects.toThrow(ComposioAuthConfigNotFoundError);
      await expect(promise).rejects.toThrow(`No auth configs found for toolkit ${toolkitSlug}`);
      expect(mockClient.authConfigs.create).not.toHaveBeenCalled();
      expect(mockClient.connectedAccounts.create).not.toHaveBeenCalled();
    });

    it('should throw ComposioAuthConfigNotFoundError when auth config creation fails', async () => {
      // Mock toolkit retrieval
      mockClient.toolkits.retrieve.mockResolvedValueOnce(mockToolkitResponse);

      // Mock empty auth config list
      mockClient.authConfigs.list.mockResolvedValueOnce({
        items: [],
        next_cursor: null,
        total_pages: 1,
      });

      // Mock auth config creation failure with ComposioClient.APIError
      const apiError = new ComposioClient.APIError(
        400,
        'Bad Request',
        'Bad Request',
        new Headers()
      );

      mockClient.authConfigs.create.mockRejectedValueOnce(apiError);

      const promise = toolkits.authorize(userId, toolkitSlug);

      await expect(promise).rejects.toThrow(ComposioAuthConfigNotFoundError);
      await expect(promise).rejects.toThrow(
        `No Default auth config found for toolkit ${toolkitSlug}`
      );
      expect(mockClient.connectedAccounts.create).not.toHaveBeenCalled();
    });

    it('should throw ComposioToolkitNotFoundError when toolkit does not exist', async () => {
      mockClient.toolkits.retrieve.mockRejectedValue(
        new APIError(400, 'Toolkit not found', 'Toolkit not found', new Headers())
      );

      const promise = toolkits.authorize('user-123', 'non-existent');

      await expect(promise).rejects.toThrow(ComposioToolkitNotFoundError);
      await expect(promise).rejects.toThrow('Toolkit with slug non-existent not found');
      expect(mockClient.authConfigs.list).not.toHaveBeenCalled();
      expect(mockClient.authConfigs.create).not.toHaveBeenCalled();
      expect(mockClient.connectedAccounts.create).not.toHaveBeenCalled();
    });
  });

  describe('getAuthConfigCreationFields', () => {
    const toolkitSlug = 'test-toolkit';
    const mockToolkit = {
      authConfigDetails: [
        {
          name: 'oauth2',
          mode: 'OAUTH2',
          fields: {
            authConfigCreation: {
              required: [{ name: 'client_id' }, { name: 'client_secret' }],
              optional: [{ name: 'redirect_uri' }],
            },
            connectedAccountInitiation: {
              required: [{ name: 'code' }],
              optional: [{ name: 'state' }],
            },
          },
        },
      ],
    };

    beforeEach(() => {
      vi.spyOn(Toolkits.prototype as unknown, 'getToolkitBySlug').mockResolvedValue(
        mockToolkit as unknown
      );
    });

    it('returns all fields when requiredOnly is false', async () => {
      const result = await toolkits.getAuthConfigCreationFields(
        toolkitSlug,
        AuthSchemeTypes.OAUTH2,
        {
          requiredOnly: false,
        }
      );

      expect(result).toEqual([
        { name: 'client_id', required: true },
        { name: 'client_secret', required: true },
        { name: 'redirect_uri', required: false },
      ]);
    });

    it('returns only required fields when requiredOnly is true', async () => {
      const result = await toolkits.getAuthConfigCreationFields(
        toolkitSlug,
        AuthSchemeTypes.OAUTH2,
        {
          requiredOnly: true,
        }
      );

      expect(result).toEqual([
        { name: 'client_id', required: true },
        { name: 'client_secret', required: true },
      ]);
    });

    it('selects the correct auth config by authScheme', async () => {
      const multiToolkit = {
        authConfigDetails: [
          {
            name: 'oauth2',
            mode: 'OAUTH2',
            fields: {
              authConfigCreation: {
                required: [{ name: 'client_id' }],
                optional: [],
              },
              connectedAccountInitiation: {
                required: [],
                optional: [],
              },
            },
          },
          {
            name: 'api_key',
            mode: 'API_KEY',
            fields: {
              authConfigCreation: {
                required: [{ name: 'api_key' }],
                optional: [],
              },
              connectedAccountInitiation: {
                required: [],
                optional: [],
              },
            },
          },
        ],
      };

      (Toolkits.prototype as unknown as ToolkitsPrototypeOverride).getToolkitBySlug = vi
        .fn()
        .mockResolvedValueOnce(multiToolkit);
      const result = await toolkits.getAuthConfigCreationFields(
        toolkitSlug,
        AuthSchemeTypes.API_KEY,
        {
          requiredOnly: true,
        }
      );

      expect(result).toEqual([{ name: 'api_key', required: true }]);
    });

    it('throws if no authConfigDetails', async () => {
      (Toolkits.prototype as unknown as ToolkitsPrototypeOverride).getToolkitBySlug = vi
        .fn()
        .mockResolvedValueOnce({});
      await expect(
        toolkits.getAuthConfigCreationFields(toolkitSlug, AuthSchemeTypes.API_KEY, {
          requiredOnly: true,
        })
      ).rejects.toThrow(ComposioAuthConfigNotFoundError);
    });
  });

  describe('getConnectedAccountInitiationFields', () => {
    const toolkitSlug = 'test-toolkit';
    const mockToolkit = {
      authConfigDetails: [
        {
          name: 'oauth2',
          mode: 'OAUTH2',
          fields: {
            authConfigCreation: {
              required: [],
              optional: [],
            },
            connectedAccountInitiation: {
              required: [{ name: 'code' }],
              optional: [{ name: 'state' }],
            },
          },
        },
      ],
    };

    beforeEach(() => {
      vi.spyOn(Toolkits.prototype as unknown, 'getToolkitBySlug').mockResolvedValue(
        mockToolkit as unknown
      );
    });

    it('returns all fields when requiredOnly is false', async () => {
      const result = await toolkits.getConnectedAccountInitiationFields(toolkitSlug, 'OAUTH2', {
        requiredOnly: false,
      });

      expect(result).toEqual([
        { name: 'code', required: true },
        { name: 'state', required: false },
      ]);
    });

    it('returns only required fields when requiredOnly is true', async () => {
      const result = await toolkits.getConnectedAccountInitiationFields(toolkitSlug, 'OAUTH2', {
        requiredOnly: true,
      });

      expect(result).toEqual([{ name: 'code', required: true }]);
    });

    it('selects the correct auth config by authScheme', async () => {
      const multiToolkit = {
        authConfigDetails: [
          {
            name: 'oauth2',
            mode: 'OAUTH2',
            fields: {
              authConfigCreation: {
                required: [],
                optional: [],
              },
              connectedAccountInitiation: {
                required: [{ name: 'code' }],
                optional: [],
              },
            },
          },
          {
            name: 'api_key',
            mode: 'API_KEY',
            fields: {
              authConfigCreation: {
                required: [],
                optional: [],
              },
              connectedAccountInitiation: {
                required: [{ name: 'api_key_code' }],
                optional: [],
              },
            },
          },
        ],
      };

      (Toolkits.prototype as unknown as ToolkitsPrototypeOverride).getToolkitBySlug = vi
        .fn()
        .mockResolvedValueOnce(multiToolkit);
      const result = await toolkits.getConnectedAccountInitiationFields(
        toolkitSlug,
        AuthSchemeTypes.API_KEY,
        {
          requiredOnly: true,
        }
      );

      expect(result).toEqual([{ name: 'api_key_code', required: true }]);
    });

    it('throws if no authConfigDetails', async () => {
      (Toolkits.prototype as unknown as ToolkitsPrototypeOverride).getToolkitBySlug = vi
        .fn()
        .mockResolvedValueOnce({});
      await expect(
        toolkits.getConnectedAccountInitiationFields(toolkitSlug, AuthSchemeTypes.API_KEY, {
          requiredOnly: true,
        })
      ).rejects.toThrow(ComposioAuthConfigNotFoundError);
    });
  });
});

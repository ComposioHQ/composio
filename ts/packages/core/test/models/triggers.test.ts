import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach, Mock } from 'vitest';
import { z } from 'zod';
import { Triggers } from '../../src/models/Triggers';
import ComposioClient, { APIError } from '@composio/client';
import {
  TriggerSubscribeParams,
  TriggerData,
  IncomingTriggerPayload,
  IncomingTriggerPayloadSchema,
} from '../../src/types/triggers.types';
import { ValidationError } from '../../src/errors';
import { PusherService } from '../../src/services/pusher/Pusher';
import {
  ComposioFailedToSubscribeToPusherChannelError,
  ComposioTriggerTypeNotFoundError,
  ComposioWebhookPayloadError,
  ComposioWebhookSignatureVerificationError,
} from '../../src/errors/TriggerErrors';

// Mock dependencies
const mockedLogger = vi.hoisted(() => ({
  debug: vi.fn(),
  error: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
}));
vi.mock('../../src/utils/logger', () => ({ default: mockedLogger }));
const { instrument } = vi.hoisted(() => ({ instrument: vi.fn() }));

vi.mock('../../src/telemetry/Telemetry', () => ({
  telemetry: {
    instrument,
  },
}));
vi.mock('../../src/services/pusher/Pusher');

// Create mock client with trigger-related methods
const createMockClient = () => ({
  baseURL: 'https://api.composio.dev',
  apiKey: 'test-api-key',
  webhookSubscriptions: {
    list: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
  },
  triggerInstances: {
    listActive: vi.fn(),
    upsert: vi.fn(),
    manage: {
      delete: vi.fn(),
      update: vi.fn(),
    },
  },
  triggersTypes: {
    list: vi.fn(),
    retrieve: vi.fn(),
    retrieveEnum: vi.fn(),
  },
  connectedAccounts: {
    list: vi.fn(),
  },
});

// Mock response data
const mockTriggerInstances = {
  items: [
    {
      id: 'trigger-1',
      connected_account_id: 'conn-123',
      disabled_at: null,
      state: { lastRun: '2024-01-01T00:00:00Z' },
      trigger_config: { webhook_url: 'https://example.com/webhook' },
      trigger_name: 'github_webhook',
      updated_at: '2024-01-01T00:00:00Z',
      trigger_data: '{"event":"push"}',
      uuid: 'uuid-123',
      type: 'webhook',
      fallback_reason: null,
      polling_interval: null,
    },
    {
      id: 'trigger-2',
      connected_account_id: 'conn-456',
      disabled_at: '2024-01-02T00:00:00Z',
      state: { lastRun: '2024-01-02T00:00:00Z' },
      trigger_config: { channel: '#general' },
      trigger_name: 'slack_message',
      updated_at: '2024-01-02T00:00:00Z',
      trigger_data: '{"event":"message"}',
      uuid: 'uuid-456',
      type: 'poll',
      fallback_reason: 'No webhook endpoint is set up for this auth config.',
      polling_interval: 15,
    },
  ],
  next_cursor: null,
  total_pages: 1,
};

const mockTriggerUpsertResponse = {
  trigger_id: 'trigger-123',
  type: 'webhook',
  fallback_reason: null,
  polling_interval: null,
};

const expectedUpsertResult = {
  triggerId: mockTriggerUpsertResponse.trigger_id,
  type: mockTriggerUpsertResponse.type,
  fallbackReason: mockTriggerUpsertResponse.fallback_reason,
  pollingInterval: mockTriggerUpsertResponse.polling_interval,
};

const mockTriggerUpdateResponse = {
  status: 'success',
};

const mockTriggerDeleteResponse = {
  trigger_id: 'trigger-123',
};

const mockTriggerTypes = {
  items: [
    {
      slug: 'github_webhook',
      name: 'GitHub Webhook',
      description: 'Triggered when a GitHub event occurs',
      // instructions: 'Instructions',
      config: {
        required: ['webhook_url'],
        optional: ['secret'],
      },
      payload: {
        action: 'push',
        repository: 'test-repo',
      },
      toolkit: {
        slug: 'github',
        name: 'github',
        logo: 'https://example.com/github.png',
      },
      version: '20250101_00',
      type: 'webhook',
      types: ['webhook'],
      requires_webhook_endpoint_setup: false,
    },
  ],
  total_pages: 1,
  next_cursor: null,
};

const mockTriggerType = {
  slug: 'github_webhook',
  name: 'GitHub Webhook',
  description: 'Triggered when a GitHub event occurs',
  instructions: 'Instructions',
  config: {
    required: ['webhook_url'],
    optional: ['secret'],
  },
  payload: {
    action: 'push',
    repository: 'test-repo',
  },
  toolkit: {
    slug: 'github',
    name: 'github',
    logo: 'https://example.com/github.png',
  },
  version: '20250101_00',
  type: 'poll',
  types: ['webhook', 'poll'],
  requires_webhook_endpoint_setup: true,
};

const toTriggerType = <T extends { requires_webhook_endpoint_setup?: boolean }>({
  requires_webhook_endpoint_setup,
  ...rest
}: T) => ({ ...rest, requiresWebhookEndpointSetup: requires_webhook_endpoint_setup });

const mockTriggerEnum = {
  enum: ['github_webhook', 'slack_message', 'email_received'],
};

const mockSessionInfo = {
  project: {
    id: 'client-123',
    name: 'Test Project',
  },
  user: {
    id: 'user-456',
    email: 'test@example.com',
  },
};

const mockTriggerData: TriggerData = {
  appName: 'github',
  clientId: 123,
  payload: { action: 'push', repository: 'test-repo' },
  originalPayload: { action: 'push', repository: 'test-repo' },
  metadata: {
    id: 'trigger-123',
    nanoId: 'trigger-123-nano',
    triggerName: 'github_webhook',
    triggerData: '{"action":"push"}',
    triggerConfig: { webhook_url: 'https://example.com/webhook' },
    connection: {
      id: 'conn-123',
      connectedAccountNanoId: 'conn-123',
      integrationId: 'github',
      authConfigNanoId: 'auth-123',
      clientUniqueUserId: 'user-456',
      status: 'ACTIVE',
    },
  },
};

const mockIncomingTriggerPayload: IncomingTriggerPayload = {
  id: 'trigger-123-nano',
  uuid: 'trigger-123',
  triggerSlug: 'github_webhook',
  toolkitSlug: 'github',
  userId: 'user-456',
  payload: { action: 'push', repository: 'test-repo' },
  originalPayload: { action: 'push', repository: 'test-repo' },
  metadata: {
    id: 'trigger-123-nano',
    uuid: 'trigger-123',
    toolkitSlug: 'github',
    triggerSlug: 'github_webhook',
    triggerData: '{"action":"push"}',
    triggerConfig: { webhook_url: 'https://example.com/webhook' },
    connectedAccount: {
      id: 'conn-123',
      uuid: 'conn-123',
      authConfigId: 'auth-123',
      authConfigUUID: 'github',
      userId: 'user-456',
      status: 'ACTIVE',
    },
  },
};

describe('Triggers', () => {
  let triggers: Triggers<unknown>;
  let mockClient: ReturnType<typeof createMockClient>;
  let mockPusherService: {
    subscribe: Mock;
    unsubscribe: Mock;
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockClient = createMockClient();
    mockPusherService = {
      subscribe: vi.fn(),
      unsubscribe: vi.fn(),
    } as unknown as { subscribe: Mock; unsubscribe: Mock };

    // Mock PusherService constructor
    (PusherService as unknown as Mock).mockImplementation(function () {
      return mockPusherService;
    });

    triggers = new Triggers(mockClient as unknown as ComposioClient);
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  describe('constructor', () => {
    it('should create an instance successfully', () => {
      expect(triggers).toBeInstanceOf(Triggers);
      expect(instrument).toHaveBeenCalledWith(triggers, 'Triggers');
    });
  });

  describe('setWebhookSubscription', () => {
    const webhookUrl = 'https://example.com/webhooks/composio';
    const rawSubscription = {
      id: 'sub_123',
      webhook_url: webhookUrl,
      version: 'V3',
      enabled_events: ['composio.trigger.message'],
      secret: 'whsec_123',
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };

    it('should create a webhook subscription when none exists', async () => {
      mockClient.webhookSubscriptions.list.mockResolvedValue({ items: [] });
      mockClient.webhookSubscriptions.create.mockResolvedValue(rawSubscription);

      const result = await triggers.setWebhookSubscription({ webhookUrl });

      expect(mockClient.webhookSubscriptions.list).toHaveBeenCalledWith({ limit: 1 }, undefined);
      expect(mockClient.webhookSubscriptions.create).toHaveBeenCalledWith(
        {
          webhook_url: webhookUrl,
          enabled_events: ['composio.trigger.message'],
          version: 'V3',
        },
        undefined
      );
      expect(mockClient.webhookSubscriptions.update).not.toHaveBeenCalled();
      // Only camelCase keys — the snake_case wire fields must not leak through.
      expect(result).toEqual({
        id: 'sub_123',
        webhookUrl,
        version: 'V3',
        enabledEvents: ['composio.trigger.message'],
        secret: 'whsec_123',
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      });
    });

    it('should update the first webhook subscription when one exists', async () => {
      mockClient.webhookSubscriptions.list.mockResolvedValue({ items: [{ id: 'sub_123' }] });
      mockClient.webhookSubscriptions.update.mockResolvedValue(rawSubscription);

      await triggers.setWebhookSubscription({
        webhookUrl,
        enabledEvents: ['composio.trigger.message', 'composio.connected_account.expired'],
        version: 'V3',
      });

      expect(mockClient.webhookSubscriptions.update).toHaveBeenCalledWith(
        'sub_123',
        {
          webhook_url: webhookUrl,
          enabled_events: ['composio.trigger.message', 'composio.connected_account.expired'],
          version: 'V3',
        },
        undefined
      );
      expect(mockClient.webhookSubscriptions.create).not.toHaveBeenCalled();
    });

    it('should throw validation error for invalid webhook subscription parameters', async () => {
      await expect(
        triggers.setWebhookSubscription({ webhookUrl, enabledEvents: [] })
      ).rejects.toThrow(ValidationError);
      expect(mockClient.webhookSubscriptions.list).not.toHaveBeenCalled();
    });
  });

  describe('parse', () => {
    const webhookSecret = 'test-webhook-secret-12345';
    const webhookId = 'msg_test123';
    const v3Payload = {
      id: 'evt-123',
      timestamp: '2026-01-28T12:00:00Z',
      type: 'composio.trigger.message',
      metadata: {
        log_id: 'log-789',
        trigger_slug: 'GMAIL_NEW_GMAIL_MESSAGE',
        trigger_id: 'trigger-456',
        connected_account_id: 'conn-123',
        auth_config_id: 'auth-456',
        user_id: 'user-789',
      },
      data: { subject: 'Résumé', from: 'test@example.com' },
    };

    // Mirrors the signing format used by Composio: HMAC-SHA256(id.timestamp.payload).
    const createSignature = async (timestamp: string, payload: string): Promise<string> => {
      const { createHmac } = await import('node:crypto');
      const signature = createHmac('sha256', webhookSecret)
        .update(`${webhookId}.${timestamp}.${payload}`)
        .digest('base64');

      return `v1,${signature}`;
    };

    it('should parse and verify from a Fetch Request with a valid signature', async () => {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const body = JSON.stringify(v3Payload);
      const signature = await createSignature(timestamp, body);
      const request = new Request('https://example.com/webhooks/composio', {
        method: 'POST',
        headers: {
          'webhook-id': webhookId,
          'webhook-timestamp': timestamp,
          'webhook-signature': signature,
        },
        body,
      });
      const result = await triggers.parse(request, {
        verifySecret: webhookSecret,
        maxBodyBytes: new TextEncoder().encode(body).byteLength,
      });

      expect(result.version).toBe('V3');
      expect(result.payload.triggerSlug).toBe('GMAIL_NEW_GMAIL_MESSAGE');
      expect(result.payload.payload).toEqual({
        subject: 'Résumé',
        from: 'test@example.com',
      });
    });

    it('should parse from an Express-style { body, headers } without verifying', async () => {
      const body = JSON.stringify(v3Payload);
      const result = await triggers.parse({
        body: new TextEncoder().encode(body),
        headers: {},
      });

      expect(result.version).toBe('V3');
      expect(result.payload.triggerSlug).toBe('GMAIL_NEW_GMAIL_MESSAGE');
      expect(result.payload.payload).toEqual({
        subject: 'Résumé',
        from: 'test@example.com',
      });
    });

    // The webhook spec allows a null user_id on V3 trigger metadata and V2 data.
    it('parses a V3 trigger message whose user_id is null', async () => {
      const body = JSON.stringify({
        ...v3Payload,
        metadata: { ...v3Payload.metadata, user_id: null },
      });
      const result = await triggers.parse({ body, headers: {} });

      expect(result.version).toBe('V3');
      expect(result.payload.triggerSlug).toBe('GMAIL_NEW_GMAIL_MESSAGE');
      expect(result.payload.id).toBe('trigger-456');
      expect(result.payload.userId).toBe('');
      expect(result.payload.metadata.connectedAccount).toMatchObject({
        id: 'conn-123',
        authConfigId: 'auth-456',
        userId: '',
      });
    });

    it('parses a V2 trigger message whose user_id is null', async () => {
      const body = JSON.stringify({
        type: 'gmail_new_gmail_message',
        timestamp: '2026-01-28T12:00:00Z',
        log_id: 'log-789',
        data: {
          connection_id: 'conn-uuid',
          connection_nano_id: 'conn-123',
          trigger_nano_id: 'trigger-456',
          trigger_id: 'trigger-uuid',
          user_id: null,
          subject: 'Hi',
        },
      });
      const result = await triggers.parse({ body, headers: {} });

      expect(result.version).toBe('V2');
      expect(result.payload.triggerSlug).toBe('GMAIL_NEW_GMAIL_MESSAGE');
      expect(result.payload.userId).toBe('');
      expect(result.payload.metadata.connectedAccount.userId).toBe('');
      expect(result.payload.payload).toEqual({ subject: 'Hi' });
    });

    it.each([
      ['a missing log_id', { log_id: undefined }, 'metadata.log_id'],
      ['a non-string trigger_id', { trigger_id: 42 }, 'metadata.trigger_id'],
      ['a missing user_id', { user_id: undefined }, 'metadata.user_id'],
      ['a non-string toolkit_slug', { toolkit_slug: 7 }, 'metadata.toolkit_slug'],
    ])('rejects a trigger message with %s', async (_case, override, path) => {
      const body = JSON.stringify({
        ...v3Payload,
        metadata: { ...v3Payload.metadata, ...override },
      });
      const parsing = triggers.parse({ body, headers: {} });

      await expect(parsing).rejects.toThrow(ComposioWebhookPayloadError);
      await expect(parsing).rejects.toThrow(
        expect.objectContaining({
          message: expect.stringMatching(new RegExp(`composio\\.trigger\\.message.*${path}`)),
        })
      );
    });

    it('reads the toolkit from toolkit_slug', async () => {
      const body = JSON.stringify({
        ...v3Payload,
        metadata: {
          ...v3Payload.metadata,
          trigger_slug: 'ONE_DRIVE_FILE_CREATED_TRIGGER',
          toolkit_slug: 'one_drive',
        },
      });
      const result = await triggers.parse({ body, headers: {} });

      expect(result.payload.toolkitSlug).toBe('ONE_DRIVE');
      expect(result.payload.metadata.toolkitSlug).toBe('ONE_DRIVE');
    });

    it('falls back to the trigger slug prefix when toolkit_slug is absent', async () => {
      const body = JSON.stringify({
        ...v3Payload,
        metadata: { ...v3Payload.metadata, trigger_slug: 'ONE_DRIVE_FILE_CREATED_TRIGGER' },
      });
      const result = await triggers.parse({ body, headers: {} });

      expect(result.payload.toolkitSlug).toBe('ONE');
    });

    describe('webhook contract examples', () => {
      const ExamplesSchema = z.object({
        webhooks: z.record(
          z.string(),
          z.object({
            post: z.object({
              requestBody: z.object({
                content: z.object({ 'application/json': z.object({ example: z.unknown() }) }),
              }),
            }),
          })
        ),
      });
      const { webhooks } = ExamplesSchema.parse(
        JSON.parse(
          readFileSync(
            new URL('../../../../../docs/public/openapi-webhooks.json', import.meta.url),
            'utf8'
          )
        )
      );

      const exampleBody = (event: string) =>
        JSON.stringify(webhooks[event]?.post.requestBody.content['application/json'].example);

      it('parses the composio.trigger.message example', async () => {
        const result = await triggers.parse({
          body: exampleBody('composio.trigger.message'),
          headers: {},
        });

        expect(result.version).toBe('V3');
        expect(result.payload).toMatchObject({
          id: 'ti_xyz789',
          triggerSlug: 'GITHUB_COMMIT_EVENT',
          toolkitSlug: 'GITHUB',
          userId: 'user-123',
          metadata: {
            connectedAccount: { id: 'ca_def456', authConfigId: 'ac_xyz789', userId: 'user-123' },
          },
        });
      });

      it('parses the composio.trigger.message.v2 example', async () => {
        const result = await triggers.parse({
          body: exampleBody('composio.trigger.message.v2'),
          headers: {},
        });

        expect(result.version).toBe('V2');
        expect(result.payload).toMatchObject({
          id: 'ti_xyz789',
          uuid: '5727dbbb-3b26-4abe-aec6-181a7b2c3d4e',
          triggerSlug: 'GITHUB_COMMIT_EVENT',
          userId: 'user-123',
          metadata: {
            connectedAccount: {
              id: 'ca_def456',
              uuid: 'd3547de1-d1f2-4344-b4c2-6d1e5a7b8c9d',
              userId: 'user-123',
            },
          },
        });
      });
    });

    it('rejects a request whose declared size exceeds the default limit', async () => {
      const request = new Request('https://example.com/webhooks/composio', {
        method: 'POST',
        headers: { 'content-length': String(10 * 1024 * 1024 + 1) },
        body: JSON.stringify(v3Payload),
      });

      await expect(triggers.parse(request)).rejects.toThrow(ComposioWebhookPayloadError);
    });

    it.each([undefined, '1'])(
      'enforces the actual UTF-8 byte limit with Content-Length %s',
      async contentLength => {
        const body = JSON.stringify(v3Payload);
        const request = new Request('https://example.com/webhooks/composio', {
          method: 'POST',
          headers: contentLength === undefined ? undefined : { 'content-length': contentLength },
          body,
        });

        await expect(triggers.parse(request, { maxBodyBytes: body.length })).rejects.toThrow(
          ComposioWebhookPayloadError
        );
      }
    );

    it.each([
      ['declared', { 'content-length': String(10 * 1024 * 1024 + 1) }, undefined],
      ['streamed', undefined, 1],
    ])(
      'rejects an oversized %s body while a cloned branch keeps cancellation pending',
      async (_path, headers, maxBodyBytes) => {
        const request = new Request('https://example.com/webhooks/composio', {
          method: 'POST',
          headers,
          body: JSON.stringify(v3Payload),
        });

        // The unread clone keeps the tee'd body's cancellation pending.
        request.clone();

        await expect(triggers.parse(request, { maxBodyBytes })).rejects.toThrow(
          ComposioWebhookPayloadError
        );
      },
      1_000
    );

    it('should throw when verifySecret is set but the signature is invalid', async () => {
      const timestamp = String(Math.floor(Date.now() / 1000));
      const body = JSON.stringify(v3Payload);
      const request = new Request('https://example.com/webhooks/composio', {
        method: 'POST',
        headers: {
          'webhook-id': webhookId,
          'webhook-timestamp': timestamp,
          'webhook-signature': 'v1,not-a-valid-signature',
        },
        body,
      });

      await expect(triggers.parse(request, { verifySecret: webhookSecret })).rejects.toThrow(
        ComposioWebhookSignatureVerificationError
      );
    });

    it('should throw a helpful ValidationError when signature headers are missing', async () => {
      const body = JSON.stringify(v3Payload);

      await expect(
        triggers.parse({ body, headers: {} }, { verifySecret: webhookSecret })
      ).rejects.toThrow(ValidationError);

      await expect(
        triggers.parse({ body, headers: {} }, { verifySecret: webhookSecret })
      ).rejects.toThrow(/missing signature header/i);
    });
  });

  describe('list', () => {
    it('should list active trigger instances', async () => {
      mockClient.triggerInstances.listActive.mockResolvedValue(mockTriggerInstances);

      const result = await triggers.listActive();

      expect(mockClient.triggerInstances.listActive).toHaveBeenCalledWith(undefined, undefined);
      expect(result).toEqual({
        items: mockTriggerInstances.items.map(item => ({
          id: item.id,
          connectedAccountId: item.connected_account_id,
          disabledAt: item.disabled_at,
          state: item.state,
          triggerConfig: item.trigger_config,
          triggerName: item.trigger_name,
          updatedAt: item.updated_at,
          triggerData: item.trigger_data,
          uuid: item.uuid,
          type: item.type,
          fallbackReason: item.fallback_reason,
          pollingInterval: item.polling_interval,
        })),
        nextCursor: null,
        totalPages: 1,
      });
    });

    it('should list active trigger instances with query parameters', async () => {
      const query = {
        authConfigIds: ['auth-1'],
        connectedAccountIds: ['conn-1'],
        limit: 5,
        cursor: 'cursor-abc',
        showDisabled: true,
        triggerIds: ['trigger-1'],
        triggerNames: ['github_webhook'],
      };

      mockClient.triggerInstances.listActive.mockResolvedValue(mockTriggerInstances);

      await triggers.listActive(query);

      expect(mockClient.triggerInstances.listActive).toHaveBeenCalledWith(
        {
          auth_config_ids: query.authConfigIds,
          connected_account_ids: query.connectedAccountIds,
          limit: query.limit,
          cursor: query.cursor,
          show_disabled: query.showDisabled,
          trigger_ids: query.triggerIds,
          trigger_names: query.triggerNames,
        },
        undefined
      );
    });
  });

  describe('create', () => {
    const userId = 'user-123';
    const slug = 'github_webhook';
    const body = {
      connectedAccountId: 'conn-123',
      triggerConfig: { webhook_url: 'https://example.com/webhook' },
    };

    beforeEach(() => {
      mockClient.triggersTypes.retrieve.mockResolvedValue(mockTriggerType);
      mockClient.triggerInstances.upsert.mockResolvedValue(mockTriggerUpsertResponse);
    });

    it('should pass user_id and the explicit connected account ID to upsert (no extra lookup)', async () => {
      const result = await triggers.create(userId, slug, body);

      expect(mockClient.triggersTypes.retrieve).toHaveBeenCalledWith(
        slug,
        {
          toolkit_versions: 'latest',
        },
        undefined
      );
      // The backend now resolves/validates the connection — the SDK no longer
      // lists connected accounts to find one.
      expect(mockClient.connectedAccounts.list).not.toHaveBeenCalled();
      expect(mockClient.triggerInstances.upsert).toHaveBeenCalledWith(
        slug,
        {
          connected_account_id: body.connectedAccountId,
          trigger_config: body.triggerConfig,
          toolkit_versions: 'latest',
          user_id: userId,
        },
        undefined
      );
      expect(result).toEqual(expectedUpsertResult);
    });

    it('should pass type and pollingInterval, and return the type, fallback reason and interval', async () => {
      mockClient.triggerInstances.upsert.mockResolvedValue({
        trigger_id: 'trigger-123',
        type: 'poll',
        fallback_reason: 'No webhook endpoint is set up for this auth config.',
        polling_interval: 15,
      });

      const result = await triggers.create(userId, slug, {
        ...body,
        type: 'poll',
        pollingInterval: 15,
      });

      expect(mockClient.triggerInstances.upsert).toHaveBeenCalledWith(
        slug,
        {
          connected_account_id: body.connectedAccountId,
          trigger_config: body.triggerConfig,
          type: 'poll',
          polling_interval: 15,
          toolkit_versions: 'latest',
          user_id: userId,
        },
        undefined
      );
      expect(result).toEqual({
        triggerId: 'trigger-123',
        type: 'poll',
        fallbackReason: 'No webhook endpoint is set up for this auth config.',
        pollingInterval: 15,
      });
    });

    it.each([
      { case: 'an unknown type', extra: { type: 'email' } },
      { case: 'a fractional pollingInterval', extra: { pollingInterval: 1.5 } },
      { case: 'a zero pollingInterval', extra: { pollingInterval: 0 } },
    ])('should reject $case before calling the API', async ({ extra }) => {
      await expect(triggers.create(userId, slug, { ...body, ...extra } as unknown)).rejects.toThrow(
        ValidationError
      );
      expect(mockClient.triggerInstances.upsert).not.toHaveBeenCalled();
    });

    it('should let the backend auto-resolve the connection when no connected account ID is provided', async () => {
      const bodyWithoutConnectedAccount = {
        triggerConfig: body.triggerConfig,
      };
      const result = await triggers.create(userId, slug, bodyWithoutConnectedAccount);

      expect(mockClient.connectedAccounts.list).not.toHaveBeenCalled();
      expect(mockClient.triggerInstances.upsert).toHaveBeenCalledWith(
        slug,
        {
          connected_account_id: undefined,
          trigger_config: bodyWithoutConnectedAccount.triggerConfig,
          toolkit_versions: 'latest',
          user_id: userId,
        },
        undefined
      );
      // `toEqual` treats a present-but-undefined key the same as an absent one,
      // so assert explicitly that the SDK does not invent a connected account id
      // (the client drops the undefined field on the wire, letting the backend
      // resolve it).
      const upsertParams = mockClient.triggerInstances.upsert.mock.calls[0][1];

      expect(upsertParams.connected_account_id).toBeUndefined();
      expect(result).toEqual(expectedUpsertResult);
    });

    it('should throw a validation error when userId is empty', async () => {
      await expect(triggers.create('', slug, body)).rejects.toThrow(ValidationError);
      await expect(triggers.create('   ', slug, body)).rejects.toThrow(ValidationError);
      expect(mockClient.triggersTypes.retrieve).not.toHaveBeenCalled();
      expect(mockClient.triggerInstances.upsert).not.toHaveBeenCalled();
    });

    it('should throw validation error for invalid body parameters', async () => {
      const invalidBody = {
        connectedAccountId: 123, // should be string
        triggerConfig: null,
      };

      await expect(triggers.create(userId, slug, invalidBody as unknown)).rejects.toThrow(
        ValidationError
      );
      expect(mockClient.triggerInstances.upsert).not.toHaveBeenCalled();
    });

    it('should throw error when trigger type is not found', async () => {
      mockClient.triggersTypes.retrieve.mockRejectedValue(
        new APIError(400, 'Trigger type not found', 'Trigger type not found', new Headers())
      );

      await expect(triggers.create(userId, slug, body)).rejects.toThrow(
        ComposioTriggerTypeNotFoundError
      );
      expect(mockClient.triggerInstances.upsert).not.toHaveBeenCalled();
    });
  });

  describe('update', () => {
    it('should update a trigger instance status', async () => {
      const triggerId = 'trigger-123';
      const body = { status: 'enable' as const };

      mockClient.triggerInstances.manage.update.mockResolvedValue(mockTriggerUpdateResponse);

      const result = await triggers.update(triggerId, body);

      expect(mockClient.triggerInstances.manage.update).toHaveBeenCalledWith(
        triggerId,
        body,
        undefined
      );
      expect(result).toEqual(mockTriggerUpdateResponse);
    });
  });

  describe('delete', () => {
    it('should delete a trigger instance', async () => {
      const triggerId = 'trigger-123';

      mockClient.triggerInstances.manage.delete.mockResolvedValue(mockTriggerDeleteResponse);

      const result = await triggers.delete(triggerId);

      expect(mockClient.triggerInstances.manage.delete).toHaveBeenCalledWith(triggerId, undefined);
      expect(result).toEqual({ triggerId: mockTriggerDeleteResponse.trigger_id });
    });
  });

  describe('disable', () => {
    it('should disable a trigger instance', async () => {
      const triggerId = 'trigger-123';

      mockClient.triggerInstances.manage.update.mockResolvedValue(mockTriggerUpdateResponse);

      const result = await triggers.disable(triggerId);

      expect(mockClient.triggerInstances.manage.update).toHaveBeenCalledWith(
        triggerId,
        {
          status: 'disable',
        },
        undefined
      );
      expect(result).toEqual(mockTriggerUpdateResponse);
    });
  });

  describe('enable', () => {
    it('should enable a trigger instance', async () => {
      const triggerId = 'trigger-123';

      mockClient.triggerInstances.manage.update.mockResolvedValue(mockTriggerUpdateResponse);

      const result = await triggers.enable(triggerId);

      expect(mockClient.triggerInstances.manage.update).toHaveBeenCalledWith(
        triggerId,
        {
          status: 'enable',
        },
        undefined
      );
      expect(result).toEqual(mockTriggerUpdateResponse);
    });
  });

  describe('listTypes', () => {
    it('should list all trigger types', async () => {
      mockClient.triggersTypes.list.mockResolvedValue(mockTriggerTypes);

      const result = await triggers.listTypes();

      expect(mockClient.triggersTypes.list).toHaveBeenCalledWith(
        {
          cursor: undefined,
          limit: undefined,
          toolkit_slugs: undefined,
          toolkit_versions: 'latest',
        },
        undefined
      );
      expect(result).toEqual({
        items: mockTriggerTypes.items.map(item => ({
          ...toTriggerType(item),
          payload: item.payload ?? {},
        })),
        nextCursor: mockTriggerTypes.next_cursor,
        totalPages: mockTriggerTypes.total_pages,
      });
    });

    it('should list trigger types with query parameters', async () => {
      const query = { limit: 10, toolkits: ['github'] };

      mockClient.triggersTypes.list.mockResolvedValue(mockTriggerTypes);

      const result = await triggers.listTypes(query);

      expect(mockClient.triggersTypes.list).toHaveBeenCalledWith(
        {
          cursor: undefined,
          limit: query.limit,
          toolkit_slugs: query.toolkits,
          toolkit_versions: 'latest',
        },
        undefined
      );
      expect(result).toEqual({
        items: mockTriggerTypes.items.map(toTriggerType),
        nextCursor: mockTriggerTypes.next_cursor,
        totalPages: mockTriggerTypes.total_pages,
      });
    });
  });

  describe('getType', () => {
    it('should retrieve a trigger type by slug with default global toolkit versions', async () => {
      const slug = 'github_webhook';

      mockClient.triggersTypes.retrieve.mockResolvedValue(mockTriggerType);

      const result = await triggers.getType(slug);

      expect(mockClient.triggersTypes.retrieve).toHaveBeenCalledWith(
        slug,
        {
          toolkit_versions: 'latest', // Uses global default
        },
        undefined
      );
      expect(result).toEqual(toTriggerType(mockTriggerType));
    });

    it('should use custom global toolkit versions when configured', async () => {
      // Create a new triggers instance with custom toolkit versions
      const customToolkitVersions = { github: '01012025_00', slack: '15012025_01' };
      const customTriggers = new Triggers(mockClient as unknown as ComposioClient, {
        toolkitVersions: customToolkitVersions,
      });
      const slug = 'github_webhook';

      mockClient.triggersTypes.retrieve.mockResolvedValue(mockTriggerType);

      const result = await customTriggers.getType(slug);

      expect(mockClient.triggersTypes.retrieve).toHaveBeenCalledWith(
        slug,
        {
          toolkit_versions: customToolkitVersions, // Uses configured global versions
        },
        undefined
      );
      expect(result).toEqual(toTriggerType(mockTriggerType));
    });

    it('should use "latest" as default when no toolkit versions are configured', async () => {
      const slug = 'github_webhook';

      mockClient.triggersTypes.retrieve.mockResolvedValue(mockTriggerType);

      const result = await triggers.getType(slug);

      expect(mockClient.triggersTypes.retrieve).toHaveBeenCalledWith(
        slug,
        {
          toolkit_versions: 'latest', // Default to latest
        },
        undefined
      );
      expect(result).toEqual(toTriggerType(mockTriggerType));
    });
  });

  describe('listEnum', () => {
    it('should fetch the list of all available trigger enums', async () => {
      mockClient.triggersTypes.retrieveEnum.mockResolvedValue(mockTriggerEnum);

      const result = await triggers.listEnum();

      expect(mockClient.triggersTypes.retrieveEnum).toHaveBeenCalled();
      expect(result).toEqual(mockTriggerEnum);
    });
  });

  describe('subscribe', () => {
    const mockCallback = vi.fn();

    beforeEach(() => {
      mockCallback.mockClear();
      mockedLogger.debug.mockClear();
    });

    it('should throw error if function is not provided', async () => {
      await expect(triggers.subscribe(null as unknown)).rejects.toThrow(
        'Function is required for trigger subscription'
      );
    });

    it('should subscribe to triggers without filters', async () => {
      await triggers.subscribe(mockCallback);

      expect(mockPusherService.subscribe).toHaveBeenCalled();
      expect(mockedLogger.debug).toHaveBeenCalledWith(
        '🔄 Subscribing to triggers with filters: ',
        '{}'
      );
    });

    it('should pass the subscription error callback through to the pusher service', async () => {
      const onSubscriptionError = vi.fn();

      await triggers.subscribe(mockCallback, {}, onSubscriptionError);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];

      expect(subscribeCall[1]).toBe(onSubscriptionError);
    });

    it('should subscribe to triggers with filters', async () => {
      const filters: TriggerSubscribeParams = {
        toolkits: ['github'],
        triggerId: 'trigger-123',
        connectedAccountId: 'conn-123',
        triggerSlug: ['github_webhook'],
        triggerData: '{"action":"push"}',
        userId: 'user-456',
      };

      await triggers.subscribe(mockCallback, filters);

      expect(mockPusherService.subscribe).toHaveBeenCalled();
      expect(mockedLogger.debug).toHaveBeenCalledWith(
        '🔄 Subscribing to triggers with filters: ',
        JSON.stringify(filters, null, 2)
      );
    });

    it('should filter triggers based on toolkits case-insensitively', async () => {
      const filters: TriggerSubscribeParams = { toolkits: ['GITHUB'] };

      await triggers.subscribe(mockCallback, filters);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockTriggerData);

      expect(mockCallback).toHaveBeenCalledWith(mockIncomingTriggerPayload);
      expect(mockCallback).toHaveBeenCalledTimes(1);
    });

    it('should log debug message when toolkit filter does not match', async () => {
      const filters: TriggerSubscribeParams = { toolkits: ['slack'] };

      await triggers.subscribe(mockCallback, filters);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockTriggerData);

      expect(mockCallback).not.toHaveBeenCalled();
      expect(mockedLogger.debug).toHaveBeenCalledWith(
        'Trigger does not match toolkits filter',
        expect.any(String)
      );
    });

    it('should log debug message when triggerId filter does not match', async () => {
      const filters: TriggerSubscribeParams = { triggerId: 'trigger-456' };

      await triggers.subscribe(mockCallback, filters);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockTriggerData);

      expect(mockCallback).not.toHaveBeenCalled();
      expect(mockedLogger.debug).toHaveBeenCalledWith(
        'Trigger does not match triggerId filter',
        expect.any(String)
      );
    });

    it('should log debug message when connectedAccountId filter does not match', async () => {
      const filters: TriggerSubscribeParams = { connectedAccountId: 'conn-456' };

      await triggers.subscribe(mockCallback, filters);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockTriggerData);

      expect(mockCallback).not.toHaveBeenCalled();
      expect(mockedLogger.debug).toHaveBeenCalledWith(
        'Trigger does not match connectedAccountId filter',
        expect.any(String)
      );
    });

    it('should log debug message when triggerSlug filter does not match', async () => {
      const filters: TriggerSubscribeParams = { triggerSlug: ['slack_message'] };

      await triggers.subscribe(mockCallback, filters);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockTriggerData);

      expect(mockCallback).not.toHaveBeenCalled();
      expect(mockedLogger.debug).toHaveBeenCalledWith(
        'Trigger does not match triggerSlug filter',
        expect.any(String)
      );
    });

    it('should log debug message when triggerData filter does not match', async () => {
      const filters: TriggerSubscribeParams = { triggerData: '{"action":"comment"}' };

      await triggers.subscribe(mockCallback, filters);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockTriggerData);

      expect(mockCallback).not.toHaveBeenCalled();
      expect(mockedLogger.debug).toHaveBeenCalledWith(
        'Trigger does not match triggerData filter',
        expect.any(String)
      );
    });

    it('should log debug message when userId filter does not match', async () => {
      const filters: TriggerSubscribeParams = { userId: 'user-789' };

      await triggers.subscribe(mockCallback, filters);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockTriggerData);

      expect(mockCallback).not.toHaveBeenCalled();
      expect(mockedLogger.debug).toHaveBeenCalledWith(
        'Trigger does not match userId filter',
        expect.any(String)
      );
    });

    it('should log debug message when trigger does not match any filters', async () => {
      const filters: TriggerSubscribeParams = {
        toolkits: ['slack'],
        triggerId: 'trigger-456',
        triggerSlug: ['slack_message'],
      };

      await triggers.subscribe(mockCallback, filters);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockTriggerData);

      expect(mockCallback).not.toHaveBeenCalled();
      expect(mockedLogger.debug).toHaveBeenCalledWith(
        'Trigger does not match filters',
        expect.any(String)
      );
    });

    it('should handle partial trigger data with missing optional fields', async () => {
      const partialTriggerData = {
        appName: 'github',
        clientId: 123,
        payload: { action: 'push' },
        metadata: {
          id: 'trigger-123',
          nanoId: 'trigger-123-nano',
          triggerName: 'github_webhook',
          triggerConfig: {},
          connection: {
            id: 'conn-123',
            connectedAccountNanoId: 'conn-123',
            integrationId: 'github',
            authConfigNanoId: 'auth-123',
            clientUniqueUserId: 'user-456',
            status: 'ACTIVE',
          },
        },
      };

      await triggers.subscribe(mockCallback);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      // Should not throw for missing optional fields
      expect(() => filterCallback(partialTriggerData)).not.toThrow();
      expect(mockCallback).toHaveBeenCalledTimes(1);
      expect(mockCallback).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'trigger-123-nano',
          uuid: 'trigger-123',
          metadata: expect.objectContaining({
            id: 'trigger-123-nano',
            uuid: 'trigger-123',
            connectedAccount: expect.objectContaining({
              id: 'conn-123',
              uuid: 'conn-123',
              authConfigId: 'auth-123',
              authConfigUUID: 'github',
              userId: 'user-456',
              status: 'ACTIVE',
            }),
          }),
        })
      );
    });

    it('should handle multiple callbacks with different filters', async () => {
      const callback1 = vi.fn();
      const callback2 = vi.fn();

      // Subscribe with different filters
      await triggers.subscribe(callback1, { toolkits: ['github'] });
      await triggers.subscribe(callback2, { toolkits: ['slack'] });

      const subscribeCall1 = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const subscribeCall2 = vi.mocked(mockPusherService.subscribe).mock.calls[1];

      // Trigger github event
      subscribeCall1[0](mockTriggerData);
      // Trigger should only call callback1
      expect(callback1).toHaveBeenCalledTimes(1);
      expect(callback2).not.toHaveBeenCalled();

      // Reset mocks
      callback1.mockClear();
      callback2.mockClear();

      // Trigger slack event
      const slackTriggerData = {
        ...mockTriggerData,
        appName: 'slack',
        metadata: {
          ...mockTriggerData.metadata,
          triggerName: 'slack_message',
        },
      };

      subscribeCall2[0](slackTriggerData);
      // Trigger should only call callback2
      expect(callback1).not.toHaveBeenCalled();
      expect(callback2).toHaveBeenCalledTimes(1);
    });

    it('should pass the parsed trigger data to callback when filters match', async () => {
      await triggers.subscribe(mockCallback);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockTriggerData);

      expect(mockCallback).toHaveBeenCalledTimes(1);
      expect(mockCallback).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'trigger-123-nano',
          uuid: 'trigger-123',
          metadata: expect.objectContaining({
            id: 'trigger-123-nano',
            uuid: 'trigger-123',
            connectedAccount: expect.objectContaining({
              id: 'conn-123',
              uuid: 'conn-123',
              authConfigId: 'auth-123',
              authConfigUUID: 'github',
              userId: 'user-456',
              status: 'ACTIVE',
            }),
          }),
        })
      );
    });
  });

  describe('unsubscribe', () => {
    it('should unsubscribe from triggers', async () => {
      await triggers.unsubscribe();
      expect(mockPusherService.unsubscribe).toHaveBeenCalled();
    });
  });

  describe('error handling', () => {
    it('should handle API errors gracefully', async () => {
      const apiError = new Error('API request failed');

      mockClient.triggerInstances.listActive.mockRejectedValue(apiError);

      await expect(triggers.listActive()).rejects.toThrow('API request failed');
    });

    it('should handle pusher service errors gracefully', async () => {
      const pusherError = new ComposioFailedToSubscribeToPusherChannelError(
        'Failed to subscribe to Pusher channel'
      );

      mockPusherService.subscribe.mockRejectedValue(pusherError);

      await expect(triggers.subscribe(vi.fn())).rejects.toThrow(
        ComposioFailedToSubscribeToPusherChannelError
      );
    });
  });

  describe('subscribe callback handling', () => {
    const mockCallback = vi.fn();

    beforeEach(() => {
      mockCallback.mockClear();
      mockedLogger.debug.mockClear();
    });

    it('should not call callback when trigger data does not match filters', async () => {
      const filters: TriggerSubscribeParams = {
        toolkits: ['slack'], // Different toolkit than the mock data
      };

      await triggers.subscribe(mockCallback, filters);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockTriggerData);

      expect(mockCallback).not.toHaveBeenCalled();
    });

    it('should handle errors in user callback without breaking the subscription', async () => {
      const errorCallback = vi.fn().mockImplementation(() => {
        throw new Error('Error in user callback');
      });

      await triggers.subscribe(errorCallback);

      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      // This should not throw even though the callback throws
      expect(() => filterCallback(mockTriggerData)).not.toThrow();

      expect(errorCallback).toHaveBeenCalledTimes(1);
      expect(mockedLogger.error).toHaveBeenCalledWith(
        '❌ Error in trigger callback:',
        'Error in user callback'
      );
    });

    it('should contain rejections from async user callbacks', async () => {
      const unhandledRejection = vi.fn();

      process.on('unhandledRejection', unhandledRejection);

      try {
        // A plain async function: a vi.fn() spy would attach its own handlers
        // to the returned promise and hide an unhandled rejection.
        let calls = 0;

        const asyncErrorCallback = async () => {
          calls++;
          throw new Error('Async error in user callback');
        };

        await triggers.subscribe(asyncErrorCallback);

        const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
        const filterCallback = subscribeCall[0];

        expect(() => filterCallback(mockTriggerData)).not.toThrow();

        // let the rejected promise settle and the containment log run
        await new Promise<void>(resolve => {
          setImmediate(resolve);
        });

        expect(calls).toBe(1);
        expect(mockedLogger.error).toHaveBeenCalledWith(
          '❌ Error in trigger callback:',
          'Async error in user callback'
        );
        expect(unhandledRejection).not.toHaveBeenCalled();
      } finally {
        process.off('unhandledRejection', unhandledRejection);
      }
    });

    it('should log the details of a thrown non-Error value', async () => {
      mockedLogger.error.mockClear();
      const failure = { message: 'Request failed', code: 429 };

      await triggers.subscribe(() => {
        throw failure;
      });
      await triggers.subscribe(async () => {
        throw failure;
      });

      for (const [filterCallback] of vi.mocked(mockPusherService.subscribe).mock.calls) {
        filterCallback(mockTriggerData);
      }

      await new Promise<void>(resolve => {
        setImmediate(resolve);
      });

      // Once for the synchronous throw, once for the rejection.
      expect(
        mockedLogger.error.mock.calls.filter(
          ([prefix]) => prefix === '❌ Error in trigger callback:'
        )
      ).toEqual([
        ['❌ Error in trigger callback:', '{"message":"Request failed","code":429}'],
        ['❌ Error in trigger callback:', '{"message":"Request failed","code":429}'],
      ]);
    });

    it('should log rejection values that JSON.stringify or String() cannot handle without letting them escape', async () => {
      // The failure log runs as a rejection handler, so it must not throw for
      // any value, or the rejection escapes again. The logger is mocked here,
      // so these pin the string that is logged: passing a circular value to
      // the real logger would make its own JSON.stringify throw.
      mockedLogger.error.mockClear();
      const unhandledRejection = vi.fn();

      process.on('unhandledRejection', unhandledRejection);

      try {
        const circular: Record<string, unknown> = { code: 429 };

        circular.self = circular;
        // String() throws on an object without a prototype.
        const nullPrototype = Object.assign(Object.create(null), { code: 429 });
        const nullPrototypeCircular = Object.create(null);

        nullPrototypeCircular.self = nullPrototypeCircular;

        for (const value of [circular, nullPrototype, nullPrototypeCircular]) {
          await triggers.subscribe(async () => {
            throw value;
          });
        }

        for (const [filterCallback] of vi.mocked(mockPusherService.subscribe).mock.calls) {
          filterCallback(mockTriggerData);
        }

        await new Promise<void>(resolve => {
          setImmediate(resolve);
        });

        expect(
          mockedLogger.error.mock.calls.filter(
            ([prefix]) => prefix === '❌ Error in trigger callback:'
          )
        ).toEqual([
          ['❌ Error in trigger callback:', '[object Object]'],
          ['❌ Error in trigger callback:', '{"code":429}'],
          ['❌ Error in trigger callback:', '[unprintable value]'],
        ]);
        expect(unhandledRejection).not.toHaveBeenCalled();
      } finally {
        process.off('unhandledRejection', unhandledRejection);
      }
    });
  });

  describe('parsePusherPayload (V1/V2/V3 format support)', () => {
    const mockCallback = vi.fn();
    // V1 mock payload matching WebhookPayloadV1Schema
    const mockV1Payload = {
      trigger_name: 'GMAIL_NEW_GMAIL_MESSAGE',
      connection_id: 'conn-123',
      trigger_id: 'trigger-456',
      payload: { subject: 'Test email', from: 'test@example.com' },
      log_id: 'log-789',
    };
    // V2 mock payload matching WebhookPayloadV2Schema
    const mockV2Payload = {
      type: 'GMAIL_NEW_GMAIL_MESSAGE',
      timestamp: '2026-01-28T12:00:00Z',
      log_id: 'log-789',
      data: {
        connection_id: 'conn-uuid',
        connection_nano_id: 'conn-123',
        trigger_nano_id: 'trigger-456',
        trigger_id: 'trigger-uuid',
        user_id: 'user-789',
        subject: 'Test email',
        from: 'test@example.com',
      },
    };
    // V3 mock payload matching WebhookPayloadV3Schema
    const mockV3Payload = {
      id: 'msg-123',
      timestamp: '2026-01-28T12:00:00Z',
      type: 'composio.trigger.message',
      metadata: {
        log_id: 'log-789',
        trigger_slug: 'GMAIL_NEW_GMAIL_MESSAGE',
        trigger_id: 'trigger-456',
        connected_account_id: 'conn-123',
        auth_config_id: 'auth-456',
        user_id: 'user-789',
      },
      data: { subject: 'Test email', from: 'test@example.com' },
    };

    beforeEach(() => {
      mockCallback.mockClear();
      mockedLogger.debug.mockClear();
      mockedLogger.warn.mockClear();
    });

    it('should parse V3 Pusher payload', async () => {
      await triggers.subscribe(mockCallback);
      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockV3Payload);

      expect(mockCallback).toHaveBeenCalledTimes(1);
      expect(mockCallback).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'trigger-456',
          triggerSlug: 'GMAIL_NEW_GMAIL_MESSAGE',
          userId: 'user-789',
          toolkitSlug: 'GMAIL',
          payload: { subject: 'Test email', from: 'test@example.com' },
          metadata: expect.objectContaining({
            id: 'trigger-456',
            triggerSlug: 'GMAIL_NEW_GMAIL_MESSAGE',
            connectedAccount: expect.objectContaining({
              id: 'conn-123',
              userId: 'user-789',
              authConfigId: 'auth-456',
            }),
          }),
        })
      );
      expect(mockedLogger.debug).toHaveBeenCalledWith('Parsed Pusher payload as V3 format');
    });

    it('should not call callback when V3 auth config does not match', async () => {
      await triggers.subscribe(mockCallback, { authConfigId: 'auth-other' });
      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockV3Payload);

      expect(mockCallback).not.toHaveBeenCalled();
    });

    it('should parse V2 Pusher payload', async () => {
      await triggers.subscribe(mockCallback);
      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockV2Payload);

      expect(mockCallback).toHaveBeenCalledTimes(1);
      expect(mockCallback).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'trigger-456',
          uuid: 'trigger-uuid',
          triggerSlug: 'GMAIL_NEW_GMAIL_MESSAGE',
          userId: 'user-789',
          toolkitSlug: 'GMAIL',
          metadata: expect.objectContaining({
            id: 'trigger-456',
            uuid: 'trigger-uuid',
            connectedAccount: expect.objectContaining({
              id: 'conn-123',
              uuid: 'conn-uuid',
              userId: 'user-789',
            }),
          }),
        })
      );
      expect(mockedLogger.debug).toHaveBeenCalledWith('Parsed Pusher payload as V2 format');
    });

    it('should parse V1 Pusher payload', async () => {
      await triggers.subscribe(mockCallback);
      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockV1Payload);

      expect(mockCallback).toHaveBeenCalledTimes(1);
      expect(mockCallback).toHaveBeenCalledWith(
        expect.objectContaining({
          id: 'trigger-456',
          triggerSlug: 'GMAIL_NEW_GMAIL_MESSAGE',
          toolkitSlug: 'GMAIL',
          payload: { subject: 'Test email', from: 'test@example.com' },
          metadata: expect.objectContaining({
            id: 'trigger-456',
            triggerSlug: 'GMAIL_NEW_GMAIL_MESSAGE',
            connectedAccount: expect.objectContaining({
              id: 'conn-123',
            }),
          }),
        })
      );
      expect(mockedLogger.debug).toHaveBeenCalledWith('Parsed Pusher payload as V1 format');
    });

    it('should parse legacy TriggerData payload for backwards compatibility', async () => {
      await triggers.subscribe(mockCallback);
      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockTriggerData);

      expect(mockCallback).toHaveBeenCalledTimes(1);
      expect(mockCallback).toHaveBeenCalledWith(mockIncomingTriggerPayload);
      expect(mockedLogger.debug).toHaveBeenCalledWith(
        'Parsed Pusher payload as legacy TriggerData format'
      );
    });

    it('skips a malformed V3 trigger message without calling the callback', async () => {
      await triggers.subscribe(mockCallback);
      const filterCallback = vi.mocked(mockPusherService.subscribe).mock.calls[0][0];

      expect(() =>
        filterCallback({
          ...mockV3Payload,
          metadata: { ...mockV3Payload.metadata, connected_account_id: undefined },
        })
      ).not.toThrow();

      expect(mockCallback).not.toHaveBeenCalled();
      expect(mockedLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Skipped a malformed composio.trigger.message')
      );
    });

    it('reports a legacy payload whose clientUniqueUserId is null with an empty userId', async () => {
      await triggers.subscribe(mockCallback);
      const filterCallback = vi.mocked(mockPusherService.subscribe).mock.calls[0][0];

      filterCallback({
        ...mockTriggerData,
        metadata: {
          ...mockTriggerData.metadata,
          connection: { ...mockTriggerData.metadata.connection, clientUniqueUserId: null },
        },
      });

      expect(mockCallback).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: '',
          metadata: expect.objectContaining({
            connectedAccount: expect.objectContaining({ userId: '' }),
          }),
        })
      );
    });

    it('should log warning for unknown payload format and attempt legacy transformation', async () => {
      const unknownPayload = {
        someField: 'value',
        anotherField: 123,
      };

      await triggers.subscribe(mockCallback);
      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      // This should not throw, but should log a warning
      expect(() => filterCallback(unknownPayload)).not.toThrow();
      expect(mockedLogger.warn).toHaveBeenCalledWith(
        expect.stringContaining('Unknown Pusher payload format')
      );
    });

    it('should handle non-string values in fallback payload without crashing', async () => {
      const malformedPayload = {
        toolkitSlug: 123, // number instead of string
        triggerSlug: { foo: 1 }, // object instead of string
        id: null,
        userId: undefined,
        trigger_name: 456, // number instead of string for fallback field
      };

      await triggers.subscribe(mockCallback);
      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      // Should not throw, even with non-string values
      expect(() => filterCallback(malformedPayload)).not.toThrow();
      expect(mockCallback).toHaveBeenCalledTimes(1);

      // The callback should receive a payload with string values that are safe to use with string methods
      const receivedPayload = mockCallback.mock.calls[0][0];

      expect(receivedPayload.toolkitSlug).toBe('123');
      expect(receivedPayload.triggerSlug).toBe('456');
      expect(receivedPayload.id).toBe('unknown');
      expect(receivedPayload.userId).toBe('');

      // Verify that calling toLowerCase() doesn't crash (this is what shouldSendTriggerAfterFilters does)
      expect(() => receivedPayload.toolkitSlug.toLowerCase()).not.toThrow();
      expect(() => receivedPayload.triggerSlug.toLowerCase()).not.toThrow();
    });

    it('should safely convert various non-string types in fallback payload', async () => {
      const payloadWithVariousTypes = {
        id: 12345, // number
        uuid: true, // boolean
        toolkitSlug: ['array'], // array
        triggerSlug: { nested: 'object' }, // object
        userId: Symbol('symbol'), // symbol - will convert to 'Symbol(symbol)'
        appName: null, // null
        trigger_name: undefined, // undefined
      };

      await triggers.subscribe(mockCallback);
      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      // Should not throw
      expect(() => filterCallback(payloadWithVariousTypes)).not.toThrow();
      expect(mockCallback).toHaveBeenCalledTimes(1);

      const receivedPayload = mockCallback.mock.calls[0][0];

      // All values should be strings
      expect(typeof receivedPayload.id).toBe('string');
      expect(typeof receivedPayload.uuid).toBe('string');
      expect(typeof receivedPayload.toolkitSlug).toBe('string');
      expect(typeof receivedPayload.triggerSlug).toBe('string');
      expect(typeof receivedPayload.userId).toBe('string');

      // Numeric ID should be converted to string
      expect(receivedPayload.id).toBe('12345');
    });

    it('should filter V3 payloads correctly by triggerId', async () => {
      const filters = { triggerId: 'trigger-456' };

      await triggers.subscribe(mockCallback, filters);
      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockV3Payload);

      expect(mockCallback).toHaveBeenCalledTimes(1);
    });

    it('should filter V3 payloads correctly and reject non-matching triggerId', async () => {
      const filters = { triggerId: 'wrong-trigger-id' };

      await triggers.subscribe(mockCallback, filters);
      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockV3Payload);

      expect(mockCallback).not.toHaveBeenCalled();
    });

    it('should filter V2 payloads by toolkit', async () => {
      const filters = { toolkits: ['GMAIL'] };

      await triggers.subscribe(mockCallback, filters);
      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockV2Payload);

      expect(mockCallback).toHaveBeenCalledTimes(1);
    });

    it('should filter V1 payloads by triggerSlug', async () => {
      const filters = { triggerSlug: ['GMAIL_NEW_GMAIL_MESSAGE'] };

      await triggers.subscribe(mockCallback, filters);
      const subscribeCall = vi.mocked(mockPusherService.subscribe).mock.calls[0];
      const filterCallback = subscribeCall[0];

      filterCallback(mockV1Payload);

      expect(mockCallback).toHaveBeenCalledTimes(1);
    });

    // Toolkit slugs such as `one_drive`, `launch_darkly` and `agent_mail` contain an
    // underscore, so the toolkit derived from the trigger slug's first segment is
    // `ONE`, not `ONE_DRIVE`.
    const oneDriveV3Payload = {
      ...mockV3Payload,
      metadata: { ...mockV3Payload.metadata, trigger_slug: 'ONE_DRIVE_FILE_CREATED_TRIGGER' },
    };

    it('should match a toolkit filter whose slug contains an underscore', async () => {
      await triggers.subscribe(mockCallback, { toolkits: ['one_drive'] });
      const filterCallback = vi.mocked(mockPusherService.subscribe).mock.calls[0][0];

      filterCallback(oneDriveV3Payload);

      expect(mockCallback).toHaveBeenCalledTimes(1);
    });

    it('should match an underscore toolkit filter case-insensitively', async () => {
      await triggers.subscribe(mockCallback, { toolkits: ['ONE_DRIVE'] });
      const filterCallback = vi.mocked(mockPusherService.subscribe).mock.calls[0][0];

      filterCallback(oneDriveV3Payload);

      expect(mockCallback).toHaveBeenCalledTimes(1);
    });

    it('should not match a toolkit filter that only shares a prefix with the trigger slug', async () => {
      await triggers.subscribe(mockCallback, { toolkits: ['one_drive'] });
      const filterCallback = vi.mocked(mockPusherService.subscribe).mock.calls[0][0];

      filterCallback({
        ...mockV3Payload,
        metadata: { ...mockV3Payload.metadata, trigger_slug: 'ONE_DRIVEX_FILE_CREATED' },
      });

      expect(mockCallback).not.toHaveBeenCalled();
    });
  });
});

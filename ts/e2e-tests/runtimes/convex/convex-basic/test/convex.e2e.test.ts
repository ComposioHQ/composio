import { createHmac } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { z } from 'zod';
import { api, internal } from '../convex/_generated/api';
import { deploy, stageProject, startBackend, type Backend } from './backend';
import { createConvexCaller } from './convexHttp';
import { META_TOOLS, SEARCH_TOOL_DATA, startMockComposio, type MockComposio } from './mockComposio';

const API_KEY = 'test_api_key';
const WEBHOOK_SECRET = 'whsec_e2e_secret';
const ONE_MIB = 1024 * 1024;

const Connection = z.object({
  userId: z.string(),
  connectedAccountId: z.string(),
  toolkitSlug: z.string(),
  status: z.string(),
});
const ConnectLink = z.object({
  connectedAccountId: z.string(),
  redirectUrl: z.string(),
  status: z.literal('INITIATED'),
});
const CoreProbe = z.object({
  supportsFileSystem: z.boolean(),
  ssrfGuardExports: z.array(z.string()),
  connectedAccountId: z.string(),
  status: z.string(),
});
const AgentToolRun = z.object({ toolNames: z.array(z.string()), outputJson: z.string() });
const ModelOutput = z.union([
  z.looseObject({ successful: z.boolean(), truncated: z.literal(true), preview: z.string() }),
  z.looseObject({ successful: z.boolean(), data: z.unknown(), logId: z.string() }),
]);
const WebhookReply = z.object({ status: z.string() }).or(z.object({ error: z.string() }));

let tempDir: string;
let mock: MockComposio;
let backend: Backend | undefined;
let deployOutput: string;
let convex: ReturnType<typeof createConvexCaller>;

beforeAll(async () => {
  tempDir = mkdtempSync(path.join(tmpdir(), 'composio-convex-e2e-'));
  const stateDir = path.join(tempDir, 'backend');
  const projectDir = path.join(tempDir, 'project');

  mkdirSync(stateDir);
  mock = await startMockComposio();
  backend = await startBackend(stateDir);
  stageProject(projectDir);
  deployOutput = await deploy(backend, projectDir, {
    COMPOSIO_API_KEY: API_KEY,
    COMPOSIO_BASE_URL: mock.url,
    COMPOSIO_WEBHOOK_SECRET: WEBHOOK_SECRET,
  });
  convex = createConvexCaller(backend.url, backend.adminKey);
});

afterAll(async () => {
  await backend?.stop();
  await mock?.close();

  if (tempDir) rmSync(tempDir, { recursive: true, force: true });
});

const connectionsOf = (userId: string) =>
  convex.value('query', internal.composio.listConnectionsFor, { userId }, z.array(Connection));

const connectLink = (
  userId: string,
  target: { kind: 'toolkit'; toolkit: string } | { kind: 'authConfig'; authConfigId: string }
) =>
  convex.value('action', internal.composio.createConnectLinkFor, { userId, target }, ConnectLink);

const sign = (webhookId: string, timestamp: string, body: string, secret = WEBHOOK_SECRET) =>
  `v1,${createHmac('sha256', secret).update(`${webhookId}.${timestamp}.${body}`).digest('base64')}`;

const nowSeconds = () => String(Math.floor(Date.now() / 1000));

const postWebhook = async (body: string, headers: Record<string, string>) => {
  if (!backend) throw new Error('backend is not running');

  const response = await fetch(`${backend.siteUrl}/composio/webhook`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body,
  });

  return { status: response.status, body: WebhookReply.parse(await response.json()) };
};

const postSignedWebhook = (webhookId: string, body: string, timestamp = nowSeconds()) =>
  postWebhook(body, {
    'webhook-id': webhookId,
    'webhook-timestamp': timestamp,
    'webhook-signature': sign(webhookId, timestamp, body),
  });

const activatedEvent = (eventId: string, connectedAccountId: string, userId: string) =>
  JSON.stringify({
    id: eventId,
    type: 'composio.connected_account.activated',
    timestamp: new Date().toISOString(),
    metadata: {},
    data: {
      id: connectedAccountId,
      user_id: userId,
      status: 'ACTIVE',
      toolkit: { slug: 'github' },
      auth_config: { id: 'ac_github' },
    },
  });

describe('deployment', () => {
  test('pushes @composio/core (V8 and Node actions) and the @composio/convex component', () => {
    expect(deployOutput).toContain('Installed component composio');
    expect(deployOutput).toContain('Deployed Convex functions');
  });
});

describe('@composio/core', () => {
  test('runs in the default V8 runtime with its workerd build and reaches the API', async () => {
    mock.seedAccount('ca_core_v8', {
      userId: 'core',
      status: 'ACTIVE',
      toolkit: 'github',
      authConfigId: 'ac_core',
    });
    const result = await convex.call('action', internal.coreV8.probe, {
      connectedAccountId: 'ca_core_v8',
    });

    if (result.status === 'error') throw new Error(result.errorMessage);

    // Convex warns about promises still pending when an action returns.
    expect(result.logLines.filter(line => /unawaited|dangling/i.test(line))).toEqual([]);
    expect(CoreProbe.parse(result.value)).toEqual({
      supportsFileSystem: false,
      ssrfGuardExports: ['ssrfSafeFetch', 'ssrfSafeFetchWhereSupported'],
      connectedAccountId: 'ca_core_v8',
      status: 'ACTIVE',
    });
    expect(mock.calls).toContainEqual(
      expect.objectContaining({
        method: 'GET',
        path: '/api/v3.1/connected_accounts/ca_core_v8',
        apiKey: API_KEY,
      })
    );
  });

  test('runs in a "use node" action with its Node build', async () => {
    mock.seedAccount('ca_core_node', {
      userId: 'core',
      status: 'ACTIVE',
      toolkit: 'github',
      authConfigId: 'ac_core',
    });
    const probe = await convex.value(
      'action',
      internal.coreNode.probe,
      { connectedAccountId: 'ca_core_node' },
      CoreProbe
    );

    expect(probe).toMatchObject({ supportsFileSystem: true, connectedAccountId: 'ca_core_node' });
    expect(probe.ssrfGuardExports).toContain('isBlockedIp');
  });
});

describe('@composio/convex', () => {
  test('browser-callable functions reject callers without an identity', async () => {
    const result = await convex.call('query', api.composio.listConnections, {}, 'anonymous');

    expect(result).toMatchObject({
      status: 'error',
      errorData: { code: 'UNAUTHENTICATED' },
    });
  });

  test('createConnectLink and syncConnection persist INITIATED, then ACTIVE', async () => {
    const link = await connectLink('user_connect', { kind: 'toolkit', toolkit: 'gmail' });

    expect(link.redirectUrl).toBe(`https://connect.example/${link.connectedAccountId}`);
    expect(mock.calls).toContainEqual(
      expect.objectContaining({
        path: '/api/v3.1/tool_router/session',
        body: expect.objectContaining({ user_id: 'user_connect' }),
      })
    );
    expect(await connectionsOf('user_connect')).toMatchObject([
      { connectedAccountId: link.connectedAccountId, toolkitSlug: 'gmail', status: 'INITIATED' },
    ]);

    mock.activateAccount(link.connectedAccountId);
    const synced = await convex.value(
      'action',
      internal.composio.syncConnectionFor,
      { userId: 'user_connect', connectedAccountId: link.connectedAccountId },
      Connection
    );

    expect(synced.status).toBe('ACTIVE');
    expect(await connectionsOf('user_connect')).toMatchObject([
      { connectedAccountId: link.connectedAccountId, status: 'ACTIVE' },
    ]);
  });

  test('getTools builds Tool Router tools and executes through the session', async () => {
    const run = await convex.value(
      'action',
      internal.composio.runAgentTool,
      { userId: 'user_tools', toolSlug: 'COMPOSIO_SEARCH_TOOLS', input: { queries: [] } },
      AgentToolRun
    );

    expect(run.toolNames).toEqual(META_TOOLS);
    expect(ModelOutput.parse(JSON.parse(run.outputJson))).toEqual({
      successful: true,
      error: null,
      data: SEARCH_TOOL_DATA,
      logId: 'log_1',
    });
  });

  test('getTools caps an oversized tool result below 1 MiB', async () => {
    const run = await convex.value(
      'action',
      internal.composio.runAgentTool,
      { userId: 'user_tools', toolSlug: 'COMPOSIO_MULTI_EXECUTE_TOOL', input: {} },
      AgentToolRun
    );
    const output = ModelOutput.parse(JSON.parse(run.outputJson));

    expect(output).toMatchObject({ successful: true, truncated: true });
    expect(Buffer.byteLength(run.outputJson)).toBeLessThan(ONE_MIB);
  });

  describe('webhook route', () => {
    test('a signed activated event returns 202 and marks the connection ACTIVE; a replay is a duplicate', async () => {
      const userId = 'user_webhook';
      const link = await connectLink(userId, { kind: 'authConfig', authConfigId: 'ac_github' });

      expect(await connectionsOf(userId)).toMatchObject([{ status: 'INITIATED' }]);

      const body = activatedEvent('evt_activated', link.connectedAccountId, userId);

      expect(await postSignedWebhook('msg_activated', body)).toEqual({
        status: 202,
        body: { status: 'accepted' },
      });
      expect(await connectionsOf(userId)).toMatchObject([
        { connectedAccountId: link.connectedAccountId, status: 'ACTIVE' },
      ]);

      expect(await postSignedWebhook('msg_activated', body)).toEqual({
        status: 200,
        body: { status: 'duplicate' },
      });
      const events = await convex.value(
        'query',
        internal.composio.listTriggerEventsFor,
        { userId },
        z.array(z.object({ webhookId: z.string(), eventType: z.string() }))
      );

      expect(events).toMatchObject([
        { webhookId: 'msg_activated', eventType: 'composio.connected_account.activated' },
      ]);
    });

    test('a signed event of an unknown type is ignored with 202', async () => {
      const body = JSON.stringify({
        id: 'evt_future',
        type: 'composio.something.new',
        timestamp: new Date().toISOString(),
        metadata: {},
        data: {},
      });

      expect(await postSignedWebhook('msg_unknown', body)).toEqual({
        status: 202,
        body: { status: 'ignored' },
      });
    });

    test('unsigned, mis-signed, and stale deliveries return 401', async () => {
      const body = activatedEvent('evt_forged', 'ca_forged', 'attacker');
      const unsigned = await postWebhook(body, {});
      const badSignature = await postWebhook(body, {
        'webhook-id': 'msg_forged',
        'webhook-timestamp': nowSeconds(),
        'webhook-signature': sign('msg_forged', nowSeconds(), body, 'whsec_wrong'),
      });
      const staleTimestamp = String(Math.floor(Date.now() / 1000) - 600);
      const stale = await postSignedWebhook('msg_stale', body, staleTimestamp);

      expect([unsigned.status, badSignature.status, stale.status]).toEqual([401, 401, 401]);
      expect(await connectionsOf('attacker')).toEqual([]);
    });
  });

  test('expireStaleConnections and pruneTriggerEvents clean up', async () => {
    const userId = 'user_housekeeping';
    const pending = await connectLink(userId, { kind: 'authConfig', authConfigId: 'ac_github' });
    const active = await connectLink(userId, { kind: 'authConfig', authConfigId: 'ac_github' });

    await postSignedWebhook(
      'msg_housekeeping',
      activatedEvent('evt_hk', active.connectedAccountId, userId)
    );
    await new Promise(resolve => setTimeout(resolve, 20));

    const expired = await convex.value(
      'mutation',
      internal.composio.expireStaleConnections,
      { maxAgeMs: 0 },
      z.object({ expiredCount: z.number(), hasMore: z.boolean() })
    );

    expect(expired.expiredCount).toBeGreaterThanOrEqual(1);
    const rows = await connectionsOf(userId);

    expect(rows.find(row => row.connectedAccountId === pending.connectedAccountId)?.status).toBe(
      'EXPIRED'
    );
    expect(rows.find(row => row.connectedAccountId === active.connectedAccountId)?.status).toBe(
      'ACTIVE'
    );

    const pruned = await convex.value(
      'mutation',
      internal.composio.pruneTriggerEvents,
      { olderThanMs: 0 },
      z.object({ deletedCount: z.number(), hasMore: z.boolean() })
    );

    expect(pruned.deletedCount).toBeGreaterThanOrEqual(1);
    expect(
      await convex.value(
        'query',
        internal.composio.listTriggerEventsFor,
        { userId },
        z.array(z.unknown())
      )
    ).toEqual([]);
  });
});

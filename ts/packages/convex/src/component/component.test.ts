import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  activeTriggerFixture,
  activeTriggerPage,
  connectedAccountFixture,
  mockComposio,
  sessionFixture,
  toolFixture,
} from '../__tests__/mockComposio.js';
import { api, internal } from './_generated/api.js';
import schema from './schema.js';

const modules = import.meta.glob(['./**/*.ts', '!./**/*.test.ts']);
const credentials = { apiKey: 'test_api_key' };

const setup = () => convexTest(schema, modules);

const seedSession = (t: ReturnType<typeof setup>, userId: string, sessionId: string) =>
  t.run(ctx =>
    ctx.db.insert('sessions', {
      userId,
      configKey: 'seeded',
      sessionId,
      createdAt: 1,
      updatedAt: 1,
    })
  );

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T12:00:00.000Z'));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('sessions', () => {
  test('creates a session once per user and config, then reuses it', async () => {
    let created = 0;
    const calls = mockComposio({
      'POST /api/v3.1/tool_router/session': () => ({
        status: 201,
        body: sessionFixture(`trs_${++created}`),
      }),
    });
    const t = setup();
    const first = await t.action(api.sessions.getOrCreateSession, { ...credentials, userId: 'u1' });
    const again = await t.action(api.sessions.getOrCreateSession, { ...credentials, userId: 'u1' });
    const scoped = await t.action(api.sessions.getOrCreateSession, {
      ...credentials,
      userId: 'u1',
      config: { toolkits: ['gmail'] },
    });

    expect(first).toMatchObject({ sessionId: 'trs_1', created: true });
    expect(again).toMatchObject({ sessionId: 'trs_1', created: false });
    expect(scoped).toMatchObject({ sessionId: 'trs_2', created: true });
    expect(scoped.configKey).not.toBe(first.configKey);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.apiKey).toBe('test_api_key');
    expect(calls[1]?.body).toMatchObject({ user_id: 'u1', toolkits: { enable: ['gmail'] } });
  });

  test('key order in the config does not change the session', async () => {
    mockComposio({
      'POST /api/v3.1/tool_router/session': () => ({ status: 201, body: sessionFixture('trs_a') }),
    });
    const t = setup();
    const a = await t.action(api.sessions.getOrCreateSession, {
      ...credentials,
      userId: 'u1',
      config: { toolkits: ['gmail'], manageConnections: true },
    });
    const b = await t.action(api.sessions.getOrCreateSession, {
      ...credentials,
      userId: 'u1',
      config: { manageConnections: true, toolkits: ['gmail'] },
    });

    expect(b).toEqual({ ...a, created: false });
  });

  test('stores only ids, never the API key or MCP headers', async () => {
    mockComposio({
      'POST /api/v3.1/tool_router/session': () => ({ status: 201, body: sessionFixture('trs_x') }),
    });
    const t = setup();

    await t.action(api.sessions.getOrCreateSession, { ...credentials, userId: 'u1' });
    const rows = await t.run(ctx => ctx.db.query('sessions').collect());

    expect(JSON.stringify(rows)).not.toMatch(/test_api_key|x-secret|mcp\.example/);
  });

  test('forceNew and invalidateSession replace the cached session', async () => {
    let created = 0;
    mockComposio({
      'POST /api/v3.1/tool_router/session': () => ({
        status: 201,
        body: sessionFixture(`trs_${++created}`),
      }),
    });
    const t = setup();

    await t.action(api.sessions.getOrCreateSession, { ...credentials, userId: 'u1' });
    const forced = await t.action(api.sessions.getOrCreateSession, {
      ...credentials,
      userId: 'u1',
      forceNew: true,
    });

    expect(forced).toMatchObject({ sessionId: 'trs_2', created: true });
    expect(await t.query(api.sessions.getSession, { userId: 'u1' })).toMatchObject({
      sessionId: 'trs_2',
    });

    expect(await t.mutation(api.sessions.invalidateSession, { userId: 'u1' })).toEqual({
      deletedCount: 1,
    });
    expect(await t.query(api.sessions.getSession, { userId: 'u1' })).toBeNull();
    const fresh = await t.action(api.sessions.getOrCreateSession, { ...credentials, userId: 'u1' });

    expect(fresh).toMatchObject({ sessionId: 'trs_3', created: true });
  });

  test('direct_tools preset turns meta tools off', async () => {
    const calls = mockComposio({
      'POST /api/v3.1/tool_router/session': () => ({ status: 201, body: sessionFixture('trs_d') }),
    });
    const t = setup();

    await t.action(api.sessions.getOrCreateSession, {
      ...credentials,
      userId: 'u1',
      config: { sessionPreset: 'direct_tools', toolkits: ['github'] },
    });
    expect(calls[0]?.body).toMatchObject({
      manage_connections: { enable: false },
      workbench: { enable: false },
      preload: { tools: 'all' },
      search: { enable: false },
      execute: { enable_multi_execute: false },
    });
  });

  test('listSessionTools follows every page and keeps schemas as JSON', async () => {
    mockComposio({
      'GET /api/v3.1/tool_router/session/:id/tools': call => ({
        body:
          call.query.get('cursor') === 'page2'
            ? { items: [toolFixture('B')], total_pages: 2, current_page: 2, total_items: 2 }
            : {
                items: [toolFixture('A')],
                next_cursor: 'page2',
                total_pages: 2,
                current_page: 1,
                total_items: 2,
              },
      }),
    });
    const t = setup();
    const tools = await t.action(api.sessions.listSessionTools, {
      ...credentials,
      sessionId: 'trs_1',
    });

    expect(tools.map(tool => tool.slug)).toEqual(['A', 'B']);
    expect(JSON.parse(tools[0]?.inputParametersJson ?? '')).toHaveProperty('$defs');
  });

  test('executeSessionTool maps all four result types', async () => {
    const results: Record<string, unknown> = {
      OK: { result_type: 'completed', data: { ok: 1 }, error: null, log_id: 'log_1' },
      BAD: { result_type: 'failed', data: {}, error: 'boom', log_id: 'log_2' },
      BLOCK: {
        result_type: 'blocked',
        reason: { type: 'request_blocked', hook_id: 'h1' },
        message: 'nope',
      },
      ASK: { result_type: 'input_required', input_requests: { q: { type: 'elicitation' } } },
    };
    const calls = mockComposio({
      'POST /api/v3.1/tool_router/session/:id/execute': call => ({
        body: results[String(Reflect.get(Object(call.body), 'tool_slug'))],
      }),
    });
    const t = setup();

    await seedSession(t, 'u1', 'trs_1');

    const run = (toolSlug: string) =>
      t.action(api.sessions.executeSessionTool, {
        ...credentials,
        userId: 'u1',
        sessionId: 'trs_1',
        toolSlug,
        argumentsJson: JSON.stringify({ $weird: true }),
      });

    expect(await run('OK')).toEqual({
      resultType: 'completed',
      successful: true,
      error: null,
      dataJson: '{"ok":1}',
      truncated: false,
      logId: 'log_1',
    });
    expect(await run('BAD')).toMatchObject({
      resultType: 'failed',
      successful: false,
      error: 'boom',
    });
    expect(await run('BLOCK')).toMatchObject({
      resultType: 'blocked',
      reason: 'request_blocked',
      message: 'nope',
      logId: null,
    });
    expect(await run('ASK')).toMatchObject({
      resultType: 'input_required',
      requestState: null,
      truncated: false,
    });
    expect(calls[0]?.body).toEqual({
      tool_slug: 'OK',
      arguments: { $weird: true },
      enable_auto_workbench_offload: true,
    });
  });

  test('executeSessionTool caps oversized output below 1 MiB', async () => {
    mockComposio({
      'POST /api/v3.1/tool_router/session/:id/execute': () => ({
        body: {
          result_type: 'completed',
          data: { blob: '€'.repeat(2_000_000) },
          error: null,
          log_id: 'log_big',
        },
      }),
    });
    const t = setup();

    await seedSession(t, 'u1', 'trs_1');
    const result = await t.action(api.sessions.executeSessionTool, {
      ...credentials,
      userId: 'u1',
      sessionId: 'trs_1',
      toolSlug: 'BIG',
      maxOutputChars: 5_000_000,
    });

    expect(result).toMatchObject({ resultType: 'completed', truncated: true });

    if (result.resultType !== 'completed') throw new Error('expected completed');

    expect(new TextEncoder().encode(result.dataJson).byteLength).toBeLessThan(1024 * 1024);
  });

  test('rejects argumentsJson that is not a JSON object', async () => {
    mockComposio({});
    const t = setup();

    await seedSession(t, 'u1', 'trs_1');
    await expect(
      t.action(api.sessions.executeSessionTool, {
        ...credentials,
        userId: 'u1',
        sessionId: 'trs_1',
        toolSlug: 'X',
        argumentsJson: '[1,2]',
      })
    ).rejects.toThrow(/argumentsJson must be a JSON object string/);
  });
});

describe('connections', () => {
  test('createConnectLink with an auth config saves the status retrieved from Composio', async () => {
    const calls = mockComposio({
      'POST /api/v3.1/connected_accounts/link': () => ({
        status: 201,
        body: {
          link_token: 'lt',
          redirect_url: 'https://connect.example/ca_1',
          expires_at: '2026-12-01T13:00:00Z',
          connected_account_id: 'ca_1',
        },
      }),
      'GET /api/v3.1/connected_accounts/ca_1': () => ({
        body: connectedAccountFixture('ca_1', 'u1', { status: 'ACTIVE', toolkit: 'gmail' }),
      }),
    });
    const t = setup();
    const link = await t.action(api.connections.createConnectLink, {
      ...credentials,
      userId: 'u1',
      callbackUrl: 'https://app.example/done',
      target: { kind: 'authConfig', authConfigId: 'ac_1' },
    });

    expect(link).toEqual({
      connectedAccountId: 'ca_1',
      redirectUrl: 'https://connect.example/ca_1',
      status: 'ACTIVE',
    });
    expect(calls[0]?.body).toEqual({
      auth_config_id: 'ac_1',
      user_id: 'u1',
      callback_url: 'https://app.example/done',
    });
    expect(await t.query(api.connections.listConnections, { userId: 'u1' })).toMatchObject([
      {
        connectedAccountId: 'ca_1',
        toolkitSlug: 'gmail',
        authConfigId: 'ac_1',
        status: 'ACTIVE',
      },
    ]);
  });

  test('createConnectLink with a toolkit links through the cached session', async () => {
    const calls = mockComposio({
      'POST /api/v3.1/tool_router/session': () => ({ status: 201, body: sessionFixture('trs_9') }),
      'POST /api/v3.1/tool_router/session/trs_9/link': () => ({
        status: 201,
        body: {
          link_token: 'lt',
          redirect_url: 'https://connect.example/ca_2',
          connected_account_id: 'ca_2',
        },
      }),
      'GET /api/v3.1/connected_accounts/ca_2': () => ({
        body: connectedAccountFixture('ca_2', 'u1', {
          status: 'INITIATED',
          toolkit: 'github',
          authConfigId: 'ac_gh',
        }),
      }),
    });
    const t = setup();
    const link = await t.action(api.connections.createConnectLink, {
      ...credentials,
      userId: 'u1',
      target: { kind: 'toolkit', toolkit: 'github' },
    });

    expect(link.connectedAccountId).toBe('ca_2');
    expect(calls.map(call => `${call.method} ${call.path}`)).toEqual([
      'POST /api/v3.1/tool_router/session',
      'POST /api/v3.1/tool_router/session/trs_9/link',
      'GET /api/v3.1/connected_accounts/ca_2',
    ]);
    expect(
      await t.query(api.connections.listConnections, { userId: 'u1', toolkitSlug: 'github' })
    ).toMatchObject([{ connectedAccountId: 'ca_2', authConfigId: 'ac_gh', status: 'INITIATED' }]);
  });

  test('createConnectLink rejects a sessionId belonging to another user', async () => {
    mockComposio({
      'POST /api/v3.1/tool_router/session': () => ({ status: 201, body: sessionFixture('trs_u2') }),
      'GET /api/v3.1/tool_router/session/trs_ext': () => ({
        body: { ...sessionFixture('trs_ext'), config: { user_id: 'u2' } },
      }),
    });
    const t = setup();

    await t.action(api.sessions.getOrCreateSession, { ...credentials, userId: 'u2' });
    await expect(
      t.action(api.connections.createConnectLink, {
        ...credentials,
        userId: 'u1',
        target: { kind: 'toolkit', toolkit: 'github', sessionId: 'trs_u2' },
      })
    ).rejects.toThrow(/different user/);
    await expect(
      t.action(api.connections.createConnectLink, {
        ...credentials,
        userId: 'u1',
        target: { kind: 'toolkit', toolkit: 'github', sessionId: 'trs_ext' },
      })
    ).rejects.toThrow(/different user/);
  });
});

describe('connection ownership', () => {
  test('syncConnection trusts the API and rejects another user', async () => {
    mockComposio({
      'GET /api/v3.1/connected_accounts/ca_1': () => ({
        body: connectedAccountFixture('ca_1', 'u1', { status: 'ACTIVE' }),
      }),
      'GET /api/v3.1/connected_accounts/ca_evil': () => ({
        body: connectedAccountFixture('ca_evil', 'someone_else'),
      }),
    });
    const t = setup();
    const synced = await t.action(api.connections.syncConnection, {
      ...credentials,
      userId: 'u1',
      connectedAccountId: 'ca_1',
    });

    expect(synced).toMatchObject({ connectedAccountId: 'ca_1', userId: 'u1', status: 'ACTIVE' });
    await expect(
      t.action(api.connections.syncConnection, {
        ...credentials,
        userId: 'u1',
        connectedAccountId: 'ca_evil',
      })
    ).rejects.toThrow(/different user/);
    expect(await t.query(api.connections.listConnections, { userId: 'u1' })).toHaveLength(1);
  });

  test('syncConnection verifies ownership when the API omits user_id', async () => {
    const account = { ...connectedAccountFixture('ca_shared', 'owner'), user_id: undefined };
    const calls = mockComposio({
      'GET /api/v3.1/connected_accounts/ca_shared': () => ({ body: account }),
      'GET /api/v3.1/connected_accounts': call => ({
        body: { items: call.query.get('user_ids') === 'owner' ? [account] : [] },
      }),
    });
    const t = setup();

    const sync = (userId: string) =>
      t.action(api.connections.syncConnection, {
        ...credentials,
        userId,
        connectedAccountId: account.id,
      });

    await expect(sync('other')).rejects.toThrow(/different user/);
    await expect(sync('owner,other')).rejects.toThrow(/single user ID/);
    await expect(sync('owner')).resolves.toMatchObject({
      userId: 'owner',
      connectedAccountId: account.id,
    });
    expect(Object.fromEntries(calls.at(-1)!.query)).toMatchObject({
      user_ids: 'owner',
      connected_account_ids: account.id,
      account_type: 'ALL',
    });
  });
});

describe('connection sync and lifecycle', () => {
  test('syncUserConnections reconciles private and shared accounts', async () => {
    const calls = mockComposio({
      'GET /api/v3.1/connected_accounts': call => ({
        body: call.query.has('cursor')
          ? {
              items:
                call.query.get('account_type') === 'ALL'
                  ? [
                      {
                        ...connectedAccountFixture('ca_shared', 'u1'),
                        user_id: undefined,
                        experimental: { account_type: 'SHARED' },
                      },
                    ]
                  : [],
            }
          : {
              items: [
                connectedAccountFixture('ca_a', 'u1', { status: 'ACTIVE' }),
                connectedAccountFixture('ca_b', 'u1', { status: 'EXPIRED', toolkit: 'slack' }),
              ],
              next_cursor: 'page_2',
            },
      }),
    });
    const t = setup();

    await t.run(async ctx => {
      const base = { userId: 'u1', toolkitSlug: 'gmail', createdAt: 1, updatedAt: 1, stateAsOf: 1 };

      await ctx.db.insert('connectedAccounts', {
        ...base,
        connectedAccountId: 'ca_gone',
        status: 'ACTIVE',
      });
      await ctx.db.insert('connectedAccounts', {
        ...base,
        connectedAccountId: 'ca_pending',
        status: 'INITIATED',
      });
      await ctx.db.insert('connectedAccounts', {
        ...base,
        connectedAccountId: 'ca_shared',
        status: 'ACTIVE',
      });
    });
    const result = await t.action(api.connections.syncUserConnections, {
      ...credentials,
      userId: 'u1',
    });

    expect(result.removedCount).toBe(1);
    expect(calls.map(call => Object.fromEntries(call.query))).toEqual([
      { user_ids: 'u1', account_type: 'ALL' },
      { user_ids: 'u1', cursor: 'page_2', account_type: 'ALL' },
    ]);
    const rows = await t.query(api.connections.listConnections, { userId: 'u1' });

    expect(rows.map(row => `${row.connectedAccountId}:${row.status}`).sort()).toEqual([
      'ca_a:ACTIVE',
      'ca_b:EXPIRED',
      'ca_pending:INITIATED',
      'ca_shared:ACTIVE',
    ]);
    expect(
      await t.query(api.connections.listConnections, { userId: 'u1', status: 'EXPIRED' })
    ).toMatchObject([{ connectedAccountId: 'ca_b', toolkitSlug: 'slack' }]);
  });

  test('reconciling a stale API snapshot preserves newer webhook updates', async () => {
    const t = setup();

    mockComposio({
      'GET /api/v3.1/connected_accounts': async () => {
        const stalePage = [connectedAccountFixture('ca_changed', 'u1', { status: 'EXPIRED' })];

        vi.setSystemTime(Date.now() + 1000);

        for (const connectedAccountId of ['ca_changed', 'ca_added']) {
          await t.mutation(api.webhooks.recordWebhookEvent, {
            webhookId: `msg_${connectedAccountId}`,
            eventType: 'composio.connected_account.activated',
            userId: 'u1',
            connectedAccountId,
            toolkitSlug: 'gmail',
            eventTimestampMs: Date.now(),
            payloadJson: '{}',
          });
        }

        return { body: { items: stalePage } };
      },
    });

    const result = await t.action(api.connections.syncUserConnections, {
      ...credentials,
      userId: 'u1',
    });

    expect(result.removedCount).toBe(0);
    expect(await t.query(api.connections.listConnections, { userId: 'u1' })).toMatchObject([
      { connectedAccountId: 'ca_changed', status: 'ACTIVE' },
      { connectedAccountId: 'ca_added', status: 'ACTIVE' },
    ]);
  });

  test('creating a link returns the status recorded by a newer activation', async () => {
    const t = setup();

    mockComposio({
      'POST /api/v3.1/connected_accounts/link': () => ({
        body: {
          link_token: 'lt',
          redirect_url: 'https://connect.example/ca_1',
          connected_account_id: 'ca_1',
        },
      }),
      'GET /api/v3.1/connected_accounts/ca_1': async () => {
        vi.setSystemTime(Date.now() + 1000);
        await t.mutation(api.webhooks.recordWebhookEvent, {
          webhookId: 'msg_early_activation',
          eventType: 'composio.connected_account.activated',
          userId: 'u1',
          connectedAccountId: 'ca_1',
          toolkitSlug: 'gmail',
          eventTimestampMs: Date.now(),
          payloadJson: '{}',
        });
        return { body: connectedAccountFixture('ca_1', 'u1', { status: 'INITIATED' }) };
      },
    });

    const link = await t.action(api.connections.createConnectLink, {
      ...credentials,
      userId: 'u1',
      target: { kind: 'authConfig', authConfigId: 'ac_1' },
    });

    expect(link.status).toBe('ACTIVE');
    expect(await t.query(api.connections.listConnections, { userId: 'u1' })).toMatchObject([
      { connectedAccountId: 'ca_1', status: 'ACTIVE' },
    ]);
  });

  test('disconnectAccount checks ownership before deleting', async () => {
    const calls = mockComposio({
      'DELETE /api/v3.1/connected_accounts/:id': () => ({ body: { success: true } }),
      'GET /api/v3.1/connected_accounts/ca_remote': () => ({
        body: connectedAccountFixture('ca_remote', 'other_user'),
      }),
    });
    const t = setup();

    await t.run(async ctx => {
      const base = {
        toolkitSlug: 'gmail',
        status: 'ACTIVE',
        createdAt: 1,
        updatedAt: 1,
        stateAsOf: 1,
      };

      await ctx.db.insert('connectedAccounts', {
        ...base,
        userId: 'u1',
        connectedAccountId: 'ca_mine',
      });
      await ctx.db.insert('connectedAccounts', {
        ...base,
        userId: 'u2',
        connectedAccountId: 'ca_theirs',
      });
    });

    await expect(
      t.action(api.connections.disconnectAccount, {
        ...credentials,
        userId: 'u1',
        connectedAccountId: 'ca_theirs',
      })
    ).rejects.toThrow(/different user/);
    await expect(
      t.action(api.connections.disconnectAccount, {
        ...credentials,
        userId: 'u1',
        connectedAccountId: 'ca_remote',
      })
    ).rejects.toThrow(/different user/);
    expect(calls.filter(call => call.method === 'DELETE')).toHaveLength(0);

    const result = await t.action(api.connections.disconnectAccount, {
      ...credentials,
      userId: 'u1',
      connectedAccountId: 'ca_mine',
      revokeOnDelete: true,
    });

    expect(result).toEqual({ success: true, revokeJobId: null });
    const deleteCall = calls.find(call => call.method === 'DELETE');

    expect(deleteCall?.path).toBe('/api/v3.1/connected_accounts/ca_mine');
    expect(deleteCall?.query.get('revoke_on_delete')).toBe('true');
    expect(await t.query(api.connections.listConnections, { userId: 'u1' })).toMatchObject([
      { connectedAccountId: 'ca_mine', status: 'REVOKED' },
    ]);
  });

  test('expireStaleConnections expires pending flows older than 10 minutes', async () => {
    const t = setup();
    const now = Date.now();

    await t.run(async ctx => {
      const row = (id: string, status: string, ageMs: number) =>
        ctx.db.insert('connectedAccounts', {
          userId: 'u1',
          connectedAccountId: id,
          toolkitSlug: 'gmail',
          status,
          createdAt: now - ageMs,
          updatedAt: now - ageMs,
          stateAsOf: now - ageMs,
        });

      await row('old_initiated', 'INITIATED', 11 * 60_000);
      await row('old_initializing', 'INITIALIZING', 30 * 60_000);
      await row('fresh_initiated', 'INITIATED', 9 * 60_000);
      await row('old_active', 'ACTIVE', 60 * 60_000);
    });
    expect(await t.mutation(api.connections.expireStaleConnections, {})).toEqual({
      expiredCount: 2,
      hasMore: false,
    });
    const rows = await t.query(api.connections.listConnections, { userId: 'u1' });

    expect(Object.fromEntries(rows.map(row => [row.connectedAccountId, row.status]))).toEqual({
      old_initiated: 'EXPIRED',
      old_initializing: 'EXPIRED',
      fresh_initiated: 'INITIATED',
      old_active: 'ACTIVE',
    });
  });
});

describe('connection sync races', () => {
  test('a newer API snapshot wins over an older one that saved first', async () => {
    const t = setup();
    const account = { userId: 'u1', connectedAccountId: 'ca_1', toolkitSlug: 'gmail' };
    const olderStartedAt = Date.now();

    vi.setSystemTime(olderStartedAt + 2000);
    await t.mutation(internal.connections.upsertConnection, {
      ...account,
      status: 'INITIATED',
      snapshotStartedAt: olderStartedAt,
    });
    await t.mutation(internal.connections.upsertConnection, {
      ...account,
      status: 'ACTIVE',
      snapshotStartedAt: olderStartedAt + 1000,
    });
    expect(await t.query(api.connections.listConnections, { userId: 'u1' })).toMatchObject([
      { connectedAccountId: 'ca_1', status: 'ACTIVE' },
    ]);
  });

  test('a sync that started before a local removal does not recreate the account', async () => {
    const t = setup();

    await t.run(ctx =>
      ctx.db.insert('connectedAccounts', {
        userId: 'u1',
        connectedAccountId: 'ca_1',
        toolkitSlug: 'gmail',
        status: 'ACTIVE',
        createdAt: 1,
        updatedAt: 1,
        stateAsOf: 1,
      })
    );
    mockComposio({
      'DELETE /api/v3.1/connected_accounts/ca_1': () => ({ body: { success: true } }),
      'GET /api/v3.1/connected_accounts': async () => {
        vi.setSystemTime(Date.now() + 1000);
        await t.action(api.connections.disconnectAccount, {
          ...credentials,
          userId: 'u1',
          connectedAccountId: 'ca_1',
          deleteLocal: true,
        });
        return { body: { items: [connectedAccountFixture('ca_1', 'u1')] } };
      },
      'GET /api/v3.1/connected_accounts/ca_1': () => ({
        body: connectedAccountFixture('ca_1', 'u1'),
      }),
    });

    const synced = await t.action(api.connections.syncUserConnections, {
      ...credentials,
      userId: 'u1',
    });

    expect(synced.connections).toEqual([]);
    expect(await t.query(api.connections.listConnections, { userId: 'u1' })).toEqual([]);

    vi.setSystemTime(Date.now() + 1000);
    const later = await t.action(api.connections.syncConnection, {
      ...credentials,
      userId: 'u1',
      connectedAccountId: 'ca_1',
    });

    expect(later).toMatchObject({ connectedAccountId: 'ca_1', status: 'ACTIVE' });
  });
});

test.each([
  { source: 'the local sweep', withWebhook: false, expected: 'ACTIVE' },
  { source: 'a newer webhook', withWebhook: true, expected: 'EXPIRED' },
])(
  'syncConnection returns $expected after expiry by $source during the fetch',
  async ({ withWebhook, expected }) => {
    const t = setup();
    const connectedAccountId = 'ca_raced';
    const userId = 'u1';
    const createdAt = Date.now() - 15 * 60_000;

    await t.run(ctx =>
      ctx.db.insert('connectedAccounts', {
        userId,
        connectedAccountId,
        toolkitSlug: 'gmail',
        status: 'INITIATED',
        createdAt,
        updatedAt: createdAt,
        stateAsOf: createdAt,
      })
    );
    mockComposio({
      'GET /api/v3.1/connected_accounts/ca_raced': async () => {
        vi.setSystemTime(Date.now() + 1000);
        expect(await t.mutation(api.connections.expireStaleConnections, {})).toMatchObject({
          expiredCount: 1,
        });

        if (withWebhook) {
          await t.mutation(api.webhooks.recordWebhookEvent, {
            webhookId: 'msg_expired',
            eventType: 'composio.connected_account.expired',
            connectedAccountId,
            payloadJson: '{}',
            eventTimestampMs: Date.now(),
          });
        }

        return { body: connectedAccountFixture(connectedAccountId, userId, { status: 'ACTIVE' }) };
      },
    });
    const result = await t.action(api.connections.syncConnection, {
      ...credentials,
      userId,
      connectedAccountId,
    });

    expect(result.status).toBe(expected);
    expect(await t.query(api.connections.listConnections, { userId })).toMatchObject([
      { connectedAccountId, status: expected },
    ]);
  }
);

describe('direct tools', () => {
  test('listTools, getTool, and executeTool', async () => {
    const calls = mockComposio({
      'GET /api/v3.1/tools': () => ({
        body: {
          items: [toolFixture('GMAIL_SEND', 'gmail')],
          next_cursor: 'c2',
          total_pages: 2,
          current_page: 1,
          total_items: 2,
        },
      }),
      'GET /api/v3.1/tools/GMAIL_SEND': () => ({ body: toolFixture('GMAIL_SEND', 'gmail') }),
      'GET /api/v3.1/connected_accounts/ca_1': () => ({
        body: connectedAccountFixture('ca_1', 'u1'),
      }),
      'POST /api/v3.1/tools/execute/GMAIL_SEND': () => ({
        body: { data: { id: 'm1' }, error: null, successful: true, log_id: 'log_e' },
      }),
    });
    const t = setup();
    const page = await t.action(api.tools.listTools, {
      ...credentials,
      toolkitSlug: 'gmail',
      limit: 1,
    });

    expect(page).toMatchObject({
      items: [{ slug: 'GMAIL_SEND', toolkitSlug: 'gmail' }],
      nextCursor: 'c2',
    });
    expect(calls[0]?.query.get('toolkit_slug')).toBe('gmail');

    const tool = await t.action(api.tools.getTool, { ...credentials, toolSlug: 'GMAIL_SEND' });

    expect(tool).toMatchObject({ slug: 'GMAIL_SEND', version: '1', noAuth: false });

    const result = await t.action(api.tools.executeTool, {
      ...credentials,
      toolSlug: 'GMAIL_SEND',
      userId: 'u1',
      connectedAccountId: 'ca_1',
      argumentsJson: '{"to":"a@b.c"}',
      version: '20261201_00',
    });

    expect(result).toEqual({
      successful: true,
      error: null,
      dataJson: '{"id":"m1"}',
      truncated: false,
      logId: 'log_e',
    });
    expect(calls[3]?.body).toEqual({
      user_id: 'u1',
      connected_account_id: 'ca_1',
      arguments: { to: 'a@b.c' },
      version: '20261201_00',
    });
  });

  test('executeTool truncates output to maxOutputChars', async () => {
    mockComposio({
      'POST /api/v3.1/tools/execute/BIG': () => ({
        body: { data: { blob: 'x'.repeat(10_000) }, error: null, successful: true },
      }),
    });
    const t = setup();
    const result = await t.action(api.tools.executeTool, {
      ...credentials,
      toolSlug: 'BIG',
      maxOutputChars: 100,
    });

    expect(result.truncated).toBe(true);
    expect(result.dataJson).toHaveLength(100);
  });

  test('executeTool requires the owner of a connectedAccountId', async () => {
    const calls = mockComposio({});
    const t = setup();

    await expect(
      t.action(api.tools.executeTool, {
        ...credentials,
        toolSlug: 'GMAIL_SEND_EMAIL',
        connectedAccountId: 'ca_u2',
      })
    ).rejects.toThrow(/requires the userId/);
    expect(calls).toHaveLength(0);
  });
});

describe('triggers', () => {
  test('manages trigger types and instances', async () => {
    const calls = mockComposio({
      'GET /api/v3.1/triggers_types': () => ({
        body: {
          items: [
            {
              slug: 'GMAIL_NEW_MESSAGE',
              name: 'New message',
              description: 'd',
              instructions: 'i',
              type: 'poll',
              types: ['poll'],
              toolkit: { slug: 'gmail', name: 'Gmail', logo: '' },
              config: { $schema: 'x', properties: {} },
              payload: {},
              version: '1',
            },
          ],
          total_pages: 1,
          current_page: 1,
          total_items: 1,
        },
      }),
      'POST /api/v3.1/trigger_instances/GMAIL_NEW_MESSAGE/upsert': () => ({
        body: { trigger_id: 'ti_1', type: 'poll', fallback_reason: null, polling_interval: 60 },
      }),
      'GET /api/v3.1/trigger_instances/active': () => ({
        body: activeTriggerPage([activeTriggerFixture('ti_1', 'u1')]),
      }),
      'GET /api/v3.1/connected_accounts/ca_1': () => ({
        body: connectedAccountFixture('ca_1', 'u1'),
      }),
      'PATCH /api/v3.1/trigger_instances/manage/ti_1': () => ({ body: { status: 'success' } }),
      'DELETE /api/v3.1/trigger_instances/manage/ti_1': () => ({ body: { trigger_id: 'ti_1' } }),
    });
    const t = setup();
    const types = await t.action(api.triggers.listTriggerTypes, {
      ...credentials,
      toolkitSlugs: ['gmail'],
    });

    expect(types.items[0]).toMatchObject({ slug: 'GMAIL_NEW_MESSAGE', toolkitSlug: 'gmail' });
    expect(JSON.parse(types.items[0]?.configJson ?? '')).toHaveProperty('$schema');

    expect(
      await t.action(api.triggers.createTrigger, {
        ...credentials,
        slug: 'GMAIL_NEW_MESSAGE',
        userId: 'u1',
        connectedAccountId: 'ca_1',
        triggerConfigJson: '{"labelIds":["INBOX"]}',
      })
    ).toEqual({ triggerId: 'ti_1', type: 'poll', fallbackReason: null, pollingInterval: 60 });
    expect(calls.find(call => call.path.endsWith('/upsert'))?.body).toEqual({
      user_id: 'u1',
      connected_account_id: 'ca_1',
      trigger_config: { labelIds: ['INBOX'] },
    });

    const active = await t.action(api.triggers.listActiveTriggers, {
      ...credentials,
      userIds: ['u1'],
    });

    expect(active.items).toMatchObject([
      { triggerId: 'ti_1', triggerSlug: 'GMAIL_NEW_MESSAGE', userId: 'u1' },
    ]);

    expect(
      await t.action(api.triggers.disableTrigger, {
        ...credentials,
        userId: 'u1',
        triggerId: 'ti_1',
      })
    ).toEqual({
      triggerId: 'ti_1',
      status: 'disable',
    });
    expect(
      await t.action(api.triggers.enableTrigger, {
        ...credentials,
        userId: 'u1',
        triggerId: 'ti_1',
      })
    ).toEqual({
      triggerId: 'ti_1',
      status: 'enable',
    });
    expect(calls.filter(call => call.method === 'PATCH').map(call => call.body)).toEqual([
      { status: 'disable' },
      { status: 'enable' },
    ]);
    expect(
      await t.action(api.triggers.deleteTrigger, {
        ...credentials,
        userId: 'u1',
        triggerId: 'ti_1',
      })
    ).toEqual({
      triggerId: 'ti_1',
    });
  });

  test('surfaces Composio API errors as ConvexError data', async () => {
    mockComposio({
      'GET /api/v3.1/trigger_instances/active': () => ({
        body: activeTriggerPage([activeTriggerFixture('ti_x', 'u1')]),
      }),
      'DELETE /api/v3.1/trigger_instances/manage/:id': () => ({
        status: 400,
        body: { error: { message: 'bad trigger' } },
      }),
    });
    const t = setup();

    await expect(
      t.action(api.triggers.deleteTrigger, { ...credentials, userId: 'u1', triggerId: 'ti_x' })
    ).rejects.toThrow(/COMPOSIO_API_ERROR/);
  });

  test("rejects managing another user's trigger or account", async () => {
    const calls = mockComposio({
      'GET /api/v3.1/trigger_instances/active': () => ({
        body: activeTriggerPage([activeTriggerFixture('ti_u2', 'u2')]),
      }),
      'GET /api/v3.1/connected_accounts/ca_u2': () => ({
        body: connectedAccountFixture('ca_u2', 'u2'),
      }),
    });
    const t = setup();
    const target = { ...credentials, userId: 'u1', triggerId: 'ti_u2' };

    await expect(t.action(api.triggers.disableTrigger, target)).rejects.toThrow(/different user/);
    await expect(t.action(api.triggers.enableTrigger, target)).rejects.toThrow(/different user/);
    await expect(t.action(api.triggers.deleteTrigger, target)).rejects.toThrow(/different user/);
    await expect(
      t.action(api.triggers.createTrigger, {
        ...credentials,
        slug: 'GMAIL_NEW_MESSAGE',
        userId: 'u1',
        connectedAccountId: 'ca_u2',
      })
    ).rejects.toThrow(/different user/);
    expect(calls.map(call => call.method)).toEqual(['GET', 'GET', 'GET', 'GET']);
  });
});

test('does not retry direct or session tool execution after a 503', async () => {
  const unavailable = () => ({ status: 503, body: { error: { message: 'unavailable' } } });

  const calls = mockComposio({
    'POST /api/v3.1/tools/execute/FIXTURE': unavailable,
    'POST /api/v3.1/tool_router/session/trs_1/execute': unavailable,
  });
  const t = setup();

  await seedSession(t, 'u1', 'trs_1');

  await expect(
    t.action(api.tools.executeTool, { ...credentials, toolSlug: 'FIXTURE' })
  ).rejects.toThrow(/COMPOSIO_API_ERROR/);
  await expect(
    t.action(api.sessions.executeSessionTool, {
      ...credentials,
      userId: 'u1',
      toolSlug: 'FIXTURE',
      sessionId: 'trs_1',
    })
  ).rejects.toThrow(/COMPOSIO_API_ERROR/);
  expect(calls.map(call => call.path)).toEqual([
    '/api/v3.1/tools/execute/FIXTURE',
    '/api/v3.1/tool_router/session/trs_1/execute',
  ]);
});

describe('webhook events', () => {
  test('recordWebhookEvent deduplicates by webhook id and truncates payloads', async () => {
    const t = setup();
    const first = await t.mutation(api.webhooks.recordWebhookEvent, {
      webhookId: 'msg_1',
      eventType: 'composio.trigger.message',
      userId: 'u1',
      payloadJson: 'x'.repeat(500),
      maxPayloadChars: 100,
    });
    const second = await t.mutation(api.webhooks.recordWebhookEvent, {
      webhookId: 'msg_1',
      eventType: 'composio.trigger.message',
      userId: 'u1',
      payloadJson: '{}',
    });

    expect(first.status).toBe('claimed');
    expect(second).toEqual({ status: 'inFlight' });
    const events = await t.query(api.webhooks.listTriggerEvents, { userId: 'u1' });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ truncated: true });
    expect(events[0]?.payloadJson).toHaveLength(100);
  });

  test('reclaims an unfinished webhook after its claim lease expires', async () => {
    const t = setup();
    const expiredClaim = Date.now() - 120_000;
    const id = await t.run(ctx =>
      ctx.db.insert('triggerEvents', {
        webhookId: 'msg_crashed',
        eventType: 'composio.trigger.message',
        payloadJson: '{}',
        truncated: false,
        receivedAt: expiredClaim,
        claimedAt: expiredClaim,
      })
    );
    const reclaimed = await t.mutation(api.webhooks.recordWebhookEvent, {
      webhookId: 'msg_crashed',
      eventType: 'composio.trigger.message',
      payloadJson: '{}',
    });

    expect(reclaimed).toEqual({ status: 'claimed', eventId: id, claimedAt: Date.now() });

    if (reclaimed.status !== 'claimed') throw new Error('expected a reclaimed event');

    const oldClaim = { eventId: id, claimedAt: expiredClaim };

    expect(await t.mutation(api.webhooks.completeWebhookEvent, oldClaim)).toBe(false);
    await t.mutation(api.webhooks.releaseWebhookEvent, oldClaim);
    expect(
      await t.mutation(api.webhooks.completeWebhookEvent, {
        eventId: id,
        claimedAt: reclaimed.claimedAt,
      })
    ).toBe(true);
    const afterComplete = await t.mutation(api.webhooks.recordWebhookEvent, {
      webhookId: 'msg_crashed',
      eventType: 'composio.trigger.message',
      payloadJson: '{}',
    });

    expect(afterComplete).toEqual({ status: 'completed' });
  });

  test('executeSessionTool and executeTool reject cross-user ownership mismatches', async () => {
    mockComposio({
      'POST /api/v3.1/tool_router/session': () => ({ status: 201, body: sessionFixture('trs_u2') }),
      'GET /api/v3.1/connected_accounts/ca_u2': () => ({
        body: connectedAccountFixture('ca_u2', 'u2'),
      }),
    });
    const t = setup();

    await t.action(api.sessions.getOrCreateSession, { ...credentials, userId: 'u2' });
    await expect(
      t.action(api.sessions.executeSessionTool, {
        ...credentials,
        sessionId: 'trs_u2',
        userId: 'u1',
        toolSlug: 'COMPOSIO_SEARCH_TOOLS',
      })
    ).rejects.toThrow(/different user/);
    await expect(
      t.action(api.tools.executeTool, {
        ...credentials,
        toolSlug: 'GMAIL_SEND_EMAIL',
        userId: 'u1',
        connectedAccountId: 'ca_u2',
      })
    ).rejects.toThrow(/different user/);
  });

  test('activation webhook still activates a row marked EXPIRED by local sweep', async () => {
    const t = setup();
    const now = Date.now();

    await t.run(ctx =>
      ctx.db.insert('connectedAccounts', {
        userId: 'u1',
        connectedAccountId: 'ca_raced',
        toolkitSlug: 'gmail',
        status: 'INITIATED',
        createdAt: now - 15 * 60_000,
        updatedAt: now - 15 * 60_000,
        stateAsOf: now - 15 * 60_000,
      })
    );
    await t.mutation(api.connections.expireStaleConnections, {});
    const webhookResult = await t.mutation(api.webhooks.recordWebhookEvent, {
      webhookId: 'msg_raced_act',
      eventType: 'composio.connected_account.activated',
      userId: 'u1',
      connectedAccountId: 'ca_raced',
      toolkitSlug: 'gmail',
      payloadJson: '{}',
      eventTimestampMs: now - 60_000,
    });

    expect(webhookResult.status).toBe('claimed');
    expect(await t.query(api.connections.listConnections, { userId: 'u1' })).toMatchObject([
      { connectedAccountId: 'ca_raced', status: 'ACTIVE' },
    ]);
  });

  test('expiration of an unknown account prevents an older activation from reviving it', async () => {
    const t = setup();
    const identity = {
      userId: 'u1',
      toolkitSlug: 'gmail',
      connectedAccountId: 'ca_unknown',
      payloadJson: '{}',
    };

    await t.mutation(api.webhooks.recordWebhookEvent, {
      ...identity,
      webhookId: 'msg_expired_first',
      eventType: 'composio.connected_account.expired',
      eventTimestampMs: Date.now() - 1000,
    });
    const activation = await t.mutation(api.webhooks.recordWebhookEvent, {
      ...identity,
      webhookId: 'msg_activated_older',
      eventType: 'composio.connected_account.activated',
      eventTimestampMs: Date.now() - 2000,
    });

    expect(activation.status).toBe('stale');
    expect(await t.query(api.connections.listConnections, { userId: 'u1' })).toMatchObject([
      { connectedAccountId: 'ca_unknown', status: 'EXPIRED' },
    ]);
  });

  test('pruneTriggerEvents deletes old events in bounded batches', async () => {
    const t = setup();

    await t.run(async ctx => {
      for (let i = 0; i < 5; i++) {
        await ctx.db.insert('triggerEvents', {
          webhookId: `old_${i}`,
          eventType: 'composio.trigger.message',
          payloadJson: '{}',
          truncated: false,
          receivedAt: Date.now() - 10 * 24 * 60 * 60 * 1000,
        });
      }

      await ctx.db.insert('triggerEvents', {
        webhookId: 'new',
        eventType: 'composio.trigger.message',
        payloadJson: '{}',
        truncated: false,
        receivedAt: Date.now(),
      });
    });
    expect(await t.mutation(api.webhooks.pruneTriggerEvents, { batchSize: 3 })).toEqual({
      deletedCount: 3,
      hasMore: true,
    });
    expect(await t.mutation(api.webhooks.pruneTriggerEvents, { batchSize: 3 })).toEqual({
      deletedCount: 2,
      hasMore: false,
    });
    const left = await t.run(ctx => ctx.db.query('triggerEvents').collect());

    expect(left.map(event => event.webhookId)).toEqual(['new']);
  });
});

describe('webhook ordering', () => {
  test('a failed delivery retried after a newer account event still runs its handlers', async () => {
    const t = setup();
    const event = {
      userId: 'u1',
      toolkitSlug: 'gmail',
      connectedAccountId: 'ca_1',
      payloadJson: '{}',
    };
    const activation = {
      ...event,
      webhookId: 'msg_activated',
      eventType: 'composio.connected_account.activated',
      eventTimestampMs: Date.now() - 2000,
    };
    const first = await t.mutation(api.webhooks.recordWebhookEvent, activation);

    if (first.status !== 'claimed') throw new Error('expected a claim');

    await t.mutation(api.webhooks.releaseWebhookEvent, {
      eventId: first.eventId,
      claimedAt: first.claimedAt,
    });

    const expiry = await t.mutation(api.webhooks.recordWebhookEvent, {
      ...event,
      webhookId: 'msg_expired',
      eventType: 'composio.connected_account.expired',
      eventTimestampMs: Date.now() - 1000,
    });

    if (expiry.status !== 'claimed') throw new Error('expected a claim');

    expect(
      await t.mutation(api.webhooks.completeWebhookEvent, {
        eventId: expiry.eventId,
        claimedAt: expiry.claimedAt,
      })
    ).toBe(true);

    const retry = await t.mutation(api.webhooks.recordWebhookEvent, activation);

    expect(retry).toMatchObject({ status: 'claimed', eventId: first.eventId });
    expect(await t.query(api.connections.listConnections, { userId: 'u1' })).toMatchObject([
      { connectedAccountId: 'ca_1', status: 'EXPIRED' },
    ]);
  });

  test('an activation that arrives during a sync wins even with a skewed event clock', async () => {
    const t = setup();

    mockComposio({
      'GET /api/v3.1/connected_accounts/ca_1': async () => {
        const syncStartedAt = Date.now();

        vi.setSystemTime(syncStartedAt + 1000);
        await t.mutation(api.webhooks.recordWebhookEvent, {
          webhookId: 'msg_skewed_activation',
          eventType: 'composio.connected_account.activated',
          userId: 'u1',
          connectedAccountId: 'ca_1',
          toolkitSlug: 'gmail',
          eventTimestampMs: syncStartedAt - 5000,
          payloadJson: '{}',
        });
        return { body: connectedAccountFixture('ca_1', 'u1', { status: 'INITIATED' }) };
      },
    });
    const synced = await t.action(api.connections.syncConnection, {
      ...credentials,
      userId: 'u1',
      connectedAccountId: 'ca_1',
    });

    expect(synced.status).toBe('ACTIVE');
  });

  test('a sync that finds a disconnected account again lets webhooks update it', async () => {
    mockComposio({
      'DELETE /api/v3.1/connected_accounts/ca_1': () => ({ body: { success: true } }),
      'GET /api/v3.1/connected_accounts/ca_1': () => ({
        body: connectedAccountFixture('ca_1', 'u1', { status: 'ACTIVE' }),
      }),
    });
    const t = setup();

    await t.run(ctx =>
      ctx.db.insert('connectedAccounts', {
        userId: 'u1',
        connectedAccountId: 'ca_1',
        toolkitSlug: 'gmail',
        status: 'ACTIVE',
        createdAt: 1,
        updatedAt: 1,
        stateAsOf: 1,
      })
    );
    const account = { ...credentials, userId: 'u1', connectedAccountId: 'ca_1' };

    await t.action(api.connections.disconnectAccount, account);
    vi.setSystemTime(Date.now() + 1000);
    await t.action(api.connections.syncConnection, account);
    await t.mutation(api.webhooks.recordWebhookEvent, {
      webhookId: 'msg_expired_after_reconnect',
      eventType: 'composio.connected_account.expired',
      userId: 'u1',
      connectedAccountId: 'ca_1',
      toolkitSlug: 'gmail',
      eventTimestampMs: Date.now(),
      payloadJson: '{}',
    });
    expect(await t.query(api.connections.listConnections, { userId: 'u1' })).toMatchObject([
      { connectedAccountId: 'ca_1', status: 'EXPIRED' },
    ]);
  });

  test('a delayed activation does not undo a newer disconnect but still claims handlers', async () => {
    mockComposio({
      'DELETE /api/v3.1/connected_accounts/ca_1': () => ({ body: { success: true } }),
    });
    const t = setup();

    await t.run(ctx =>
      ctx.db.insert('connectedAccounts', {
        userId: 'u1',
        connectedAccountId: 'ca_1',
        toolkitSlug: 'gmail',
        status: 'INITIATED',
        createdAt: 1,
        updatedAt: 1,
        stateAsOf: 1,
      })
    );
    const activatedAt = Date.now() - 1000;

    await t.action(api.connections.disconnectAccount, {
      ...credentials,
      userId: 'u1',
      connectedAccountId: 'ca_1',
    });
    const delayed = await t.mutation(api.webhooks.recordWebhookEvent, {
      webhookId: 'msg_delayed_activation',
      eventType: 'composio.connected_account.activated',
      userId: 'u1',
      connectedAccountId: 'ca_1',
      toolkitSlug: 'gmail',
      eventTimestampMs: activatedAt,
      payloadJson: '{}',
    });

    expect(delayed.status).toBe('claimed');
    expect(await t.query(api.connections.listConnections, { userId: 'u1' })).toMatchObject([
      { connectedAccountId: 'ca_1', status: 'REVOKED' },
    ]);
  });
});

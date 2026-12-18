import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { toModelOutput } from '../client/tools.js';
import { register } from '../test.js';
import { api, components, internal } from './app/_generated/api.js';
import { WEBHOOK_SECRET } from './app/composio.js';
import { failOnceIds, handled } from './app/webhookLog.js';
import {
  connectedAccountFixture,
  mockComposio,
  sessionFixture,
  toolFixture,
} from './mockComposio.js';

const appModules = import.meta.glob(['./app/**/*.ts']);

const setup = () => {
  const t = convexTest(undefined, appModules);

  register(t);
  return t;
};

beforeEach(() => {
  handled.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('api() derives the user on the server', () => {
  test('rejects unauthenticated callers', async () => {
    const t = setup();

    await expect(t.query(api.composio.listConnections, {})).rejects.toThrow(/not authenticated/);
    await expect(
      t.action(api.composio.syncConnection, { connectedAccountId: 'ca_1' })
    ).rejects.toThrow(/not authenticated/);
  });

  test('requires identify to be configured', async () => {
    const t = setup();

    await expect(
      t.withIdentity({ subject: 'u1' }).query(api.composio.missingIdentify, {})
    ).rejects.toThrow(/identify/);
  });

  test('lists only the signed-in user rows and refuses a userId argument', async () => {
    const t = setup();

    await t.mutation(internal.composio.seedConnection, {
      userId: 'u1',
      connectedAccountId: 'ca_1',
    });
    await t.mutation(internal.composio.seedConnection, {
      userId: 'u2',
      connectedAccountId: 'ca_2',
    });
    const asU1 = t.withIdentity({ subject: 'u1' });

    expect(await asU1.query(api.composio.listConnections, {})).toMatchObject([
      { connectedAccountId: 'ca_1', userId: 'u1' },
    ]);
    await expect(
      // @ts-expect-error userId is not an argument of the public function
      asU1.query(api.composio.listConnections, { userId: 'u2' })
    ).rejects.toThrow(/userId/);
  });

  test('syncConnection cannot claim another user account', async () => {
    mockComposio({
      'GET /api/v3.1/connected_accounts/ca_other': () => ({
        body: connectedAccountFixture('ca_other', 'u2'),
      }),
      'GET /api/v3.1/connected_accounts/ca_mine': () => ({
        body: connectedAccountFixture('ca_mine', 'u1'),
      }),
    });
    const asU1 = setup().withIdentity({ subject: 'u1' });

    await expect(
      asU1.action(api.composio.syncConnection, { connectedAccountId: 'ca_other' })
    ).rejects.toThrow(/different user/);
    expect(
      await asU1.action(api.composio.syncConnection, { connectedAccountId: 'ca_mine' })
    ).toMatchObject({ userId: 'u1', status: 'ACTIVE' });
  });

  test.each([
    {
      action: api.composio.createConnectLink,
      callback: { callbackUrl: 'https://app.example.com/connected' },
    },
    { action: api.composio.createConnectLinkWithoutAllowlist, callback: {} },
  ])(
    'createConnectLink links for the signed-in user (callback $callback)',
    async ({ action, callback }) => {
      const calls = mockComposio({
        'POST /api/v3.1/tool_router/session': () => ({
          status: 201,
          body: sessionFixture('trs_1'),
        }),
        'POST /api/v3.1/tool_router/session/trs_1/link': () => ({
          status: 201,
          body: {
            link_token: 'lt',
            redirect_url: 'https://c.example',
            connected_account_id: 'ca_9',
          },
        }),
        'GET /api/v3.1/connected_accounts/ca_9': () => ({
          body: connectedAccountFixture('ca_9', 'u1', { status: 'ACTIVE', toolkit: 'gmail' }),
        }),
      });
      const asU1 = setup().withIdentity({ subject: 'u1' });

      expect(
        await asU1.action(action, {
          target: { kind: 'toolkit', toolkit: 'gmail' },
          ...callback,
        })
      ).toEqual({
        connectedAccountId: 'ca_9',
        redirectUrl: 'https://c.example',
        status: 'ACTIVE',
      });
      expect(calls[0]?.body).toMatchObject({ user_id: 'u1' });
      expect(calls[1]?.body).toEqual({
        toolkit: 'gmail',
        ...(callback.callbackUrl !== undefined && { callback_url: callback.callbackUrl }),
      });
      expect(await asU1.query(api.composio.listConnections, {})).toMatchObject([
        { connectedAccountId: 'ca_9', status: 'ACTIVE' },
      ]);
    }
  );

  test('createConnectLink rejects disallowed or non-HTTP(S) callbackUrl', async () => {
    const asU1 = setup().withIdentity({ subject: 'u1' });

    await expect(
      asU1.action(api.composio.createConnectLink, {
        target: { kind: 'toolkit', toolkit: 'gmail' },
        callbackUrl: 'javascript:alert(1)',
      })
    ).rejects.toThrow(/http: or https:/);
    await expect(
      asU1.action(api.composio.createConnectLink, {
        target: { kind: 'toolkit', toolkit: 'gmail' },
        callbackUrl: 'https://evil.example/steal',
      })
    ).rejects.toThrow(/allowedCallbackOrigins/);
  });

  test('createConnectLink requires an allowlist for a browser callbackUrl', async () => {
    const calls = mockComposio({});
    const asU1 = setup().withIdentity({ subject: 'u1' });

    await expect(
      asU1.action(api.composio.createConnectLinkWithoutAllowlist, {
        target: { kind: 'toolkit', toolkit: 'gmail' },
        callbackUrl: 'https://app.example.com/connected',
      })
    ).rejects.toThrow(/allowedCallbackOrigins/);
    expect(calls).toHaveLength(0);
  });
});

describe('getTools', () => {
  const metaTools = [
    'COMPOSIO_SEARCH_TOOLS',
    'COMPOSIO_MULTI_EXECUTE_TOOL',
    'COMPOSIO_MANAGE_CONNECTIONS',
  ];

  test('keeps request state out of model output and resumes with the user answer', async () => {
    const toolSlug = 'COMPOSIO_MULTI_EXECUTE_TOOL';

    let executions = 0;
    const calls = mockComposio({
      'POST /api/v3.1/tool_router/session': () => ({ body: sessionFixture('trs_approval') }),
      'GET /api/v3.1/tool_router/session/trs_approval/tools': () => ({
        body: { items: [toolFixture(toolSlug)], total_pages: 1, current_page: 1, total_items: 1 },
      }),
      'POST /api/v3.1/tool_router/session/trs_approval/execute': () => ({
        body:
          executions++ === 0
            ? {
                result_type: 'input_required',
                input_requests: { question_1: { type: 'approval' } },
                request_state: 'opaque-test-state',
              }
            : { result_type: 'completed', data: { sent: true }, error: null, log_id: 'log_1' },
      }),
    });
    const t = setup();
    const result = await t.action(internal.composio.runAgentTool, {
      userId: 'u1',
      toolSlug,
      input: { query: 'hello' },
    });

    expect(JSON.parse(result.outputJson)).toEqual({
      successful: false,
      inputRequired: true,
      inputRequests: { question_1: { type: 'approval' } },
    });
    expect(result.resumed).toMatchObject({ resultType: 'completed', dataJson: '{"sent":true}' });
    expect(calls.filter(call => call.path.endsWith('/execute')).map(call => call.body)).toEqual([
      {
        tool_slug: toolSlug,
        arguments: { query: 'hello' },
        enable_auto_workbench_offload: true,
      },
      {
        tool_slug: toolSlug,
        arguments: { query: 'hello' },
        enable_auto_workbench_offload: true,
        input_responses: { question_1: { action: 'accept' } },
        request_state: 'opaque-test-state',
      },
    ]);
  });

  test('marks a partial approval form as a preview without leaking continuation state', () => {
    const preview = '{"question_1":';

    expect(
      toModelOutput({
        resultType: 'input_required',
        inputRequestsJson: preview,
        truncated: true,
        requestState: 'opaque-test-state',
      })
    ).toEqual({
      successful: false,
      inputRequired: true,
      truncated: true,
      preview,
    });
  });

  const mockRouter = (data: unknown) => {
    let sessions = 0;
    return mockComposio({
      'POST /api/v3.1/tool_router/session': () => ({
        status: 201,
        body: sessionFixture(`trs_${++sessions}`),
      }),
      'GET /api/v3.1/tool_router/session/:id/tools': () => ({
        body: {
          items: metaTools.map(slug => toolFixture(slug)),
          total_pages: 1,
          current_page: 1,
          total_items: 3,
        },
      }),
      'POST /api/v3.1/tool_router/session/:id/execute': () => ({
        body: { result_type: 'completed', data, error: null, log_id: 'log_1' },
      }),
    });
  };

  test('builds Tool Router meta tools and executes through the session', async () => {
    const calls = mockRouter({ results: [{ slug: 'GMAIL_SEND_EMAIL' }] });
    const t = setup();
    const result = await t.action(internal.composio.runAgentTool, {
      userId: 'u1',
      toolSlug: 'COMPOSIO_SEARCH_TOOLS',
      input: { queries: [{ use_case: 'send an email' }] },
    });

    expect(result.toolNames).toEqual([...metaTools].sort());
    expect(JSON.parse(result.schemaJson)).toHaveProperty('$defs');
    expect(JSON.parse(result.outputJson)).toEqual({
      successful: true,
      error: null,
      data: { results: [{ slug: 'GMAIL_SEND_EMAIL' }] },
      logId: 'log_1',
    });
    const execute = calls.find(call => call.path.endsWith('/execute'));

    expect(execute?.path).toBe('/api/v3.1/tool_router/session/trs_1/execute');
    expect(execute?.body).toEqual({
      tool_slug: 'COMPOSIO_SEARCH_TOOLS',
      arguments: { queries: [{ use_case: 'send an email' }] },
      enable_auto_workbench_offload: true,
    });
  });

  test('different configs get different sessions; the same config reuses one', async () => {
    const calls = mockRouter({});
    const t = setup();

    const run = (config?: { toolkits: string[] }) =>
      t.action(internal.composio.runAgentTool, {
        userId: 'u1',
        toolSlug: 'COMPOSIO_SEARCH_TOOLS',
        input: {},
        ...(config && { config }),
      });

    await run();
    await run({ toolkits: ['github'] });
    await run({ toolkits: ['github'] });
    const executePaths = calls
      .filter(call => call.path.endsWith('/execute'))
      .map(call => call.path);

    expect(executePaths).toEqual([
      '/api/v3.1/tool_router/session/trs_1/execute',
      '/api/v3.1/tool_router/session/trs_2/execute',
      '/api/v3.1/tool_router/session/trs_2/execute',
    ]);
  });

  test('oversized output reaches the model as a preview below 1 MiB', async () => {
    mockRouter({ blob: '𝄞'.repeat(1_000_000) });
    const t = setup();
    const result = await t.action(internal.composio.runAgentTool, {
      userId: 'u1',
      toolSlug: 'COMPOSIO_MULTI_EXECUTE_TOOL',
      input: {},
      maxOutputChars: 50_000,
    });
    const output = JSON.parse(result.outputJson);

    expect(output).toMatchObject({ successful: true, truncated: true });
    // The cut lands inside a surrogate pair, so the lone high surrogate is dropped.
    expect(output.preview).toHaveLength(49_999);
    expect(output.preview.at(-1)).toBe('\uDD1E');
    expect(new TextEncoder().encode(result.outputJson).byteLength).toBeLessThan(1024 * 1024);
  });

  test('rejects a caller-supplied sessionId owned by a different user', async () => {
    mockRouter({});
    const t = setup();

    await t.action(internal.composio.runAgentTool, {
      userId: 'u2',
      toolSlug: 'COMPOSIO_SEARCH_TOOLS',
      input: {},
    });
    await expect(
      t.action(internal.composio.runAgentTool, {
        userId: 'u1',
        sessionId: 'trs_1',
        toolSlug: 'COMPOSIO_SEARCH_TOOLS',
        input: {},
      })
    ).rejects.toThrow(/different user/);
  });
});

describe('executeTool', () => {
  test('serializes arguments and parses data', async () => {
    const calls = mockComposio({
      'POST /api/v3.1/tools/execute/GITHUB_STAR': () => ({
        body: { data: { starred: true }, error: null, successful: true },
      }),
    });
    const t = setup();
    const result = await t.action(internal.composio.executeDirect, {
      toolSlug: 'GITHUB_STAR',
      userId: 'u1',
      arguments: { repo: 'composio' },
    });

    expect(result).toMatchObject({ successful: true, truncated: false, data: '{"starred":true}' });
    expect(calls[0]?.body).toEqual({ user_id: 'u1', arguments: { repo: 'composio' } });
  });
});

const webhookTimestamp = () => String(Math.floor(Date.now() / 1000));

const accountEvent = (id: string, type: string) => ({
  id,
  timestamp: '2026-12-01T12:00:00Z',
  type,
  metadata: { project_id: 'pr_1' },
  data: connectedAccountFixture('ca_hook', 'u1', { toolkit: 'slack', authConfigId: 'ac_9' }),
});

describe('registerRoutes webhook', () => {
  const encoder = new TextEncoder();

  const sign = async (id: string, timestamp: string, body: string, secret = WEBHOOK_SECRET) => {
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode(secret),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign']
    );
    const signature = await crypto.subtle.sign(
      'HMAC',
      key,
      encoder.encode(`${id}.${timestamp}.${body}`)
    );

    return btoa(String.fromCharCode(...new Uint8Array(signature)));
  };

  const deliver = async (
    t: ReturnType<typeof setup>,
    event: Record<string, unknown>,
    options: {
      id?: string;
      timestamp?: string;
      signature?: string;
      headers?: Record<string, string>;
    } = {}
  ) => {
    const body = JSON.stringify(event);
    const id = options.id ?? String(event.id);
    const timestamp = options.timestamp ?? webhookTimestamp();
    const signature = options.signature ?? `v1,${await sign(id, timestamp, body)}`;

    return t.fetch('/composio/webhook', {
      method: 'POST',
      headers: options.headers ?? {
        'webhook-id': id,
        'webhook-timestamp': timestamp,
        'webhook-signature': signature,
        'content-type': 'application/json',
      },
      body,
    });
  };

  const triggerMessage = (id: string, data: Record<string, unknown> = { subject: 'hi' }) => ({
    id,
    timestamp: '2026-12-01T12:00:00Z',
    type: 'composio.trigger.message',
    metadata: {
      log_id: 'log_1',
      trigger_slug: 'GMAIL_NEW_GMAIL_MESSAGE',
      toolkit_slug: 'gmail',
      trigger_id: 'ti_1',
      connected_account_id: 'ca_1',
      auth_config_id: 'ac_1',
      user_id: 'u1',
    },
    data,
  });

  test('accepts a valid trigger message and runs typed handlers once', async () => {
    const t = setup();
    const response = await deliver(t, triggerMessage('msg_1'));

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: 'accepted' });
    expect(handled.map(entry => entry.handler)).toEqual(['composio.trigger.message', 'onEvent']);

    const events = await t
      .withIdentity({ subject: 'u1' })
      .query(api.composio.listTriggerEvents, {});

    expect(events).toMatchObject([
      {
        webhookId: 'msg_1',
        eventType: 'composio.trigger.message',
        triggerSlug: 'GMAIL_NEW_GMAIL_MESSAGE',
        toolkitSlug: 'gmail',
        triggerId: 'ti_1',
        connectedAccountId: 'ca_1',
        truncated: false,
      },
    ]);
  });

  test('a redelivered webhook-id returns 200 without rerunning handlers', async () => {
    const t = setup();

    expect((await deliver(t, triggerMessage('msg_dup'))).status).toBe(202);
    const again = await deliver(t, triggerMessage('msg_dup'));

    expect(again.status).toBe(200);
    expect(await again.json()).toEqual({ status: 'duplicate' });
    expect(handled).toHaveLength(2);
  });

  test('leaves an in-flight webhook delivery eligible for retry', async () => {
    const t = setup();
    const event = triggerMessage('msg_in_flight');

    await t.mutation(components.composio.webhooks.recordWebhookEvent, {
      webhookId: event.id,
      eventType: event.type,
      payloadJson: JSON.stringify(event),
    });
    const response = await deliver(t, event);

    expect(response.status).toBe(503);
    expect(handled).toHaveLength(0);
  });

  test('accepts any matching signature in a rotated header', async () => {
    const t = setup();
    const event = triggerMessage('msg_rot');
    const timestamp = webhookTimestamp();
    const good = await sign('msg_rot', timestamp, JSON.stringify(event));
    const old = await sign('msg_rot', timestamp, JSON.stringify(event), 'old_secret');
    const response = await deliver(t, event, { timestamp, signature: `v1,${old} v1,${good}` });

    expect(response.status).toBe(202);
  });

  test('rejects bad signatures, missing headers, and stale timestamps with 401', async () => {
    const t = setup();
    const event = triggerMessage('msg_bad');
    const wrongSecret = `v1,${await sign('msg_bad', webhookTimestamp(), JSON.stringify(event), 'wrong')}`;

    expect((await deliver(t, event, { signature: wrongSecret })).status).toBe(401);
    expect((await deliver(t, event, { signature: 'v1,not base64!' })).status).toBe(401);
    expect(
      (await deliver(t, event, { headers: { 'content-type': 'application/json' } })).status
    ).toBe(401);
    const stale = String(Math.floor(Date.now() / 1000) - 301);

    expect((await deliver(t, event, { timestamp: stale })).status).toBe(401);
    expect(handled).toHaveLength(0);
  });

  test('rejects a signed but malformed event with 400', async () => {
    const t = setup();
    const response = await deliver(t, { id: 'msg_x', type: 'composio.trigger.message' });

    expect(response.status).toBe(400);
    expect(handled).toHaveLength(0);
  });

  test('connected account events update the connections table', async () => {
    const t = setup();
    const asU1 = t.withIdentity({ subject: 'u1' });

    expect(
      (await deliver(t, accountEvent('msg_act', 'composio.connected_account.activated'))).status
    ).toBe(202);
    expect(await asU1.query(api.composio.listConnections, {})).toMatchObject([
      {
        connectedAccountId: 'ca_hook',
        toolkitSlug: 'slack',
        authConfigId: 'ac_9',
        status: 'ACTIVE',
      },
    ]);
    expect(
      (await deliver(t, accountEvent('msg_exp', 'composio.connected_account.expired'))).status
    ).toBe(202);
    expect(await asU1.query(api.composio.listConnections, {})).toMatchObject([
      { connectedAccountId: 'ca_hook', status: 'EXPIRED' },
    ]);
    expect(
      handled.filter(entry => entry.handler !== 'onEvent').map(entry => entry.handler)
    ).toEqual(['composio.connected_account.activated', 'composio.connected_account.expired']);
  });

  test('trigger disabled events reach their handler', async () => {
    const t = setup();
    const response = await deliver(t, {
      id: 'msg_dis',
      timestamp: '2026-12-01T12:00:00Z',
      type: 'composio.trigger.disabled',
      metadata: { project_id: 'pr_1' },
      data: {
        id: 'ti_1',
        connected_account_id: 'ca_1',
        trigger_name: 'GMAIL_NEW_GMAIL_MESSAGE',
        user_id: 'u1',
        trigger_config: {},
        disabled_at: '2026-12-01T12:00:00Z',
        disabled_reason: 'connection expired',
      },
    });

    expect(response.status).toBe(202);
    expect(handled[0]?.handler).toBe('composio.trigger.disabled');
    const [event] = await t
      .withIdentity({ subject: 'u1' })
      .query(api.composio.listTriggerEvents, {});

    expect(event).toMatchObject({ triggerId: 'ti_1', triggerSlug: 'GMAIL_NEW_GMAIL_MESSAGE' });
  });

  test('stores oversized payloads truncated', async () => {
    const t = setup();

    expect((await deliver(t, triggerMessage('msg_big', { blob: 'x'.repeat(10_000) }))).status).toBe(
      202
    );
    const [event] = await t
      .withIdentity({ subject: 'u1' })
      .query(api.composio.listTriggerEvents, {});

    expect(event).toMatchObject({ truncated: true });
    expect(event?.payloadJson).toHaveLength(2_000);
  });

  test('returns 202 ignored for signed unknown event types', async () => {
    const t = setup();
    const response = await deliver(t, {
      id: 'msg_unknown',
      timestamp: '2026-12-01T12:00:00Z',
      type: 'composio.session_hook.before_execute',
      data: { foo: 'bar' },
    });

    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ status: 'ignored' });
    expect(handled).toHaveLength(0);
  });

  test('a failed handler releases the webhook id so retries run again', async () => {
    const t = setup();

    failOnceIds.add('msg_retry');
    await expect(deliver(t, triggerMessage('msg_retry'))).rejects.toThrow(
      /simulated transient handler failure/
    );
    expect(handled).toHaveLength(0);

    const retry = await deliver(t, triggerMessage('msg_retry'));

    expect(retry.status).toBe(202);
    expect(handled.map(entry => entry.handler)).toEqual(['composio.trigger.message', 'onEvent']);
  });

  test('ignores stale out-of-order expired webhooks without running handlers', async () => {
    const t = setup();
    const asU1 = t.withIdentity({ subject: 'u1' });
    const newerActivated = {
      ...accountEvent('msg_act_new', 'composio.connected_account.activated'),
      timestamp: '2026-12-01T12:10:00Z',
    };
    const olderExpired = {
      ...accountEvent('msg_exp_old', 'composio.connected_account.expired'),
      timestamp: '2026-12-01T12:05:00Z',
    };

    expect((await deliver(t, newerActivated)).status).toBe(202);
    const staleResponse = await deliver(t, olderExpired);

    expect(staleResponse.status).toBe(202);
    expect(await staleResponse.json()).toEqual({ status: 'ignored' });
    expect(handled.map(entry => entry.handler)).toEqual([
      'composio.connected_account.activated',
      'onEvent',
    ]);
    expect(await asU1.query(api.composio.listConnections, {})).toMatchObject([
      { connectedAccountId: 'ca_hook', status: 'ACTIVE' },
    ]);
  });
});

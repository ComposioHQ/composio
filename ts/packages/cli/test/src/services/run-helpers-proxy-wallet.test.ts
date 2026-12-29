import assert from 'node:assert/strict';
import { allowingProxyGateCli } from 'test/__utils__/proxy-gate-cli';
import { restoreGlobalsAfterTest, stubGlobal } from 'test/__utils__/test-state';
import { beforeEach, describe, expect, it } from 'bun:test';
import { installRunHelpers } from 'src/services/run-helpers-runtime';
import { makeSessionInfo, TIMESTAMP } from 'test/__utils__/models/account';

const BASE_URL = 'https://backend.example.test';
const ORG_ID = 'ok_acme_nano';
const AGENT_SESSION = { 'x-cli-agent-session-host': 'codex', 'x-cli-agent-session-id': 'sess-1' };

const walletEnvelope = {
  message:
    'Wallet balance is exhausted. Add credits to resume Instant tool calls or connect your account.',
  code: 5508,
  slug: 'Metering_WalletBalanceExhausted',
  status: 402,
  request_id: 'req_wallet',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

type SentRequest = { readonly url: URL; readonly method: string; readonly headers: Headers };

/**
 * A backend for one `proxy()` call: the session, the proxied call answered by `proxyAnswer`, and
 * the lookups a wallet refusal makes, answered from `orgs` and `sessionInfo`.
 */
const stubBackend = (params: {
  readonly proxyAnswer: Response;
  readonly orgs?: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  readonly sessionInfo?: unknown;
}) => {
  const sent: Array<SentRequest> = [];

  stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : {}));
    const method = (
      init?.method ?? (input instanceof Request ? input.method : 'GET')
    ).toUpperCase();

    sent.push({ url, method, headers });

    if (url.pathname === '/api/v3/tool_router/session') return json({ session_id: 'session-1' });

    if (url.pathname.endsWith('/proxy_execute')) return params.proxyAnswer.clone();

    if (url.pathname === '/api/v3.1/org/list') {
      const organizations = (params.orgs ?? []).map(org => ({
        ...org,
        created_at: TIMESTAMP,
        updated_at: TIMESTAMP,
      }));

      return json({
        organizations,
        next_cursor: null,
        current_page: 1,
        total_pages: 1,
        total_items: organizations.length,
      });
    }

    if (url.pathname === '/api/v3.1/auth/session/info') return json(params.sessionInfo ?? {});

    return json({ error: { message: `unexpected ${url.pathname}` } }, 404);
  });
  return sent;
};

/** What the script gets from one `proxy()` call. */
const callProxy = async (dashboardURL = 'https://dashboard.example.test') => {
  await installRunHelpers({
    cliPrefix: allowingProxyGateCli,
    helperContext: {
      apiKey: 'uak_test',
      baseURL: BASE_URL,
      dashboardURL,
      orgId: ORG_ID,
      consumerProjectId: 'pr_consumer',
      consumerUserId: 'user-1',
      agentSessionHeaders: AGENT_SESSION,
    },
  });
  const proxy: unknown = Reflect.get(globalThis, 'proxy');

  assert(typeof proxy === 'function');
  const proxyFetch: unknown = await proxy('github');

  assert(typeof proxyFetch === 'function');
  return Promise.resolve(proxyFetch('https://api.github.com/user')).then(
    (response: unknown) => ({ response, error: undefined }),
    (error: unknown) => ({ response: undefined, error })
  );
};

const errorMessageOf = (outcome: { readonly error: unknown }) => {
  assert(outcome.error instanceof Error, 'proxy() did not reject.');
  return outcome.error.message;
};

const failurePrefix = `Composio proxy request failed with status 402: ${walletEnvelope.message}`;

describe('run proxy() wallet refusals', () => {
  beforeEach(() => {
    restoreGlobalsAfterTest('proxy');
  });

  it('[Given] a consumer admin of a verified workspace [Then] links its add-funds page and sends the refused call once', async () => {
    const sent = stubBackend({
      proxyAnswer: json({ error: walletEnvelope }, 402),
      orgs: [
        { id: ORG_ID, name: 'Acme Co' },
        { id: 'ok_other', name: 'Other' },
      ],
      sessionInfo: {
        project: { org: { id: ORG_ID, name: 'Acme Co' }, webhook_version: 'future' },
        org_member: { role: 'admin' },
      },
    });
    const outcome = await callProxy();

    expect(errorMessageOf(outcome)).toBe(
      [
        failurePrefix,
        'Add credits to the wallet of the "Acme Co" workspace, then retry.',
        'Open: https://dashboard.example.test/Acme%20Co/~/connect/team/budget?add-funds=true',
      ].join('\n')
    );
    expect(outcome.error).toMatchObject({
      action_url: 'https://dashboard.example.test/Acme%20Co/~/connect/team/budget?add-funds=true',
    });
    expect(sent.map(request => request.url.pathname)).toEqual([
      '/api/v3/tool_router/session',
      '/api/v3/tool_router/session/session-1/proxy_execute',
      expect.stringMatching(/^\/api\/v3\.1\/(org\/list|auth\/session\/info)$/),
      expect.stringMatching(/^\/api\/v3\.1\/(org\/list|auth\/session\/info)$/),
    ]);
    const lookups = sent.slice(2);

    expect(lookups.map(request => request.url.origin)).toEqual([BASE_URL, BASE_URL]);
    expect(lookups.map(request => request.headers.get('x-user-api-key'))).toEqual([
      'uak_test',
      'uak_test',
    ]);
    expect(lookups.map(request => request.headers.get('x-cli-agent-session-id'))).toEqual([
      'sess-1',
      'sess-1',
    ]);
    const sessionInfoRequest = lookups.find(
      request => request.url.pathname === '/api/v3.1/auth/session/info'
    );

    expect(sessionInfoRequest?.headers.get('x-org-id')).toBe(ORG_ID);
  });

  it('[Given] a consumer member [Then] opens Budget and offers the starter credit if available', async () => {
    stubBackend({
      proxyAnswer: json({ error: walletEnvelope }, 402),
      orgs: [{ id: ORG_ID, name: 'Acme' }],
      sessionInfo: makeSessionInfo({ orgId: ORG_ID, orgName: 'Acme', role: 'developer' }),
    });

    expect(errorMessageOf(await callProxy())).toBe(
      [
        failurePrefix,
        'Claim the free $2 starter credit for the "Acme" workspace if available. If it has already been claimed, ask a workspace admin to add credits.',
        'Open: https://dashboard.example.test/Acme/~/connect/team/budget',
      ].join('\n')
    );
  });

  it.each([
    {
      name: 'another of the user orgs has the same name in another case',
      orgs: [
        { id: ORG_ID, name: 'Acme' },
        { id: 'ok_twin', name: 'ACME' },
      ],
      orgName: 'Acme',
      named: 'the "Acme" Composio workspace',
    },
    {
      name: 'the workspace name is a reserved path segment',
      orgs: [{ id: ORG_ID, name: '~' }],
      orgName: '~',
      named: 'the "~" Composio workspace',
    },
    {
      name: 'the workspace name is a dot-dot segment',
      orgs: [{ id: ORG_ID, name: '..' }],
      orgName: '..',
      named: 'the ".." Composio workspace',
    },
  ])(
    '[Given] $name [Then] names the workspace and links nothing',
    async ({ orgs, orgName, named }) => {
      stubBackend({
        proxyAnswer: json({ error: walletEnvelope }, 402),
        orgs,
        sessionInfo: makeSessionInfo({ orgId: ORG_ID, orgName, role: 'admin' }),
      });

      const message = errorMessageOf(await callProxy());

      expect(message).toBe(
        [
          failurePrefix,
          `Open ${named} (org ID ${ORG_ID}) in the Composio dashboard and ask a workspace admin to add credits to the wallet.`,
        ].join('\n')
      );
      expect(message).not.toContain('Open:');
    }
  );

  it('[Given] session info whose org nano ID differs and only project.org_id matches [Then] gives the manual direction', async () => {
    const sessionInfo = makeSessionInfo({ orgId: ORG_ID, orgName: 'Acme', role: 'admin' });

    assert(sessionInfo.project !== null);
    stubBackend({
      proxyAnswer: json({ error: walletEnvelope }, 402),
      orgs: [{ id: ORG_ID, name: 'Acme' }],
      sessionInfo: {
        ...sessionInfo,
        project: {
          ...sessionInfo.project,
          org_id: ORG_ID,
          org: { ...sessionInfo.project.org, id: 'ok_someone_else' },
        },
      },
    });

    expect(errorMessageOf(await callProxy())).toBe(
      [
        failurePrefix,
        `Open the Composio workspace this call ran in (org ID ${ORG_ID}) in the Composio dashboard and ask a workspace admin to add credits to the wallet.`,
      ].join('\n')
    );
  });

  it('[Given] a successful proxied response, even a 402 from the provider [Then] returns it and makes no lookup', async () => {
    const sent = stubBackend({
      proxyAnswer: json({ status: 402, data: { error: walletEnvelope } }),
    });
    const outcome = await callProxy();

    assert(outcome.response instanceof Response);
    expect(outcome.response.status).toBe(402);
    await expect(outcome.response.json()).resolves.toEqual({ error: walletEnvelope });
    expect(sent).toHaveLength(2);
  });

  it('[Given] an unrelated 402 from Composio [Then] reports it as before and makes no lookup', async () => {
    const other = { ...walletEnvelope, slug: 'Metering_SpendLimitReached' };
    const sent = stubBackend({ proxyAnswer: json({ error: other }, 402) });

    expect(errorMessageOf(await callProxy())).toBe(
      `Composio proxy request failed with status 402: ${JSON.stringify({ error: other })}`
    );
    expect(sent).toHaveLength(2);
  });
});

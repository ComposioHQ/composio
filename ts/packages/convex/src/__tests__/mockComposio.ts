import { vi } from 'vitest';

export type RecordedCall = {
  method: string;
  path: string;
  query: URLSearchParams;
  body: unknown;
  apiKey: string | null;
};

type Reply = { status?: number; body: unknown };
type Responder = (call: RecordedCall) => Reply | Promise<Reply>;

const matchPath = (patternSegments: readonly string[], actualPath: string): boolean => {
  const actualSegments = actualPath.split('/');

  if (patternSegments.length !== actualSegments.length) return false;

  return patternSegments.every(
    (segment, index) => segment.startsWith(':') || segment === actualSegments[index]
  );
};

/**
 * Replaces `fetch` with a fake Composio API. Each route matches
 * `METHOD /path`, where `:param` matches one path segment.
 */
export const mockComposio = (routes: Record<string, Responder>) => {
  const calls: RecordedCall[] = [];
  const compiled = Object.entries(routes).map(([key, respond]) => {
    const [method, pattern = ''] = key.split(' ', 2);

    return { method, segments: pattern.split('/'), respond };
  });

  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const text = await request.text();
    const call: RecordedCall = {
      method: request.method,
      path: url.pathname,
      query: url.searchParams,
      body: text ? JSON.parse(text) : undefined,
      apiKey: request.headers.get('x-api-key'),
    };

    calls.push(call);
    const route = compiled.find(r => r.method === call.method && matchPath(r.segments, call.path));

    if (!route) {
      return new Response(
        JSON.stringify({ error: { message: `No mock for ${call.method} ${call.path}` } }),
        {
          status: 404,
          headers: { 'content-type': 'application/json' },
        }
      );
    }

    const { status = 200, body } = await route.respond(call);

    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  });
  return calls;
};

export const toolFixture = (slug: string, toolkit = 'composio') => ({
  slug,
  name: slug,
  description: `${slug} description`,
  toolkit: { slug: toolkit, name: toolkit, logo: '' },
  input_parameters: {
    type: 'object',
    properties: { query: { type: 'string' } },
    $defs: { unused: { type: 'string' } },
  },
  output_parameters: {},
  no_auth: false,
  available_versions: ['1'],
  version: '1',
  scopes: [],
  scope_requirements: null,
  tags: [],
  is_deprecated: false,
  deprecated: {
    displayName: slug,
    version: '1',
    available_versions: [],
    is_deprecated: false,
    toolkit: { logo: '' },
  },
});

export const connectedAccountFixture = (
  id: string,
  userId: string,
  overrides: { status?: string; toolkit?: string; authConfigId?: string } = {}
) => ({
  id,
  user_id: userId,
  status: overrides.status ?? 'ACTIVE',
  alias: null,
  word_id: null,
  toolkit: { slug: overrides.toolkit ?? 'gmail' },
  auth_config: {
    id: overrides.authConfigId ?? 'ac_1',
    auth_scheme: 'OAUTH2',
    is_composio_managed: true,
    is_disabled: false,
  },
  created_at: '2026-11-30T00:00:00.000Z',
  updated_at: '2026-11-30T00:00:00.000Z',
  state: { authScheme: 'OAUTH2', val: { status: 'ACTIVE' } },
  data: {},
  params: {},
  status_reason: null,
  is_disabled: false,
});

export const sessionFixture = (sessionId: string) => ({
  session_id: sessionId,
  mcp: { type: 'http', url: `https://mcp.example/${sessionId}`, headers: { 'x-secret': 's' } },
  tool_router_tools: [],
  config: {},
  config_version: 1,
});

export const activeTriggerFixture = (id: string, userId: string) => ({
  id,
  connected_account_id: 'ca_1',
  trigger_name: 'GMAIL_NEW_MESSAGE',
  connected_account_uuid: 'uuid',
  user_id: userId,
  version: '1',
  trigger_config: { labelIds: ['INBOX'] },
  type: 'poll',
  fallback_reason: null,
  polling_interval: 60,
  egress_url: null,
  state: null,
  updated_at: '2026-12-01T00:00:00Z',
  disabled_at: null,
  disabledAt: null,
  connectedAccountId: 'ca_1',
  triggerName: 'GMAIL_NEW_MESSAGE',
  updatedAt: '2026-12-01T00:00:00Z',
  triggerConfig: {},
});

export const activeTriggerPage = (items: unknown[]) => ({
  items,
  total_pages: 1,
  current_page: 1,
  total_items: items.length,
});

import { once } from 'node:events';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { z } from 'zod';

/**
 * A local stand-in for the Composio API. Convex actions reach it over real
 * HTTP, so every request crosses the isolate boundary the way production
 * traffic does.
 */

export type RecordedCall = { method: string; path: string; body: unknown; apiKey: string | null };

type Account = { userId: string; status: string; toolkit: string; authConfigId: string };

export const META_TOOLS = [
  'COMPOSIO_MANAGE_CONNECTIONS',
  'COMPOSIO_MULTI_EXECUTE_TOOL',
  'COMPOSIO_SEARCH_TOOLS',
];

/** What the mock returns for `COMPOSIO_MULTI_EXECUTE_TOOL`: about 4 MB of JSON. */
export const OVERSIZED_TOOL_DATA = { blob: '𝄞'.repeat(1_000_000) };
export const SEARCH_TOOL_DATA = { results: [{ slug: 'GMAIL_SEND_EMAIL' }] };

const LinkBody = z.object({ auth_config_id: z.string(), user_id: z.string() });
const SessionBody = z.object({ user_id: z.string() });
const SessionLinkBody = z.object({ toolkit: z.string() });
const ExecuteBody = z.object({ tool_slug: z.string() });

const toolFixture = (slug: string) => ({
  slug,
  name: slug,
  description: `${slug} description`,
  toolkit: { slug: 'composio', name: 'composio', logo: '' },
  input_parameters: { type: 'object', properties: { query: { type: 'string' } } },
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

const accountFixture = (id: string, account: Account) => ({
  id,
  user_id: account.userId,
  status: account.status,
  alias: null,
  word_id: null,
  toolkit: { slug: account.toolkit },
  auth_config: {
    id: account.authConfigId,
    auth_scheme: 'OAUTH2',
    is_composio_managed: true,
    is_disabled: false,
  },
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  state: { authScheme: 'OAUTH2', val: { status: account.status } },
  data: {},
  params: {},
  status_reason: null,
  is_disabled: false,
});

type Reply = { status: number; body: unknown };

const notFound = (call: RecordedCall): Reply => ({
  status: 404,
  body: { error: { message: `No mock for ${call.method} ${call.path}` } },
});

const readBody = async (request: IncomingMessage): Promise<unknown> => {
  const chunks: Buffer[] = [];

  for await (const chunk of request) chunks.push(Buffer.from(chunk));

  const text = Buffer.concat(chunks).toString('utf8');

  return text ? z.json().parse(JSON.parse(text)) : undefined;
};

export const startMockComposio = async () => {
  const calls: RecordedCall[] = [];
  const accounts = new Map<string, Account>();
  const sessionUsers = new Map<string, string>();

  let nextId = 0;

  const createAccount = (account: Omit<Account, 'status'>) => {
    const id = `ca_${++nextId}`;

    accounts.set(id, { ...account, status: 'INITIATED' });
    return id;
  };

  const route = (call: RecordedCall): Reply => {
    const segments = call.path.split('/').filter(Boolean);
    const [api, version, resource, id] = segments;

    if (api !== 'api' || version !== 'v3.1') return notFound(call);

    if (resource === 'connected_accounts' && id === 'link' && call.method === 'POST') {
      const body = LinkBody.parse(call.body);
      const connectedAccountId = createAccount({
        userId: body.user_id,
        toolkit: 'github',
        authConfigId: body.auth_config_id,
      });

      return {
        status: 201,
        body: {
          link_token: 'lt',
          redirect_url: `https://connect.example/${connectedAccountId}`,
          connected_account_id: connectedAccountId,
        },
      };
    }

    if (resource === 'connected_accounts' && id !== undefined && call.method === 'GET') {
      const account = accounts.get(id);

      return account ? { status: 200, body: accountFixture(id, account) } : notFound(call);
    }

    if (resource === 'tool_router' && id === 'session') {
      const [, , , , sessionId, sessionAction] = segments;

      if (sessionId === undefined && call.method === 'POST') {
        const created = `trs_${++nextId}`;

        sessionUsers.set(created, SessionBody.parse(call.body).user_id);
        return {
          status: 201,
          body: {
            session_id: created,
            mcp: { type: 'http', url: `https://mcp.example/${created}`, headers: {} },
            tool_router_tools: [],
            config: {},
            config_version: 1,
          },
        };
      }

      const userId = sessionId === undefined ? undefined : sessionUsers.get(sessionId);

      if (userId === undefined) return notFound(call);

      if (sessionAction === 'link' && call.method === 'POST') {
        const { toolkit } = SessionLinkBody.parse(call.body);
        const connectedAccountId = createAccount({ userId, toolkit, authConfigId: 'ac_managed' });

        return {
          status: 201,
          body: {
            link_token: 'lt',
            redirect_url: `https://connect.example/${connectedAccountId}`,
            connected_account_id: connectedAccountId,
          },
        };
      }

      if (sessionAction === 'tools' && call.method === 'GET') {
        return {
          status: 200,
          body: {
            items: META_TOOLS.map(toolFixture),
            total_pages: 1,
            current_page: 1,
            total_items: META_TOOLS.length,
          },
        };
      }

      if (sessionAction === 'execute' && call.method === 'POST') {
        const { tool_slug } = ExecuteBody.parse(call.body);
        const data =
          tool_slug === 'COMPOSIO_MULTI_EXECUTE_TOOL' ? OVERSIZED_TOOL_DATA : SEARCH_TOOL_DATA;

        return {
          status: 200,
          body: { result_type: 'completed', data, error: null, log_id: 'log_1' },
        };
      }
    }

    return notFound(call);
  };

  const server = createServer((request: IncomingMessage, response: ServerResponse) => {
    const respond = (reply: Reply) => {
      response.writeHead(reply.status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(reply.body));
    };

    readBody(request)
      .then(body => {
        const url = new URL(request.url ?? '/', 'http://127.0.0.1');
        const apiKey = request.headers['x-api-key'];
        const call: RecordedCall = {
          method: request.method ?? 'GET',
          path: url.pathname,
          body,
          apiKey: typeof apiKey === 'string' ? apiKey : null,
        };

        calls.push(call);
        respond(route(call));
      })
      // A request body the mock does not expect fails the calling action
      // with this message instead of hanging it.
      .catch((error: unknown) =>
        respond({ status: 400, body: { error: { message: String(error) } } })
      );
  });

  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = z.object({ port: z.number() }).parse(server.address());

  return {
    url: `http://127.0.0.1:${port}`,
    calls,
    /** Seeds an account directly, the way one created outside this app would exist. */
    seedAccount: (id: string, account: Account) => accounts.set(id, account),
    /** Finishes a user's OAuth flow at "Composio". */
    activateAccount: (id: string) => {
      const account = accounts.get(id);

      if (!account) throw new Error(`Unknown account ${id}`);

      account.status = 'ACTIVE';
    },
    close: async () => {
      server.closeAllConnections();
      server.close();
      await once(server, 'close');
    },
  };
};

export type MockComposio = Awaited<ReturnType<typeof startMockComposio>>;

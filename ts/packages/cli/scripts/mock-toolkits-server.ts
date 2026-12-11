#!/usr/bin/env bun

import { Effect, Option } from 'effect';
import { Command, Flag } from 'effect/cli';
import type { HttpServerRequest } from 'effect/http';
import { onSignals } from '../../../../scripts/lib/platform';
import { runCommand } from '../../../../scripts/lib/runtime';
import { requestUrl, sendJson, startMockServer, type MockServerOptions } from './_mock-server';

const GMAIL_TOOLKIT = {
  name: 'Gmail',
  slug: 'gmail',
  auth_schemes: ['OAUTH2'],
  composio_managed_auth_schemes: ['OAUTH2'],
  is_local_toolkit: false,
  meta: {
    description: 'Gmail toolkit for deterministic CLI e2e tests.',
    categories: [],
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
    available_versions: ['2024.01.01'],
    tools_count: 40,
    triggers_count: 2,
  },
  no_auth: false,
} as const;

const GMAIL_TOOLKIT_DETAILED = {
  name: 'Gmail',
  slug: 'gmail',
  is_local_toolkit: false,
  composio_managed_auth_schemes: ['OAUTH2'],
  no_auth: false,
  meta: {
    description: 'Gmail toolkit for deterministic CLI e2e tests.',
    categories: [],
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
    available_versions: ['2024.01.01'],
    tools_count: 40,
    triggers_count: 2,
  },
  auth_config_details: [
    {
      mode: 'OAUTH2',
      name: 'OAuth 2.0',
      fields: {
        auth_config_creation: {
          required: [],
          optional: [],
        },
        connected_account_initiation: {
          required: [],
          optional: [],
        },
      },
    },
  ],
} as const;

export interface MockToolkitsServer {
  readonly hostBaseUrl: string;
  readonly dockerBaseUrl: string;
  readonly requests: string[];
  readonly close: () => Promise<void>;
}

const matchingToolkits = (search: string | null): ReadonlyArray<typeof GMAIL_TOOLKIT> => {
  if (search === null || search.length === 0) {
    return [GMAIL_TOOLKIT];
  }

  const normalized = search.toLowerCase();

  if (normalized === 'gmail' || normalized === 'gmai') {
    return [GMAIL_TOOLKIT];
  }

  return [];
};

const parseLimit = (url: URL): number => {
  const parsed = Number.parseInt(url.searchParams.get('limit') ?? '', 10);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : 30;
};

export async function startMockToolkitsListServer(
  options?: MockServerOptions
): Promise<MockToolkitsServer> {
  const requests: string[] = [];

  const handle = (request: HttpServerRequest.HttpServerRequest) =>
    Effect.sync(() => {
      const url = requestUrl(request);
      const method = request.method;

      requests.push(`${method} ${url.pathname}${url.search}`);

      if (
        method === 'GET' &&
        (url.pathname === '/api/v3/toolkits' || url.pathname === '/api/v3.1/toolkits')
      ) {
        const items = matchingToolkits(url.searchParams.get('search')).slice(0, parseLimit(url));

        return sendJson(200, {
          items,
          total_items: items.length,
          total_pages: 1,
          current_page: 1,
          next_cursor: null,
        });
      }

      if (
        method === 'GET' &&
        (url.pathname === '/api/v3/toolkits/gmail' || url.pathname === '/api/v3.1/toolkits/gmail')
      ) {
        return sendJson(200, GMAIL_TOOLKIT_DETAILED);
      }

      if (
        method === 'GET' &&
        (url.pathname.startsWith('/api/v3/toolkits/') ||
          url.pathname.startsWith('/api/v3.1/toolkits/'))
      ) {
        return sendJson(404, {
          error: `Toolkit not found: ${url.pathname.split('/').at(-1) ?? 'unknown'}`,
        });
      }

      if (method === 'POST' && url.pathname === '/api/v3/cli/analytics') {
        return sendJson(204, {});
      }

      return sendJson(404, {
        error: `Unhandled mock route: ${method} ${url.pathname}`,
      });
    });

  const server = await startMockServer('mock toolkits list server', handle, options);

  return { ...server, requests };
}

// Ends, and exits 0, on the first SIGINT or SIGTERM.
const untilStopped = Effect.callback<void>(resume => {
  const restore = onSignals(['SIGINT', 'SIGTERM'], () => resume(Effect.void));

  return Effect.sync(restore);
});

const command = Command.make(
  'mock-toolkits-server',
  {
    port: Flag.Int('port').pipe(
      Flag.withDescription('The port to listen on; a free one by default.'),
      Flag.optional
    ),
  },
  ({ port }) =>
    Effect.acquireRelease(
      Effect.tryPromise(() => startMockToolkitsListServer({ port: Option.getOrUndefined(port) })),
      server => Effect.promise(() => server.close())
    ).pipe(Effect.andThen(untilStopped), Effect.scoped)
).pipe(Command.withDescription('Serve the mock toolkits API the CLI e2e suites use.'));

if (import.meta.main) runCommand(command, { interruptOnSignal: false });

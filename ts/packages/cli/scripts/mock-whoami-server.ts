#!/usr/bin/env bun

import { Effect } from 'effect';
import type { HttpServerRequest } from 'effect/http';
import { requestUrl, sendJson, startMockServer, type MockServerOptions } from './_mock-server';

/**
 * Mock of the Composio API routes `composio whoami` reads with a user API key.
 * `ACCEPTED_USER_API_KEY` gets a session; any other key gets the backend's 401
 * for a revoked user API key. Point the CLI at it via COMPOSIO_BASE_URL.
 */

export const ACCEPTED_USER_API_KEY = 'uak_mock_whoami_accepted';
export const REJECTED_USER_API_KEY = 'uak_mock_whoami_rejected';

// Valid against the client's `GET /api/v3.1/auth/session/info` response schema.
export const SESSION_INFO = {
  project: {
    auto_id: 1,
    id: '00000000-0000-4000-8000-000000000001',
    org_id: '00000000-0000-4000-8000-000000000002',
    name: 'Whoami E2E Project',
    email: 'project@whoami-e2e.test',
    nano_id: 'pr_whoami_e2e',
    created_at: '2024-01-01T00:00:00.000Z',
    updated_at: '2024-01-01T00:00:00.000Z',
    webhook_url: null,
    event_webhook_url: null,
    webhook_secret: null,
    triggers_enabled: true,
    last_subscribed_at: null,
    deleted: false,
    is_new_webhook: true,
    webhook_version: 'V2',
    org: { id: 'ok_whoami_e2e', name: 'Whoami E2E Org', plan: 'FREE' },
  },
  api_key: null,
  org_member: {
    id: '00000000-0000-4000-8000-000000000003',
    email: 'whoami@whoami-e2e.test',
    name: 'Whoami E2E',
    role: 'admin',
    metadata: {},
  },
} as const;

// The backend's error envelope for a revoked or unknown user API key.
export const REJECTED_USER_API_KEY_BODY = {
  error: {
    message: 'Invalid or revoked user API key',
    code: 1803,
    slug: 'UserApiKey_Unauthorized',
    status: 401,
  },
} as const;

export interface MockWhoamiServer {
  readonly hostBaseUrl: string;
  readonly dockerBaseUrl: string;
  /** `METHOD /path` plus the user API key it was sent with, in arrival order. */
  readonly requests: string[];
  readonly close: () => Promise<void>;
}

const userApiKeyOf = (request: HttpServerRequest.HttpServerRequest): string | undefined =>
  request.headers['x-user-api-key'];

export async function startMockWhoamiServer(
  options?: MockServerOptions
): Promise<MockWhoamiServer> {
  const requests: string[] = [];

  const handle = (request: HttpServerRequest.HttpServerRequest) =>
    Effect.sync(() => {
      const url = requestUrl(request);
      const method = request.method;
      const userApiKey = userApiKeyOf(request);

      requests.push(`${method} ${url.pathname} ${userApiKey ?? '(no user API key)'}`);

      if (method === 'POST' && url.pathname === '/api/v3/cli/analytics') {
        return sendJson(204, {});
      }

      if (userApiKey !== ACCEPTED_USER_API_KEY) {
        return sendJson(401, REJECTED_USER_API_KEY_BODY);
      }

      if (method === 'GET' && url.pathname === '/api/v3.1/auth/session/info') {
        return sendJson(200, SESSION_INFO);
      }

      if (method === 'GET' && url.pathname === '/api/v3.1/org/consumer/config') {
        return sendJson(200, { enhanced_controls: false });
      }

      return sendJson(404, { error: `Unhandled mock route: ${method} ${url.pathname}` });
    });

  const server = await startMockServer('mock whoami server', handle, options);

  return { ...server, requests };
}

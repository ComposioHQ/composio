#!/usr/bin/env bun

import { DateTime, Effect, Option, Schema } from 'effect';
import type { HttpServerRequest } from 'effect/http';
import { requestUrl, sendJson, startMockServer, type MockServerOptions } from './_mock-server';
import { SESSION_INFO } from './mock-whoami-server';

/**
 * Mock agents.composio.dev + the minimal Apollo endpoints the login flows
 * touch. Point the CLI at it via COMPOSIO_AGENTS_BASE_URL / COMPOSIO_BASE_URL.
 */

const AGENT_IDENTITY = {
  status: 'READY',
  slug: 'e2e-agent',
  email: 'e2e-agent@agent.composio.ai',
  composio_agent_key: 'cak_e2e_agent',
  composio: {
    member_id: 'mem_e2e_agent',
    org_id: 'org_e2e_agent',
    project_id: 'proj_e2e_agent',
    user_api_key: 'uak_e2e_agent',
  },
} as const;

export interface MockAgentsServer {
  readonly hostBaseUrl: string;
  readonly dockerBaseUrl: string;
  readonly requests: string[];
  readonly agentIdentity: typeof AGENT_IDENTITY;
  readonly close: () => Promise<void>;
}

const CreateSessionBody = Schema.fromJsonString(
  Schema.Struct({ code_challenge_method: Schema.optional(Schema.Unknown) })
);

export async function startMockAgentsServer(
  options?: MockServerOptions
): Promise<MockAgentsServer> {
  const requests: string[] = [];

  const handle = (request: HttpServerRequest.HttpServerRequest) =>
    Effect.gen(function* () {
      const url = requestUrl(request);
      const method = request.method;

      requests.push(`${method} ${url.pathname}`);

      // agents.composio.dev surface
      if (method === 'POST' && url.pathname === '/api/signup') {
        return sendJson(200, AGENT_IDENTITY);
      }

      if (method === 'GET' && url.pathname === '/api/whoami') {
        const authorized =
          request.headers.authorization === `Bearer ${AGENT_IDENTITY.composio_agent_key}`;

        return sendJson(
          authorized ? 200 : 401,
          authorized ? AGENT_IDENTITY : { message: 'unauthorized' }
        );
      }

      // Apollo surface used by the default login path. Like Apollo, it acknowledges the
      // session's proof by echoing `code_challenge_method` when the request carried one.
      if (method === 'POST' && url.pathname === '/api/v3.1/cli/create-session') {
        const raw = yield* request.text.pipe(Effect.orElseSucceed(() => ''));
        const body =
          raw === ''
            ? {}
            : Option.getOrElse(Schema.decodeUnknownOption(CreateSessionBody)(raw), () => ({}));
        const expiresAt = DateTime.formatIso(DateTime.add(yield* DateTime.now, { minutes: 10 }));

        return sendJson(200, {
          id: 'e2e00000-0000-4000-8000-000000000001',
          code: 'E2E123',
          expiresAt,
          status: 'pending',
          // JSON leaves out an undefined method, as the original server did.
          code_challenge_method: body.code_challenge_method,
        });
      }

      // The session `composio whoami` reads, as the agent's account.
      if (method === 'GET' && url.pathname === '/api/v3.1/auth/session/info') {
        return sendJson(200, {
          ...SESSION_INFO,
          org_member: { ...SESSION_INFO.org_member, email: AGENT_IDENTITY.email },
        });
      }

      if (method === 'GET' && url.pathname === '/api/v3.1/org/consumer/config') {
        return sendJson(200, { enhanced_controls: false });
      }

      if (method === 'POST' && url.pathname === '/api/v3/cli/analytics') {
        return sendJson(204, {});
      }

      // Unmocked routes are non-fatal to the flows under test; 404 exercises
      // their degrade paths.
      return sendJson(404, { error: `Unhandled mock route: ${method} ${url.pathname}` });
    });

  const server = await startMockServer('mock agents server', handle, options);

  return { ...server, requests, agentIdentity: AGENT_IDENTITY };
}

import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { type Duration, Effect, Exit } from 'effect';
import { FetchHttpClient, HttpClientRequest } from 'effect/http';
import { fetchText } from '../scripts/lib/http';

// A target that records every request, and a backend that redirects to it.
const targetHits: string[] = [];
const target = Bun.serve({
  port: 0,
  fetch: request => {
    targetHits.push(`${request.method} ${request.headers.get('x-api-key') ?? ''}`);

    return Response.json({ items: [] });
  },
});
const backend = Bun.serve({
  port: 0,
  fetch: request =>
    new URL(request.url).pathname === '/stall'
      ? new Response(new ReadableStream({ start: controller => controller.enqueue('{') }))
      : Response.redirect(`${target.url.href}stolen`, 302),
});

afterAll(() => {
  void backend.stop(true);
  void target.stop(true);
});

const send = (pathname: string, timeout: Duration.Input = '5 seconds') =>
  Effect.runPromiseExit(
    fetchText(
      HttpClientRequest.get(new URL(pathname, backend.url), { headers: { 'x-api-key': 'secret' } }),
      timeout
    ).pipe(Effect.provide(FetchHttpClient.layer))
  );

test('fetchText fails on a redirect instead of following it', async () => {
  const exit = await send('/api');

  expect(Exit.isFailure(exit)).toBe(true);
  expect(targetHits).toEqual([]);
});

test('fetchText times out a body that stalls after its headers', async () => {
  const exit = await send('/stall', '200 millis');

  expect(Exit.isFailure(exit)).toBe(true);
});

test('examples-provision stops at a redirect without sending its key to the target', async () => {
  const directory = mkdtempSync(path.join(tmpdir(), 'examples-provision-redirect-'));
  const certificate = Bun.spawnSync(
    [
      'openssl',
      'req',
      '-x509',
      '-newkey',
      'rsa:2048',
      '-nodes',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-keyout',
      path.join(directory, 'key.pem'),
      '-out',
      path.join(directory, 'cert.pem'),
    ],
    { stdout: 'ignore', stderr: 'pipe' }
  );

  expect(certificate.exitCode).toBe(0);
  const secureBackend = Bun.serve({
    port: 0,
    tls: {
      cert: Bun.file(path.join(directory, 'cert.pem')),
      key: Bun.file(path.join(directory, 'key.pem')),
    },
    fetch: () => Response.redirect(`${target.url.href}stolen`, 302),
  });

  try {
    const child = Bun.spawn(
      [process.execPath, path.join(import.meta.dir, '../scripts/examples-provision.ts'), '--gc'],
      {
        env: {
          ...process.env,
          CI: 'true',
          COMPOSIO_API_KEY: 'synthetic-key',
          COMPOSIO_BASE_URL: `https://localhost:${secureBackend.port}`,
          NODE_TLS_REJECT_UNAUTHORIZED: '0',
        },
        stdout: 'pipe',
        stderr: 'pipe',
      }
    );

    expect(await child.exited).toBe(1);
    expect(await new Response(child.stderr).text()).toContain(
      'Transport error (GET https://localhost'
    );
    expect(targetHits).toEqual([]);
  } finally {
    void secureBackend.stop(true);
    rmSync(directory, { recursive: true, force: true });
  }
});

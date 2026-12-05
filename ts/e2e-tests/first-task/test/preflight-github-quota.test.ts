/**
 * A claude/plugin cell's published setup fetches a release from GitHub's API, which allows an
 * IP 60 anonymous requests an hour. The preflight reads what is left from `/rate_limit`,
 * which spends none of it, and the gate blocks the cells that would find it spent instead of
 * letting their setup fail after the host and CLI are installed. The HTTP client is a stand-in.
 */
import { describe, expect, test } from 'bun:test';
import { Effect, Layer } from 'effect';
import { HttpClient, HttpClientResponse } from 'effect/http';
import { describeCases, planMatrix, type PlannedCell } from '../src/plan';
import {
  gateFor,
  GITHUB_API_MARGIN,
  githubApiQuota,
  type Checked,
  type GithubApiQuota,
  type HostsData,
  type PreflightReport,
} from '../src/preflight';
import { RUN_CASES } from '../src/run/cells';

const answering = (status: number, body: string, requested: Array<string> = []) =>
  Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request, url) =>
      Effect.sync(() => {
        requested.push(url.toString());
        return HttpClientResponse.fromWeb(request, new Response(body, { status }));
      })
    )
  );

const RESET = 1_796_400_000;

describe('githubApiQuota', () => {
  test("reads the core quota from GitHub's rate_limit answer", async () => {
    const requested: Array<string> = [];
    const quota = await Effect.runPromise(
      githubApiQuota.pipe(
        Effect.provide(
          answering(
            200,
            JSON.stringify({
              resources: { core: { limit: 60, remaining: 3, reset: RESET, used: 57 } },
              rate: { limit: 60, remaining: 3, reset: RESET },
            }),
            requested
          )
        )
      )
    );
    expect(requested).toEqual(['https://api.github.com/rate_limit']);
    expect(quota).toEqual({
      limit: 60,
      remaining: 3,
      resetAt: new Date(RESET * 1000).toISOString(),
    });
  });

  test('is unknown when GitHub does not answer with a quota', async () => {
    const quota = await Effect.runPromise(
      githubApiQuota.pipe(Effect.provide(answering(503, 'unavailable')))
    );
    expect(quota).toBeNull();
  });
});

describe('the gate', () => {
  const skipped = <D>(): Checked<D> => ({ status: 'skipped', detail: 'not checked', data: null });
  const reportWith = (githubApi: GithubApiQuota | null): PreflightReport => {
    const hosts: HostsData = { hosts: [], plugins: [], githubApi };
    return {
      generatedAt: '2026-12-04T00:00:00.000Z',
      scope: 'run',
      environmentName: 'staging',
      repo: skipped(),
      environment: skipped(),
      catalog: skipped(),
      reference: skipped(),
      credentials: skipped(),
      models: skipped(),
      sdkVersions: skipped(),
      cliRelease: skipped(),
      hosts: { status: 'ok', detail: '', data: hosts },
    };
  };
  const hostCells = planMatrix(describeCases(RUN_CASES).descriptors).cells.filter(
    (cell): cell is PlannedCell & { surface: { kind: 'host' } } =>
      cell.blocked === null && cell.surface.kind === 'host'
  );
  const claudePlugin = hostCells.filter(
    cell => cell.surface.host === 'claude' && cell.surface.condition === 'plugin'
  );
  const others = hostCells.filter(cell => !claudePlugin.includes(cell));
  const quota = (remaining: number): GithubApiQuota => ({
    limit: 60,
    remaining,
    resetAt: new Date(RESET * 1000).toISOString(),
  });

  test('lets through as many claude/plugin cells as the quota allows, and blocks the rest', () => {
    expect(claudePlugin.length).toBeGreaterThan(2);
    const gate = gateFor(reportWith(quota(GITHUB_API_MARGIN + 2)), () => undefined);
    const blocks = claudePlugin.map(gate);
    expect(blocks.slice(0, 2)).toEqual([null, null]);
    for (const block of blocks.slice(2)) {
      expect(block).toMatchObject({ reason: 'environment-unreachable' });
      expect(block?.detail).toContain('GitHub');
      expect(block?.detail).toContain(new Date(RESET * 1000).toISOString());
    }
  });

  test('never blocks a cell whose setup spends no GitHub quota', () => {
    expect(others.length).toBeGreaterThan(0);
    const gate = gateFor(reportWith(quota(0)), () => undefined);
    for (const cell of others) expect(gate(cell)).toBeNull();
  });

  test('blocks nothing when the quota is unknown', () => {
    const gate = gateFor(reportWith(null), () => undefined);
    for (const cell of claudePlugin) expect(gate(cell)).toBeNull();
  });
});

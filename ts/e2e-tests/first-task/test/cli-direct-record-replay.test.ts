/**
 * A `cli-direct` variant recorded and replayed with no key and no network. A local HTTP server
 * stands in for the staging backend and dashboard, and a stand-in `composio` for the
 * published CLI: it talks to the two origins the real one does, from the environment the
 * variant gives it. Everything else (the clean home, `orgs switch`, the control's operations
 * and grading, the recorders, promotion, replay) is the suite's own code.
 */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, FileSystem, Layer } from 'effect';
import { FetchHttpClient, HttpClient, HttpClientRequest } from 'effect/http';
import { recordBackend } from '../src/backend/recorder';
import { sourceHashOf } from '../src/cases/index';
import { firstTaskConfig } from '../src/config';
import type { Row } from '../src/domain';
import {
  BACKEND_CASSETTE_FILE,
  DASHBOARD_CASSETTE_FILE,
  MANIFEST_FILE,
  readBundle,
} from '../src/fixtures/bundle';
import { hostsCacheRoot, packageRoot } from '../src/hosts/home';
import { describeCases, planMatrix, type PlannedVariant } from '../src/plan';
import { RUN_CASES, runCaseById } from '../src/run/variants';
import { driveCliDirectWith, type CliInstaller } from '../src/run/cli-direct-variant';
import {
  CLI_REPLAY_DEPENDENCIES_ARTIFACT,
  PLACEHOLDER_USER_KEY,
  recordCliDirectRow,
  replayCliDirectRow,
} from '../src/run/cli-direct-recording';
import type { BatchContext } from '../src/run/context';
import { PROMOTED } from '../src/run/record';
import { REPRODUCED_ARTIFACT } from '../src/run/replay';
import { Endpoints, HostError } from '../src/services';
import { committedRowIds, readJson, reindex, replayRow, reseal, writeJson } from './run-support';

const USER_KEY = 'uak_cliDirectRecordTest0123456789';
const ORG_ID = 'org_firsttaskstandin';
const LAYOUT_VARIANT = 'cli-direct-test-record-replay';
const { composioBaseUrl, composioWebUrl } = firstTaskConfig.environment;

const variantOf = (caseId: string): PlannedVariant => {
  const plan = planMatrix(describeCases(RUN_CASES).descriptors, {
    filters: { case: [caseId], surface: ['cli-direct'] },
  });
  const variant = plan.variants[0];

  if (variant === undefined) throw new Error(`no cli-direct variant for ${caseId}`);

  return variant;
};
const variant = variantOf('cli-execute-by-slug');
const kase = runCaseById(variant.case.id);

if (kase === undefined) throw new Error(`${variant.case.id} is not registered`);

/** Every request that reached the stand-in staging, with the credential it carried. */
const seen: Array<{ origin: string; method: string; path: string; key: string | null }> = [];
let server: ReturnType<typeof Bun.serve> | null = null;
let scratch = '';
let script = '';
let keyLog = '';
let fixtures = '';

const ITEM = { id: 8863, by: 'dhouston', title: 'My YC app: Dropbox' };

/** The stand-in staging: the backend under /backend, the dashboard under /dashboard. */
const serve = (request: Request): Response => {
  const url = new URL(request.url);
  const [, origin = '', ...rest] = url.pathname.split('/');
  const path = `/${rest.join('/')}`;

  seen.push({
    origin,
    method: request.method,
    path,
    key: request.headers.get('x-user-api-key') ?? request.headers.get('authorization'),
  });

  if (origin === 'backend' && path === '/api/v3/org/list') {
    return Response.json({ items: [{ id: ORG_ID, name: 'First task' }] });
  }

  if (origin === 'backend' && path === '/api/v3/tools/HACKERNEWS_GET_ITEM') {
    // Echoes the key back, as some staging answers do: the cassette must not keep it.
    return Response.json({
      slug: 'HACKERNEWS_GET_ITEM',
      toolkit: { slug: 'hackernews' },
      api_key: USER_KEY,
    });
  }

  if (origin === 'dashboard' && path === '/api/cli/trpc/execute' && request.method === 'POST') {
    return Response.json({
      result: {
        data: {
          json: {
            ok: true,
            response: { result_type: 'completed', successful: true, data: ITEM },
          },
        },
      },
    });
  }

  return Response.json({ error: 'not found' }, { status: 404 });
};

/**
 * The stand-in `composio`. Like the published CLI it reads COMPOSIO_BASE_URL,
 * COMPOSIO_WEB_URL and COMPOSIO_USER_API_KEY, keeps the chosen org in its home, and executes
 * through the dashboard. It logs the key it was given, so a test can see which one.
 */
const standInSource = (log: string): string => `
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
const base = process.env.COMPOSIO_BASE_URL;
const web = process.env.COMPOSIO_WEB_URL;
const key = process.env.COMPOSIO_USER_API_KEY ?? '';
appendFileSync(${JSON.stringify(log)}, key + '\\n');
const orgFile = process.env.HOME + '/.composio/org';
if (args.includes('--help')) {
  console.log('Commands: whoami search tools execute run dev toolkits orgs');
  console.log('Flags: --data --get-schema --toolkits --limit --file toolkit slug search info version');
  process.exit(0);
}
if (args[0] === 'orgs' && args[1] === 'list') {
  const listed = await fetch(base + '/api/v3/org/list', { headers: { 'x-user-api-key': key } });
  console.log(JSON.stringify((await listed.json()).items));
  process.exit(listed.ok ? 0 : 1);
}
if (args[0] === 'orgs' && args[1] === 'switch') {
  mkdirSync(process.env.HOME + '/.composio', { recursive: true });
  writeFileSync(orgFile, args[args.indexOf('--org-id') + 1]);
  process.exit(0);
}
if (args[0] === 'execute') {
  const org = readFileSync(orgFile, 'utf8');
  const slug = args[1];
  const tool = await fetch(base + '/api/v3/tools/' + slug, { headers: { 'x-user-api-key': key, 'x-org-id': org } });
  if (!tool.ok) { console.error('Tool ' + slug + ' not found'); process.exit(1); }
  const executed = await fetch(web + '/api/cli/trpc/execute', {
    method: 'POST',
    headers: { authorization: 'Bearer ' + key, 'x-org-id': org, 'content-type': 'application/json' },
    // The key in a body: the recorder scrubs the real one, the replayer the placeholder.
    body: JSON.stringify({ json: { tool_slug: slug, arguments: JSON.parse(args[args.indexOf('--data') + 1]), note: 'sent by ' + key } }),
  });
  const reply = await executed.json().catch(() => null);
  const outcome = reply?.result?.data?.json;
  if (!executed.ok || outcome?.ok !== true) { console.error('execution failed: HTTP ' + executed.status); process.exit(1); }
  console.log(JSON.stringify(outcome.response));
  process.exit(0);
}
console.error('the stand-in does not know: ' + args.join(' '));
process.exit(2);
`;

/** Puts the stand-in on the variant's PATH where the published installer would put \`composio\`. */
const standIn: CliInstaller = ({ layout }) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const shim = `${layout.bin}/composio`;

    yield* fs.writeFileString(shim, `#!/bin/sh\nexec '${process.execPath}' '${script}' "$@"\n`);
    yield* fs.chmod(shim, 0o755);
    return { cliReleaseTag: firstTaskConfig.cli.releaseTag, cliVersion: 'stand-in' };
  }).pipe(
    Effect.mapError(
      cause => new HostError({ host: 'composio-cli', kind: 'setup-failed', message: String(cause) })
    )
  );
const drive = driveCliDirectWith(standIn, { variant: LAYOUT_VARIANT });

/** Forwards what the recorders send to staging to the stand-in, origin by origin. */
const upstream = (dashboardPort?: number) =>
  Effect.map(HttpClient.HttpClient, client =>
    HttpClient.mapRequest(client, request => {
      const port = server?.port ?? 0;
      const url = request.url
        .replace(new URL(composioBaseUrl).origin, `http://127.0.0.1:${port}/backend`)
        .replace(
          new URL(composioWebUrl).origin,
          `http://127.0.0.1:${dashboardPort ?? port}/dashboard`
        );

      return HttpClientRequest.setUrl(request, url);
    })
  );

const contextOf = (mode: Row['mode'], fixturesRoot: string): BatchContext => ({
  batchId: `test-cli-${mode}`,
  startedAt: new Date().toISOString(),
  mode,
  repoSha: 'test',
  packageRoot,
  resultsRoot: mkdtempSync(join(tmpdir(), 'first-task-cli-results-')),
  fixturesRoot,
  gate: () => null,
  aimockVersion: 'test',
  progress: () => undefined,
});

const endpoints = Layer.succeed(
  Endpoints,
  Endpoints.of({
    mode: 'live',
    composioBaseUrl,
    composioWebUrl,
    providerBaseUrl: provider => firstTaskConfig.providers[provider].baseUrl,
    providerCredential: () => Effect.succeed('unused'),
    composioProjectKey: Effect.succeed('unused'),
    composioUserKey: Effect.succeed(USER_KEY),
  })
);
const services = Layer.mergeAll(BunServices.layer, FetchHttpClient.layer, endpoints);

const record = (fixturesRoot: string, dashboardPort?: number) =>
  Effect.runPromise(
    Effect.gen(function* () {
      return yield* recordCliDirectRow({
        variant,
        kase,
        context: contextOf('record', fixturesRoot),
        caseSourceHash: sourceHashOf(kase),
        drive,
        upstream: yield* upstream(dashboardPort),
      });
    }).pipe(Effect.provide(services))
  );

const replay = (fixturesRoot: string) =>
  Effect.runPromise(
    replayCliDirectRow({
      variant,
      kase,
      context: contextOf('replay', fixturesRoot),
      caseSourceHash: sourceHashOf(kase),
      drive,
      writeTrace: false,
      now: new Date(),
    }).pipe(Effect.provide(services))
  );

/** A copy of the recorded fixtures directory, for one test to tamper with. */
/** A private fixtures directory and the variant's bundle inside it. */
type FixturesCopy = { readonly root: string; readonly dir: string };

const copyFixtures = (): FixturesCopy => {
  const root = mkdtempSync(join(tmpdir(), 'first-task-cli-fixtures-'));

  cpSync(fixtures, root, { recursive: true });
  return { root, dir: join(root, variant.rowId) };
};

const keysSince = (offset: number): ReadonlyArray<string> =>
  readFileSync(keyLog, 'utf8')
    .slice(offset)
    .split('\n')
    .filter(line => line !== '');

let recorded: Row | null = null;

beforeAll(async () => {
  scratch = mkdtempSync(join(tmpdir(), 'first-task-cli-record-'));
  script = join(scratch, 'composio-stand-in.ts');
  keyLog = join(scratch, 'keys.log');
  writeFileSync(script, standInSource(keyLog));
  appendFileSync(keyLog, '');
  fixtures = mkdtempSync(join(tmpdir(), 'first-task-cli-promoted-'));
  server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: serve });
  recorded = await record(fixtures);
});

afterAll(async () => {
  await server?.stop(true);
  rmSync(scratch, { recursive: true, force: true });
  rmSync(`${hostsCacheRoot}/${LAYOUT_VARIANT}`, { recursive: true, force: true });
});

describe('recording a cli-direct variant', () => {
  test('runs the CLI against a recorder per origin with the real key, and promotes the run', () => {
    expect(recorded).toMatchObject({
      status: 'passed',
      surface: { kind: 'cli-direct' },
      dependencies: { model: 'none', backend: 'real', judge: 'none' },
      artifacts: { recording: PROMOTED, cliOperation: 'execute-by-slug' },
    });
    // Both origins were reached through the recorders, with the key the CLI was given.
    expect(seen.map(each => `${each.origin} ${each.method} ${each.path}`)).toEqual([
      'backend GET /api/v3/org/list',
      'backend GET /api/v3/tools/HACKERNEWS_GET_ITEM',
      'dashboard POST /api/cli/trpc/execute',
    ]);
    expect(seen.map(each => each.key)).toEqual([USER_KEY, USER_KEY, `Bearer ${USER_KEY}`]);
  });

  test('the bundle holds both cassettes, listed and digested, and no trace of the key', async () => {
    const dir = join(fixtures, variant.rowId);
    const manifest = readJson<{
      model: unknown;
      versions: Record<string, string | null>;
      turns: Record<string, ReadonlyArray<string>>;
      files: ReadonlyArray<{ path: string }>;
    }>(join(dir, MANIFEST_FILE));

    expect(manifest.model).toBeNull();
    expect(manifest.versions).toEqual({
      sdk: null,
      cli: firstTaskConfig.cli.releaseTag,
      host: null,
      plugin: null,
    });
    expect(manifest.turns).toEqual({
      llm: [],
      backend: ['backend#000', 'backend#001'],
      judge: [],
      dashboard: ['dashboard#000'],
    });
    expect(manifest.files.map(file => file.path)).toEqual([
      BACKEND_CASSETTE_FILE,
      DASHBOARD_CASSETTE_FILE,
      'trace.json',
      'verdict.json',
    ]);

    for (const file of [BACKEND_CASSETTE_FILE, DASHBOARD_CASSETTE_FILE, 'trace.json']) {
      expect(readFileSync(join(dir, file), 'utf8')).not.toContain(USER_KEY);
    }

    const dashboard = readJson<{ origin: string; interactions: ReadonlyArray<unknown> }>(
      join(dir, DASHBOARD_CASSETTE_FILE)
    );

    expect(dashboard.origin).toBe(new URL(composioWebUrl).origin);
    expect(dashboard.interactions[0]).toMatchObject({
      method: 'POST',
      path: '/api/cli/trpc/execute',
      requestBody: {
        json: { json: { note: 'sent by [REDACTED]', tool_slug: 'HACKERNEWS_GET_ITEM' } },
      },
    });
    const bundle = await Effect.runPromise(
      readBundle(fixtures, variant.rowId).pipe(Effect.provide(BunServices.layer))
    );

    expect(bundle.present.dashboard).toEqual(['dashboard#000']);
    expect(bundle.verdict.passed).toBe(true);
  });

  test('a recording an origin did not answer is kept as failed evidence, not promoted', async () => {
    const elsewhere = mkdtempSync(join(tmpdir(), 'first-task-cli-unpromoted-'));
    // Nothing listens on port 9: the dashboard cannot be reached.
    const row = await record(elsewhere, 9);

    expect(row.status).toBe('failed');
    expect(row.artifacts.recording).toContain(
      'not promoted: 1 dashboard request(s) got no upstream answer'
    );
    expect(row.artifacts.recordingLocation).toContain('failed-evidence');
    expect(existsSync(join(elsewhere, variant.rowId))).toBe(false);
  });
});

describe('replaying a cli-direct variant', () => {
  test('reproduces the live verdict with a placeholder key, the stand-in staging gone', async () => {
    await server?.stop(true);
    const before = readFileSync(keyLog, 'utf8').length;
    const row = await replay(fixtures);

    expect(row).toMatchObject({
      status: 'passed',
      mode: 'replay',
      dependencies: { model: 'none', backend: 'recorded', judge: 'none' },
      artifacts: { [REPRODUCED_ARTIFACT]: 'true', replayIssues: '0', lastLiveVerdict: 'passed' },
    });
    expect(row.artifacts[CLI_REPLAY_DEPENDENCIES_ARTIFACT]).toContain('recorded cassettes');
    const keys = keysSince(before);

    expect(keys.length).toBeGreaterThan(0);
    expect(new Set(keys)).toEqual(new Set([PLACEHOLDER_USER_KEY]));
  });

  test('a missing cassette leaves the row stale', async () => {
    const { dir } = copyFixtures();

    rmSync(join(dir, DASHBOARD_CASSETTE_FILE));
    const row = await replay(join(dir, '..'));

    expect(row.status).toBe('stale');
    expect(row.statusDetail).toContain(
      `${DASHBOARD_CASSETTE_FILE} is listed in the manifest and absent`
    );
  });

  test('a bundle recorded without a dashboard cassette is stale, not replayed against nothing', async () => {
    const { root, dir } = copyFixtures();

    rmSync(join(dir, DASHBOARD_CASSETTE_FILE));
    const manifestFile = join(dir, MANIFEST_FILE);
    const manifest = readJson<{
      turns: Record<string, unknown>;
      files: ReadonlyArray<{ path: string }>;
    }>(manifestFile);
    const { dashboard: _dropped, ...turns } = manifest.turns;

    writeJson(manifestFile, {
      ...manifest,
      turns,
      files: manifest.files.filter(file => file.path !== DASHBOARD_CASSETTE_FILE),
    });
    reindex(root);
    const row = await replay(root);

    expect(row.status).toBe('stale');
    expect(row.statusDetail).toContain(`the bundle has no ${DASHBOARD_CASSETTE_FILE}`);
  });

  test('an edited cassette is refused before anything runs', async () => {
    const { root, dir } = copyFixtures();
    const file = join(dir, DASHBOARD_CASSETTE_FILE);

    writeFileSync(file, readFileSync(file, 'utf8').replace('dhouston', 'mallory'));
    const row = await replay(root);

    expect(row.status).toBe('stale');
    expect(row.statusDetail).toContain(
      `${DASHBOARD_CASSETTE_FILE} differs from the digest in the manifest`
    );
  });

  test('an edited answer that changes the outcome fails as a different verdict', async () => {
    const { root, dir } = copyFixtures();
    const file = join(dir, DASHBOARD_CASSETTE_FILE);
    // The dashboard now answers with another item, so the printed result lacks the ID asked for.
    // The request comes first in an interaction and keeps its ID; the answer is the last one.
    const text = readFileSync(file, 'utf8');
    const answer = text.lastIndexOf('"id":8863');

    writeFileSync(file, `${text.slice(0, answer)}"id":1${text.slice(answer + '"id":8863'.length)}`);
    reseal(dir);
    const row = await replay(root);

    expect(row.status).toBe('failed');
    expect(row.artifacts[REPRODUCED_ARTIFACT]).toBe('false');
    expect(row.statusDetail).toContain('the replayed verdict differs from the last live verdict');
  });

  test('a request no exchange answers fails the row and names the channel', async () => {
    const { root, dir } = copyFixtures();
    const file = join(dir, DASHBOARD_CASSETTE_FILE);

    // The recorded request asked for another item than the CLI does.
    writeFileSync(file, readFileSync(file, 'utf8').replace('"id":8863', '"id":8864'));
    reseal(dir);
    const row = await replay(root);

    expect(row.status).toBe('failed');
    expect(row.artifacts.replayIssues).toBe('2');
    expect(row.statusDetail).toContain('unmatched dashboard turn POST /api/cli/trpc/execute');
    expect(row.statusDetail).toContain('unused dashboard turn dashboard#000');
  });

  test('a cli-direct row with no bundle is blocked as no-recording, before anything is installed', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'first-task-cli-empty-'));
    const disabled = await replayRow(variant.rowId, empty);

    expect(disabled.blocked?.reason).toBe('cli-replay-not-enabled');
    const row = await replayRow(variant.rowId, empty, { allowCliReplay: true });

    expect(row).toMatchObject({ status: 'blocked', blocked: { reason: 'no-recording' } });
  });
});

describe('bundles without a dashboard cassette', () => {
  test('a committed SDK bundle reads as it did: no dashboard, no dashboard turns', async () => {
    const rowId = committedRowIds().find(id => id.includes('__sdk-'));

    if (rowId === undefined) return;

    const bundle = await Effect.runPromise(
      readBundle(join(packageRoot, firstTaskConfig.recording.fixturesDir), rowId).pipe(
        Effect.provide(BunServices.layer)
      )
    );

    expect(bundle.dashboard).toBeNull();
    expect(bundle.present.dashboard).toBeUndefined();
    expect(bundle.manifest.turns.dashboard).toBeUndefined();
  });
});

describe('the recorder', () => {
  test('records from the configured backend and dashboard origins only', async () => {
    const error = await Effect.runPromise(
      recordBackend({
        mode: 'record',
        origin: 'https://example.com',
        cassettePath: join(tmpdir(), 'never-written.json'),
      }).pipe(Effect.flip, Effect.scoped, Effect.provide(services))
    );

    expect(error).toMatchObject({ operation: 'start' });
    expect(error.message).toContain('only the configured backend and dashboard origins');
  });
});

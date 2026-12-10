/**
 * A host variant recorded and replayed with no key. The host is the real Pi the config pins;
 * a loopback server stands in for its model provider and for the staging backend and
 * dashboard, and a stand-in `composio` for the published CLI (the one the `cli-direct` test
 * uses). Everything else (the clean home, the runner, the recorders, the normalization of
 * the host's requests, promotion and replay) is the suite's own code.
 *
 * The stand-in model answers the first request with a shell command that changes into the
 * working directory its system prompt names, so the recorded answer holds a path of the
 * recording variant: the replay passes only if that path is served back as the replay's own.
 */
import { afterAll, describe, expect, test } from 'bun:test';
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { homedir, tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect, FileSystem, Layer } from 'effect';
import { FetchHttpClient, HttpClient, HttpClientRequest } from 'effect/http';
import { sourceHashOf } from '../src/cases/index';
import { forgetLearnedIdentities } from '../src/scan/index';
import { firstTaskConfig } from '../src/config';
import type { Row } from '../src/domain';
import { JudgeEndpoints } from '../src/endpoints';
import { MANIFEST_FILE } from '../src/fixtures/bundle';
import type { Manifest } from '../src/fixtures/manifest';
import { binaryNotInstalled } from '../src/hosts/blocked';
import { hostToolsRoot, onParentPath, packageRoot, type installCli } from '../src/hosts/home';
import { runHostVariant } from '../src/hosts/runner';
import { AIMOCK_PLACEHOLDER_KEY } from '../src/llm/aimock';
import { HOST_NORMALIZATION } from '../src/llm/normalize';
import { describeCases, planMatrix, type PlannedVariant } from '../src/plan';
import { RUN_CASES, runCaseById } from '../src/run/variants';
import { PLACEHOLDER_USER_KEY } from '../src/run/cli-direct-recording';
import type { BatchContext } from '../src/run/context';
import {
  HOST_REPLAY_DEPENDENCIES_ARTIFACT,
  recordHostRow,
  replayHostRow,
  UNKEYED_TOOL_RESULTS_ARTIFACT,
} from '../src/run/host-recording';
import { PROMOTED } from '../src/run/record';
import { batchProblems, committedBundleRowIds, REPRODUCED_ARTIFACT } from '../src/run/replay';
import { scanFindings } from '../src/scan/index';
import { Endpoints, HostError, type EndpointsShape } from '../src/services';
import { committedFixtures, readJson, reseal } from './run-support';

const USER_KEY = 'uak_hostRecordTest0123456789';
const PROVIDER_KEY = 'test-provider-key-hostRecord0123456789';
/** Shaped like a real org ID, so the scanner learns it and the CLI is handed its placeholder. */
const ORG_ID = 'ok_firsttaskstandin1';
const ITEM = { id: 8863, by: 'dhouston', title: 'My YC app: Dropbox - Throw away your USB drive' };
const ANSWER = `Item ${ITEM.id} is "${ITEM.title}", posted by ${ITEM.by}.`;
const { composioBaseUrl, composioWebUrl } = firstTaskConfig.environment;
/** A Pi turn, its installs and two runs of it fit in this with room to spare. */
const HOST_TIMEOUT = 180_000;

const variantOf = (caseId: string): PlannedVariant => {
  const plan = planMatrix(describeCases(RUN_CASES).descriptors, {
    filters: { case: [caseId], host: ['pi'] },
  });
  const variant = plan.variants.find(each => each.surface.kind === 'host');

  if (variant === undefined) throw new Error(`no pi variant for ${caseId}`);

  return variant;
};
const variant = variantOf('cli-execute-by-slug');
const kase = runCaseById(variant.case.id);

if (kase === undefined) throw new Error(`${variant.case.id} is not registered`);

const pi = firstTaskConfig.hosts.find(host => host.id === 'pi');
/** The pinned Pi: on PATH, or installed into this package's cache by an earlier run. */
const piInstalled =
  onParentPath('pi') !== null ||
  existsSync(`${hostToolsRoot}/mise-data/installs/pi/${pi?.version ?? ''}`);

/** Every request that reached a stand-in, with the credential it carried. */
const seen: Array<{ origin: string; method: string; path: string; key: string | null }> = [];
let staging: ReturnType<typeof Bun.serve> | null = null;
let provider: ReturnType<typeof Bun.serve> | null = null;
const scratch = mkdtempSync(join(tmpdir(), 'first-task-host-record-'));
const script = join(scratch, 'composio-stand-in.ts');
const keyLog = join(scratch, 'keys.log');
const fixtures = mkdtempSync(join(tmpdir(), 'first-task-host-promoted-'));
/** The run directories the variants made under `.cache/hosts`, removed at the end. */
const runRoots: Array<string> = [];

/** The stand-in staging: the backend under /backend, the dashboard under /dashboard. */
const serveStaging = (request: Request): Response => {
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

  // As staging does: a request scoped to an org it does not know is answered as a bad key.
  const org = request.headers.get('x-org-id');

  if (org !== null && org !== ORG_ID) {
    return Response.json(
      { error: { code: 902, message: 'Invalid user API key' } },
      { status: 401 }
    );
  }

  if (origin === 'backend' && path === '/api/v3/tools/HACKERNEWS_GET_ITEM') {
    return Response.json({ slug: 'HACKERNEWS_GET_ITEM', toolkit: { slug: 'hackernews' } });
  }

  if (origin === 'dashboard' && path === '/api/cli/trpc/execute' && request.method === 'POST') {
    return Response.json({
      result: {
        data: {
          json: { ok: true, response: { result_type: 'completed', successful: true, data: ITEM } },
        },
      },
    });
  }

  return Response.json({ error: 'not found' }, { status: 404 });
};

/** A Chat Completions request as Pi sends it to the stand-in provider. */
type ChatRequest = {
  model: string;
  stream?: boolean;
  messages: ReadonlyArray<{ role: string; content: unknown }>;
};

/**
 * The stand-in provider, on the Chat Completions wire Pi speaks to OpenRouter: a shell command
 * in the working directory the system prompt names, then the answer once a tool result is in.
 */
const serveProvider = async (request: Request): Promise<Response> => {
  const url = new URL(request.url);

  seen.push({
    origin: 'provider',
    method: request.method,
    path: url.pathname,
    key: request.headers.get('authorization'),
  });
  const body: ChatRequest = await request.json();
  const answered = body.messages.at(-1)?.role === 'tool';
  const system = body.messages.find(message => message.role === 'system')?.content;
  const cwd = /<cwd>\s*([^\s<]+)\s*<\/cwd>/.exec(String(system))?.[1] ?? '.';
  const command = `cd ${cwd} && composio execute HACKERNEWS_GET_ITEM --data '{"id":${ITEM.id}}'`;
  const delta = answered
    ? { role: 'assistant', content: ANSWER }
    : {
        role: 'assistant',
        content: null,
        tool_calls: [
          {
            index: 0,
            id: 'call_host_record_01',
            type: 'function',
            function: { name: 'bash', arguments: JSON.stringify({ command, timeout: 60 }) },
          },
        ],
      };

  const chunk = (fields: Record<string, unknown>) => ({
    id: answered ? 'gen-2' : 'gen-1',
    object: 'chat.completion.chunk',
    model: body.model,
    ...fields,
  });

  const chunks = [
    chunk({ choices: [{ index: 0, delta, finish_reason: null }] }),
    chunk({
      choices: [{ index: 0, delta: {}, finish_reason: answered ? 'stop' : 'tool_calls' }],
      usage: { prompt_tokens: answered ? 420 : 380, completion_tokens: 24, total_tokens: 400 },
    }),
  ];

  return new Response(
    `${chunks.map(each => `data: ${JSON.stringify(each)}\n\n`).join('')}data: [DONE]\n\n`,
    { headers: { 'content-type': 'text/event-stream' } }
  );
};

/** The `cli-direct` test's stand-in `composio`: it logs the key it was given. */
const standInSource = (log: string): string => `
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const args = process.argv.slice(2);
const base = process.env.COMPOSIO_BASE_URL;
const web = process.env.COMPOSIO_WEB_URL;
const key = process.env.COMPOSIO_USER_API_KEY ?? '';
appendFileSync(${JSON.stringify(log)}, key + '\\n');
const orgFile = process.env.HOME + '/.composio/org';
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
    body: JSON.stringify({ json: { tool_slug: slug, arguments: JSON.parse(args[args.indexOf('--data') + 1]) } }),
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

const releaseTag = firstTaskConfig.cli.releaseTag;

/** Puts the stand-in where the published installer would put \`composio\`. */
const standInCli: typeof installCli = ({ layout }) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const shim = `${layout.bin}/composio`;

    yield* fs.writeFileString(shim, `#!/bin/sh\nexec '${process.execPath}' '${script}' "$@"\n`);
    yield* fs.chmod(shim, 0o755);
    return {
      releaseTag,
      version: 'stand-in',
      binaryPath: shim,
      binarySha256: 'stand-in',
      release: {
        releaseTag,
        archiveName: 'stand-in',
        checksumLine: 'stand-in',
        archiveSha256: 'stand-in',
        archiveMatchesChecksum: true,
        binarySha256: 'stand-in',
      },
      binaryMatchesRelease: true,
      command: 'stand-in',
      pluginSetup: 'default' as const,
      installerSha256: 'stand-in',
    };
  }).pipe(
    Effect.mapError(
      cause => new HostError({ host: 'composio-cli', kind: 'setup-failed', message: String(cause) })
    )
  );

/** The real runner with the stand-in CLI, noting each run directory it makes. */
const drive: typeof runHostVariant = (hostVariant, options) =>
  runHostVariant(hostVariant, {
    composioLogin: 'required',
    allowMise: true,
    ...options,
    installCli: standInCli,
    budget: { variantWallTimeSeconds: 120 },
    paths: {
      layout: layout => {
        runRoots.push(layout.root);
        options?.paths?.layout(layout);
      },
      hostBinary: path => options?.paths?.hostBinary(path),
    },
  });

/** Forwards what the cassette recorders send to staging to the stand-in, origin by origin. */
const upstream = Effect.map(HttpClient.HttpClient, client =>
  HttpClient.mapRequest(client, request => {
    const port = staging?.port ?? 0;
    const url = request.url
      .replace(new URL(composioBaseUrl).origin, `http://127.0.0.1:${port}/backend`)
      .replace(new URL(composioWebUrl).origin, `http://127.0.0.1:${port}/dashboard`);

    return HttpClientRequest.setUrl(request, url);
  })
);

const contextOf = (mode: Row['mode'], fixturesRoot: string): BatchContext => ({
  batchId: `test-host-${mode}`,
  startedAt: new Date().toISOString(),
  mode,
  repoSha: 'test',
  packageRoot,
  resultsRoot: mkdtempSync(join(tmpdir(), 'first-task-host-results-')),
  fixturesRoot,
  gate: () => null,
  aimockVersion: 'test',
  progress: () => undefined,
});

/** What the batch holds in record mode: the real keys, which only the recorders get. */
const liveShape: EndpointsShape = {
  mode: 'live',
  composioBaseUrl,
  composioWebUrl,
  providerBaseUrl: name => firstTaskConfig.providers[name].baseUrl,
  providerCredential: () => Effect.succeed(PROVIDER_KEY),
  composioProjectKey: Effect.succeed('unused'),
  composioUserKey: Effect.succeed(USER_KEY),
};
const services = Layer.mergeAll(
  BunServices.layer,
  FetchHttpClient.layer,
  Layer.succeed(Endpoints, Endpoints.of(liveShape)),
  Layer.succeed(JudgeEndpoints, JudgeEndpoints.of(liveShape))
);

const record = (fixturesRoot: string): Promise<Row> =>
  Effect.runPromise(
    Effect.gen(function* () {
      return yield* recordHostRow({
        variant,
        kase,
        context: contextOf('record', fixturesRoot),
        caseSourceHash: sourceHashOf(kase),
        drive,
        upstream: yield* upstream,
        modelUpstreams: { openrouter: `http://127.0.0.1:${provider?.port ?? 0}` },
      });
    }).pipe(Effect.provide(services))
  );

const replay = (fixturesRoot: string): Promise<Row> =>
  Effect.runPromise(
    replayHostRow({
      variant,
      kase,
      context: contextOf('replay', fixturesRoot),
      caseSourceHash: sourceHashOf(kase),
      drive,
      writeTrace: false,
      now: new Date(),
    }).pipe(Effect.provide(Layer.mergeAll(BunServices.layer, FetchHttpClient.layer)))
  );

const keysSince = (offset: number): ReadonlyArray<string> =>
  readFileSync(keyLog, 'utf8')
    .slice(offset)
    .split('\n')
    .filter(line => line !== '');

const filesUnder = (dir: string): ReadonlyArray<string> =>
  readdirSync(dir).flatMap(name => {
    const path = join(dir, name);

    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });

let recorded: Row | null = null;

afterAll(async () => {
  forgetLearnedIdentities();
  await staging?.stop(true);
  await provider?.stop(true);
  rmSync(scratch, { recursive: true, force: true });

  for (const root of runRoots) rmSync(root, { recursive: true, force: true });
});

/**
 * A committed host bundle, replayed on a machine where the host cannot run. The variant did not
 * run at all, so every recorded turn is unused: that is an infrastructure outage, and the row
 * must say so with its own block rather than reading as the model failing the case.
 */
describe('a host bundle whose variant cannot run', () => {
  const rowId = 'cli-bad-argument__staging__host-claude-plugin__haiku-5.5__t1';

  const unavailable = (fixturesRoot: string): Promise<Row> => {
    const planned = planMatrix(describeCases(RUN_CASES).descriptors, {
      filters: { case: ['cli-bad-argument'], host: ['claude'] },
    }).variants.find(each => each.rowId === rowId);

    if (planned === undefined) throw new Error(`the plan has no variant ${rowId}`);

    const plannedCase = runCaseById(planned.case.id);

    if (plannedCase === undefined) throw new Error(`${planned.case.id} is not registered`);

    return Effect.runPromise(
      replayHostRow({
        variant: planned,
        kase: plannedCase,
        context: contextOf('replay', fixturesRoot),
        caseSourceHash: sourceHashOf(plannedCase),
        // The host is not installed here: the variant is blocked before anything runs.
        drive: () => Effect.fail(binaryNotInstalled('claude', 'claude', 'not on PATH')),
        writeTrace: false,
        now: new Date(),
      }).pipe(Effect.provide(Layer.mergeAll(BunServices.layer, FetchHttpClient.layer)))
    );
  };

  test(
    'keeps its own block instead of reporting a failed replay, and still turns the batch red',
    async () => {
      const fixturesRoot = mkdtempSync(join(scratch, 'unavailable-host-'));
      const dir = join(fixturesRoot, rowId);

      cpSync(join(committedFixtures, rowId), dir, { recursive: true });
      const file = join(dir, MANIFEST_FILE);
      const manifest = readJson<Manifest>(file);

      writeFileSync(file, JSON.stringify({ ...manifest, hostPlatform: process.platform }));
      reseal(dir);

      const row = await unavailable(fixturesRoot);

      expect(row.status).toBe('blocked');
      expect(row.blocked?.reason).toBe('host-not-installed');
      expect(row.statusDetail).toContain('the recording was not exercised');
      expect(row.artifacts.replayIssues).not.toBe('0');
      expect(row.artifacts[REPRODUCED_ARTIFACT]).toBe('false');
      // The unused turns are detail on a row that says why it could not run, never a verdict.
      expect(row.turns).toEqual([]);
      // A blocked row that has a recorded bundle is exactly what the batch must report.
      const indexed = await Effect.runPromise(
        committedBundleRowIds(fixturesRoot).pipe(Effect.provide(BunServices.layer))
      );

      expect(batchProblems({ mode: 'replay', rows: [row], indexedRowIds: indexed })).toContain(
        `${rowId} has a recorded bundle and was blocked (host-not-installed)`
      );
    },
    HOST_TIMEOUT
  );
});

describe.skipIf(!piInstalled)('a host variant, recorded and replayed', () => {
  test(
    'records the real host against a recorder per model and Composio origin, and promotes the run',
    async () => {
      writeFileSync(script, standInSource(keyLog));
      appendFileSync(keyLog, '');
      staging = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: serveStaging });
      provider = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: serveProvider });
      recorded = await record(fixtures);
      expect(recorded).toMatchObject({
        status: 'passed',
        surface: { kind: 'host', host: 'pi' },
        dependencies: { model: 'real', backend: 'real', judge: 'none' },
        artifacts: { recording: PROMOTED },
      });
      // The host held AIMock's placeholder; the recorder sent the real key upstream.
      const modelCalls = seen.filter(each => each.origin === 'provider');

      expect(modelCalls.length).toBeGreaterThanOrEqual(2);

      for (const call of modelCalls) {
        expect(call.key).toBe(`Bearer ${PROVIDER_KEY}`);
        expect(call.key).not.toContain(AIMOCK_PLACEHOLDER_KEY);
      }

      // The CLI in the variant reached both origins through the recorders with the real user key.
      // (The replay that decided the promotion gave it the placeholder, and reached no stand-in.)
      const composio = seen.filter(each => each.origin !== 'provider');

      expect(composio.map(each => `${each.origin} ${each.method} ${each.path}`)).toEqual([
        'backend GET /api/v3/org/list',
        'backend GET /api/v3/tools/HACKERNEWS_GET_ITEM',
        'dashboard POST /api/cli/trpc/execute',
      ]);
      expect(composio.map(each => each.key)).toEqual([USER_KEY, USER_KEY, `Bearer ${USER_KEY}`]);
      expect(new Set(keysSince(0))).toEqual(new Set([USER_KEY, PLACEHOLDER_USER_KEY]));
    },
    HOST_TIMEOUT
  );

  test('the bundle is keyed with the host normalization and holds no path, user or key', () => {
    expect(recorded?.status).toBe('passed');
    const dir = join(fixtures, variant.rowId);
    const manifest = readJson<{
      versions: Record<string, string | null>;
      turns: Record<string, ReadonlyArray<string>>;
    }>(join(dir, MANIFEST_FILE));

    expect(manifest.versions).toEqual({
      sdk: null,
      cli: releaseTag,
      host: pi?.version ?? null,
      plugin: null,
    });
    expect(manifest.turns.llm).toHaveLength(2);
    expect(manifest.turns.judge).toEqual([]);
    expect(manifest.turns.dashboard).toEqual(['dashboard#000']);

    const fixture = readFileSync(join(dir, 'llm', 'recording.json'), 'utf8');

    expect(JSON.parse(fixture).normalization).toBe(HOST_NORMALIZATION);
    expect(fixture).not.toContain('userMessage');
    // The recorded command names the recording variant's directory by its placeholder.
    expect(fixture).toContain('cd <cell:outside>/work && composio execute');

    const username = userInfo().username;

    for (const file of filesUnder(dir)) {
      const text = readFileSync(file, 'utf8');
      const where = file.slice(dir.length);

      expect({
        where,
        findings: scanFindings(text, {
          credentials: [
            { name: 'COMPOSIO_USER_API_KEY', value: USER_KEY },
            { name: 'OPENROUTER_API_KEY', value: PROVIDER_KEY },
          ],
          home: homedir(),
        }),
      }).toEqual({ where, findings: [] });

      for (const local of [
        packageRoot,
        homedir(),
        '/private/tmp/',
        '/tmp/first-task-',
        ...runRoots,
      ]) {
        expect({ where, local, found: text.includes(local) }).toEqual({
          where,
          local,
          found: false,
        });
      }

      if (username.length >= 4)
        expect({ where, found: text.includes(username) }).toEqual({ where, found: false });

      expect(text).not.toContain(AIMOCK_PLACEHOLDER_KEY);
    }
  });

  test(
    'replays to the recorded verdict with every turn used once, the stand-ins gone',
    async () => {
      expect(recorded?.status).toBe('passed');
      await staging?.stop(true);
      await provider?.stop(true);
      const before = readFileSync(keyLog, 'utf8').length;
      const row = await replay(fixtures);

      expect(row).toMatchObject({
        status: 'passed',
        mode: 'replay',
        dependencies: { model: 'replayed', backend: 'recorded', judge: 'none' },
        artifacts: { [REPRODUCED_ARTIFACT]: 'true', replayIssues: '0', lastLiveVerdict: 'passed' },
      });
      expect(row.artifacts[HOST_REPLAY_DEPENDENCIES_ARTIFACT]).toContain('AIMock fixtures');
      // The turn key drops tool output: the row says what the tools did return.
      expect(row.artifacts[UNKEYED_TOOL_RESULTS_ARTIFACT]).toContain(
        'a host turn key drops tool output'
      );
      expect(row.artifacts[UNKEYED_TOOL_RESULTS_ARTIFACT]).toMatch(/1 distinct tool result/);

      const verdictOf = (each: Row) =>
        each.turns.map(turn => ({
          turn: turn.turn,
          passed: turn.passed,
          checks: turn.checks.map(check => [check.id, check.passed]),
        }));

      if (recorded === null) throw new Error('the recording test left no row');

      expect(verdictOf(row)).toEqual(verdictOf(recorded));
      // The replayed CLI held the placeholder key only.
      expect(new Set(keysSince(before))).toEqual(new Set([PLACEHOLDER_USER_KEY]));
    },
    HOST_TIMEOUT
  );

  test(
    'a fixture file keyed without the host normalization is refused, not matched',
    async () => {
      expect(recorded?.status).toBe('passed');
      const root = mkdtempSync(join(tmpdir(), 'first-task-host-fixtures-'));

      cpSync(fixtures, root, { recursive: true });
      const dir = join(root, variant.rowId);
      const file = join(dir, 'llm', 'recording.json');
      const { normalization: _normalization, ...unkeyed } = readJson<Record<string, unknown>>(file);

      writeFileSync(file, `${JSON.stringify(unkeyed, null, 2)}\n`);
      reseal(dir);
      const row = await replay(root);

      expect(row.status).toBe('failed');
      expect(row.statusDetail).toContain(
        `keyed with normalization none and this replay normalizes with ${HOST_NORMALIZATION}`
      );
    },
    HOST_TIMEOUT
  );
});

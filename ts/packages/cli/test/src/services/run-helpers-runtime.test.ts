import { request as httpRequest, type IncomingMessage } from 'node:http';
import * as https from 'node:https';
import { withHttpServer } from 'test/__utils__/http-server';
import assert from 'node:assert/strict';
import { restoreGlobalsAfterTest, stubEnv, stubGlobal } from 'test/__utils__/test-state';
import * as path from 'node:path';
import * as fs from 'node:fs';
import * as os from 'node:os';
import { Predicate } from 'effect';
import { isBlockedSensitiveFileUploadPath } from '@composio/core';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'bun:test';
import {
  createRunHelpers,
  parseJson,
  runScriptWithHelpers,
} from 'src/services/run-helpers-runtime';

const installedGlobalNames = [
  'z',
  'zod',
  'search',
  'execute',
  'experimental_subAgent',
  'invokeAgent',
  'proxy',
];
/**
 * Installs the helpers a script gets as globals of this process, so each test calls them the way a
 * script does.
 */
const installRunHelpers = async (params: Parameters<typeof createRunHelpers>[0]): Promise<void> => {
  Object.entries(createRunHelpers(params)).forEach(([name, value]) => {
    Reflect.set(globalThis, name, value);
  });
};

const readInstalledFunction = (name: string): ((...args: ReadonlyArray<unknown>) => unknown) => {
  const value: unknown = Reflect.get(globalThis, name);

  assert(typeof value === 'function', `installRunHelpers() did not install ${name}().`);
  return (...args) => Reflect.apply(value, undefined, [...args]);
};

describe('parseJson', () => {
  it('[Given] blank text [Then] returns undefined', () => {
    expect(parseJson('   ')).toBeUndefined();
  });

  it('[Given] valid JSON [Then] returns the parsed value', () => {
    expect(parseJson(' {"a": 1} ')).toEqual({ a: 1 });
    expect(parseJson('[1, 2, 3]')).toEqual([1, 2, 3]);
    expect(parseJson('null')).toBeNull();
  });

  it('[Given] non-JSON text [Then] returns the trimmed text verbatim', () => {
    expect(parseJson('  not json at all  ')).toBe('not json at all');
  });
});

describe('run-helpers-runtime', () => {
  beforeEach(() => {
    restoreGlobalsAfterTest(...installedGlobalNames);
  });

  it('[Given] installed helpers [Then] every documented global is defined', async () => {
    await installRunHelpers({ cliPrefix: ['composio'] });

    const helperNames = ['execute', 'search', 'proxy', 'experimental_subAgent', 'invokeAgent'];

    expect(helperNames.map(name => typeof Reflect.get(globalThis, name))).toEqual(
      helperNames.map(() => 'function')
    );
    expect(Reflect.get(globalThis, 'z')).toBeDefined();
    expect(Reflect.get(globalThis, 'zod')).toBe(Reflect.get(globalThis, 'z'));
  });

  it('[Given] experimental_subAgent or invokeAgent [Then] both reject with the same removal message and alternative', async () => {
    await installRunHelpers({ cliPrefix: ['composio'] });

    const [subAgent, invokeAgent] = await Promise.allSettled([
      readInstalledFunction('experimental_subAgent')('p'),
      readInstalledFunction('invokeAgent')('p'),
    ]);

    assert(subAgent?.status === 'rejected' && subAgent.reason instanceof Error);
    expect(subAgent.reason.message).toContain('removed');
    expect(subAgent.reason.message).toContain('automatically approved permission requests');
    expect(subAgent.reason.message).toContain('let the calling agent summarize');
    expect(invokeAgent).toMatchObject({
      status: 'rejected',
      reason: { message: subAgent.reason.message },
    });
  });

  it.each([
    { name: 'no arguments', args: [] },
    { name: 'a prompt and options', args: ['p', { target: 'codex' }] },
    { name: 'arbitrary extra arguments', args: [42, null, 'extra'] },
  ])('[Given] $name [Then] experimental_subAgent rejects instead of throwing', async ({ args }) => {
    await installRunHelpers({ cliPrefix: ['composio'] });

    const returned = readInstalledFunction('experimental_subAgent')(...args);

    expect(returned).toBeInstanceOf(Promise);
    await expect(returned).rejects.toThrow(/removed/);
  });

  describe('proxy()', () => {
    const helperContext = { apiKey: 'test-key' };

    /**
     * Installs the helpers over a CLI that prints `answer`, and returns `proxy()`'s fetch and what
     * that CLI was run with, one entry per request.
     */
    const proxyAnswering = async (
      answer: Record<string, unknown>,
      ...args: ReadonlyArray<unknown>
    ) => {
      const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-proxy-'));
      const received = path.join(directory, 'received.jsonl');

      onTestFinished(() => fs.rmSync(directory, { recursive: true, force: true }));
      const childScript = [
        'const fs = require("node:fs");',
        'const entry = { args: process.argv.slice(1), request: JSON.parse(fs.readFileSync(0, "utf8")) };',
        `fs.appendFileSync(${JSON.stringify(received)}, JSON.stringify(entry) + "\\n");`,
        `console.log(${JSON.stringify(JSON.stringify(answer))});`,
        `process.exit(${answer.successful === true ? 0 : 1});`,
      ].join('\n');

      await installRunHelpers({
        cliPrefix: [process.execPath, '-e', childScript, '--'],
        helperContext,
      });
      const proxyFetch = await readInstalledFunction('proxy')(...args);

      assert(typeof proxyFetch === 'function', 'proxy() did not return a fetch function.');
      return {
        proxyFetch,
        calls: (): ReadonlyArray<unknown> =>
          fs
            .readFileSync(received, 'utf8')
            .trim()
            .split('\n')
            .map(line => JSON.parse(line)),
      };
    };

    it('[Given] a request [Then] the CLI gets it on stdin and its answer becomes the Response', async () => {
      const { proxyFetch, calls } = await proxyAnswering(
        { successful: true, status: 201, headers: { 'x-api': 'yes' }, data: { id: 1 } },
        ' GitHub ',
        { account: ' work ' }
      );
      const response: unknown = await proxyFetch('https://api.github.com/user/repos', {
        method: 'post',
        headers: { Accept: 'application/json' },
        body: '{ "name": "repo" }',
      });

      assert(response instanceof Response);
      expect(response.status).toBe(201);
      expect(response.headers.get('x-api')).toBe('yes');
      await expect(response.json()).resolves.toEqual({ id: 1 });
      expect(calls()).toEqual([
        {
          args: ['internal', 'proxy'],
          request: {
            toolkit: 'github',
            account: 'work',
            endpoint: 'https://api.github.com/user/repos',
            method: 'POST',
            parameters: [{ name: 'accept', type: 'header', value: 'application/json' }],
            body: '{ "name": "repo" }',
          },
        },
      ]);
    });

    it('[Given] an error status from the proxied API [Then] it is a Response, not a rejection', async () => {
      const { proxyFetch } = await proxyAnswering(
        { successful: true, status: 404, data: 'Not Found' },
        'github'
      );
      const response: unknown = await proxyFetch('https://api.github.com/nope');

      assert(response instanceof Response);
      expect(response.status).toBe(404);
      await expect(response.text()).resolves.toBe('Not Found');
    });

    it('[Given] the CLI did not make the call [Then] it rejects with the reason', async () => {
      const { proxyFetch } = await proxyAnswering(
        {
          successful: false,
          error: 'Tool execution denied by permissions: github',
          action_url: 'https://dashboard.example.test/budget',
        },
        'github'
      );

      await expect(proxyFetch('https://api.github.com/user')).rejects.toMatchObject({
        message: 'Tool execution denied by permissions: github',
        action_url: 'https://dashboard.example.test/budget',
      });
    });

    it('[Given] a malformed CLI answer [Then] it rejects', async () => {
      const { proxyFetch } = await proxyAnswering({ successful: true, status: 'ok' }, 'github');

      await expect(proxyFetch('https://api.github.com/user')).rejects.toThrow(/status/);
    });

    it('[Given] no login [Then] proxy() rejects before any request', async () => {
      await installRunHelpers({ cliPrefix: ['composio'] });
      await expect(readInstalledFunction('proxy')('github')).rejects.toThrow(
        'proxy() requires an authenticated Composio user session.'
      );
    });

    it('[Given] a binary answer [Then] it downloads the file over a pinned connection', async () => {
      stubEnv('HTTPS_PROXY', undefined);
      stubEnv('https_proxy', undefined);
      const binaryURL = 'https://1.1.1.1/proxy-response.bin';

      await withHttpServer(
        (_request, response) => response.end('bytes'),
        async baseUrl => {
          const download = vi
            .spyOn(https, 'request')
            .mockImplementation(
              (
                url,
                options?: https.RequestOptions | ((response: IncomingMessage) => void),
                onResponse?: (response: IncomingMessage) => void
              ) => {
                assert(url instanceof URL && options && typeof options !== 'function');
                return httpRequest(
                  new URL(url.pathname, baseUrl),
                  { method: options.method, headers: options.headers },
                  onResponse
                );
              }
            );

          try {
            const { proxyFetch } = await proxyAnswering(
              { successful: true, status: 200, binary_data: { url: binaryURL } },
              'github'
            );
            const response: unknown = await proxyFetch('https://api.github.com/user');

            assert(response instanceof Response);
            await expect(response.text()).resolves.toBe('bytes');
            expect(String(download.mock.calls[0]?.[0])).toBe(binaryURL);
          } finally {
            download.mockRestore();
          }
        }
      );
    });

    it.each([
      {
        name: 'a binary URL that targets cloud metadata',
        env: {},
        url: 'http://169.254.169.254/latest/meta-data/iam/security-credentials/',
      },
      {
        name: 'a configured proxy that prevents pinning',
        env: {
          NODE_USE_ENV_PROXY: '1',
          HTTPS_PROXY: 'http://proxy.example:3128',
          NO_PROXY: '',
        },
        url: 'https://1.1.1.1/proxy-response.bin',
      },
    ])('[Given] $name [Then] it blocks the download', async ({ env, url }) => {
      Object.entries(env).forEach(([name, value]) => stubEnv(name, value));
      const fetchMock = vi.fn();

      stubGlobal('fetch', fetchMock);
      const { proxyFetch } = await proxyAnswering(
        { successful: true, status: 200, binary_data: { url } },
        'github'
      );

      await expect(proxyFetch('https://api.github.com/user')).rejects.toMatchObject({
        code: 'TS-SDK::BLOCKED_INTERNAL_URL',
        name: 'ComposioBlockedInternalUrlError',
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  it('[Given] `composio execute` exits 1 with a failed result [Then] execute() rejects with the result error', async () => {
    const childScript = [
      'console.log(JSON.stringify({ successful: false, data: {}, error: "User not found" }));',
      'process.exit(1);',
    ].join('\n');

    await installRunHelpers({ cliPrefix: [process.execPath, '-e', childScript] });

    const returned = readInstalledFunction('execute')('HACKERNEWS_GET_USER', {
      username: 'nobody',
    });

    await expect(returned).rejects.toBeInstanceOf(Error);
    await expect(returned).rejects.toMatchObject({
      message: 'User not found',
      slug: 'HACKERNEWS_GET_USER',
      result: { successful: false, error: 'User not found' },
    });
  });

  it('[Given] file labels larger than the Linux environment limit [Then] the child reads all labels from a temporary manifest', async () => {
    const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-batch-'));

    stubEnv('TMPDIR', outputDir);
    const childScript = [
      'const fs = require("node:fs");',
      'const manifestPath = process.env.COMPOSIO_RUN_STAGED_FILES_FILE;',
      'const manifest = fs.readFileSync(manifestPath, "utf8");',
      'const labels = JSON.parse(manifest);',
      'const input = process.argv[process.argv.indexOf("--data") + 1];',
      'const data = JSON.parse(fs.readFileSync(input.slice(1), "utf8"));',
      'console.log(JSON.stringify({ successful: true, data: { manifestPath, argumentsPath: input.slice(1), manifestBytes: Buffer.byteLength(manifest), mode: fs.statSync(manifestPath).mode & 0o777, count: Object.keys(labels).length, dataCount: data.files.length, first: labels[data.files[0]], last: labels[data.files.at(-1)] } }));',
    ].join('\n');
    const mimeType = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

    const fileName = (i: number) => `${i}-${'a'.repeat(200)}.pptx`;

    try {
      await installRunHelpers({
        cliPrefix: [process.execPath, '-e', childScript],
        helperContext: { runOutputDir: outputDir },
      });
      const result = await readInstalledFunction('execute')('TEST_UPLOAD', {
        files: Array.from(
          { length: 512 },
          (_, i) => new File(['PK'], fileName(i), { type: mimeType })
        ),
      });

      assert(
        Predicate.hasProperty(result, 'data') &&
          Predicate.hasProperty(result.data, 'manifestPath') &&
          typeof result.data.manifestPath === 'string'
      );
      expect(result.data).toMatchObject({
        argumentsPath: path.join(path.dirname(result.data.manifestPath), 'arguments.json'),
        count: 512,
        dataCount: 512,
        mode: 0o600,
        first: { name: fileName(0), mimetype: mimeType },
        last: { name: fileName(511), mimetype: mimeType },
      });
      assert(
        Predicate.hasProperty(result.data, 'manifestBytes') &&
          typeof result.data.manifestBytes === 'number'
      );
      expect(result.data.manifestBytes).toBeGreaterThan(128 * 1024);
      expect(Buffer.byteLength(result.data.manifestPath)).toBeLessThan(1024);
      expect(fs.existsSync(result.data.manifestPath)).toBe(false);
      expect(fs.existsSync(path.dirname(result.data.manifestPath))).toBe(false);
      expect(fs.readdirSync(outputDir).filter(name => name.startsWith('file-'))).toEqual([]);
    } finally {
      fs.rmSync(outputDir, { recursive: true, force: true });
    }
  });

  it.each([true, false])(
    '[Given] a child fails with JSON result=%s [Then] its metadata is removed',
    async reportsResult => {
      const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-failure-'));
      const observedPath = path.join(outputDir, 'observed-manifest');
      const childScript = [
        'const fs = require("node:fs");',
        `fs.writeFileSync(${JSON.stringify(observedPath)}, process.env.COMPOSIO_RUN_STAGED_FILES_FILE);`,
        ...(reportsResult
          ? ['console.log(JSON.stringify({ successful: false, error: "refused" }));']
          : []),
        'process.exit(1);',
      ].join('\n');

      try {
        await installRunHelpers({ cliPrefix: [process.execPath, '-e', childScript] });
        await expect(
          readInstalledFunction('execute')('TEST_UPLOAD', { file: new File(['x'], 'x.txt') })
        ).rejects.toBeInstanceOf(Error);
        const manifestPath = fs.readFileSync(observedPath, 'utf8');

        expect(fs.existsSync(path.dirname(manifestPath))).toBe(false);
      } finally {
        fs.rmSync(outputDir, { recursive: true, force: true });
      }
    }
  );

  it('[Given] a stale inherited metadata path and no Files [Then] the child receives no metadata path', async () => {
    stubEnv('COMPOSIO_RUN_STAGED_FILES_FILE', '/stale/metadata.json');
    const childScript =
      'console.log(JSON.stringify({ successful: true, data: { manifestPath: process.env.COMPOSIO_RUN_STAGED_FILES_FILE } }));';

    await installRunHelpers({ cliPrefix: [process.execPath, '-e', childScript] });
    expect(await readInstalledFunction('execute')('TEST_UPLOAD', { text: 'plain' })).toMatchObject({
      data: { manifestPath: '' },
    });
  });

  it("[Given] File and Blob arguments [Then] the spawned `composio execute` gets generated paths, and each one's own name and type beside them", async () => {
    // Echoes the `--data` JSON and the staged files it was spawned with, and
    // whether each staged file exists.
    const childScript = [
      'const fs = require("node:fs");',
      'const data = JSON.parse(process.argv[process.argv.indexOf("--data") + 1]);',
      'const stagedFiles = JSON.parse(fs.readFileSync(process.env.COMPOSIO_RUN_STAGED_FILES_FILE, "utf8"));',
      'const exists = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, fs.existsSync(v)]));',
      'const directory = require("node:path").dirname(process.env.COMPOSIO_RUN_STAGED_FILES_FILE);',
      'const mode = (p) => fs.statSync(p).mode & 0o777;',
      'const fileModes = Object.values(data).map(mode);',
      'console.log(JSON.stringify({ successful: true, data: { data, stagedFiles, exists, directory, directoryMode: mode(directory), fileModes } }));',
    ].join('\n');

    // A value the run process inherited must not reach the child.
    stubEnv('COMPOSIO_RUN_STAGED_FILES_FILE', '/stale/metadata.json');
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'composio-run-tmp-'));

    stubEnv('TMPDIR', tmpRoot);
    onTestFinished(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));
    await installRunHelpers({ cliPrefix: [process.execPath, '-e', childScript] });
    const PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    const result = await readInstalledFunction('execute')('CANVA_CREATE_DESIGN_IMPORT_JOB', {
      named: new File(['PK'], 'deck.pptx', { type: PPTX }),
      sameName: new File(['PK'], 'deck.pptx', { type: PPTX }),
      extensionless: new File(['PK'], 'deck', { type: PPTX }),
      traversal: new File(['PK'], '../escape.pptx', { type: PPTX }),
      untyped: new File(['hi'], 'notes.txt'),
      envExample: new File(['EXAMPLE=value'], '.env.example', {
        type: 'text/plain',
      }),
      privateKeyName: new File(['not a key'], 'keys/id_rsa'),
      blob: new Blob(['PK'], { type: PPTX }),
    });

    assert(
      Predicate.hasProperty(result, 'data') &&
        Predicate.hasProperty(result.data, 'data') &&
        Predicate.isObject(result.data.data) &&
        Predicate.hasProperty(result.data, 'stagedFiles')
    );
    const staged = result.data.data;
    const stagedPaths = Object.values(staged).map(String);

    // Every File is staged under a generated name, with its extension when it has one…
    expect(stagedPaths.map(stagedPath => path.basename(stagedPath))).toEqual([
      expect.stringMatching(/^file-[0-9a-f]{8}\.pptx$/),
      expect.stringMatching(/^file-[0-9a-f]{8}\.pptx$/),
      expect.stringMatching(/^file-[0-9a-f]{8}$/),
      expect.stringMatching(/^file-[0-9a-f]{8}\.pptx$/),
      expect.stringMatching(/^file-[0-9a-f]{8}\.txt$/),
      expect.stringMatching(/^file-[0-9a-f]{8}\.example$/),
      expect.stringMatching(/^file-[0-9a-f]{8}$/),
      expect.stringMatching(/^file-[0-9a-f]{8}\.bin$/),
    ]);
    // …that the child's denylist does not refuse, and that two Files with one name do not share.
    expect(stagedPaths.filter(stagedPath => isBlockedSensitiveFileUploadPath(stagedPath))).toEqual(
      []
    );
    expect(new Set(stagedPaths).size).toBe(stagedPaths.length);
    const stagingDirectory = path.dirname(stagedPaths[0] ?? '');

    expect(path.dirname(stagingDirectory)).toBe(tmpRoot);
    expect(path.basename(stagingDirectory)).toMatch(/^composio-run-staged-/);
    expect(new Set(stagedPaths.map(stagedPath => path.dirname(stagedPath)))).toEqual(
      new Set([stagingDirectory])
    );
    expect(result.data).toMatchObject({
      directory: stagingDirectory,
      directoryMode: 0o700,
      fileModes: stagedPaths.map(() => 0o600),
    });
    expect(fs.existsSync(stagingDirectory)).toBe(false);
    expect(result.data).toMatchObject({
      exists: Object.fromEntries(Object.keys(staged).map(key => [key, true])),
    });
    // The child uploads each one under its own name and type.
    expect(result.data.stagedFiles).toEqual({
      [String(staged.named)]: { name: 'deck.pptx', mimetype: PPTX },
      [String(staged.sameName)]: { name: 'deck.pptx', mimetype: PPTX },
      [String(staged.extensionless)]: { name: 'deck', mimetype: PPTX },
      [String(staged.traversal)]: { name: 'escape.pptx', mimetype: PPTX },
      [String(staged.untyped)]: { name: 'notes.txt' },
      [String(staged.envExample)]: { name: '.env.example', mimetype: 'text/plain' },
      [String(staged.privateKeyName)]: { name: 'id_rsa' },
      [String(staged.blob)]: {
        name: expect.stringMatching(/^file-[0-9a-f]{8}\.bin$/),
        mimetype: PPTX,
      },
    });
  });

  it('[Given] a CLI child exits non-zero without a failed result [Then] the helper rejects with the exit code', async () => {
    const childScript = ['console.error("boom");', 'process.exit(2);'].join('\n');

    await installRunHelpers({ cliPrefix: [process.execPath, '-e', childScript] });

    await expect(readInstalledFunction('search')('test')).rejects.toMatchObject({
      message: expect.stringContaining('failed with exit code 2: boom'),
      exitCode: 2,
      stderr: 'boom',
    });
  });

  it('[Given] normalized false flags [Then] nested CLI children receive false explicitly', async () => {
    stubEnv('COMPOSIO_RUN_ENV_SENTINEL', 'forwarded');
    stubEnv('COMPOSIO_PERF_DEBUG', '1');
    stubEnv('COMPOSIO_TOOL_DEBUG', '1');

    const childScript = [
      'console.log(JSON.stringify({',
      '  successful: true,',
      '  data: {',
      '    sentinel: process.env.COMPOSIO_RUN_ENV_SENTINEL,',
      '    perfDebug: process.env.COMPOSIO_PERF_DEBUG,',
      '    toolDebug: process.env.COMPOSIO_TOOL_DEBUG,',
      '  },',
      '}));',
    ].join('\n');

    await installRunHelpers({
      cliPrefix: [process.execPath, '-e', childScript],
      helperContext: { perfDebug: false, toolDebug: false },
    });

    const installedGlobals: unknown = globalThis;

    assert(
      Predicate.hasProperty(installedGlobals, 'search') &&
        typeof installedGlobals.search === 'function',
      'installRunHelpers() did not install search().'
    );

    await expect(installedGlobals.search('test')).resolves.toMatchObject({
      successful: true,
      data: {
        sentinel: 'forwarded',
        perfDebug: '0',
        toolDebug: '0',
      },
    });
  });

  it('[Given] an ambient BUN_BE_BUN value [Then] the script sees it unchanged', async () => {
    stubEnv('BUN_BE_BUN', '1');
    const source = 'process.exit(process.env.BUN_BE_BUN === "1" ? 0 : 1);';

    await expect(
      runScriptWithHelpers({
        program: {
          imports: '',
          body: source,
          localImports: [],
          dynamicImports: [],
          columnShifts: [],
        },
        source,
        displayName: '[eval]',
        argv: [],
        cwd: process.cwd(),
        cliPrefix: ['composio'],
        envOverrides: {},
        signal: new AbortController().signal,
      })
    ).resolves.toEqual({ exitCode: 0 });
  });
});

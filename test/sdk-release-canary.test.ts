import { afterEach, describe, expect, test } from 'bun:test';
import { publisherOf } from '../scripts/sdk-release/provenance';
import { spawn } from '../scripts/lib/command';
import { formatJson, sha256Hex } from '../scripts/lib/files';
import { head } from './sdk-release-controller-fixture';
import {
  exists,
  readText,
  resolvePath,
  runRelease,
  temporaryDirectories,
  writeText,
} from './sdk-release-harness';

interface Job {
  readonly if?: string;
  readonly environment?: string;
  readonly permissions?: Record<string, string>;
  readonly steps: ReadonlyArray<{ readonly uses?: string; readonly run?: string }>;
}
interface Workflow {
  readonly on: Record<string, { readonly branches?: string[]; readonly paths?: string[] } | null>;
  readonly permissions: Record<string, string>;
  readonly concurrency?: Record<string, unknown>;
  readonly jobs: Record<string, Job>;
}
const workflow = async (name: string) =>
  Bun.YAML.parse(await readText(`.github/workflows/${name}`)) as Workflow;

describe('canary workflow', () => {
  test('only the publish jobs get an id-token, each in its own canary environment', async () => {
    const canary = await workflow('sdk.release.canary.yml');

    expect(canary.permissions).toEqual({ contents: 'read' });
    expect(
      Object.fromEntries(
        Object.entries(canary.jobs).map(([name, job]) => [
          name,
          { environment: job.environment, permissions: job.permissions },
        ])
      )
    ).toEqual({
      build: { environment: undefined, permissions: { contents: 'read' } },
      'publish-npm': {
        environment: 'npm-canary',
        permissions: { contents: 'read', 'id-token': 'write' },
      },
      'publish-pypi': {
        environment: 'pypi-canary',
        permissions: { contents: 'read', 'id-token': 'write' },
      },
    });
    expect(await readText('.github/workflows/sdk.release.canary.yml')).not.toContain('secrets.');
  });

  test('the environments are the ones the canary publisher names, apart from the release ones', async () => {
    const canary = publisherOf({ id: '5', plan: { choices: { channel: 'canary' } } });
    const { jobs } = await workflow(canary.workflow);

    expect(jobs['publish-npm'].environment).toBe(canary.npmEnvironment);
    expect(jobs['publish-pypi'].environment).toBe(canary.pypiEnvironment);
    const release = await workflow('sdk.release.yml');

    expect(release.jobs['publish-npm'].environment).not.toBe(canary.npmEnvironment);
    expect(release.jobs['publish-pypi'].environment).not.toBe(canary.pypiEnvironment);
  });

  test('runs for SDK changes merged to next, or a dispatch on next, one run at a time', async () => {
    const canary = await workflow('sdk.release.canary.yml');

    expect(Object.keys(canary.on).sort()).toEqual(['push', 'workflow_dispatch']);
    expect(canary.on.push).toEqual({
      branches: ['next'],
      paths: [
        'ts/packages/**',
        '!ts/packages/cli/**',
        'python/**',
        '.changeset/**',
        '!.changeset/cli-*.md',
        'scripts/sdk-release/**',
        '.github/workflows/sdk.release.canary.yml',
      ],
    });
    // Queued, never cancelled, so an older run cannot move canary back over a newer one.
    expect(canary.concurrency).toEqual({ group: 'sdk-release-canary', queue: 'max' });
    expect(canary.jobs.build.if).toBe(
      "github.repository == 'ComposioHQ/composio' && github.ref == 'refs/heads/next'"
    );
  });

  test('every third-party action is pinned to a commit the release workflow already uses', async () => {
    const actions = (file: Workflow) =>
      Object.values(file.jobs)
        .flatMap(job => job.steps.map(step => step.uses ?? ''))
        .filter(uses => uses !== '' && !uses.startsWith('./'));

    const reviewed = new Set([
      ...actions(await workflow('sdk.release.yml')),
      ...actions(await workflow('sdk.release.candidates.yml')),
    ]);
    const canary = actions(await workflow('sdk.release.canary.yml'));

    expect(canary.length).toBeGreaterThan(0);

    for (const uses of canary) {
      expect(uses).toMatch(/@[0-9a-f]{40}$/);
      expect(reviewed).toContain(uses);
    }
  });
});

const directories = temporaryDirectories('sdk-canary-publish-');
afterEach(() => directories.cleanup());

const VERSION = '0.31.1.dev5';
const CORE_FILES = [`composio-${VERSION}-py3-none-any.whl`, `composio-${VERSION}.tar.gz`];
const plan = {
  schemaVersion: 1,
  inputFingerprint: 'frozen',
  choices: { typescript: 'auto', python: 'auto', channel: 'canary', run: '5' },
  recommended: [],
  releases: [
    {
      name: '@composio/python-sdk',
      type: 'patch',
      oldVersion: '0.31.0',
      newVersion: '0.31.1-canary.5',
      changesets: ['sdk-prerelease-python'],
      language: 'python',
    },
  ],
  changesets: [],
  retainedChangesets: [],
};

/**
 * A publish job's checkout at the stable Python versions, with the canary build of run 9 downloaded
 * into sdk-publication/ and `files` in its Python manifest. Returns the pins the build step output.
 */
const downloadedBuild = async (files: ReadonlyArray<string>) => {
  const cwd = await directories.create();

  await writeText(
    `${cwd}/python/pyproject.toml`,
    '[project]\nname = "composio"\nversion = "0.31.0"\n'
  );
  await writeText(`${cwd}/python/composio/__version__.py`, '__version__ = "0.31.0"\n');
  await writeText(
    `${cwd}/python/providers/openai/pyproject.toml`,
    '[project]\nname = "composio-openai"\nversion = "0.31.0"\n'
  );
  await writeText(`${cwd}/python/providers/openai/setup.py`, 'setup(version="0.31.0")\n');
  const entries = [];

  for (const name of files) {
    const bytes = new TextEncoder().encode(`built ${name}`);

    await writeText(`${cwd}/sdk-publication/python/${name}`, `built ${name}`);
    entries.push({ name, sha256: await runRelease(sha256Hex(bytes)), size: bytes.length });
  }

  const manifest = formatJson({
    sourceSha: head,
    producerRun: 9,
    language: 'python',
    files: entries,
  });

  await writeText(`${cwd}/sdk-publication/python/candidate.json`, manifest);
  await writeText(`${cwd}/sdk-publication/plan.json`, formatJson(plan));
  const pins = {
    plan: await runRelease(sha256Hex(formatJson(plan))),
    python: await runRelease(sha256Hex(manifest)),
  };

  return { cwd, pins };
};

/** `canary.ts publish python` in the publish job, against a PyPI that serves no canary yet. */
const stage = async (cwd: string, pins: Record<string, string>) => {
  const preload = `${cwd}/fetch.ts`;

  await writeText(preload, "globalThis.fetch = async () => new Response('{}', { status: 404 });\n");
  await writeText(`${cwd}/output`, '');
  const result = await runRelease(
    spawn(
      'bun',
      [
        '--preload',
        preload,
        await resolvePath('scripts/sdk-release/canary.ts'),
        'publish',
        'python',
      ],
      {
        cwd,
        env: {
          PINS: JSON.stringify(pins),
          GITHUB_RUN_ID: '9',
          GITHUB_SHA: head,
          GITHUB_OUTPUT: `${cwd}/output`,
        },
      }
    )
  );

  return {
    exitCode: result.exitCode,
    stderr: result.stderr,
    output: await readText(`${cwd}/output`),
  };
};

describe('canary publication from the pinned build', () => {
  test('stages the core files the build pinned, and only the core', async () => {
    const { cwd, pins } = await downloadedBuild(CORE_FILES);
    const staged = await stage(cwd, pins);

    expect({ exitCode: staged.exitCode, stderr: staged.stderr }).toMatchObject({ exitCode: 0 });
    expect(staged.output).toBe('missing=true\n');

    for (const name of CORE_FILES)
      expect(await readText(`${cwd}/sdk-publication/missing-python/${name}`)).toBe(`built ${name}`);
  });

  test('refuses provider files, which a canary never publishes', async () => {
    const provider = [
      `composio_openai-${VERSION}-py3-none-any.whl`,
      `composio_openai-${VERSION}.tar.gz`,
    ];
    const { cwd, pins } = await downloadedBuild([...CORE_FILES, ...provider]);
    const staged = await stage(cwd, pins);

    expect(staged.exitCode).not.toBe(0);
    expect(staged.stderr).toContain('Candidate Python file inventory differs');
    expect(await exists(`${cwd}/sdk-publication/missing-python`)).toBe(false);
  });

  test.each([
    ['a file', `sdk-publication/python/${CORE_FILES[0]}`, 'Candidate checksum mismatch'],
    [
      'the manifest',
      'sdk-publication/python/candidate.json',
      'differ from the ones the build step pinned',
    ],
    ['the plan', 'sdk-publication/plan.json', 'differs from the one the build step pinned'],
  ])(
    'refuses a build whose %s changed after the build step pinned it',
    async (_what, path, error) => {
      const { cwd, pins } = await downloadedBuild(CORE_FILES);

      await writeText(`${cwd}/${path}`, `${await readText(`${cwd}/${path}`)} `);
      const staged = await stage(cwd, pins);

      expect(staged.exitCode).not.toBe(0);
      expect(staged.stderr).toContain(error);
      expect(await exists(`${cwd}/sdk-publication/missing-python`)).toBe(false);
    }
  );
});

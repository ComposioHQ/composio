import { describe, expect, test } from 'bun:test';
import { Effect } from 'effect';
import {
  changelogSection,
  createReleases,
  packageTag,
  plannedReleases,
} from '../scripts/sdk-release/github-releases';
import { base, batch, betaBatch, head } from './sdk-release-controller-fixture';
import {
  fetchInputUrl,
  json,
  readJsonRequestBody,
  readText,
  runRelease,
  type Fetch,
} from './sdk-release-harness';

const changelog = `# @composio/core

## 1.0.1

### Patch Changes

- abc1234: Fix the thing.

## 1.0.0

### Major Changes

- def5678: The first stable release.
`;

const pythonBatch = {
  ...batch,
  plan: {
    ...batch.plan,
    releases: [
      ...batch.plan.releases,
      {
        name: '@composio/python-sdk',
        type: 'patch' as const,
        oldVersion: '0.35.0',
        newVersion: '0.35.1',
        changesets: [],
        language: 'python' as const,
      },
    ],
  },
};

describe('package GitHub Releases', () => {
  test('tags each package as the releases before the unified workflow did', () => {
    expect(packageTag('@composio/core', '0.33.0')).toBe('@composio/core@0.33.0');
    expect(packageTag('@composio/python-sdk', '0.35.1')).toBe('py@0.35.1');
  });

  test('uses the changelog section of the published version as the body', () => {
    expect(changelogSection(changelog, '1.0.1')).toBe(
      '### Patch Changes\n\n- abc1234: Fix the thing.'
    );
    expect(changelogSection(changelog, '1.0.0')).toBe(
      '### Major Changes\n\n- def5678: The first stable release.'
    );
    expect(changelogSection(changelog, '1.0.2')).toBeUndefined();
  });

  test('releases only the languages whose registry job verified them', async () => {
    const read = (name: string) =>
      Effect.succeed(name === '@composio/core' ? changelog : '## 0.35.1\n\n- py note');

    expect(await runRelease(plannedReleases(pythonBatch, new Set(['typescript']), read))).toEqual([
      { tag: '@composio/core@1.0.1', body: '### Patch Changes\n\n- abc1234: Fix the thing.' },
    ]);
    expect(await runRelease(plannedReleases(pythonBatch, new Set(['python']), read))).toEqual([
      { tag: 'py@0.35.1', body: '- py note' },
    ]);
  });

  test('a beta gets no GitHub Release', async () => {
    const read = () => Effect.die('a beta reads no changelog');

    expect(await runRelease(plannedReleases(betaBatch, new Set(['typescript']), read))).toEqual([]);
  });

  test('a published version without a changelog section fails', async () => {
    const read = () => Effect.succeed('# @composio/core\n\n## 1.0.0\n');

    await expect(runRelease(plannedReleases(batch, new Set(['typescript']), read))).rejects.toThrow(
      '@composio/core has no changelog section for 1.0.1'
    );
  });

  /** A GitHub that has the releases and tags given, and records the releases created. */
  const fakeReleases = (
    releases: ReadonlyArray<string>,
    tags: Readonly<Record<string, { type: string; sha: string }>>,
    annotated: Readonly<Record<string, { type: string; sha: string }>> = {}
  ) => {
    const created: unknown[] = [];

    const fetch: Fetch = async (input, init) => {
      const path = decodeURIComponent(new URL(fetchInputUrl(input)).pathname).replace(
        '/repos/ComposioHQ/composio',
        ''
      );
      const release = /^\/releases\/tags\/(.+)$/.exec(path)?.[1];

      if (release) return releases.includes(release) ? json({ id: 1 }) : json({}, 404);

      const tag = /^\/git\/ref\/tags\/(.+)$/.exec(path)?.[1];

      if (tag) return tags[tag] ? json({ object: tags[tag] }) : json({}, 404);

      const object = /^\/git\/tags\/(.+)$/.exec(path)?.[1];

      if (object && annotated[object]) return json({ object: annotated[object] });

      if (path === '/releases' && init?.method === 'POST') {
        created.push(await readJsonRequestBody(init.body));
        return json({ html_url: 'https://github.com/ComposioHQ/composio/releases/1' }, 201);
      }

      throw new Error(`unexpected ${init?.method ?? 'GET'} ${path}`);
    };

    return { created, fetch };
  };

  test('creates only the missing releases, at the tagged commit, without becoming latest', async () => {
    const github = fakeReleases(['@composio/core@1.0.1'], {});

    await runRelease(
      createReleases(
        [
          { tag: '@composio/core@1.0.1', body: 'core notes' },
          { tag: 'py@0.35.1', body: 'python notes' },
        ],
        head
      ),
      github.fetch
    );
    expect(github.created).toEqual([
      {
        tag_name: 'py@0.35.1',
        target_commitish: head,
        name: 'py@0.35.1',
        body: 'python notes',
        draft: false,
        prerelease: false,
        make_latest: 'false',
      },
    ]);
  });

  test('releases a tag that already points to the released commit, directly or annotated', async () => {
    const github = fakeReleases(
      [],
      { 'py@0.35.1': { type: 'commit', sha: head }, 'py@0.35.2': { type: 'tag', sha: base } },
      { [base]: { type: 'commit', sha: head } }
    );

    await runRelease(
      createReleases(
        [
          { tag: 'py@0.35.1', body: 'one' },
          { tag: 'py@0.35.2', body: 'two' },
        ],
        head
      ),
      github.fetch
    );
    expect(github.created).toHaveLength(2);
  });

  test('a tag at another commit stops the release, since GitHub would keep that commit', async () => {
    const github = fakeReleases([], { '@composio/core@1.0.1': { type: 'commit', sha: base } });

    await expect(
      runRelease(
        createReleases([{ tag: '@composio/core@1.0.1', body: 'notes' }], head),
        github.fetch
      )
    ).rejects.toThrow(`@composio/core@1.0.1 already points to ${base}, not the released ${head}`);
    expect(github.created).toEqual([]);
  });

  test('the workflow releases after either registry job verified, with write access only there', async () => {
    const workflow = Bun.YAML.parse(await readText('.github/workflows/sdk.release.yml')) as {
      jobs: Record<string, { needs?: string[]; if?: string; permissions?: Record<string, string> }>;
    };
    const job = workflow.jobs['github-releases'];

    expect(job.needs).toEqual(['publish-npm', 'publish-pypi']);
    expect(job.if).toContain("needs.publish-npm.result == 'success'");
    expect(job.if).toContain("needs.publish-pypi.result == 'success'");
    expect(job.permissions).toEqual({ contents: 'write' });
    expect(JSON.stringify(job)).not.toContain('secrets.');
    expect(workflow.jobs['publish-status'].needs).toContain('github-releases');
    // Its result is a note on the outcome, not one of the results that decide it.
    const status = JSON.stringify(workflow.jobs['publish-status']);

    expect(status).toContain('"GITHUB_RELEASES":"${{ needs.github-releases.result }}"');
    expect(status).not.toContain('github-releases\\"');
    const writers = Object.entries(workflow.jobs)
      .filter(([, entry]) => entry.permissions?.contents === 'write')
      .map(([name]) => name);

    expect(writers).toEqual(['github-releases']);
  });
});

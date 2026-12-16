import { describe, expect, test } from 'bun:test';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { z } from 'zod';
import { invalidCliChangesets, missingReleaseNotes } from '../ts/scripts/validate-changesets';

describe('SDK fragment policy', () => {
  const packages = [
    { name: '@composio/core', directory: 'ts/packages/core', private: false },
    { name: '@composio/cli', directory: 'ts/packages/cli', private: true },
    {
      name: '@composio/cli-keyring',
      directory: 'ts/packages/cli-keyring',
      private: true,
      bundledInCli: true,
    },
    { name: 'private-example', directory: 'ts/examples/private', private: true },
  ];

  test('the workflow runs the merge checkout with both event SHAs', () => {
    const workflow = z
      .object({
        jobs: z.object({
          'release-note': z.object({
            steps: z.array(
              z.object({
                uses: z.string().optional(),
                with: z.object({ ref: z.string().optional() }).optional(),
                run: z.string().optional(),
                env: z.record(z.string(), z.string()).optional(),
              })
            ),
          }),
        }),
      })
      .parse(
        Bun.YAML.parse(
          readFileSync(
            new URL('../.github/workflows/sdk.release.note.yml', import.meta.url),
            'utf8'
          )
        )
      );
    const { steps } = workflow.jobs['release-note'];
    const checkout = steps.find(step => step.uses?.startsWith('actions/checkout@'));

    expect(checkout).toBeDefined();
    expect(checkout?.with?.ref).toBeUndefined();
    expect(steps.find(step => step.run === 'pnpm validate:changesets')?.env).toMatchObject({
      SDK_RELEASE_NOTE_BASE: '${{ github.event.pull_request.base.sha }}',
      SDK_RELEASE_NOTE_HEAD: '${{ github.event.pull_request.head.sha }}',
    });
  });

  test.each([
    { file: 'guide.md', missingNote: false },
    { file: 'python/composio/tools.py', missingNote: true },
  ])('checks $file from an older PR using the merged validator', ({ file, missingNote }) => {
    const directory = mkdtempSync(join(tmpdir(), 'sdk-release-note-policy-'));

    const git = (...args: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=Release note test',
          '-c',
          'user.email=release-note@example.test',
          '-c',
          'commit.gpgsign=false',
          ...args,
        ],
        { cwd: directory, encoding: 'utf8' }
      ).trim();

    const write = (path: string, body: string) => {
      mkdirSync(join(directory, dirname(path)), { recursive: true });
      writeFileSync(join(directory, path), body);
    };

    const script = 'ts/scripts/validate-changesets.ts';

    try {
      git('init', '--quiet', '--initial-branch=next');
      write('package.json', JSON.stringify({ name: 'fixture', version: '1.0.0', private: true }));
      write('.changeset/config.json', '{}');
      write(script, 'process.exitCode = 0;');
      git('add', '.');
      git('commit', '--quiet', '-m', 'Old release tooling');
      const eventBase = git('rev-parse', 'HEAD');

      git('checkout', '--quiet', '-b', 'contribution');
      write(file, 'change = 1\n');
      git('add', '.');
      git('commit', '--quiet', '-m', 'PR change');
      const prHead = git('rev-parse', 'HEAD');

      git('checkout', '--quiet', 'next');
      copyFileSync(new URL(`../${script}`, import.meta.url), join(directory, script));
      cpSync(new URL('../scripts/lib', import.meta.url), join(directory, 'scripts/lib'), {
        recursive: true,
      });
      write('python/setup.py', 'version = 2\n');
      git('add', '.');
      git('commit', '--quiet', '-m', 'Update the validator and SDK on next');
      git('merge', '--quiet', '--no-ff', 'contribution', '-m', 'Synthetic PR merge');
      symlinkSync(
        new URL('../node_modules', import.meta.url),
        join(directory, 'node_modules'),
        'junction'
      );

      const result = spawnSync('bun', [script], {
        cwd: directory,
        encoding: 'utf8',
        env: {
          ...process.env,
          SDK_RELEASE_NOTE_BASE: eventBase,
          SDK_RELEASE_NOTE_HEAD: prHead,
          SDK_RELEASE_PR_BODY: '',
        },
      });

      if (missingNote) {
        expect(result.stderr).toContain(
          'Published behavior changes require release notes for: @composio/python-sdk.'
        );
        expect(result.status).toBe(1);
      } else {
        expect(result.stdout).toContain('changeset validation passed');
        expect(result.status).toBe(0);
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
  test('requires both language entries for changed public source', () => {
    expect(
      missingReleaseNotes(
        ['ts/packages/core/src/index.ts', 'python/composio/core/tools.py'],
        [],
        packages
      )
    ).toEqual(['@composio/core', '@composio/python-sdk']);
    expect(
      missingReleaseNotes(
        ['python/composio/core/tools.py', '.changeset/python-fix.md'],
        [{ id: 'python-fix', releases: [{ name: '@composio/python-sdk', type: 'patch' }] }],
        packages
      )
    ).toEqual([]);
  });
  test('preexisting pending notes cannot cover new public behavior in another PR', () => {
    expect(
      missingReleaseNotes(
        ['python/composio/core/tools.py'],
        [{ id: 'older-note', releases: [{ name: '@composio/python-sdk', type: 'patch' }] }],
        packages
      )
    ).toEqual(['@composio/python-sdk']);
    expect(
      missingReleaseNotes(
        ['ts/packages/core/package.json'],
        [],
        packages,
        '<!-- sdk-release-note-exempt: This release PR applies previously reviewed SDK changes and only updates release metadata and generated documentation. -->'
      )
    ).toEqual([]);
  });
  test('CLI source needs a CLI note, and only a CLI note covers it', () => {
    expect(missingReleaseNotes(['ts/packages/cli/src/index.ts'], [], packages)).toEqual([
      '@composio/cli',
    ]);
    expect(
      missingReleaseNotes(
        ['ts/packages/cli/src/index.ts', '.changeset/cli-fix.md'],
        [{ id: 'cli-fix', releases: [{ name: '@composio/cli', type: 'patch' }] }],
        packages
      )
    ).toEqual([]);
    expect(
      missingReleaseNotes(
        [
          'ts/packages/cli/test/src/index.test.ts',
          'ts/packages/cli/docs/adr/0001-decision.md',
          'ts/examples/private/src/index.ts',
        ],
        [],
        packages
      )
    ).toEqual([]);
  });
  test('shipped skill files and private packages compiled into the CLI need a CLI note', () => {
    expect(
      missingReleaseNotes(
        ['ts/packages/cli/skills-src/composio-cli/assets/agents/openai.yaml'],
        [],
        packages
      )
    ).toEqual(['@composio/cli']);
    expect(missingReleaseNotes(['ts/packages/cli-keyring/src/index.ts'], [], packages)).toEqual([
      '@composio/cli',
    ]);
  });
  test('a CLI note targets only the CLI, and only CLI notes are named cli-*', () => {
    expect(
      invalidCliChangesets([
        { id: 'cli-fix', releases: [{ name: '@composio/cli' }] },
        { id: 'core-fix', releases: [{ name: '@composio/core' }] },
        { id: 'quick-snakes', releases: [{ name: '@composio/cli' }] },
        { id: 'cli-mixed', releases: [{ name: '@composio/cli' }, { name: '@composio/core' }] },
        { id: 'cli-core-fix', releases: [{ name: '@composio/core' }] },
      ])
    ).toEqual([
      '- quick-snakes: rename it to .changeset/cli-quick-snakes.md',
      '- cli-mixed: split it into an SDK changeset and a CLI changeset',
      '- cli-core-fix: the cli- prefix is reserved for @composio/cli notes; rename it',
    ]);
  });
  test('tests and a meaningful explicit exemption do not require SDK fragments', () => {
    expect(
      missingReleaseNotes(
        ['ts/packages/core/test/index.test.ts', 'python/tests/test_tools.py'],
        [],
        packages
      )
    ).toEqual([]);
    expect(
      missingReleaseNotes(
        ['python/composio/core/tools.py'],
        [],
        packages,
        '<!-- sdk-release-note-exempt: Internal typing adjustment with no runtime or public signature changes. -->'
      )
    ).toEqual([]);
    expect(
      missingReleaseNotes(
        ['python/composio/core/tools.py'],
        [],
        packages,
        '<!-- sdk-release-note-exempt: none -->'
      )
    ).toEqual(['@composio/python-sdk']);
  });
});

test('Python packaging needs a note, while Python test files do not', () => {
  const packages = [{ name: '@composio/core', directory: 'ts/packages/core', private: false }];

  expect(missingReleaseNotes(['python/setup.py'], [], packages)).toEqual(['@composio/python-sdk']);
  expect(
    missingReleaseNotes(
      [
        'python/composio/integration_test/test_tools.py',
        'python/composio/core/test_models.py',
        'python/composio/core/models_test.py',
      ],
      [],
      packages
    )
  ).toEqual([]);
});

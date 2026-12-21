import { expect, test } from 'bun:test';
import { Effect, FileSystem, Path } from 'effect';
import { run } from '../scripts/lib/command';
import { runRelease } from './sdk-release-harness';
import {
  bullet,
  cliChangesets,
  legacyNotes,
  rollChangelog,
  type ReleaseNotes,
} from '../scripts/sdk-release/update-cli-changelog';

const header = '# @composio/cli\n';
const legacyHeader = '# @composio/cli\n\n## Unreleased\n';
const history = '\n## 0.5.0\n\n- Earlier release.\n';
const repository = 'ComposioHQ/composio';
const patch = (text: string) => ({ heading: '### Patch Changes', text });
const release = (version: string, ...notes: ReleaseNotes['notes']): ReleaseNotes => ({
  tag: `@composio/cli@${version}`,
  notes,
});
const roll = (current: string, releases: ReleaseNotes[]) =>
  Effect.runSync(rollChangelog(current, releases, repository));

test('files shipped changesets, keeps pending ones, and writes the public entry', () =>
  runRelease(
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { join } = yield* Path.Path;
        const cwd = yield* fs.makeTempDirectoryScoped({ prefix: 'cli-changelog-' });
        const packageChangelog = join(cwd, 'ts/packages/cli/CHANGELOG.md');
        const docsChangelog = join(cwd, 'docs/content/changelog');
        const changesets = join(cwd, '.changeset');
        const manualEntry = join(docsChangelog, '11-09-26-cli-0-5-0.mdx');

        const git = (...args: string[]) => run('git', args, { cwd });

        const releases = [
          '@composio/cli@0.6.1\t2026-12-09T01:00:00Z',
          '@composio/cli@0.6.0\t2026-12-02T01:00:00Z',
          '@composio/cli@0.5.0\t2026-11-09T16:00:00Z',
        ].join('\n');

        const update = () =>
          run('bun', [join(import.meta.dir, '../scripts/sdk-release/update-cli-changelog.ts')], {
            cwd,
            env: { GH_REPO: repository },
            input: releases,
          });

        const note = (id: string, frontmatter: string, summary: string) =>
          fs.writeFileString(
            join(changesets, `${id}.md`),
            `---\n${frontmatter}\n---\n\n${summary}\n`
          );

        const commitAndTag = (version: string) =>
          Effect.gen(function* () {
            yield* git('add', '-A');
            yield* git(
              '-c',
              'user.name=Test',
              '-c',
              'user.email=test@example.com',
              '-c',
              'commit.gpgSign=false',
              '-c',
              'core.hooksPath=/dev/null',
              'commit',
              '-qm',
              version
            );
            yield* git('tag', `@composio/cli@${version}`);
          });

        yield* git('init', '-q');
        yield* fs.makeDirectory(join(cwd, 'ts/packages/cli'), { recursive: true });
        yield* fs.makeDirectory(docsChangelog, { recursive: true });
        yield* fs.makeDirectory(changesets, { recursive: true });
        yield* fs.writeFileString(join(changesets, 'README.md'), '# Changesets\n');
        yield* fs.writeFileString(manualEntry, 'A hand-written public entry.\n');
        yield* fs.writeFileString(packageChangelog, legacyHeader + history);
        yield* commitAndTag('0.5.0');
        // A stable release cut before CLI changesets kept its notes under Unreleased.
        const legacyNote = '- Support `Array<Tool>`.\n  Keep the output type.';

        yield* fs.writeFileString(
          packageChangelog,
          legacyHeader + '\n' + legacyNote + '\n' + history
        );
        yield* commitAndTag('0.6.0');
        // Changesets replace the Unreleased section; the first note repeats a shipped legacy one.
        yield* fs.writeFileString(packageChangelog, header + history);
        yield* note(
          'cli-migrated',
          '"@composio/cli": patch',
          'Support `Array<Tool>`.\nKeep the output type.'
        );
        yield* note('cli-fix', '"@composio/cli": patch', 'Fix the fix.');
        yield* note(
          'cli-feature',
          "'@composio/cli': minor",
          'Add a feature.\n\nWith a second paragraph.'
        );
        yield* note('core-fix', '"@composio/core": patch', 'An SDK fix.');
        yield* commitAndTag('0.6.1');
        yield* note('cli-pending', '"@composio/cli": patch', 'Still pending.');

        yield* update();
        const rolled = yield* fs.readFileString(packageChangelog, 'utf8');

        expect(rolled).toBe(
          header +
            '\n## 0.6.1\n\n### Minor Changes\n\n- Add a feature.\n\n  With a second paragraph.\n\n' +
            '### Patch Changes\n\n- Fix the fix.\n\n' +
            '[Compare with 0.6.0](https://github.com/ComposioHQ/composio/compare/%40composio%2Fcli%400.6.0...%40composio%2Fcli%400.6.1)\n\n' +
            '## 0.6.0\n\n' +
            legacyNote +
            '\n\n[Compare with 0.5.0](https://github.com/ComposioHQ/composio/compare/%40composio%2Fcli%400.5.0...%40composio%2Fcli%400.6.0)\n' +
            history
        );
        expect((yield* fs.readDirectory(changesets)).sort()).toEqual([
          'README.md',
          'cli-pending.md',
          'core-fix.md',
        ]);
        expect(yield* fs.readFileString(manualEntry, 'utf8')).toBe(
          'A hand-written public entry.\n'
        );
        const publicEntry = join(docsChangelog, '12-09-26-cli-0-6-1.mdx');
        const publicNotes = yield* fs.readFileString(publicEntry, 'utf8');

        expect(publicNotes).toBe(
          '---\ntitle: "CLI 0.6.1"\ndate: "2026-12-09"\ncliRelease: "0.6.1"\n---\n\n' +
            '### Minor Changes\n\n- Add a feature.\n\n  With a second paragraph.\n\n### Patch Changes\n\n- Fix the fix.\n\n' +
            '[GitHub release notes](https://github.com/ComposioHQ/composio/releases/tag/%40composio%2Fcli%400.6.1)\n'
        );

        // A rerun recovers a missing public entry and changes nothing else.
        yield* fs.remove(publicEntry);
        yield* update();
        expect(yield* fs.readFileString(packageChangelog, 'utf8')).toBe(rolled);
        expect(yield* fs.readFileString(publicEntry, 'utf8')).toBe(publicNotes);
        expect((yield* fs.readDirectory(changesets)).sort()).toEqual([
          'README.md',
          'cli-pending.md',
          'core-fix.md',
        ]);

        // A hand-written entry dated differently from the publication still counts.
        yield* fs.rename(publicEntry, join(docsChangelog, '12-08-26-cli-0-6-1.mdx'));
        yield* update();
        expect((yield* fs.readDirectory(docsChangelog)).sort()).toEqual([
          '11-09-26-cli-0-5-0.mdx',
          '12-02-26-cli-0-6-0.mdx',
          '12-08-26-cli-0-6-1.mdx',
        ]);
      })
    )
  ));

test('starts after a withdrawn release that is the latest changelog version', () =>
  runRelease(
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { join } = yield* Path.Path;
        const cwd = yield* fs.makeTempDirectoryScoped({ prefix: 'cli-changelog-withdrawn-' });
        const packageChangelog = join(cwd, 'ts/packages/cli/CHANGELOG.md');
        const docsChangelog = join(cwd, 'docs/content/changelog');
        const changesets = join(cwd, '.changeset');

        const git = (...args: string[]) => run('git', args, { cwd });

        const commitAndTag = (version: string) =>
          Effect.gen(function* () {
            yield* git('add', '-A');
            yield* git(
              '-c',
              'user.name=Test',
              '-c',
              'user.email=test@example.com',
              '-c',
              'commit.gpgSign=false',
              '-c',
              'core.hooksPath=/dev/null',
              'commit',
              '-qm',
              version
            );
            yield* git('tag', `@composio/cli@${version}`);
          });

        yield* git('init', '-q');
        yield* fs.makeDirectory(join(cwd, 'ts/packages/cli'), { recursive: true });
        yield* fs.makeDirectory(docsChangelog, { recursive: true });
        yield* fs.makeDirectory(changesets, { recursive: true });
        yield* fs.writeFileString(join(changesets, 'README.md'), '# Changesets\n');
        yield* fs.writeFileString(packageChangelog, header + history);
        yield* commitAndTag('0.5.0');
        yield* fs.writeFileString(
          join(changesets, 'cli-withdrawn.md'),
          '---\n"@composio/cli": patch\n---\n\nShip a fix.\n'
        );
        yield* commitAndTag('0.6.0');
        // 0.6.0 was filed while it was published, then withdrawn: GitHub now lists it as a
        // prerelease, so the published stable releases no longer include it.
        const withdrawnSection = '\n## 0.6.0\n\n### Patch Changes\n\n- Ship a fix.\n';

        yield* fs.writeFileString(packageChangelog, header + withdrawnSection + history);
        yield* fs.remove(join(changesets, 'cli-withdrawn.md'));
        yield* fs.writeFileString(
          join(changesets, 'cli-fix.md'),
          '---\n"@composio/cli": patch\n---\n\nFix the fix.\n'
        );
        yield* commitAndTag('0.6.1');

        yield* run(
          'bun',
          [join(import.meta.dir, '../scripts/sdk-release/update-cli-changelog.ts')],
          {
            cwd,
            env: { GH_REPO: repository },
            input: [
              '@composio/cli@0.6.1\t2026-12-09T01:00:00Z',
              '@composio/cli@0.5.0\t2026-11-09T16:00:00Z',
            ].join('\n'),
          }
        );

        expect(yield* fs.readFileString(packageChangelog, 'utf8')).toBe(
          header +
            '\n## 0.6.1\n\n### Patch Changes\n\n- Fix the fix.\n\n' +
            '[Compare with 0.6.0](https://github.com/ComposioHQ/composio/compare/%40composio%2Fcli%400.6.0...%40composio%2Fcli%400.6.1)\n' +
            withdrawnSection +
            history
        );
        expect(yield* fs.readDirectory(docsChangelog)).toEqual(['12-09-26-cli-0-6-1.mdx']);
        expect(yield* fs.readDirectory(changesets)).toEqual(['README.md']);
      })
    )
  ));

test('reads only CLI changesets, largest bump first', () => {
  const notes = cliChangesets([
    { id: 'cli-b', summary: 'B fix.', releases: [{ name: '@composio/cli', type: 'patch' }] },
    { id: 'cli-a', summary: 'A fix.', releases: [{ name: '@composio/cli', type: 'patch' }] },
    { id: 'cli-z', summary: 'Z feature.', releases: [{ name: '@composio/cli', type: 'minor' }] },
    { id: 'cli-none', summary: 'No bump.', releases: [{ name: '@composio/cli', type: 'none' }] },
    { id: 'core', summary: 'SDK fix.', releases: [{ name: '@composio/core', type: 'patch' }] },
    {
      id: 'mixed',
      summary: 'Mixed.',
      releases: [
        { name: '@composio/cli', type: 'patch' },
        { name: '@composio/core', type: 'patch' },
      ],
    },
  ]);

  expect(notes.map(({ id }) => id)).toEqual(['cli-z', 'cli-a', 'cli-b']);
  expect(notes[0].note).toEqual({ heading: '### Minor Changes', text: '- Z feature.' });
  expect(bullet('First line.\nSecond line.\n\nNew paragraph.\n')).toBe(
    '- First line.\n  Second line.\n\n  New paragraph.'
  );
});

test('reads the Unreleased notes of a tag cut before CLI changesets', () => {
  const markdown = legacyHeader + '\n### Patch Changes\n\n- A fix.\n  More detail.\n' + history;

  expect(Effect.runSync(legacyNotes(markdown))).toEqual([patch('- A fix.\n  More detail.')]);
  expect(Effect.runSync(legacyNotes(header + history))).toEqual([]);
});

test('files each note under the stable release that shipped it', () => {
  const feature = { heading: '### Minor Changes', text: '- A feature.\n  With more detail.' };
  const { changelog, shipped } = roll(header + history, [
    release('0.5.0'),
    release('0.6.0', feature),
    release('0.6.1', feature, patch('- A fix.')),
  ]);

  expect(changelog).toStartWith(header + '\n## 0.6.1\n\n### Patch Changes\n\n- A fix.\n');
  expect(changelog).toContain(
    '## 0.6.0\n\n### Minor Changes\n\n- A feature.\n  With more detail.\n'
  );
  expect(changelog.match(/- A feature\./g)).toHaveLength(1);
  expect(changelog).toEndWith(history);
  expect([...shipped]).toContain('- A fix.');
  expect(roll(changelog, [release('0.6.1', feature, patch('- A fix.'))]).changelog).toBe(changelog);
});

test('files only new notes when a stable release comes from a stale branch', () => {
  const first = patch('- First fix.\n  More detail.');
  const second = patch('- Second fix.');
  const third = patch('- Third fix.');
  const rolledThroughSecond = roll(header + history, [
    release('0.5.0'),
    release('0.6.0', first),
    release('0.6.1', second),
  ]).changelog;
  // 0.6.2 comes from a branch cut before 0.6.0's notes were consumed on next.
  const updated = roll(rolledThroughSecond, [
    release('0.6.1', second),
    release('0.6.2', third, first),
  ]).changelog;

  expect(updated).toStartWith(
    header + '\n## 0.6.2\n\n### Patch Changes\n\n- Third fix.\n\n[Compare'
  );
  expect(updated.match(/- First fix\./g)).toHaveLength(1);
  expect(updated.match(/- Second fix\./g)).toHaveLength(1);
});

test('refuses notes above the latest version', () => {
  expect(() => roll(legacyHeader + '\n- Pending.\n' + history, [release('0.5.0')])).toThrow(
    'cli-*.md'
  );
});

import { expect, test } from 'bun:test';
import { Effect, FileSystem, Path } from 'effect';
import { run } from '../scripts/sdk-release/runtime';
import { runRelease } from './sdk-release-harness';
import { rollChangelog } from '../scripts/sdk-release/update-cli-changelog';

const header = '# @composio/cli\n\n## Unreleased\n';
const history = '\n## 0.5.0\n\n- Earlier release.\n';
const repository = 'ComposioHQ/composio';

test('updates the package and public changelogs together and preserves existing public entries', () =>
  runRelease(
    Effect.scoped(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const { join } = yield* Path.Path;
        const cwd = yield* fs.makeTempDirectoryScoped({ prefix: 'cli-changelog-' });
        const packageChangelog = join(cwd, 'ts/packages/cli/CHANGELOG.md');
        const docsChangelog = join(cwd, 'docs/content/changelog');
        const manualEntry = join(docsChangelog, '11-09-26-cli-0-5-0.mdx');
        const publicEntry = join(docsChangelog, '12-02-26-cli-0-6-0.mdx');
        const git = (...args: string[]) => run('git', args, { cwd });
        const releases = [
          '@composio/cli@0.6.0\t2026-12-02T01:00:00Z',
          '@composio/cli@0.5.0\t2026-11-09T16:00:00Z',
        ].join('\n');
        const update = () =>
          run('bun', [join(import.meta.dir, '../scripts/sdk-release/update-cli-changelog.ts')], {
            cwd,
            env: { GH_REPO: repository },
            input: releases,
          });

        yield* git('init', '-q');
        yield* fs.makeDirectory(join(cwd, 'ts/packages/cli'), { recursive: true });
        yield* fs.makeDirectory(docsChangelog, { recursive: true });
        yield* fs.writeFileString(manualEntry, 'A hand-written public entry.\n');
        const tag = (version: string, changelog: string) =>
          Effect.gen(function* () {
            yield* fs.writeFileString(packageChangelog, changelog);
            yield* git('add', 'ts/packages/cli/CHANGELOG.md');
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
        yield* tag('0.5.0', header + history);
        const shippedNote = '- Support `Array<Tool>`.\n  Keep the output type.';
        yield* tag('0.6.0', header + '\n' + shippedNote + '\n' + history);
        yield* fs.writeFileString(
          packageChangelog,
          header + '\n- Still pending.\n\n' + shippedNote + '\n' + history
        );

        yield* update();
        const rolled = yield* fs.readFileString(packageChangelog, 'utf8');
        const publicNotes = yield* fs.readFileString(publicEntry, 'utf8');
        expect(rolled).toStartWith(header + '\n- Still pending.\n\n## 0.6.0\n\n' + shippedNote);
        expect(yield* fs.readFileString(manualEntry, 'utf8')).toBe(
          'A hand-written public entry.\n'
        );
        expect(publicNotes).toBe(
          '---\ntitle: "CLI 0.6.0"\ndate: "2026-12-02"\ncliRelease: "0.6.0"\n---\n\n' +
            shippedNote +
            '\n\n[GitHub release notes](https://github.com/ComposioHQ/composio/releases/tag/%40composio%2Fcli%400.6.0)\n'
        );

        yield* fs.remove(publicEntry);
        yield* update();
        expect(yield* fs.readFileString(packageChangelog, 'utf8')).toBe(rolled);
        expect(yield* fs.readFileString(publicEntry, 'utf8')).toBe(publicNotes);
        expect((yield* fs.readDirectory(docsChangelog)).sort()).toEqual([
          '11-09-26-cli-0-5-0.mdx',
          '12-02-26-cli-0-6-0.mdx',
        ]);

        // A hand-written entry dated differently from the publication still counts.
        yield* fs.rename(publicEntry, join(docsChangelog, '12-01-26-cli-0-6-0.mdx'));
        yield* update();
        expect((yield* fs.readDirectory(docsChangelog)).sort()).toEqual([
          '11-09-26-cli-0-5-0.mdx',
          '12-01-26-cli-0-6-0.mdx',
        ]);
      })
    )
  ));

test('files each note under the stable release that shipped it', () => {
  const baseline = {
    tag: '@composio/cli@0.5.0',
    markdown: header + history,
  };
  const first = {
    tag: '@composio/cli@0.6.0',
    markdown: header + '\n### Minor Changes\n\n- A feature.\n  With more detail.\n' + history,
  };
  const second = {
    tag: '@composio/cli@0.6.1',
    markdown: first.markdown.replace(
      '### Minor Changes',
      '### Patch Changes\n\n- A fix.\n\n### Minor Changes'
    ),
  };
  const current = second.markdown.replace(
    '### Patch Changes',
    '### Patch Changes\n\n- Pending fix.'
  );
  const updated = Effect.runSync(rollChangelog(current, [baseline, first, second], repository));

  expect(updated).toStartWith(header + '\n### Patch Changes\n\n- Pending fix.\n\n## 0.6.1\n');
  expect(updated).toContain('## 0.6.1\n\n### Patch Changes\n\n- A fix.\n');
  expect(updated).toContain('## 0.6.0\n\n### Minor Changes\n\n- A feature.\n  With more detail.\n');
  expect(updated.match(/- A feature\./g)).toHaveLength(1);
  expect(updated).toEndWith(history);
  expect(Effect.runSync(rollChangelog(updated, [second], repository))).toBe(updated);
});

test('uses released notes even after the prior release was rolled on next', () => {
  const first = {
    tag: '@composio/cli@0.6.0',
    markdown: header + '\n- Previously shipped.\n' + history,
  };
  const current = header + '\n- Pending fix.\n\n## 0.6.0\n\n- Previously shipped.\n' + history;
  const second = {
    tag: '@composio/cli@0.6.1',
    // A release branch can carry a note that has not landed on next.
    markdown:
      header +
      '\n- A fix from the release branch.\n\n## 0.6.0\n\n- Previously shipped.\n' +
      history,
  };
  const updated = Effect.runSync(rollChangelog(current, [first, second], repository));

  expect(updated).toStartWith(
    header + '\n- Pending fix.\n\n## 0.6.1\n\n- A fix from the release branch.\n'
  );
  expect(updated.match(/- Previously shipped\./g)).toHaveLength(1);
});

test('files only new notes when a stable release comes from a stale branch', () => {
  const firstNote = '- First fix.\n  More detail.';
  const secondNote = '- Second fix.';
  const thirdNote = '- Third fix.';
  const firstHistory = `\n## 0.6.0\n\n${firstNote}\n\n[Compare with 0.5.0](https://example.com/compare)\n${history}`;
  const first = { tag: '@composio/cli@0.6.0', markdown: `${header}\n${firstNote}\n${history}` };
  const second = {
    tag: '@composio/cli@0.6.1',
    markdown: `${header}\n${secondNote}\n${firstHistory}`,
  };
  const third = {
    tag: '@composio/cli@0.6.2',
    markdown: `${header}\n${thirdNote}\n\n${secondNote}\n\n${firstNote}\n${history}`,
  };
  const current = `${header}\n- Still pending.\n\n${thirdNote}\n\n${secondNote}\n\n${firstNote}\n${firstHistory}`;
  const rolledThroughSecond = Effect.runSync(rollChangelog(current, [first, second], repository));
  const updated = Effect.runSync(rollChangelog(rolledThroughSecond, [second, third], repository));

  expect(updated).toStartWith(
    header + '\n- Still pending.\n\n## 0.6.2\n\n' + thirdNote + '\n\n[Compare'
  );
  expect(updated.match(/- First fix\./g)).toHaveLength(1);
  expect(updated.match(/- Second fix\./g)).toHaveLength(1);
  expect(Effect.runSync(rollChangelog(current, [first, second, third], repository))).toBe(updated);
});

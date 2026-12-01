import { expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { rollChangelog } from './update-changelog';

const header = '# @composio/cli\n\n## Unreleased\n';
const history = '\n## 0.5.0\n\n- Earlier release.\n';
const repository = 'ComposioHQ/composio';

test('updates the package and public changelogs together and preserves existing public entries', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'cli-changelog-'));
  const packageChangelog = join(cwd, 'ts/packages/cli/CHANGELOG.md');
  const docsChangelog = join(cwd, 'docs/content/changelog');
  const manualEntry = join(docsChangelog, '11-09-26-cli-0-5-0.mdx');
  const publicEntry = join(docsChangelog, '12-02-26-cli-0-6-0.mdx');
  const git = (...args: string[]) => execFileSync('git', args, { cwd });
  const releases = [
    '@composio/cli@0.6.0\t2026-12-02T01:00:00Z',
    '@composio/cli@0.5.0\t2026-11-09T16:00:00Z',
  ].join('\n');
  const update = () =>
    execFileSync(process.execPath, [join(import.meta.dir, 'update-changelog.ts')], {
      cwd,
      env: { ...process.env, GH_REPO: repository },
      input: releases,
    });

  try {
    git('init', '-q');
    mkdirSync(join(cwd, 'ts/packages/cli'), { recursive: true });
    mkdirSync(docsChangelog, { recursive: true });
    writeFileSync(manualEntry, 'A hand-written public entry.\n');
    const tag = (version: string, changelog: string) => {
      writeFileSync(packageChangelog, changelog);
      git('add', 'ts/packages/cli/CHANGELOG.md');
      git(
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
      git('tag', `@composio/cli@${version}`);
    };
    tag('0.5.0', header + history);
    const shippedNote = '- Support `Array<Tool>`.\n  Keep the output type.';
    tag('0.6.0', header + '\n' + shippedNote + '\n' + history);
    writeFileSync(
      packageChangelog,
      header + '\n- Still pending.\n\n' + shippedNote + '\n' + history
    );

    update();
    const rolled = readFileSync(packageChangelog, 'utf8');
    const publicNotes = readFileSync(publicEntry, 'utf8');
    expect(rolled).toStartWith(header + '\n- Still pending.\n\n## 0.6.0\n\n' + shippedNote);
    expect(readFileSync(manualEntry, 'utf8')).toBe('A hand-written public entry.\n');
    expect(publicNotes).toBe(
      '---\ntitle: "CLI 0.6.0"\ndate: "2026-12-02"\ncliRelease: "0.6.0"\n---\n\n' +
        shippedNote +
        '\n\n[GitHub release notes](https://github.com/ComposioHQ/composio/releases/tag/%40composio%2Fcli%400.6.0)\n'
    );

    rmSync(publicEntry);
    update();
    expect(readFileSync(packageChangelog, 'utf8')).toBe(rolled);
    expect(readFileSync(publicEntry, 'utf8')).toBe(publicNotes);
    expect(readdirSync(docsChangelog).sort()).toEqual([
      '11-09-26-cli-0-5-0.mdx',
      '12-02-26-cli-0-6-0.mdx',
    ]);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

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
  const updated = rollChangelog(current, [baseline, first, second], repository);

  expect(updated).toStartWith(header + '\n### Patch Changes\n\n- Pending fix.\n\n## 0.6.1\n');
  expect(updated).toContain('## 0.6.1\n\n### Patch Changes\n\n- A fix.\n');
  expect(updated).toContain('## 0.6.0\n\n### Minor Changes\n\n- A feature.\n  With more detail.\n');
  expect(updated.match(/- A feature\./g)).toHaveLength(1);
  expect(updated).toEndWith(history);
  expect(rollChangelog(updated, [second], repository)).toBe(updated);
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
  const updated = rollChangelog(current, [first, second], repository);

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
  const rolledThroughSecond = rollChangelog(current, [first, second], repository);
  const updated = rollChangelog(rolledThroughSecond, [second, third], repository);

  expect(updated).toStartWith(
    header + '\n- Still pending.\n\n## 0.6.2\n\n' + thirdNote + '\n\n[Compare'
  );
  expect(updated.match(/- First fix\./g)).toHaveLength(1);
  expect(updated.match(/- Second fix\./g)).toHaveLength(1);
  expect(rollChangelog(current, [first, second, third], repository)).toBe(updated);
});

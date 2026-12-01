import { afterAll, expect, test } from 'bun:test';
import { run } from '../scripts/sdk-release/runtime';
import { resolvePath, runRelease, temporaryDirectories, writeText } from './sdk-release-harness';

const changelogs = temporaryDirectories('sdk-changelog-filter-');
afterAll(() => changelogs.cleanup());

test('suppresses SDK changelog automation and optionally skips generated CLI docs updates', async () => {
  const directory = await changelogs.create();
  const ordinary = `${directory}/ordinary.mdx`;
  const release = `${directory}/release.mdx`;
  const cli = `${directory}/cli.mdx`;
  await writeText(
    ordinary,
    '---\ntitle: Ordinary\ndate: "2026-11-03"\n---\nsdkRelease: in prose\ncliRelease: in prose\n'
  );
  await writeText(release, '---\ntitle: Release\nsdkRelease: "51"\n---\nChanges\n');
  await writeText(cli, '---\ntitle: CLI release\ncliRelease: "0.6.5"\n---\nChanges\n');
  const filter = await resolvePath('scripts/sdk-release/changelog-filter.sh');
  const kept = (flag?: string) =>
    runRelease(
      run('bash', [
        '-c',
        `printf '%s\\n' "$1" "$2" "$3" | bash "$0" "\${@:4}"`,
        filter,
        ordinary,
        release,
        cli,
        ...(flag ? [flag] : []),
      ])
    );
  expect(await kept()).toBe(`${ordinary}\n${cli}\n`);
  expect(await kept('--skip-cli-releases')).toBe(`${ordinary}\n`);
});

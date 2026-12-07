/**
 * The scanner over every generated file this package commits: replay bundles, recorded
 * cassettes and host output under `test/fixtures/`. Whatever wrote them, a secret or personal
 * data in one of them fails here.
 *
 * The published-examples inventory moved to `ts/e2e-tests/examples`; its own
 * `test/scan-committed.test.ts` scans it with this same scanner.
 */
import { describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { firstTaskConfig } from '../src/config';
import { packageRoot } from '../src/hosts/home';
import { scanFindings, type ScanFinding } from '../src/scan/index';

/**
 * Stand-in values that are meant to be in a committed file, by the directory they may
 * appear under. Each is a placeholder its author wrote or a published example prints; none
 * names a person. Anything else the scanner finds is a failure.
 */
const INTENTIONAL: ReadonlyArray<{
  readonly under: string;
  readonly values: ReadonlyArray<string>;
}> = [
  // Hand-written host transcripts: the working directory a fake host reports.
  { under: 'test/fixtures/hosts/', values: ['/Users/dev', '/home/.claude'] },
  // The recording account's project and owner, recorded before the scanner learned to replace
  // them. They are already in the history of this branch, so rewriting the corpus today would
  // hide them from a diff without removing them from git; a re-record replaces them, and the
  // recorder refuses to write a new cassette that carries them. See "Recording identity".
  {
    under: 'fixtures/',
    values: [
      'f8adf3e2-079b-4cf7-a38b-950a069903d7', // project_id
      'cp_8JUdzcLaLJGN', // project_name
      'pr_cySwK2Hu7faV', // project_nano_id
      'f2b86eff-08c8-4ed6-bb6f-a670c11e0fea', // user_id, and inside consumer-<user>-<org>
    ],
  },
  {
    under: 'test/fixtures/',
    values: [
      'f8adf3e2-079b-4cf7-a38b-950a069903d7',
      'cp_8JUdzcLaLJGN',
      'pr_cySwK2Hu7faV',
      'f2b86eff-08c8-4ed6-bb6f-a670c11e0fea',
    ],
  },
];

const walk = (directory: string): ReadonlyArray<string> =>
  existsSync(directory)
    ? readdirSync(directory)
        .sort()
        .flatMap(name => {
          const entry = join(directory, name);
          return statSync(entry).isDirectory() ? walk(entry) : [entry];
        })
    : [];

const committed = [
  ...walk(join(packageRoot, firstTaskConfig.recording.fixturesDir)),
  ...walk(join(packageRoot, 'test', 'fixtures')),
].map(file => relative(packageRoot, file).split('\\').join('/'));

const scan = (file: string): ReadonlyArray<ScanFinding> => {
  const allow = INTENTIONAL.filter(entry => file.startsWith(entry.under)).flatMap(
    entry => entry.values
  );
  // The environment's credentials are compared by value too, when the shell has any.
  const options = { allow, source: file };
  return [
    ...scanFindings(file, options).map(finding => ({ ...finding, where: 'path' as const })),
    ...scanFindings(readFileSync(join(packageRoot, file), 'utf8'), options),
  ];
};

describe('committed generated files', () => {
  test('there are bundles, cassettes and host output to scan', () => {
    for (const under of [
      firstTaskConfig.recording.fixturesDir + '/',
      'test/fixtures/backend/',
      'test/fixtures/hosts/',
    ]) {
      expect(committed.some(file => file.startsWith(under))).toBe(true);
    }
  });

  test('none holds a secret or personal data outside the listed stand-ins', () => {
    const found = committed.flatMap(file =>
      scan(file).map(
        finding => `${finding.rule} in ${file} (${finding.where} ${finding.line}:${finding.column})`
      )
    );
    expect(found).toEqual([]);
  });

  test('the allow list is exact: the same value elsewhere is still a finding', () => {
    const text = 'cwd /Users/dev and mail a@b.com';
    expect(
      scanFindings(text, { credentials: [], home: null }).map(finding => finding.rule)
    ).toEqual(['home-path', 'email']);
    expect(
      scanFindings(text, { credentials: [], home: null, allow: ['/Users/dev'] }).map(
        finding => finding.rule
      )
    ).toEqual(['email']);
  });
});

/**
 * The scanner over the files this package commits: the inventory lock, the coverage report, the
 * run summary, the existing-checks table, and the hand-written fixtures the examples tests use.
 * Whatever wrote them, a secret or personal data in one of them fails here.
 *
 * First-task's `test/scan-committed.test.ts` scans the same scanner over its bundles and its own
 * fixtures. This file is the other half: it moved here with the files it scans.
 */
import { describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { scanFindings, type ScanFinding } from '../../first-task/src/scan/index';

/** The package root, found from this file: ts/e2e-tests/examples/test. */
const packageRoot = join(import.meta.dirname, '..');

/**
 * Stand-in values that are meant to be in a committed file, by the directory they may appear
 * under. Each is a placeholder its author wrote or a published example prints; none names a
 * person. Anything else the scanner finds is a failure.
 */
const INTENTIONAL: ReadonlyArray<{
  readonly under: string;
  readonly values: ReadonlyArray<string>;
}> = [
  // The address the published CLI help and docs examples use.
  { under: 'test/fixtures/examples/', values: ['a@b.com'] },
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
  ...walk(join(packageRoot, 'examples')).filter(file => /\.(?:json|md)$/.test(file)),
  ...walk(join(packageRoot, 'test', 'fixtures', 'examples')),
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
  test('there is an examples inventory and an examples fixture set to scan', () => {
    for (const under of ['examples/', 'test/fixtures/examples/']) {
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
  });
});

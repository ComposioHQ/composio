/**
 * The scanner over every generated file that is committed: replay bundles, recorded
 * cassettes and host output under `test/fixtures/`, and the examples inventory. Whatever
 * wrote them, a secret or personal data in one of them fails here.
 */
import { describe, expect, test } from 'bun:test';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { firstTaskConfig } from '../src/config';
import { packageRoot } from '../src/hosts/home';
import { findings, type Finding } from '../src/scan/index';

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
  ...walk(join(packageRoot, firstTaskConfig.recording.fixturesDir)),
  ...walk(join(packageRoot, 'test', 'fixtures')),
  ...walk(join(packageRoot, 'examples')).filter(file => /\.(?:json|md)$/.test(file)),
].map(file => relative(packageRoot, file).split('\\').join('/'));

const scan = (file: string): ReadonlyArray<Finding> => {
  const allow = INTENTIONAL.filter(entry => file.startsWith(entry.under)).flatMap(
    entry => entry.values
  );
  // The environment's credentials are compared by value too, when the shell has any.
  const options = { allow, source: file };
  return [
    ...findings(file, options).map(finding => ({ ...finding, where: 'path' as const })),
    ...findings(readFileSync(join(packageRoot, file), 'utf8'), options),
  ];
};

describe('committed generated files', () => {
  test('there are bundles, cassettes and an examples inventory to scan', () => {
    for (const under of [
      firstTaskConfig.recording.fixturesDir + '/',
      'test/fixtures/backend/',
      'test/fixtures/hosts/',
      'examples/',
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
    expect(findings(text, { credentials: [], home: null }).map(finding => finding.rule)).toEqual([
      'home-path',
      'email',
    ]);
    expect(
      findings(text, { credentials: [], home: null, allow: ['/Users/dev'] }).map(
        finding => finding.rule
      )
    ).toEqual(['email']);
  });
});

#!/usr/bin/env node

import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { getPackages } from '@manypkg/get-packages';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import readChangesets from '@changesets/read';

const scriptPath = fileURLToPath(import.meta.url);
const repositoryRoot = resolve(dirname(scriptPath), '../..');
/** The CLI ships as GitHub Release binaries. Its notes are changesets that only the CLI changelog consumes. */
export const CLI_PACKAGE = '@composio/cli';
export const CLI_CHANGESET_PREFIX = 'cli-';

export function findIgnoredChangesetReleases(changesetStatus, ignoredPackages) {
  const ignored = new Set(ignoredPackages);

  return (changesetStatus.changesets ?? []).flatMap(changeset =>
    (changeset.releases ?? [])
      .filter(release => ignored.has(release.name))
      .map(release => ({ changeset: changeset.id, package: release.name }))
  );
}

/**
 * A CLI note must target only the CLI, so SDK releases can leave it pending, and its file must
 * start with `cli-`, so SDK canary path filters can skip it.
 */
export function invalidCliChangesets(changesets) {
  return changesets.flatMap(note => {
    const names = (note.releases ?? []).map(release => release.name);
    if (!names.includes(CLI_PACKAGE)) return [];
    if (names.some(name => name !== CLI_PACKAGE))
      return [`- ${note.id}: split it into an SDK changeset and a CLI changeset`];
    if (!note.id.startsWith(CLI_CHANGESET_PREFIX))
      return [`- ${note.id}: rename it to .changeset/${CLI_CHANGESET_PREFIX}${note.id}.md`];
    return [];
  });
}

export function missingReleaseNotes(changedPaths, changesets, packages, exemption = '') {
  if (/<!--\s*sdk-release-note-exempt:\s*(.{20,}?)\s*-->/s.test(exemption)) return [];
  const required = new Set();
  for (const path of changedPaths) {
    if (
      /(?:^|\/)(?:tests?|integration_tests?|__tests__|fixtures?|__fixtures__|examples|scripts)(?:\/|$)|(?:\.test|\.spec)\.|(?:^|\/)test_[^/]*\.py$|_test\.py$|(?:^|\/)(?:AGENTS\.md|CHANGELOG\.md|README\.md)$/.test(
        path
      )
    )
      continue;
    if (
      /^python\/(?:composio\/.*\.pyi?|providers\/[^/]+\/(?:composio_[^/]+\/.*\.pyi?|pyproject\.toml|setup\.py)|pyproject\.toml|setup\.py)$/.test(
        path
      )
    )
      required.add('@composio/python-sdk');
    for (const pkg of packages) {
      if (
        (!pkg.private || pkg.name === CLI_PACKAGE) &&
        path.startsWith(`${pkg.directory}/`) &&
        /\.(?:ts|tsx|js|mjs|json)$/.test(path)
      )
        required.add(pkg.name);
    }
  }
  const covered = new Set(
    changesets
      .filter(note => changedPaths.includes(`.changeset/${note.id}.md`))
      .flatMap(note =>
        note.releases
          .filter(entry => ['patch', 'minor', 'major'].includes(entry.type))
          .map(entry => entry.name)
      )
  );
  return [...required].filter(name => !covered.has(name)).sort();
}

export async function validateChangesets(
  cwd = repositoryRoot,
  base = process.env.SDK_RELEASE_NOTE_BASE,
  head = process.env.SDK_RELEASE_NOTE_HEAD ?? 'HEAD'
) {
  const config = JSON.parse(readFileSync(resolve(cwd, '.changeset/config.json'), 'utf8'));
  const changesets = await readChangesets(cwd);
  if (base) {
    const validRef = /^(?!-)[a-zA-Z0-9_./-]+$/;
    if (!validRef.test(base) || !validRef.test(head)) {
      throw new Error('Invalid release-note comparison ref');
    }
    const paths = execFileSync('git', ['diff', '--name-only', `${base}...${head}`, '--'], {
      cwd,
      encoding: 'utf8',
    })
      .trim()
      .split('\n');
    const { packages } = await getPackages(cwd);
    const missing = missingReleaseNotes(
      paths,
      changesets,
      packages.map(pkg => ({
        name: pkg.packageJson.name,
        private: pkg.packageJson.private,
        directory: pkg.dir.slice(cwd.length + 1),
      })),
      process.env.SDK_RELEASE_PR_BODY ?? ''
    );
    if (missing.length)
      throw new Error(
        `Published behavior changes require release notes for: ${missing.join(', ')}. Add a Changeset or explain the public-behavior exemption in the PR description.`
      );
  }
  const violations = findIgnoredChangesetReleases({ changesets }, config.ignore ?? []);

  if (violations.length > 0) {
    const details = violations
      .map(({ changeset, package: packageName }) => `- ${changeset}: ${packageName}`)
      .join('\n');

    throw new Error(
      [
        'Pending changesets must not target packages listed in .changeset/config.json#ignore.',
        details,
        '',
        'An ignored-package changeset makes changesets/action enter version-PR mode, but',
        '`changeset version` emits no commit. The release job then fails while trying to',
        'open a pull request with no commits. Remove the changeset, or remove the package',
        'from the ignore list when intentionally restoring its Changesets release flow.',
      ].join('\n')
    );
  }

  const invalidCli = invalidCliChangesets(changesets);
  if (invalidCli.length > 0) {
    throw new Error(
      [
        `Changesets that target ${CLI_PACKAGE} must target only it and be named ${CLI_CHANGESET_PREFIX}*.md.`,
        ...invalidCli,
      ].join('\n')
    );
  }
}

if (resolve(process.argv[1] ?? '') === scriptPath) {
  try {
    await validateChangesets();
    console.log('changeset validation passed');
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  }
}

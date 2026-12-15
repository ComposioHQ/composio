#!/usr/bin/env bun

/**
 * Report what the CLI weighs, per release target, next to the Bun runtime floor
 * and the latest stable release.
 *
 * Usage: `bun scripts/size-report.ts [--target <bunTarget>]... [--all] [--release <tag> | --no-release] [--json]`
 *
 * Without `--target` or `--all` it reports the host's target. For each target it
 * compiles, with the release flags (`executableBuildArgs` in `_shared.ts`):
 *
 * - the floor: a one-line program, which is what the Bun runtime alone weighs
 * - the CLI executable
 *
 * and reports the executable, its companion modules, the installed footprint
 * (both together), the release zip and a `.tar.xz` of the same files, and the
 * zip of a published release. "CLI code" is the executable minus the floor: the
 * only part a change to the CLI's code or dependencies can shrink. Measure a
 * change on both its base and its branch with this script before crediting it
 * with a size difference.
 */

import { Console, Effect, FileSystem, Layer, Logger, Match, Option, Path } from 'effect';
import { Command, Flag } from 'effect/cli';
import { run } from '../../../../scripts/lib/command';
import { fail } from '../../../../scripts/lib/errors';
import { runCommand } from '../../../../scripts/lib/runtime';
import { NodeOs } from '../src/services/node-os';
import { fetchReleaseByTag, findLatestStableCliRelease } from './_github-releases';
import { scriptLogging } from './_logging';
import {
  archiveExecutableName,
  compiledBinaryFileName,
  RELEASE_TARGETS,
  type ReleaseTarget,
} from './_release-artifacts';
import { buildCompanionModules, compileExecutable } from './_shared';

const HOST_TARGETS: Record<string, ReleaseTarget['bunTarget']> = {
  'darwin-arm64': 'bun-darwin-arm64',
  'darwin-x64': 'bun-darwin-x64',
  'linux-x64': 'bun-linux-x64',
  'linux-arm64': 'bun-linux-arm64',
  'win32-x64': 'bun-windows-x64',
  'win32-arm64': 'bun-windows-arm64',
};

type Options = {
  readonly targets: ReadonlyArray<ReleaseTarget>;
  readonly release:
    | { readonly kind: 'latest' }
    | { readonly kind: 'tag'; readonly tag: string }
    | { readonly kind: 'none' };
  readonly json: boolean;
};

type TargetReport = {
  readonly artifact: string;
  readonly floorBytes: number;
  readonly executableBytes: number;
  readonly cliCodeBytes: number;
  readonly companionBytes: number;
  readonly installedBytes: number;
  readonly zipBytes: number;
  readonly tarXzBytes: number;
  readonly releaseZipBytes: number | undefined;
};

const selectedTargets = (
  requested: ReadonlyArray<ReleaseTarget>,
  all: boolean,
  hostTarget: string | undefined
) => {
  if (all) return RELEASE_TARGETS;

  if (requested.length > 0) return requested;

  return RELEASE_TARGETS.filter(({ bunTarget }) => bunTarget === hostTarget);
};

/** The targets to measure: every one with `all`, else the `--target` ones, else the host's. */
const resolveTargets = (
  requested: ReadonlyArray<ReleaseTarget>,
  all: boolean,
  host: { readonly platform: string; readonly arch: string }
) => {
  const hostTarget = HOST_TARGETS[`${host.platform}-${host.arch}`];
  const targets = selectedTargets(requested, all, hostTarget);

  return targets.length === 0
    ? fail(`No release target for this host (${host.platform}-${host.arch}); pass --target.`)
    : Effect.succeed(targets);
};

const sizeOf = (
  target: string
): Effect.Effect<number, unknown, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const info = yield* fs.stat(target);

    if (info.type !== 'Directory') return Number(info.size);

    const entries = yield* fs.readDirectory(target);
    const sizes = yield* Effect.forEach(entries, entry => sizeOf(path.join(target, entry)), {
      concurrency: 'unbounded',
    });

    return sizes.reduce((total, size) => total + size, 0);
  });

const releaseAssets = (release: Options['release']) =>
  Match.value(release).pipe(
    Match.discriminatorsExhaustive('kind')({
      none: () => Effect.succeedNone,
      tag: ({ tag }) => Effect.map(fetchReleaseByTag(tag), Option.some),
      latest: () => findLatestStableCliRelease,
    }),
    Effect.map(
      Option.map(chosen => ({
        tag: chosen.tag_name,
        sizes: new Map(
          chosen.assets.flatMap(({ name, size }) =>
            size === undefined ? [] : [[name, size] as const]
          )
        ),
      }))
    ),
    Effect.map(Option.getOrUndefined)
  );

/** Lay out an archive's files the way `package-binaries.ts` does, without the manifest and placeholders. */
const archiveSizes = (
  workDir: string,
  artifact: string,
  executable: string,
  companionsDir: string
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const stagingDir = path.join(workDir, `stage-${artifact}`);
    const nestedDir = path.join(stagingDir, artifact);

    yield* fs.makeDirectory(nestedDir, { recursive: true });
    yield* fs.copyFile(executable, path.join(nestedDir, archiveExecutableName(artifact)));
    yield* fs.copy(companionsDir, nestedDir);
    const zipPath = path.join(workDir, `${artifact}.zip`);
    const tarXzPath = path.join(workDir, `${artifact}.tar.xz`);

    yield* run('zip', ['-q', '-r', zipPath, artifact], { cwd: stagingDir });
    yield* run('sh', ['-c', 'tar -cf - "$1" | xz -9e -T0 > "$2"', 'sh', artifact, tarXzPath], {
      cwd: stagingDir,
    });
    return { zipBytes: yield* sizeOf(zipPath), tarXzBytes: yield* sizeOf(tarXzPath) };
  });

const mib = (bytes: number | undefined): string =>
  bytes === undefined ? '—' : `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;

const signedMib = (bytes: number | undefined): string =>
  bytes === undefined ? '—' : `${bytes >= 0 ? '+' : '−'}${mib(Math.abs(bytes))}`;

/** Text from the GitHub API as one markdown table cell: no pipes, backslashes or line breaks. */
const tableCellText = (text: string): string => text.replace(/[\\|]/g, '\\$&').replace(/\s+/g, ' ');

const markdownTable = (reports: ReadonlyArray<TargetReport>, releaseTag: string | undefined) =>
  [
    `| Target | Floor (Bun alone) | Executable | CLI code | Companions | Installed | Zip | .tar.xz | Release zip${releaseTag ? ` (${tableCellText(releaseTag)})` : ''} | Zip vs release |`,
    '|---|---|---|---|---|---|---|---|---|---|',
    ...reports
      .map(report =>
        [
          report.artifact,
          mib(report.floorBytes),
          mib(report.executableBytes),
          mib(report.cliCodeBytes),
          mib(report.companionBytes),
          mib(report.installedBytes),
          mib(report.zipBytes),
          mib(report.tarXzBytes),
          mib(report.releaseZipBytes),
          signedMib(
            report.releaseZipBytes === undefined
              ? undefined
              : report.zipBytes - report.releaseZipBytes
          ),
        ].join(' | ')
      )
      .map(row => `| ${row} |`),
  ].join('\n');

export const sizeReport = (options: Options) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const workDir = yield* fs.makeTempDirectoryScoped({ prefix: 'composio-size-' });
    const floorEntry = path.join(workDir, 'floor.ts');

    yield* fs.writeFileString(floorEntry, 'console.log(process.argv.length);\n');

    const companionsDir = path.join(workDir, 'companions');

    yield* buildCompanionModules(companionsDir);
    const companionBytes = yield* sizeOf(companionsDir);
    const release = yield* releaseAssets(options.release);
    const reports: TargetReport[] = [];

    for (const { bunTarget, artifact } of options.targets) {
      yield* Console.error(`Measuring ${artifact}...`);
      // Bun appends `.exe` to Windows executables; name them so the paths match.
      const executableName = compiledBinaryFileName(artifact);
      const floor = yield* compileExecutable(
        path.join(workDir, 'floor', executableName),
        bunTarget,
        floorEntry
      );
      const executable = yield* compileExecutable(path.join(workDir, executableName), bunTarget);
      const floorBytes = yield* sizeOf(floor);
      const executableBytes = yield* sizeOf(executable);
      const archives = yield* archiveSizes(workDir, artifact, executable, companionsDir);

      reports.push({
        artifact,
        floorBytes,
        executableBytes,
        cliCodeBytes: executableBytes - floorBytes,
        companionBytes,
        installedBytes: executableBytes + companionBytes,
        ...archives,
        releaseZipBytes: release?.sizes.get(`${artifact}.zip`),
      });
    }

    yield* Console.log(
      options.json
        ? JSON.stringify({ release: release?.tag, targets: reports }, null, 2)
        : markdownTable(reports, release?.tag)
    );
  }).pipe(Effect.scoped);

const command = Command.make(
  'size-report',
  {
    target: Flag.ChoiceWithValue(
      'target',
      RELEASE_TARGETS.map(target => [target.bunTarget, target] as const)
    ).pipe(
      Flag.withDescription('A release target to measure; repeat for several. Default: the host.'),
      Flag.atLeast(0)
    ),
    all: Flag.Boolean('all').pipe(
      Flag.withDescription('Measure every release target.'),
      Flag.withDefault(false)
    ),
    release: Flag.String('release').pipe(
      Flag.withDescription('The release tag to compare against. Default: the latest stable one.'),
      Flag.optional
    ),
    noRelease: Flag.Boolean('no-release').pipe(
      Flag.withDescription('Compare against no published release.'),
      Flag.withDefault(false)
    ),
    json: Flag.Boolean('json').pipe(
      Flag.withDescription('Print the report as JSON.'),
      Flag.withDefault(false)
    ),
  },
  ({ target, all, release, noRelease, json }) =>
    Effect.gen(function* () {
      const targets = yield* resolveTargets(target, all, yield* NodeOs);

      yield* sizeReport({
        targets,
        release: noRelease
          ? { kind: 'none' }
          : Option.match(release, {
              onNone: () => ({ kind: 'latest' }) as const,
              onSome: tag => ({ kind: 'tag', tag }) as const,
            }),
        json,
      });
    }).pipe(
      Effect.provide(
        // Logs go to stderr so `--json` output stays parseable.
        Layer.merge(scriptLogging('Warn'), Layer.succeed(Logger.LogToStderr, true))
      ),
      Effect.provide(NodeOs.Default)
    )
).pipe(
  Command.withDescription(
    'Report what the CLI weighs per release target, next to the Bun runtime floor and a published release.'
  )
);

if (import.meta.main) runCommand(command, { print: 'log' });

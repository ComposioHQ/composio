import { Config, Effect, Option, Path, Schema } from 'effect';
import { Argument, Command } from 'effect/cli';
import {
  generateSdkReleaseNotes,
  generateSdkReleaseReferences,
} from '../../docs/scripts/generate-sdk-release-notes';
import { applySdkReleasePlan } from './plan';
import { runCommand } from '../lib/runtime';
import { run, spawn } from '../lib/command';
import { formatJson, readOptionalFile, writeFile } from '../lib/files';
import { ensure, fail, withoutReleaseTokens } from './runtime';
import {
  BATCH_PATH,
  ReleaseBatch,
  ReleasePatch,
  channelOf,
  issueUrl,
  releaseOutputs,
  validateBatchDiff,
} from './source';

const git = (cwd: string, ...args: ReadonlyArray<string>) =>
  run('git', args, { cwd, env: withoutReleaseTokens });

const nulSeparated = (output: string) => output.split('\0').filter(Boolean);

/** A changed path's contents at the frozen input base and in the prepared checkout. */
const releaseFile = (cwd: string, inputBase: string, file: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const original = yield* spawn('git', ['show', `${inputBase}:${file}`], {
      cwd,
      env: withoutReleaseTokens,
    });

    return {
      path: file,
      before: original.exitCode === 0 ? original.stdout : null,
      after: Option.getOrNull(yield* readOptionalFile(path.resolve(cwd, file))),
    };
  });

/** Writes the versions, lockfile, references and changelogs a stable release PR commits. */
const applyStableRelease = (cwd: string, batch: ReleaseBatch) =>
  Effect.gen(function* () {
    yield* applySdkReleasePlan(cwd, batch.plan);
    yield* run('pnpm', ['install', '--lockfile-only', '--ignore-scripts'], {
      cwd,
      env: withoutReleaseTokens,
    });
    yield* generateSdkReleaseReferences(cwd, batch.plan);
    yield* generateSdkReleaseNotes(cwd, batch.plan, {
      releaseId: batch.id,
      date: batch.date,
      requestUrl: issueUrl(batch),
    });
  });

/** Applies a planned batch to a clean checkout of its source and returns the changed files. */
export const prepareRelease = (cwd: string, batch: ReleaseBatch) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    yield* ensure(
      (yield* git(cwd, 'rev-parse', 'HEAD')).trim() === batch.inputBase,
      'Preparation checkout does not match the planned source'
    );
    yield* ensure(
      (yield* git(cwd, 'status', '--porcelain')).trim() === '',
      'Preparation requires a clean source checkout'
    );

    // A beta commits only its plan; its candidate build applies the versions.
    if (channelOf(batch).commitsVersions) yield* applyStableRelease(cwd, batch);

    yield* writeFile(path.resolve(cwd, BATCH_PATH), formatJson(batch));
    const changed = new Set([
      ...nulSeparated(yield* git(cwd, 'diff', '--name-only', '-z', batch.inputBase)),
      ...nulSeparated(yield* git(cwd, 'ls-files', '--others', '--exclude-standard', '-z')),
    ]);
    const files = yield* Effect.forEach(
      [...changed].sort(),
      file => releaseFile(cwd, batch.inputBase, file),
      { concurrency: 8 }
    );

    yield* validateBatchDiff(files, batch, yield* releaseOutputs(cwd, batch));
    return yield* Schema.decodeUnknownEffect(ReleasePatch)({ files });
  });

/** `prepare.ts <patch-path>` with the planned batch in `SDK_RELEASE_BATCH`. */
const main = Effect.fnUntraced(function* (output: string) {
  const token = yield* Config.option(Config.String('SDK_RELEASE_TOKEN'));

  yield* ensure(
    Option.isNone(token) || token.value === '',
    'Preparation must not receive a controller credential'
  );
  const batch = yield* Config.schema(Schema.fromJsonString(ReleaseBatch), 'SDK_RELEASE_BATCH');
  const patch = yield* prepareRelease((yield* Path.Path).resolve('.'), batch);

  yield* writeFile(output, `${JSON.stringify(patch)}\n`);
});

const command = Command.make(
  'prepare',
  {
    output: Argument.String('patch-path').pipe(
      Argument.withDescription('Where to write the release patch.')
    ),
  },
  ({ output }) => main(output)
).pipe(Command.withDescription('Prepare the release patch of the batch in SDK_RELEASE_BATCH.'));

if (import.meta.main) runCommand(command, { annotate: false });

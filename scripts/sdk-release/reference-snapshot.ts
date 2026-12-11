import { Config, Console, Effect, Schema } from 'effect';
import { Command } from 'effect/cli';
import { renderSnapshotPages } from '../../docs/lib/sdk-reference-content';
import { promoteSnapshot, snapshotDirectory } from '../../docs/lib/sdk-reference-snapshot';
import { LANGUAGES, PYTHON_RELEASE_MARKER, REGISTRY_VERSION, type Language } from './lanes';
import { posixPath } from '../lib/platform';
import { runCommand } from '../lib/runtime';
import { readJson } from '../lib/files';
import { BATCH_PATH, channelOf, ReleaseBatch } from './source';

const CORE_PACKAGES: Record<Language, string> = {
  typescript: '@composio/core',
  python: PYTHON_RELEASE_MARKER,
};

export function publishedReferenceVersions(
  batch: ReleaseBatch,
  published: Readonly<Record<Language, boolean>>
): Partial<Record<Language, string>> {
  if (!channelOf(batch).pinsDocs) return {};

  const versions: Partial<Record<Language, string>> = {};

  for (const language of LANGUAGES) {
    if (!published[language]) continue;

    const release = batch.plan.releases.find(item => item.name === CORE_PACKAGES[language]);

    if (release) versions[language] = REGISTRY_VERSION[language](release.newVersion);
  }

  return versions;
}

const main = Effect.gen(function* () {
  const batch = yield* readJson(ReleaseBatch, BATCH_PATH);
  const sourceCommit = yield* Config.schema(
    Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/)),
    'GITHUB_SHA'
  );
  const published = yield* Config.all({
    typescript: Config.Boolean('NPM_VERIFIED'),
    python: Config.Boolean('PYPI_VERIFIED'),
  });
  const versions = publishedReferenceVersions(batch, published);

  for (const language of LANGUAGES) {
    const version = versions[language];

    if (version === undefined) continue;

    const outcome = yield* Effect.try(() =>
      promoteSnapshot(
        snapshotDirectory(posixPath.join('next', 'docs'), language),
        renderSnapshotPages(
          posixPath.join('docs/content/reference/sdk-reference', language),
          language,
          {
            version,
            sourceCommit,
          }
        ),
        version,
        sourceCommit
      )
    );

    yield* Console.log(`${language} SDK reference ${outcome}`);
  }
});

const command = Command.make('reference-snapshot', {}, () => main).pipe(
  Command.withDescription('Promote the released SDK reference pages into the docs snapshot.')
);

if (import.meta.main) runCommand(command, { annotate: false });

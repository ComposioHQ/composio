import { getPackages } from '@manypkg/get-packages';
import { Config, Console, Effect, Option, Path, Schema } from 'effect';
import { Command } from 'effect/cli';
import { pythonVersion } from './channel';
import { GitHub, REPOSITORY_PATH, Sha, TagRef, request, requestOptional } from './github';
import { PYTHON_RELEASE_MARKER, type Language } from './lanes';
import { runCommand } from '../lib/runtime';
import { fromPromise } from '../lib/errors';
import { readFile, readJson } from '../lib/files';
import { ensure, fail } from './runtime';
import { BATCH_PATH, ReleaseBatch, channelOf } from './source';

/** One package's GitHub Release: its tag, and the changelog section of the published version. */
export type PackageRelease = { readonly tag: string; readonly body: string };

/**
 * The tag a published package gets, as the SDK releases before the unified release workflow
 * named it: `<npm name>@<version>`, and `py@<PyPI version>` for the Python train.
 */
export const packageTag = (name: string, version: string) =>
  name === PYTHON_RELEASE_MARKER ? `py@${pythonVersion(version)}` : `${name}@${version}`;

/** The body of `## <version>` in a Changesets changelog, without its heading. */
export const changelogSection = (changelog: string, version: string) => {
  const heading = `\n## ${version}\n`;
  const start = `\n${changelog}`.indexOf(heading);

  if (start < 0) return undefined;

  const rest = `\n${changelog}`.slice(start + heading.length);
  const end = rest.search(/^## /m);

  return (end < 0 ? rest : rest.slice(0, end)).trim();
};

/**
 * The GitHub Release of every package a stable release published in `languages`. A beta or a
 * canary gets none, as npm's `latest` and the docs follow stable releases only.
 */
export const plannedReleases = <E, R>(
  batch: ReleaseBatch,
  languages: ReadonlySet<Language>,
  changelogOf: (name: string) => Effect.Effect<string, E, R>
) =>
  Effect.gen(function* () {
    if (channelOf(batch).prerelease) return [];

    return yield* Effect.forEach(
      batch.plan.releases.filter(release => languages.has(release.language)),
      release =>
        Effect.gen(function* () {
          const body = changelogSection(yield* changelogOf(release.name), release.newVersion);

          if (body === undefined)
            return yield* fail(
              `${release.name} has no changelog section for ${release.newVersion}`
            );

          return {
            tag: packageTag(release.name, release.newVersion),
            body,
          } satisfies PackageRelease;
        })
    );
  });

const ExistingRelease = Schema.Struct({ id: Schema.Number });
const CreatedRelease = Schema.Struct({ html_url: Schema.String });

/** The commit a tag points to, through an annotated tag object, or `None` when there is no tag. */
const taggedCommit = (tag: string) =>
  Effect.gen(function* () {
    const ref = yield* requestOptional(`${REPOSITORY_PATH}/git/ref/tags/${tag}`, TagRef);

    if (ref._tag === 'None') return Option.none<string>();

    const target =
      ref.value.object.type === 'tag'
        ? (yield* request('GET', `${REPOSITORY_PATH}/git/tags/${ref.value.object.sha}`, TagRef))
            .object
        : ref.value.object;

    yield* ensure(target.type === 'commit', `${tag} does not point to a commit`);
    return Option.some(target.sha);
  });

/**
 * Creates each missing release at `sha`, which also creates its tag. A release that exists is left
 * as it is, so a re-run only adds the ones an earlier attempt missed. GitHub ignores
 * `target_commitish` for a tag that already exists, so a tag at another commit stops the release
 * instead. None becomes the repository's latest release: that one is the CLI's, which installers
 * download.
 */
export const createReleases = (releases: ReadonlyArray<PackageRelease>, sha: string) =>
  Effect.forEach(releases, ({ tag, body }) =>
    Effect.gen(function* () {
      const existing = yield* requestOptional(
        `${REPOSITORY_PATH}/releases/tags/${encodeURIComponent(tag)}`,
        ExistingRelease
      );

      if (existing._tag === 'Some') return yield* Console.log(`${tag} already has a release`);

      const tagged = yield* taggedCommit(tag);

      if (tagged._tag === 'Some' && tagged.value !== sha)
        return yield* fail(`${tag} already points to ${tagged.value}, not the released ${sha}`);

      const created = yield* request('POST', `${REPOSITORY_PATH}/releases`, CreatedRelease, {
        tag_name: tag,
        target_commitish: sha,
        name: tag,
        body,
        draft: false,
        prerelease: false,
        make_latest: 'false',
      });

      yield* Console.log(`Released ${tag}: ${created.html_url}`);
    })
  );

const Environment = Config.all({
  token: Config.schema(Schema.NonEmptyString, 'GITHUB_TOKEN'),
  sha: Config.schema(Sha, 'GITHUB_SHA'),
  ref: Config.String('GITHUB_REF'),
  npm: Config.Boolean('NPM_VERIFIED'),
  pypi: Config.Boolean('PYPI_VERIFIED'),
});

/** Releases the packages of this tag's batch that their registry job verified. */
const main = Effect.gen(function* () {
  const env = yield* Environment;

  yield* ensure(
    env.ref.startsWith('refs/tags/sdk-release/'),
    `GitHub Releases follow an SDK release tag, not ${env.ref}`
  );
  const path = yield* Path.Path;
  const cwd = path.resolve('.');
  const batch = yield* readJson(ReleaseBatch, BATCH_PATH);
  const directories = new Map(
    (yield* fromPromise(() => getPackages(cwd))).packages.map(pkg => [
      pkg.packageJson.name,
      pkg.dir,
    ])
  );
  const languages = new Set<Language>([
    ...(env.npm ? (['typescript'] as const) : []),
    ...(env.pypi ? (['python'] as const) : []),
  ]);
  const releases = yield* plannedReleases(batch, languages, name =>
    Effect.gen(function* () {
      const directory = directories.get(name);

      if (!directory) return yield* fail(`${name} is not a workspace package`);

      return yield* readFile(path.join(directory, 'CHANGELOG.md'));
    })
  );

  yield* createReleases(releases, env.sha).pipe(Effect.provide(GitHub.layer(env.token)));
});

const command = Command.make('github-releases', {}, () => main).pipe(
  Command.withDescription('Create the GitHub releases of a published batch.')
);

if (import.meta.main) runCommand(command, { annotate: false });

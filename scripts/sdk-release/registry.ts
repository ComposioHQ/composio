import {
  Config,
  Console,
  Context,
  Data,
  Duration,
  Effect,
  FileSystem,
  Layer,
  Option,
  Path,
  Schema,
} from 'effect';
import { Argument, Command } from 'effect/cli';
import { ChildProcessSpawner } from 'effect/process';
import { FetchHttpClient, HttpClient } from 'effect/http';
import semver from 'semver';
import {
  ActionArtifact,
  ApprovedCandidates,
  CANDIDATE_MANIFEST,
  CandidateManifest,
  candidateArtifactName,
  downloadCandidate,
  readCandidateFiles,
  reuseCandidate,
  verifyCandidateFiles,
  type CandidateFile,
} from './artifacts';
import { GitHub, REPOSITORY_PATH, Sha, request } from './github';
import { CHANNELS, supersedes, type Channel } from './channel';
import {
  NPM_REGISTRY,
  REGISTRY_LANES,
  REGISTRY_VERSION,
  Language,
  type Language as Lang,
} from './lanes';
import {
  publisherOf,
  verifyNpmProvenance,
  verifyPypiProvenance,
  type Publication,
  type Publisher,
} from './provenance';
import {
  REGISTRY_WAIT,
  isPending,
  isSuccess,
  pollRegistry,
  registryDeadline,
  type RegistryDeadline,
} from './registry-wait';
import { publishedPythonPackages, pythonDistributionNames } from './python-metadata';
import { requireSubcommand, runCommand } from '../lib/runtime';
import { CommandError, run } from '../lib/command';
import { appendFile, parseJson, readJson, sha256Hex } from '../lib/files';
import { ReleaseError, ensure, fail, withoutReleaseTokens } from './runtime';
import type { SdkReleasePlan } from './plan';
import { BATCH_PATH, ReleaseBatch, batchLanguages, releaseTag } from './source';
import {
  NPM_TRUSTED_PUBLISHING_RUNBOOK,
  checkNpmLogin,
  npmTrustedPublisherSettings,
} from './npm-oidc';

/** One reviewed distribution file: an npm tarball or a Python wheel/sdist. */
export interface Distribution {
  readonly language: Lang;
  readonly name: string;
  readonly version: string;
  readonly file: string;
  readonly bytes: Uint8Array;
  readonly sha256: string;
}

/** An npm dist-tag of the release's channel that should point at `version`. */
export interface ChannelTag {
  readonly name: string;
  readonly version: string;
  readonly tag: string;
}

/** What the registries already serve, what they are missing, and which channel tags lag. */
export interface RegistryState {
  readonly existing: ReadonlyArray<Distribution>;
  readonly missing: ReadonlyArray<Distribution>;
  readonly tagsToRepair: ReadonlyArray<ChannelTag>;
}

const Url = Schema.String.check(
  Schema.makeFilter(value => (URL.canParse(value) ? undefined : 'Expected a URL'))
);

const registryGet = (url: string) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;

    return yield* client.get(url);
  }).pipe(Effect.provideService(FetchHttpClient.RequestInit, { redirect: 'error' }));

/** A registry that does not yet serve something it should; propagation may still fix it. */
class RegistryIncomplete extends Data.TaggedError('RegistryIncomplete')<{
  readonly message: string;
}> {}
/** Fails at once on an answer waiting cannot fix, and as still pending on any other failure. */
const served = (status: number, pending: string, failed = pending) =>
  isSuccess(status)
    ? Effect.void
    : isPending(status)
      ? Effect.fail(new RegistryIncomplete({ message: pending }))
      : fail(failed);

/** Registry metadata at `url`, or `None` when the registry answers 404. */
const registryJson = <S extends Schema.Top>(url: string, schema: S) =>
  Effect.gen(function* () {
    const response = yield* registryGet(url);

    if (response.status === 404) return Option.none<S['Type']>();

    yield* served(
      response.status,
      `Registry lookup incomplete: ${url} (${response.status})`,
      `Registry lookup failed: ${url} (${response.status})`
    );
    return Option.some(yield* parseJson(schema, yield* response.text));
  }).pipe(Effect.timeout(REGISTRY_WAIT.requestTimeout));

const registryBytes = (url: string, failure: (status: number) => string) =>
  Effect.gen(function* () {
    const response = yield* registryGet(url);

    yield* served(response.status, failure(response.status));
    return new Uint8Array(yield* response.arrayBuffer);
  }).pipe(Effect.timeout(REGISTRY_WAIT.requestTimeout));

const servedBy = (language: Lang, url: string) =>
  URL.canParse(url) &&
  new URL(url).protocol === 'https:' &&
  new URL(url).hostname === REGISTRY_LANES[language].downloadHost;

/** A file the registry already serves must be byte for byte the reviewed candidate. */
const verifyOriginalBytes = (url: string, file: Distribution) =>
  Effect.gen(function* () {
    yield* ensure(servedBy(file.language, url), `Unexpected registry download host: ${file.file}`);
    const bytes = yield* registryBytes(
      url,
      status => `Registry download incomplete: ${file.file} (${status})`
    );

    yield* ensure(
      bytes.length === file.bytes.length && (yield* sha256Hex(bytes)) === file.sha256,
      `Registry content conflict: ${file.name}@${file.version}/${file.file} differs from the approved candidate. Published files are never replaced; release a new version.`
    );
  });

const PypiVersion = Schema.Struct({
  urls: Schema.Array(
    Schema.Struct({
      filename: Schema.String,
      url: Url,
      digests: Schema.Struct({ sha256: Schema.String }),
    })
  ),
});
const NpmVersion = Schema.Struct({
  name: Schema.String,
  version: Schema.String,
  dist: Schema.Struct({ tarball: Url }),
});
const NpmTagged = Schema.Struct({ version: Schema.String });
const PackageIdentity = Schema.Struct({ name: Schema.String, version: Schema.String });

/** Checked candidate files, and the plan they were built from. */
export interface LoadedCandidate {
  readonly cwd: string;
  readonly plan: SdkReleasePlan;
  readonly directory: string;
  readonly manifest: CandidateManifest;
  readonly bytes: ReadonlyMap<string, Uint8Array>;
}

const distributionOf = (
  language: Lang,
  identity: { name: string; version: string },
  entry: CandidateFile,
  bytes: ReadonlyMap<string, Uint8Array>
): Distribution => ({
  language,
  name: identity.name,
  version: identity.version,
  file: entry.name,
  bytes: bytes.get(entry.name) ?? new Uint8Array(),
  sha256: entry.sha256,
});

/**
 * npm: one tarball per package version, and the channel's dist-tag moved forward to it. A beta
 * only ever reads and moves its own tag, never `latest`.
 */
const npmAdapter = {
  reconcileGroup: (group: ReadonlyArray<Distribution>, channel: Channel) =>
    Effect.gen(function* () {
      yield* ensure(group.length === 1, 'Expected exactly one npm tarball per package');
      const [file] = group;
      const metadata = yield* registryJson(
        REGISTRY_LANES.typescript.versionUrl(file.name, file.version),
        NpmVersion
      );

      if (Option.isSome(metadata)) {
        const { name, version, dist } = metadata.value;

        yield* ensure(
          name === file.name && version === file.version,
          'Registry npm identity conflict'
        );
        yield* verifyOriginalBytes(dist.tarball, file);
      }

      const { npmTag } = CHANNELS[channel];
      const current = yield* registryJson(
        `${NPM_REGISTRY}/${encodeURIComponent(file.name)}/${npmTag}`,
        NpmTagged
      );
      const tagged = Option.getOrUndefined(Option.map(current, value => value.version));

      yield* ensure(
        tagged === undefined || semver.valid(tagged) !== null,
        `Invalid npm ${npmTag} tag: ${file.name}`
      );
      return {
        existing: Option.isSome(metadata) ? [file] : [],
        missing: Option.isSome(metadata) ? [] : [file],
        tagsToRepair:
          tagged === undefined || supersedes(channel, file.version, tagged)
            ? [{ name: file.name, version: file.version, tag: npmTag }]
            : [],
      } satisfies RegistryState;
    }),
  candidateDistributions: (candidate: LoadedCandidate) =>
    Effect.gen(function* () {
      const path = yield* Path.Path;
      const releases = candidate.plan.releases.filter(release => release.language === 'typescript');
      const files: Distribution[] = [];

      for (const entry of candidate.manifest.files) {
        const manifest = yield* parseJson(
          PackageIdentity,
          yield* run(
            'tar',
            ['-xOf', path.join(candidate.directory, entry.name), 'package/package.json'],
            { cwd: candidate.cwd, env: withoutReleaseTokens }
          )
        );

        yield* ensure(
          releases.some(
            release => release.name === manifest.name && release.newVersion === manifest.version
          ),
          'Candidate contains an unplanned npm package'
        );
        files.push(distributionOf('typescript', manifest, entry, candidate.bytes));
      }

      yield* ensure(
        candidate.manifest.files.length === releases.length,
        'Candidate npm package inventory differs'
      );
      return files;
    }),
};

/** PyPI: a wheel and sdist for every Python package the channel publishes. */
const pythonAdapter = {
  reconcileGroup: (group: ReadonlyArray<Distribution>, _channel: Channel) =>
    Effect.gen(function* () {
      const [first] = group;
      const metadata = yield* registryJson(
        REGISTRY_LANES.python.versionUrl(first.name, first.version),
        PypiVersion
      );
      const published = Option.match(metadata, { onNone: () => [], onSome: value => value.urls });

      yield* ensure(
        new Set(published.map(file => file.filename)).size === published.length &&
          published.every(file => group.some(candidate => candidate.file === file.filename)),
        `Unreviewed PyPI file for ${first.name}@${first.version}; release a new version`
      );
      const existing: Distribution[] = [];
      const missing: Distribution[] = [];

      for (const file of group) {
        const match = published.find(item => item.filename === file.file);

        if (!match) {
          missing.push(file);
          continue;
        }

        yield* ensure(
          match.digests.sha256 === file.sha256,
          `Registry content conflict: ${file.file}`
        );
        yield* verifyOriginalBytes(match.url, file);
        existing.push(file);
      }

      return { existing, missing, tagsToRepair: [] } satisfies RegistryState;
    }),
  candidateDistributions: (candidate: LoadedCandidate) =>
    Effect.gen(function* () {
      const release = candidate.plan.releases.find(entry => entry.language === 'python');
      const version = REGISTRY_VERSION.python(release?.newVersion ?? '');
      const files: Distribution[] = [];
      const scope = CHANNELS[candidate.plan.choices.channel].python;

      for (const pkg of yield* publishedPythonPackages(candidate.cwd, scope))
        for (const name of pythonDistributionNames(pkg.name, version)) {
          const entry = candidate.manifest.files.find(file => file.name === name);

          if (!entry) return yield* fail(`Original Python distribution missing: ${name}`);

          files.push(distributionOf('python', { name: pkg.name, version }, entry, candidate.bytes));
        }

      yield* ensure(
        candidate.manifest.files.length === files.length,
        'Candidate Python file inventory differs'
      );
      return files;
    }),
};

const REGISTRY_ADAPTERS = { typescript: npmAdapter, python: pythonAdapter } as const;

/** The distributions of a checked candidate, each matched to a planned package version. */
export const candidateDistributions = (candidate: LoadedCandidate) =>
  REGISTRY_ADAPTERS[candidate.manifest.language].candidateDistributions(candidate);

/** Splits reviewed files into those the registry already serves and those still missing. */
export const reconcileRegistry = (
  files: ReadonlyArray<Distribution>,
  channel: Channel = 'stable'
) =>
  Effect.gen(function* () {
    const groups = Map.groupBy(files, file => `${file.language}:${file.name}@${file.version}`);
    const states: ReadonlyArray<RegistryState> = yield* Effect.forEach(groups.values(), group =>
      REGISTRY_ADAPTERS[group[0].language].reconcileGroup(group, channel)
    );

    return {
      existing: states.flatMap(state => state.existing),
      missing: states.flatMap(state => state.missing),
      tagsToRepair: states.flatMap(state => state.tagsToRepair),
    } satisfies RegistryState;
  });

const incompleteInventory = (state: RegistryState, channelTags: boolean) =>
  [
    ...state.missing.map(file => `${file.name}@${file.version}/${file.file}`),
    ...(channelTags ? state.tagsToRepair : []).map(
      tag => `${tag.name}@${tag.version} ${tag.tag} tag`
    ),
  ].join(', ');

/**
 * Polls the registries until every file is visible, and every channel tag too unless
 * `channelTags` is false (right after an upload, before the channel tag moves). npm serves a new
 * version only after its publish-time scan, so the wait runs until `deadline` (the registry wait
 * deadline from now, when omitted). Served bytes that differ from the candidate fail at once.
 */
export const waitForRegistry = (
  files: ReadonlyArray<Distribution>,
  options: {
    readonly channelTags?: boolean;
    readonly channel?: Channel;
    readonly deadline?: RegistryDeadline;
  } = {}
) =>
  pollRegistry(
    reconcileRegistry(files, options.channel).pipe(
      Effect.flatMap(state => {
        const missing = incompleteInventory(state, options.channelTags ?? true);

        return missing
          ? Effect.fail(new RegistryIncomplete({ message: missing }))
          : Effect.succeed(state);
      })
    ),
    error => error instanceof RegistryIncomplete,
    options.deadline
  ).pipe(
    Effect.catchTag('RegistryIncomplete', error =>
      Effect.fail(
        new RegistryIncomplete({
          message: `Registry verification incomplete when the registry wait (${REGISTRY_WAIT.deadline}) ended: ${error.message}`,
        })
      )
    )
  );

/**
 * Downloads the approved release-PR artifact pinned for `language` and checks its files
 * against the manifest the release-PR build recorded.
 */
export const loadOriginalDistributions = (
  cwd: string,
  batch: ReleaseBatch,
  sha: string,
  approved: ApprovedCandidates,
  language: Lang
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const pinned = approved[language];

    if (pinned === undefined)
      return yield* fail(`No approved ${language} candidate was pinned for this run`);

    const listed = yield* request(
      'GET',
      `${REPOSITORY_PATH}/actions/artifacts/${pinned.artifactId}`,
      ActionArtifact
    );
    const reused = yield* reuseCandidate(
      [listed],
      candidateArtifactName(language),
      pinned.run,
      sha
    );

    if (Option.isNone(reused) || reused.value.digest !== pinned.digest)
      return yield* fail(
        `The approved ${language} candidate artifact ${pinned.artifactId} changed; release a new version`
      );

    const directory = path.resolve(cwd, 'sdk-publication', language);

    yield* fs.remove(directory, { recursive: true, force: true });
    yield* downloadCandidate(reused.value, directory);
    const manifest = yield* readJson(CandidateManifest, path.join(directory, CANDIDATE_MANIFEST));

    yield* ensure(
      manifest.sourceSha === sha &&
        manifest.producerRun === pinned.run &&
        manifest.language === language,
      'Original candidate producer/source conflict'
    );
    const bytes = yield* readCandidateFiles(directory);

    yield* verifyCandidateFiles(bytes, manifest.files);
    return yield* candidateDistributions({ cwd, plan: batch.plan, directory, manifest, bytes });
  });

/** The npm CLI, which publishes through trusted publishing and moves dist-tags. */
export class NpmCli extends Context.Service<
  NpmCli,
  { readonly run: (args: ReadonlyArray<string>) => Effect.Effect<string, unknown> }
>()('sdk-release/NpmCli') {
  static readonly layer = (cwd: string) =>
    Layer.effect(
      NpmCli,
      Effect.gen(function* () {
        const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

        return {
          run: (args: ReadonlyArray<string>) =>
            run('npm', args, { cwd, env: withoutReleaseTokens }).pipe(
              Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner)
            ),
        };
      })
    );
}

/**
 * Runs `npm dist-tag add|rm` for `name`. npm refuses a trusted publisher without the dist-tag
 * permission with a bare E403, so that refusal is reported with the setting that fixes it.
 */
export const npmDistTag = (args: readonly ['add' | 'rm', string, string], name: string) =>
  Effect.gen(function* () {
    const cli = yield* NpmCli;

    return yield* cli.run(['dist-tag', ...args]);
  }).pipe(
    Effect.mapError(error =>
      error instanceof CommandError && error.message.includes('cannot manage dist-tags')
        ? new ReleaseError({
            message: `npm refused \`npm dist-tag ${args.join(' ')}\`: the trusted publisher of ${name} lacks the "Allow npm dist-tag" permission. A package maintainer must enable it at ${npmTrustedPublisherSettings(name)}; the npm CLI cannot. Then re-run this job. See ${NPM_TRUSTED_PUBLISHING_RUNBOOK}.\n${error.message}`,
          })
        : error
    )
  );

/**
 * How npm 11.21.0 refuses to upload a version the registry already holds. npm holds a version
 * from its upload on, before its publish-time scan ends and the registry serves it, so a re-run
 * during the scan meets this refusal.
 */
const alreadyUploaded = (error: unknown, file: Distribution) =>
  error instanceof CommandError &&
  error.message.includes(
    `You cannot publish over the previously published versions: ${file.version}.`
  );

/**
 * Checks the npm trusted-publishing login for every package, publishes under the publisher's
 * staging dist-tag, checks that each tarball's provenance names the publisher, then moves the
 * channel's tag and drops the staging tag. A failed check leaves the channel tag where it was. A
 * version npm already holds is not uploaded again: the wait for the registry then compares the
 * bytes npm serves with the reviewed tarball.
 */
export const publishNpm = (
  cwd: string,
  publication: Publication,
  files: ReadonlyArray<Distribution>
) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const channel = publication.plan.choices.channel;
    const publisher = publisherOf(publication);
    const cli = yield* NpmCli;
    const npm = cli.run;

    yield* checkNpmLogin(
      files.map(file => file.name),
      publisher
    );

    for (const file of (yield* reconcileRegistry(files, channel)).missing)
      yield* npm([
        'publish',
        path.resolve(cwd, 'sdk-publication/typescript', file.file),
        '--ignore-scripts',
        '--provenance',
        '--access=public',
        `--tag=${publisher.stagingTag}`,
      ]).pipe(
        Effect.catchIf(
          error => alreadyUploaded(error, file),
          () =>
            Console.log(
              `npm already holds ${file.name}@${file.version} but does not serve it yet, as during its publish-time scan; waiting for it instead of uploading again.`
            )
        )
      );

    // Visibility and provenance share one deadline, which npm's publish-time scan fits in.
    const deadline = yield* registryDeadline;
    const visible = yield* waitForRegistry(files, { channelTags: false, channel, deadline });

    // Users only install a version once its channel tag moves, so it moves after the checks.
    for (const file of files) yield* verifyNpmProvenance(file, publisher, deadline);

    for (const tag of visible.tagsToRepair)
      yield* npmDistTag(['add', `${tag.name}@${tag.version}`, tag.tag], tag.name);

    yield* waitForRegistry(files, { channel });

    // The staging tag only served the upload; a re-run finds it already gone.
    for (const file of files) {
      const tags = yield* npmDistTags(file.name);

      if (publisher.stagingTag in tags)
        yield* npmDistTag(['rm', file.name, publisher.stagingTag], file.name);
    }
  });

/** Every dist-tag of an npm package; none for a package npm does not know. */
export const npmDistTags = (name: string) =>
  registryJson(
    `${NPM_REGISTRY}/-/package/${encodeURIComponent(name)}/dist-tags`,
    Schema.Record(Schema.String, Schema.String)
  ).pipe(Effect.map(tags => Option.getOrElse(tags, (): Readonly<Record<string, string>> => ({}))));

/** The `name@version` specs of the published tarballs, for a fresh install. */
export const npmSpecs = (files: ReadonlyArray<Distribution>) =>
  files.map(file => `${file.name}@${file.version}`).join(' ');

/**
 * Checks that every PyPI file is attested by `publisher`, and returns the file URLs for the
 * signature check that `pypi-attestations` runs next.
 */
export const verifyPypiFiles = (
  files: ReadonlyArray<Distribution>,
  publisher: Publisher,
  deadline?: RegistryDeadline
) =>
  Effect.gen(function* () {
    const urls: string[] = [];

    for (const file of files) {
      yield* verifyPypiProvenance(file, publisher, deadline);
      const metadata = yield* registryJson(
        REGISTRY_LANES.python.versionUrl(file.name, file.version),
        PypiVersion
      );
      const served = Option.flatMap(metadata, ({ urls: served }) =>
        Option.fromNullishOr(served.find(entry => entry.filename === file.file))
      );

      if (Option.isNone(served)) return yield* fail(`PyPI does not serve ${file.file}`);

      urls.push(served.value.url);
    }

    return urls;
  });

/** Stages only the missing Python files for the trusted-publisher upload step. */
export const stageMissingPython = (
  cwd: string,
  files: ReadonlyArray<Distribution>,
  output: string
) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const directory = path.resolve(cwd, 'sdk-publication/missing-python');

    yield* fs.remove(directory, { recursive: true, force: true });
    yield* fs.makeDirectory(directory, { recursive: true });
    const { missing } = yield* reconcileRegistry(files);

    for (const file of missing) yield* fs.writeFile(path.join(directory, file.file), file.bytes);

    yield* appendFile(output, `missing=${missing.length > 0}\n`);
  });

const Environment = Config.all({
  token: Config.schema(Schema.NonEmptyString, 'SDK_READ_TOKEN'),
  sha: Config.schema(Sha, 'GITHUB_SHA'),
  ref: Config.String('GITHUB_REF'),
  output: Config.String('GITHUB_OUTPUT'),
  approved: Config.schema(Schema.fromJsonString(ApprovedCandidates), 'APPROVED_CANDIDATES'),
});

/**
 * `registry.ts publish typescript` uploads to npm, moves the channel tag, checks provenance and
 * outputs the specs for a signature check; `publish python` stages the missing PyPI files for the
 * upload action; `verify python` waits until PyPI serves every file, checks each attestation's
 * publisher and outputs the file URLs for the signature check.
 */
const main = Effect.fnUntraced(function* (mode: 'publish' | 'verify', language: Lang) {
  const env = yield* Environment;
  const cwd = (yield* Path.Path).resolve('.');
  const batch = yield* readJson(ReleaseBatch, BATCH_PATH);

  yield* ensure(
    env.ref === `refs/tags/${releaseTag(batch.id)}`,
    `Registry jobs require the release tag of batch ${batch.id}`
  );
  yield* ensure(batchLanguages(batch).has(language), `This release plans no ${language} packages`);
  const files = yield* loadOriginalDistributions(cwd, batch, env.sha, env.approved, language).pipe(
    Effect.provide(GitHub.layer(env.token))
  );

  yield* Effect.gen(function* () {
    if (mode === 'verify') {
      const deadline = yield* registryDeadline;

      yield* waitForRegistry(files, { channel: batch.plan.choices.channel, deadline });
      const urls = yield* verifyPypiFiles(files, publisherOf(batch), deadline);

      return yield* appendFile(env.output, `files=${urls.join(' ')}\n`);
    }

    if (language === 'typescript') {
      yield* publishNpm(cwd, batch, files);
      // The fresh-install step retries for as long as the registry wait.
      return yield* appendFile(
        env.output,
        `specs=${npmSpecs(files)}\nwait_seconds=${Duration.toSeconds(REGISTRY_WAIT.deadline)}\n`
      );
    }

    yield* stageMissingPython(cwd, files, env.output);
  }).pipe(Effect.provide(NpmCli.layer(cwd)));
});

const publishCommand = Command.make(
  'publish',
  { language: Argument.Literals('language', Language.literals) },
  ({ language }) => main('publish', language)
).pipe(Command.withDescription('Publish the npm files, or stage the missing PyPI files.'));

const verifyCommand = Command.make(
  'verify',
  { language: Argument.Literals('language', ['python']) },
  ({ language }) => main('verify', language)
).pipe(Command.withDescription('Wait until PyPI serves every file and check its attestations.'));

const command = Command.make('registry', {}, () => requireSubcommand('registry')).pipe(
  Command.withDescription('Publish a tagged SDK release to the registries.'),
  Command.withSubcommands([publishCommand, verifyCommand])
);

if (import.meta.main) runCommand(command, { annotate: false });

import { Config, Console, Effect, Path, Schema } from 'effect';
import { Argument, Command } from 'effect/cli';
import {
  CANDIDATE_MANIFEST,
  CandidateManifest,
  readCandidateFiles,
  verifyCandidateFiles,
} from './artifacts';
import { buildCandidate } from './candidates';
import { CHANNELS } from './channel';
import { verifyCandidateConsumers } from './consumers';
import { PositiveIntFromString, RunId, Sha } from './github';
import { Language, REGISTRY_VERSION } from './lanes';
import { SdkReleasePlan, applySdkReleasePlan, createSdkReleasePlan } from './plan';
import { publisherOf } from './provenance';
import {
  NpmCli,
  candidateDistributions,
  npmDistTags,
  publishNpm,
  stageMissingPython,
  verifyPypiFiles,
  waitForRegistry,
} from './registry';
import { registryDeadline } from './registry-wait';
import { requireSubcommand, runCommand } from '../lib/runtime';
import {
  appendFile,
  formatJson,
  parseJson,
  readFile,
  readJson,
  sameJson,
  sha256Hex,
  writeFile,
} from '../lib/files';
import { ensure, fail } from './runtime';
import { batchLanguages } from './source';

/** The build writes the plan and one directory of files per language here. */
const BUILD_DIRECTORY = 'sdk-canary';
/** The publish jobs download the build here, where the registry uploads read from. */
const PUBLICATION_DIRECTORY = 'sdk-publication';
const PLAN_FILE = 'plan.json';

/**
 * The SHA-256 of the plan and of each language's manifest, which the build step outputs before
 * the smoke step runs third-party code. That code holds this run's artifact token and could
 * replace the artifact, so the publish jobs trust only these digests, never the artifact itself.
 */
const Pins = Schema.Struct({
  plan: Schema.String,
  typescript: Schema.optionalKey(Schema.String),
  python: Schema.optionalKey(Schema.String),
});

const BuildEnvironment = Config.all({
  run: Config.schema(RunId, 'GITHUB_RUN_NUMBER'),
  runId: Config.schema(PositiveIntFromString, 'GITHUB_RUN_ID'),
  sha: Config.schema(Sha, 'GITHUB_SHA'),
  ref: Config.String('GITHUB_REF'),
  output: Config.String('GITHUB_OUTPUT'),
});

/** Plans this run's canary, applies it to the checkout and builds every language's files. */
const build = Effect.gen(function* () {
  const env = yield* BuildEnvironment;

  yield* ensure(env.ref === 'refs/heads/next', `A canary publishes next, not ${env.ref}`);
  const path = yield* Path.Path;
  const cwd = path.resolve('.');
  const directory = path.resolve(BUILD_DIRECTORY);
  const plan = yield* createSdkReleasePlan(cwd, { channel: 'canary', run: env.run });

  yield* applySdkReleasePlan(cwd, plan);
  const pins: Record<string, string> = {};

  for (const language of batchLanguages({ plan })) {
    const files = path.join(directory, language);

    yield* buildCandidate(cwd, files, env, plan, language);
    pins[language] = yield* sha256Hex(yield* readFile(path.join(files, CANDIDATE_MANIFEST)));
  }

  const planFile = formatJson(plan);

  yield* writeFile(path.join(directory, PLAN_FILE), planFile);
  pins.plan = yield* sha256Hex(planFile);

  for (const release of plan.releases)
    yield* Console.log(`${release.name} ${REGISTRY_VERSION[release.language](release.newVersion)}`);

  yield* appendFile(
    env.output,
    `pins=${JSON.stringify(yield* Schema.decodeUnknownEffect(Pins)(pins))}\n`
  );
});

/** Installs and imports the built files like a user, in the checkout the build step prepared. */
const smoke = Effect.gen(function* () {
  const path = yield* Path.Path;
  const directory = path.resolve(BUILD_DIRECTORY);
  const plan = yield* readJson(SdkReleasePlan, path.join(directory, PLAN_FILE));

  for (const language of batchLanguages({ plan }))
    yield* verifyCandidateConsumers(path.resolve('.'), plan, path.join(directory, language));
});

const PublishEnvironment = Config.all({
  pins: Config.schema(Schema.fromJsonString(Pins), 'PINS'),
  runId: Config.schema(PositiveIntFromString, 'GITHUB_RUN_ID'),
  sha: Config.schema(Sha, 'GITHUB_SHA'),
  output: Config.String('GITHUB_OUTPUT'),
});
type PublishEnvironment = Config.Success<typeof PublishEnvironment>;

/** The downloaded `language` files of this run's canary, checked against the build step's pins. */
const pinnedDistributions = (env: PublishEnvironment, language: Language) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const directory = path.resolve(PUBLICATION_DIRECTORY);
    const planFile = yield* readFile(path.join(directory, PLAN_FILE));

    yield* ensure(
      (yield* sha256Hex(planFile)) === env.pins.plan,
      'The canary plan differs from the one the build step pinned'
    );
    const plan = yield* parseJson(SdkReleasePlan, planFile);
    const run = plan.choices.run;

    if (plan.choices.channel !== 'canary' || run === undefined)
      return yield* fail('The pinned plan is not a canary');

    const files = path.join(directory, language);
    const manifestFile = yield* readFile(path.join(files, CANDIDATE_MANIFEST));

    yield* ensure(
      (yield* sha256Hex(manifestFile)) === env.pins[language],
      `The canary ${language} files differ from the ones the build step pinned`
    );
    const manifest = yield* parseJson(CandidateManifest, manifestFile);

    yield* ensure(
      manifest.sourceSha === env.sha &&
        manifest.producerRun === env.runId &&
        manifest.language === language,
      `The canary ${language} files were built from another commit or run`
    );
    const bytes = yield* readCandidateFiles(files);

    yield* verifyCandidateFiles(bytes, manifest.files);
    const distributions = yield* candidateDistributions({
      cwd: path.resolve('.'),
      plan,
      directory: files,
      manifest,
      bytes,
    });

    return { publication: { id: run, plan }, distributions };
  });

/** The npm tags of the other channels, which a canary must never move. */
const GUARDED_TAGS = Object.values(CHANNELS)
  .map(channel => channel.npmTag)
  .filter(tag => tag !== CHANNELS.canary.npmTag);

const guardedTags = (names: ReadonlyArray<string>) =>
  Effect.forEach(names, name =>
    Effect.map(npmDistTags(name), tags =>
      GUARDED_TAGS.map(tag => `${name}@${tag}=${tags[tag] ?? 'none'}`)
    )
  ).pipe(Effect.map(tags => tags.flat()));

/**
 * Publishes the npm files under `canary` through the shared npm publication, then fails if
 * `latest` or `beta` moved meanwhile: npm sets `latest` on a package's first upload whatever the
 * tag, and nothing in a canary run may move a tag users install by default.
 */
const publishTypescript = Effect.gen(function* () {
  const env = yield* PublishEnvironment;
  const cwd = (yield* Path.Path).resolve('.');
  const { publication, distributions } = yield* pinnedDistributions(env, 'typescript');
  const names = distributions.map(file => file.name);
  const before = yield* guardedTags(names);

  yield* publishNpm(cwd, publication, distributions).pipe(Effect.provide(NpmCli.layer(cwd)));
  const after = yield* guardedTags(names);

  yield* ensure(
    sameJson(before, after),
    `npm ${GUARDED_TAGS.join(' or ')} moved during the canary publication: ${before.filter(tag => !after.includes(tag)).join(', ')} became ${after.filter(tag => !before.includes(tag)).join(', ')}`
  );
});

/** Stages the PyPI files that are still missing for the trusted-publisher upload step. */
const stagePython = Effect.gen(function* () {
  const env = yield* PublishEnvironment;
  const { distributions } = yield* pinnedDistributions(env, 'python');

  yield* stageMissingPython((yield* Path.Path).resolve('.'), distributions, env.output);
});

/** Waits until PyPI serves every file, then checks each was attested by the canary workflow. */
const verifyPython = Effect.gen(function* () {
  const env = yield* PublishEnvironment;
  const { publication, distributions } = yield* pinnedDistributions(env, 'python');
  const deadline = yield* registryDeadline;

  yield* waitForRegistry(distributions, { channel: 'canary', deadline });
  yield* verifyPypiFiles(distributions, publisherOf(publication), deadline);
});

/**
 * `canary.ts build` plans this run's canary and builds its files into sdk-canary/, `smoke`
 * installs them like a user, `publish typescript` publishes the npm files, `publish python`
 * stages the missing PyPI files for the upload action, and `verify python` checks what PyPI
 * serves. The publish modes read the build from sdk-publication/.
 */
const command = Command.make('canary', {}, () => requireSubcommand('canary')).pipe(
  Command.withDescription('Build, smoke-test and publish an SDK canary.'),
  Command.withSubcommands([
    Command.make('build', {}, () => build).pipe(
      Command.withDescription("Plan this run's canary and build its files into sdk-canary/.")
    ),
    Command.make('smoke', {}, () => smoke).pipe(
      Command.withDescription('Install the canary files the way a user would.')
    ),
    Command.make(
      'publish',
      { language: Argument.Literals('language', Language.literals) },
      ({ language }) => (language === 'typescript' ? publishTypescript : stagePython)
    ).pipe(Command.withDescription('Publish the npm files, or stage the missing PyPI files.')),
    Command.make(
      'verify',
      { language: Argument.Literals('language', ['python']) },
      () => verifyPython
    ).pipe(Command.withDescription('Check what PyPI serves.')),
  ])
);

if (import.meta.main) runCommand(command, { annotate: false });

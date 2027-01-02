/**
 * Fail when the Python and TypeScript SDKs answer the same schema question
 * differently, or when either leaves the JSON Schema specification without a
 * reviewed reason.
 *
 *   bun test/fixtures/json-schema/check-sdk-parity.ts --python <executable> [options]
 *
 * The questions are the pinned official suite, the reviewed format and pattern
 * cases, and seeded generated schemas, formats, and patterns. Both SDKs must
 * agree on every one: there is no exception list for a disagreement. Where they
 * agree with each other but differ from a required official group,
 * official-deviations.json must name the contract rule that says so.
 */
import { Console, Effect, Option, Path, Schema } from 'effect';
import { getUnsafe } from 'effect/Array';
import { Command, Flag } from 'effect/cli';
import { run } from '../../../scripts/lib/command';
import { attempt, exitWithFailure, fail } from '../../../scripts/lib/errors';
import { parseJson, readJson } from '../../../scripts/lib/files';
import { runCommand } from '../../../scripts/lib/runtime';
import { jsonSchemaToZod } from '../../../ts/packages/json-schema-to-zod/src';
import { ToolSchema } from '../../../ts/packages/core/src/types/tool.types';
import boundaries from './boundary-cases.json' with { type: 'json' };
import formats from './format-cases.json' with { type: 'json' };
import { generatedFormats, generatedPatterns, generatedSchemas } from './generate-parity-cases';
import type { ParityCase } from './generate-parity-cases';
import deviations from './official-deviations.json' with { type: 'json' };
import patternCases from './pattern-cases.json' with { type: 'json' };
import {
  compatibleWith,
  DIALECTS,
  downloadSuite,
  pinnedUpstream,
  SuiteFile,
  testFiles,
  withDialect,
} from './run-official-suite';

/** One verdict per instance, or why there are none: `rejected` or `crash: ...`. */
export type Answer = string | readonly boolean[];

interface SuiteCase extends ParityCase {
  readonly expected?: Answer;
}

const decodeDocument = Schema.decodeUnknownSync(
  Schema.Union([Schema.Boolean, Schema.Record(Schema.String, Schema.Unknown)])
);

/** What the TypeScript SDK answers, in the shape adapters/python-sdk.py prints. */
export const typescriptAnswer = (question: ParityCase): Answer => {
  const answer = convert(question);
  const schema = decodeDocument(question.schema);

  if (typeof schema !== 'boolean' && schema.type === 'object') {
    const tool = ToolSchema.safeParse({ name: 'Tool', slug: 'TOOL', inputParameters: schema });
    const ingress = tool.success
      ? convert({ ...question, schema: tool.data.inputParameters, instances: [] })
      : 'rejected';

    if (typeof ingress === 'string' && ingress !== 'rejected') return ingress;

    if ((ingress === 'rejected') !== (answer === 'rejected'))
      return 'crash: ToolSchema disagrees on construction';
  }

  return answer;
};

const convert = ({ schema, instances }: ParityCase): Answer => {
  try {
    const model = jsonSchemaToZod(decodeDocument(structuredClone(schema)));

    return instances.map(instance => model.safeParse(structuredClone(instance)).success);
  } catch (error) {
    // JavaScript raises these itself; the SDK reports a bad schema with a plain Error.
    const crashed = error instanceof TypeError || error instanceof RangeError;

    return crashed ? `crash: ${String(error)}` : 'rejected';
  }
};

/** A question the SDKs answer differently, cut down to one instance when both built a model. */
export interface Disagreement {
  readonly question: ParityCase;
  readonly verdict: string;
}

/** How two answers to one question break parity, or undefined when they do not. */
export const disagreement = (
  question: ParityCase,
  ts: Answer,
  py: Answer
): Disagreement | undefined => {
  if (typeof ts === 'string' || typeof py === 'string') {
    if (ts === 'rejected' && py === 'rejected') return undefined;

    const say = (answer: Answer) => (typeof answer === 'string' ? answer : 'builds a model');

    return {
      question: { ...question, instances: [] },
      verdict: `TypeScript ${say(ts)}, Python ${say(py)}`,
    };
  }

  const index = ts.findIndex((verdict, at) => verdict !== py[at]);

  if (index === -1) return undefined;

  const say = (accepted: boolean | undefined) => (accepted ? 'accepts' : 'rejects');

  return {
    question: { ...question, instances: [question.instances[index]] },
    verdict: `TypeScript ${say(ts[index])}, Python ${say(py[index])}`,
  };
};

/** Every value one deletion away from `value`. */
const reductions = (value: unknown): unknown[] => {
  if (Array.isArray(value))
    return value.flatMap((item, index) => [
      value.toSpliced(index, 1),
      ...reductions(item).map(smaller => value.with(index, smaller)),
    ]);

  if (typeof value !== 'object' || value === null) return [];

  const entries = Object.entries(value);

  return entries.flatMap(([key, item], index) => [
    Object.fromEntries(entries.toSpliced(index, 1)),
    ...reductions(item).map(smaller => Object.fromEntries(entries.with(index, [key, smaller]))),
  ]);
};

export const verdict = (answer: Answer) =>
  typeof answer === 'string' ? answer : answer.map(Number).join('');

const Groups = Schema.Record(
  Schema.String,
  Schema.Record(Schema.String, Schema.Record(Schema.String, Schema.String))
);

const reviewedDeviations = () =>
  new Map<string, string>(
    deviations.reasons.flatMap(({ groups }) =>
      Object.entries(Schema.decodeUnknownSync(Groups)(groups)).flatMap(([file, descriptions]) =>
        Object.entries(descriptions).flatMap(([description, dialects]) =>
          Object.entries(dialects).map(
            ([dialect, answer]) => [`${file} › ${description} (${dialect})`, answer] as const
          )
        )
      )
    )
  );

const officialCases = Effect.fnUntraced(function* (suite: string) {
  const path = yield* Path.Path;
  const cases: SuiteCase[] = [];

  for (const file of yield* testFiles(suite, true)) {
    const { tests: groups } = yield* readJson(SuiteFile, path.join(suite, file));

    for (const group of groups)
      for (const dialect of DIALECTS)
        if (compatibleWith(group.compatibility, dialect.release))
          cases.push({
            id: `${path.basename(file)} › ${group.description} (${dialect.id})`,
            schema: withDialect(group.schema, dialect.uri),
            instances: group.tests.map(test => test.data),
            expected:
              path.basename(path.dirname(file)) === 'optional'
                ? undefined
                : group.tests.map(test => test.valid),
          });
  }

  return cases;
});

const AnswerLine = Schema.Union([Schema.String, Schema.Array(Schema.Boolean)]);

const pythonAnswers = Effect.fnUntraced(function* (python: string, cases: readonly ParityCase[]) {
  const path = yield* Path.Path;
  const output = yield* run(python, [path.join(import.meta.dir, 'adapters/python-sdk.py')], {
    input: cases
      .map(({ schema, instances }) => `${JSON.stringify({ schema, instances })}\n`)
      .join(''),
  });
  const lines = output.trimEnd().split('\n');

  if (lines.length !== cases.length)
    return yield* fail(`Python answered ${lines.length} of ${cases.length} questions`);

  return yield* Effect.forEach(lines, line => parseJson(AnswerLine, line));
});

/** Answers every question with both SDKs and returns what they disagree about. */
const disagreements = Effect.fnUntraced(function* (python: string, cases: readonly ParityCase[]) {
  const fromPython = yield* pythonAnswers(python, cases);
  const fromTypescript = cases.map(typescriptAnswer);

  return {
    fromTypescript,
    found: cases.map((item, index) =>
      disagreement(item, getUnsafe(fromTypescript, index), getUnsafe(fromPython, index))
    ),
  };
});

/** Deletes parts of each question for as long as the SDKs still disagree the same way. */
const shrink = Effect.fnUntraced(function* (python: string, found: readonly Disagreement[]) {
  let smallest = [...found];

  for (let shrinking = true; shrinking;) {
    const candidates = smallest.flatMap(({ question }, owner) => [
      ...reductions(question.schema).map(schema => ({ owner, question: { ...question, schema } })),
      ...reductions(question.instances)
        .filter(Array.isArray)
        .filter(instances => instances.length === 1)
        .map(instances => ({
          owner,
          question: { ...question, instances },
        })),
    ]);

    if (candidates.length === 0) break;

    const { found: still } = yield* disagreements(
      python,
      candidates.map(({ question }) => question)
    );
    const next = [...smallest];

    for (const [index, { owner }] of candidates.entries()) {
      const candidate = still[index];
      const best = getUnsafe(next, owner);

      if (candidate?.verdict === best.verdict && sizeOf(candidate) < sizeOf(best))
        next[owner] = candidate;
    }

    shrinking = next.some((item, index) => item !== smallest[index]);
    smallest = next;
  }

  return smallest;
});

interface Options {
  readonly python: string;
  readonly suite: Option.Option<string>;
  readonly seed: number;
  readonly count: number;
}

const MAX_REPORTED = 20;
/** Shrinking asks both SDKs again after every deletion, so only the smallest failures get it. */
const MAX_SHRUNK = 8;

const sizeOf = ({ question }: Disagreement) => JSON.stringify(question).length;

const report = (title: string, problems: readonly string[]) =>
  Console.error([title, ...problems.slice(0, MAX_REPORTED), ''].join('\n'));

const main = Effect.fnUntraced(function* ({ python, suite, seed, count }: Options) {
  const upstream = yield* attempt(pinnedUpstream);
  const official = yield* officialCases(
    Option.isSome(suite) ? suite.value : yield* downloadSuite(upstream)
  );

  const examples = (
    id: string,
    schema: unknown,
    accepted: string[] = [],
    rejected: string[] = [],
    unsupported = false
  ): SuiteCase => ({
    id,
    schema,
    instances: [...accepted, ...rejected],
    expected: unsupported
      ? 'rejected'
      : [...accepted.map(() => true), ...rejected.map(() => false)],
  });

  const cases: SuiteCase[] = [
    ...official,
    ...boundaries.cases,
    examples('IPvFuture', { format: 'uri' }, formats.ipvFuture),
    ...patternCases.map(({ id, pattern, accepted, rejected, unsupported }) =>
      examples(id, { type: 'string', pattern, maxLength: 1000 }, accepted, rejected, unsupported)
    ),
    ...Object.entries(formats.formats).map(([format, values]) =>
      examples(format, { format }, values.accepted, values.rejected)
    ),
    ...Object.entries(formats.encodings).map(([contentEncoding, values]) =>
      examples(contentEncoding, { contentEncoding }, values.accepted, values.rejected)
    ),
    ...formats.annotations.map(format => examples(format, { format }, ['', 'not a format'])),
    ...generatedFormats(seed, count),
    ...generatedPatterns(seed, count),
    ...generatedSchemas(seed, count),
  ];
  const { fromTypescript, found } = yield* disagreements(python, cases);
  const differences = found.filter(item => item !== undefined);
  const reviewed = reviewedDeviations();
  const unreviewed = cases.flatMap((item, index) => {
    if (item.expected === undefined) return [];

    const actual = verdict(getUnsafe(fromTypescript, index));
    const expected = verdict(item.expected);
    const allowed = reviewed.get(item.id);

    reviewed.delete(item.id);

    if (actual === (allowed ?? expected) && allowed !== expected) return [];

    return [`${item.id} expected ${allowed ?? expected}, got ${actual} (source ${expected})`];
  });
  const unknown = [...reviewed.keys()].map(id => `${id}: not in the pinned suite`);
  const checks = cases.reduce((total, { instances }) => total + instances.length, 0);

  yield* Console.log(
    `Asked both SDKs ${checks} questions about ${cases.length} schemas (seed ${seed}).`
  );

  if (differences.length > 0) {
    const examples = yield* shrink(
      python,
      differences.toSorted((a, b) => sizeOf(a) - sizeOf(b)).slice(0, MAX_SHRUNK)
    );

    yield* report(
      `SDK disagreements: ${differences.length}`,
      examples.map(
        ({ question, verdict }) =>
          `${question.id}: ${verdict}\n  schema ${JSON.stringify(question.schema)}${question.instances.map(instance => `\n  instance ${JSON.stringify(instance)}`).join('')}`
      )
    );
  }

  if (unreviewed.length + unknown.length > 0)
    yield* report('Unreviewed specification deviations', [...unreviewed, ...unknown]);

  if (differences.length + unreviewed.length + unknown.length > 0) return yield* exitWithFailure;
});

const command = Command.make(
  'check-sdk-parity',
  {
    python: Flag.String('python').pipe(
      Flag.withDescription('A Python executable with the composio package installed.'),
      Flag.withDefault('python')
    ),
    suite: Flag.String('suite').pipe(
      Flag.withDescription('Use an extracted suite instead of downloading the pinned revision.'),
      Flag.optional
    ),
    seed: Flag.Int('seed').pipe(
      Flag.withDescription('Seed of the generated cases.'),
      Flag.withDefault(1)
    ),
    count: Flag.Int('count').pipe(
      Flag.withDescription('How many schemas and patterns, and values per format, to generate.'),
      Flag.withDefault(3000)
    ),
  },
  main
).pipe(
  Command.withDescription(
    'Ask the Python and TypeScript SDKs the same JSON Schema questions and fail on any difference.'
  )
);

if (import.meta.main) runCommand(command);

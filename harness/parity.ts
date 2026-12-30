// Trace-parity comparator: bun harness/parity.ts <baseline-run-dir> <candidate-run-dir>
// Per entry green in BOTH runs: the sets of distinct (method, path-template)
// pairs must be equal, ignoring pairs allowlisted in parity-variance.json.
// Prints a JSON report; exit 0 = all parities hold, 1 = mismatches.

import { Console, Effect, FileSystem, Path, Schema } from 'effect';
import { Argument, Command } from 'effect/cli';
import { ReportedFailure } from '../scripts/lib/errors';
import { readJson } from '../scripts/lib/files';
import { runCommand } from '../scripts/lib/runtime';

const Variance = Schema.Struct({
  entries: Schema.optional(Schema.Array(Schema.Struct({ pair: Schema.String }))),
});
const RunResult = Schema.Struct({ id: Schema.String, status: Schema.String });
const TraceRecord = Schema.Struct({
  m: Schema.optional(Schema.String),
  p: Schema.optional(Schema.String),
});

export interface ParityEntry {
  readonly id: string;
  readonly parity: boolean;
  readonly reason?: string;
  readonly onlyBaseline?: ReadonlyArray<string>;
  readonly onlyCandidate?: ReadonlyArray<string>;
}

const jsonLines = <S extends Schema.Top>(schema: S, text: string) =>
  Effect.forEach(text.trim().split('\n').filter(Boolean), line =>
    Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(line)
  );

const loadRun = (dir: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const results = yield* jsonLines(
      RunResult,
      yield* fs.readFileString(path.join(dir, 'results.jsonl'))
    );

    return new Map(results.map(result => [result.id, result]));
  });

const tracePairs = (dir: string, id: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = path.join(dir, 'traces', `${id.replace(/[/]/g, '__')}.jsonl`);
    const pairs = new Set<string>();

    if (!(yield* fs.exists(file))) return pairs;

    for (const record of yield* jsonLines(TraceRecord, yield* fs.readFileString(file))) {
      if (record.m && record.p) pairs.add(`${record.m} ${record.p}`);
    }

    return pairs;
  });

const compare = Effect.fnUntraced(function* (baseDir: string, candDir: string) {
  const path = yield* Path.Path;
  const variance = yield* readJson(
    Variance,
    path.join(import.meta.dir, '..', 'parity-variance.json')
  );
  const ignored = new Set((variance.entries ?? []).map(entry => entry.pair));
  const baseline = yield* loadRun(baseDir);
  const candidate = yield* loadRun(candDir);
  const report: ParityEntry[] = [];

  for (const id of [...new Set([...baseline.keys(), ...candidate.keys()])].sort()) {
    const b = baseline.get(id);
    const c = candidate.get(id);

    if (!b || !c) {
      report.push({ id, parity: false, reason: `missing ${b ? 'candidate' : 'baseline'} result` });
      continue;
    }

    if (b.status !== 'green' || c.status !== 'green') {
      report.push({
        id,
        parity: false,
        reason: `status baseline=${b.status} candidate=${c.status}`,
      });
      continue;
    }

    const bp = yield* tracePairs(baseDir, id);
    const cp = yield* tracePairs(candDir, id);
    const onlyBaseline = [...bp].filter(pair => !cp.has(pair) && !ignored.has(pair));
    const onlyCandidate = [...cp].filter(pair => !bp.has(pair) && !ignored.has(pair));
    const match = onlyBaseline.length === 0 && onlyCandidate.length === 0;

    report.push(match ? { id, parity: match } : { id, parity: match, onlyBaseline, onlyCandidate });
  }

  const green = report.filter(entry => entry.parity).length;

  yield* Console.log(
    JSON.stringify(
      { compared: report.length, parityGreen: green, ignoredPairs: ignored.size, entries: report },
      null,
      2
    )
  );

  if (report.length === 0 || !report.every(entry => entry.parity)) {
    return yield* new ReportedFailure({ exitCode: 1 });
  }
});

const command = Command.make(
  'parity',
  {
    baseline: Argument.String('baseline-run-dir').pipe(
      Argument.withDescription('The run directory of the baseline sweep.')
    ),
    candidate: Argument.String('candidate-run-dir').pipe(
      Argument.withDescription('The run directory of the candidate sweep.')
    ),
  },
  ({ baseline, candidate }) => compare(baseline, candidate)
).pipe(
  Command.withDescription(
    'Compare the traced backend calls of two harness runs, entry by entry. Exits 1 on a mismatch.'
  )
);

if (import.meta.main) runCommand(command);

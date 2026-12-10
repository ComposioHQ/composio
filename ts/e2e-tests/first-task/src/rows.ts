/**
 * `rows.jsonl`: one `Row` per line, appended as variants finish. Rows are decoded on the way in
 * and on the way out, so a file that reads back is a file the report can trust.
 */
import { Data, Effect, Schema } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { firstTaskConfig, type FirstTaskConfig } from './config';
import { Row, type RowStatus } from './domain';
import { rerunCommand, surfaceKey, type BlockInfo, type PlannedVariant } from './plan';
import { assertClean, scrubJson, type ScanOptions, type UncleanError } from './scan/index';

/** `rows.jsonl` could not be written or read. `line` is set when one line is at fault. */
export class RowsError extends Data.TaggedError('first-task/RowsError')<{
  readonly file: string;
  /** From 1. */
  readonly line: number | null;
  readonly message: string;
  readonly cause?: unknown;
}> {}

const RowLine = Schema.fromJsonString(Row);

/** The artifact a row keeps the judge's cost under: the judge is paid for apart from the subject. */
export const JUDGE_COST_ARTIFACT = 'judgeCostUsd';

/**
 * The line a row is stored as. The row is scrubbed first (check evidence quotes tool output
 * and answers), and there is no line when a secret survives the scrub.
 */
export const rowLine = (
  file: string,
  row: Row,
  options?: ScanOptions
): Effect.Effect<string, RowsError | UncleanError> =>
  Effect.gen(function* () {
    const line = yield* Schema.encodeEffect(RowLine)(scrubJson(row, options)).pipe(
      Effect.mapError(
        cause =>
          new RowsError({
            file,
            line: null,
            message: 'row ' + row.rowId + ' does not fit the Row schema: ' + cause.message,
            cause,
          })
      )
    );

    yield* assertClean(line, { ...options, source: row.rowId });
    return line;
  });

/** Appends one row. Nothing is written when the row does not pass the scanner. */
export const appendRow = (
  file: string,
  row: Row,
  options?: ScanOptions
): Effect.Effect<void, RowsError | UncleanError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const line = yield* rowLine(file, row, options);

    yield* fs.makeDirectory(path.dirname(file), { recursive: true }).pipe(
      Effect.andThen(fs.writeFileString(file, line + '\n', { flag: 'a' })),
      Effect.mapError(
        cause =>
          new RowsError({ file, line: null, message: 'cannot append: ' + cause.message, cause })
      )
    );
  });

const invalidLine = (file: string, index: number, cause: { readonly message: string }) =>
  new RowsError({
    file,
    line: index + 1,
    message: file + ':' + (index + 1) + ' is not a valid row: ' + cause.message,
    cause,
  });

/**
 * Replaces rows where they stand. Each given row takes the place of the last line with its
 * row ID, the one `latestRows` keeps; every other line stays byte for byte as it was. The
 * new lines pass the same scrub and scan as an appended row, and the file is swapped in
 * whole, so a refused row or a failed write leaves the old file.
 */
export const replaceRows = (
  file: string,
  rows: ReadonlyArray<Row>,
  options?: ScanOptions
): Effect.Effect<void, RowsError | UncleanError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    const io = (what: string) => (cause: { readonly message: string }) =>
      new RowsError({ file, line: null, message: 'cannot ' + what + ': ' + cause.message, cause });

    const lines = (yield* fs.readFileString(file).pipe(Effect.mapError(io('read')))).split('\n');
    const last = new Map<string, number>();

    yield* Effect.forEach(
      lines,
      (text, index) =>
        text.trim() === ''
          ? Effect.void
          : Schema.decodeUnknownEffect(RowLine)(text).pipe(
              Effect.map(row => void last.set(row.rowId, index)),
              Effect.mapError(cause => invalidLine(file, index, cause))
            ),
      { discard: true }
    );

    for (const row of rows) {
      const index = last.get(row.rowId);

      if (index === undefined) {
        return yield* new RowsError({
          file,
          line: null,
          message: 'row ' + row.rowId + ' is not in ' + file + ', so it cannot be replaced',
        });
      }

      lines[index] = yield* rowLine(file, row, options);
    }

    const scratch = file + '.replacing';

    yield* fs
      .writeFileString(scratch, lines.join('\n'))
      .pipe(Effect.andThen(fs.rename(scratch, file)), Effect.mapError(io('replace rows')));
  });

const surfaceRank = (config: FirstTaskConfig, row: Row): number => {
  const { surface } = row;

  if (surface.kind === 'sdk') {
    const index = config.sdkEntryPoints.findIndex(entry => entry.id === surface.entryPoint);

    return index === -1 ? 99 : index;
  }

  if (surface.kind === 'host') {
    const index = config.hosts.findIndex(host => host.id === surface.host);
    const host = config.hosts[index];
    const condition = host?.conditions.indexOf(surface.condition) ?? -1;

    return 100 + (index === -1 ? 90 : index) * 10 + (condition === -1 ? 9 : condition);
  }

  if (surface.kind === 'cli-direct') return 1000;

  return surface.kind === 'rest' ? 1001 : 1002;
};

const modelRank = (config: FirstTaskConfig, row: Row): number => {
  if (row.model === null) return Number.MAX_SAFE_INTEGER;

  const index = config.models.findIndex(model => model.label === row.model?.label);

  return index === -1 ? config.models.length : index;
};

/**
 * The order every listing uses: case, surface (SDK entry points, then hosts, in config
 * order), model in config order, trial. Rows that tie keep the order they were given in.
 */
export const compareRows =
  (config: FirstTaskConfig = firstTaskConfig) =>
  (a: Row, b: Row): number =>
    a.case.id.localeCompare(b.case.id) ||
    surfaceRank(config, a) - surfaceRank(config, b) ||
    surfaceKey(a.surface).localeCompare(surfaceKey(b.surface)) ||
    modelRank(config, a) - modelRank(config, b) ||
    (a.model?.label ?? '').localeCompare(b.model?.label ?? '') ||
    a.trial - b.trial;

export const sortRows = (
  rows: ReadonlyArray<Row>,
  config: FirstTaskConfig = firstTaskConfig
): ReadonlyArray<Row> => [...rows].sort(compareRows(config));

/**
 * Reads every row, in the stable order of `compareRows`. A line that is not a valid row
 * fails the read and names the line; a row that was appended twice (a rerun) appears
 * twice, oldest first, and `latestRows` keeps the newest.
 */
export const readRows = (
  file: string,
  config: FirstTaskConfig = firstTaskConfig
): Effect.Effect<ReadonlyArray<Row>, RowsError, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const content = yield* fs
      .readFileString(file)
      .pipe(
        Effect.mapError(
          cause =>
            new RowsError({ file, line: null, message: 'cannot read: ' + cause.message, cause })
        )
      );
    const rows = yield* Effect.forEach(
      content.split('\n').flatMap((text, index) => (text.trim() === '' ? [] : [{ text, index }])),
      ({ text, index }) =>
        Schema.decodeUnknownEffect(RowLine)(text).pipe(
          Effect.mapError(cause => invalidLine(file, index, cause))
        )
    );

    return sortRows(rows, config);
  });

/** One row per row ID: the last one appended. The order of the survivors is kept. */
export const latestRows = (rows: ReadonlyArray<Row>): ReadonlyArray<Row> => {
  const last = new Map<string, number>();

  rows.forEach((row, index) => last.set(row.rowId, index));
  return rows.filter((row, index) => last.get(row.rowId) === index);
};

/**
 * One row per row ID out of several batches: the one that started last. Batches given later
 * win a tie. This is what lets scoped reruns and separate SDK, host and example jobs build one
 * report.
 */
export const mergeRows = (batches: ReadonlyArray<ReadonlyArray<Row>>): ReadonlyArray<Row> => {
  const latest = new Map<string, Row>();

  for (const row of batches.flat()) {
    const held = latest.get(row.rowId);

    if (held === undefined || row.startedAt >= held.startedAt) latest.set(row.rowId, row);
  }

  return [...latest.values()];
};

/** What a row records about the batch it belongs to. */
export interface RowContext {
  readonly batchId: string;
  readonly startedAt: string;
  readonly mode: Row['mode'];
  readonly repoSha: string;
  /** The source hash of the variant's case. */
  readonly caseSourceHash: string;
}

const unexecuted = (
  variant: PlannedVariant,
  context: RowContext,
  status: RowStatus,
  blocked: BlockInfo | null,
  statusDetail?: string
): Row => ({
  rowId: variant.rowId,
  batchId: context.batchId,
  startedAt: context.startedAt,
  mode: context.mode,
  repoSha: context.repoSha,
  case: { id: variant.case.id, split: variant.case.split, sourceHash: context.caseSourceHash },
  environment: variant.environment,
  surface: variant.surface,
  model:
    variant.model === null
      ? null
      : {
          label: variant.model.label,
          provider: variant.model.provider,
          requestedId: variant.model.requestedId,
          advertisedId: variant.model.catalogId,
          observedId: null,
        },
  trial: variant.trial,
  status,
  ...(statusDetail !== undefined && { statusDetail }),
  blocked,
  turns: [],
  firstAttempt: false,
  recovered: false,
  funnel: {
    setup: null,
    discovery: null,
    correctTool: null,
    execution: null,
    groundedAnswer: null,
  },
  artifacts: {},
  dependencies: { model: 'none', backend: 'none', judge: 'none' },
  timing: { wallMs: 0, firstCorrectAnswerMs: null },
  usage: { modelCalls: 0, toolCalls: 0, inputTokens: 0, outputTokens: 0, toolOutputBytes: 0 },
  cost: { amount: null, currency: firstTaskConfig.budget.currency, basis: 'none' },
  cliExitStatus: null,
  traceRef: null,
  rerun: rerunCommand(variant.rowId, context.mode),
});

/** A row for a variant a named precondition kept from running. */
export const blockedRow = (variant: PlannedVariant, context: RowContext, block: BlockInfo): Row =>
  unexecuted(variant, context, 'blocked', block);

/** A row for a variant that was planned and never started (batch budget spent, run interrupted). */
export const notRunRow = (variant: PlannedVariant, context: RowContext): Row =>
  unexecuted(variant, context, 'not-run', null);

/** A row for a replay variant whose recording no longer matches what it was recorded from. */
export const staleRow = (
  variant: PlannedVariant,
  context: RowContext,
  reasons: ReadonlyArray<string>
): Row => unexecuted(variant, context, 'stale', null, reasons.join('; '));

/** A row for a variant a rule puts out of scope. */
export const excludedRow = (variant: PlannedVariant, context: RowContext, rule: string): Row =>
  unexecuted(variant, context, 'excluded', null, rule);

/**
 * The row a variant gets before anything ran: blocked when the plan already knows why it
 * cannot run, not-run otherwise.
 */
export const plannedRow = (variant: PlannedVariant, context: RowContext): Row =>
  variant.blocked === null
    ? notRunRow(variant, context)
    : blockedRow(variant, context, variant.blocked);

/** The sanitized trace file a row points at: what was asked, what happened, how it was graded. */
import { Effect, FileSystem, Path, Result, Schema } from 'effect';
import type { CaseVerdict } from '../case';
import type { FirstTaskCase } from '../cases/types';
import { Trace, type ToolDefinition } from '../domain';
import type { PlannedVariant } from '../plan';
import { assertClean, scrubJson, type UncleanError } from '../scan/index';
import type { BatchContext } from './context';

export const TRACES_DIR = 'traces';

export interface TraceFileInput {
  readonly variant: PlannedVariant;
  readonly kase: FirstTaskCase;
  readonly context: BatchContext;
  readonly caseSourceHash: string;
  readonly trace: Trace;
  readonly verdict: CaseVerdict | null;
  /** Session tools the subject saw, when the surface has any. */
  readonly tools?: ReadonlyArray<ToolDefinition>;
  readonly artifacts?: Readonly<Record<string, string>>;
}

/**
 * Writes `<results>/<batch>/traces/<rowId>.json` and returns its path relative to the batch
 * directory. Returns a failure text instead when the scanner still finds something after the
 * scrub, or the file cannot be written; the row is then written without a trace.
 */
export const writeTraceFile = (
  input: TraceFileInput
): Effect.Effect<Result.Result<string, string>, never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const { variant, context } = input;
    const reference = `${TRACES_DIR}/${variant.rowId}.json`;
    const file = path.join(
      context.resultsRoot,
      context.batchId,
      TRACES_DIR,
      `${variant.rowId}.json`
    );
    const text = `${JSON.stringify(
      scrubJson({
        rowId: variant.rowId,
        batchId: context.batchId,
        mode: context.mode,
        repoSha: context.repoSha,
        case: {
          id: input.kase.id,
          title: input.kase.title,
          sourceHash: input.caseSourceHash,
          session: input.kase.session,
        },
        surface: variant.surface,
        model:
          variant.model === null
            ? null
            : { label: variant.model.label, id: variant.model.catalogId },
        sessionTools: (input.tools ?? []).map(tool => tool.name),
        artifacts: input.artifacts ?? {},
        trace: input.trace,
        verdict: input.verdict,
      }),
      null,
      2
    )}\n`;

    yield* assertClean(text, { source: reference });
    yield* fs.makeDirectory(path.dirname(file), { recursive: true });
    yield* fs.writeFileString(file, text);
    return Result.succeed(reference);
  }).pipe(
    Effect.catch(error =>
      Effect.succeed(Result.fail(`the trace was not written: ${error.message}`))
    )
  );

const StoredObject = Schema.Record(Schema.String, Schema.Unknown);

/** A trace file read back: the trace to grade, and the whole file as it stands on disk. */
export interface StoredTraceFile {
  readonly trace: Trace;
  /** Every field of the file, in the order it was written. */
  readonly stored: Readonly<Record<string, unknown>>;
  /** The file's `case` object, which holds the source hash the verdict was graded under. */
  readonly storedCase: Readonly<Record<string, unknown>>;
}

/** Reads a sanitized trace file. Fails with what is wrong with it. */
export const readTraceFile = (
  file: string
): Effect.Effect<StoredTraceFile, string, FileSystem.FileSystem> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const text = yield* fs.readFileString(file);
    const stored = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(StoredObject))(text);

    return {
      trace: yield* Schema.decodeUnknownEffect(Trace)(stored.trace),
      stored,
      storedCase: yield* Schema.decodeUnknownEffect(StoredObject)(stored.case),
    };
  }).pipe(Effect.mapError(error => `the trace file cannot be read: ${error.message}`));

/**
 * The text of a stored trace file once its trace was graded again: the verdict and the case
 * source hash it was graded under are replaced, and every other field is kept as recorded.
 * It passes the same scrub and scan as a trace written by a run.
 */
export const regradedTraceText = (
  file: StoredTraceFile,
  graded: { readonly caseSourceHash: string; readonly verdict: CaseVerdict },
  source: string
): Effect.Effect<string, UncleanError> => {
  const text = `${JSON.stringify(
    scrubJson({
      ...file.stored,
      case: { ...file.storedCase, sourceHash: graded.caseSourceHash },
      verdict: graded.verdict,
    }),
    null,
    2
  )}\n`;

  return Effect.as(assertClean(text, { source }), text);
};

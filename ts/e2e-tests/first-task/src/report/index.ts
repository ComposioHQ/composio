/**
 * The batch report: counts that must reconcile, the matrix with what each surface exercised,
 * the funnel, cost per successful task per case, cost and time per surface, reliability over
 * repeated trials, the defect list, every blocked row with its evidence, and a per-row
 * appendix with trace links and rerun commands.
 */
import { Data, Effect } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import type { PlatformError } from 'effect/PlatformError';
import { firstTaskConfig, type FirstTaskConfig } from '../config';
import type { Row } from '../domain';
import { observationCaseIds } from '../plan';
import { sortRows } from '../rows';
import { assertClean, type ScanOptions, type UncleanError } from '../scan/index';
import { renderMarkdown } from './markdown';
import { reconciliationProblems } from './metrics';

export * from './metrics';
export { rowAnchor } from './markdown';

export interface ReportInput {
  /** One row per row ID. Pass `latestRows(...)` when a batch reran rows. */
  readonly rows: ReadonlyArray<Row>;
  /**
   * The row IDs of the plan. When given, a planned row without a row, or a row outside
   * the plan, fails the report instead of producing counts that silently disagree.
   */
  readonly plannedRowIds?: ReadonlyArray<string>;
  readonly config?: FirstTaskConfig;
  readonly title?: string;
}

/** The rows do not account for the plan. No report is produced from them. */
export class ReportError extends Data.TaggedError('first-task/ReportError')<{
  readonly problems: ReadonlyArray<string>;
  readonly message: string;
}> {}

/**
 * The report as Markdown. Fails when the counts do not reconcile. The same rows always
 * give the same text.
 */
export const renderReport = (input: ReportInput): Effect.Effect<string, ReportError> => {
  const config = input.config ?? firstTaskConfig;
  const problems = reconciliationProblems(
    input.rows,
    input.plannedRowIds,
    observationCaseIds(config)
  );

  return problems.length > 0
    ? Effect.fail(
        new ReportError({
          problems,
          message: 'the rows do not reconcile with the plan: ' + problems.join('; '),
        })
      )
    : Effect.succeed(
        renderMarkdown(
          sortRows(input.rows, config),
          input.plannedRowIds?.length ?? input.rows.length,
          config,
          input.title ?? 'First-task report'
        )
      );
};

/** Renders the report and writes it, after the scanner has passed the text. */
export const writeReport = (
  file: string,
  input: ReportInput,
  options?: ScanOptions
): Effect.Effect<
  string,
  ReportError | UncleanError | PlatformError,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const markdown = yield* renderReport(input);

    yield* assertClean(markdown, { ...options, source: path.basename(file) });
    yield* fs.makeDirectory(path.dirname(file), { recursive: true });
    yield* fs.writeFileString(file, markdown);
    return markdown;
  });

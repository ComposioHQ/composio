/** What every variant of one batch shares. */
import { createHash } from 'node:crypto';
import { firstTaskConfig } from '../config';
import type { Row } from '../domain';
import type { Manifest } from '../fixtures/manifest';
import type { BlockInfo, PlannedVariant } from '../plan';
import type { RowContext } from '../rows';

export interface BatchContext {
  readonly batchId: string;
  readonly startedAt: string;
  readonly mode: Row['mode'];
  readonly repoSha: string;
  /** The package directory: traces, fixtures and results are resolved against it. */
  readonly packageRoot: string;
  /** `<packageRoot>/results`. The batch writes under `<resultsRoot>/<batchId>/`. */
  readonly resultsRoot: string;
  /** Where accepted replay bundles live. */
  readonly fixturesRoot: string;
  /** A block a preflight result puts on a variant, or null when nothing it found affects the variant. */
  readonly gate: (variant: PlannedVariant) => BlockInfo | null;
  /** The installed AIMock version, recorded on every row that recorded or replayed through it. */
  readonly aimockVersion: string;
  /** The official reference this batch refreshed, kept with every bundle it records. */
  readonly reference?: Manifest['reference'];
  /** Progress lines, for a person watching. Never machine output. */
  readonly progress: (line: string) => void;
}

export const rowContextOf = (context: BatchContext, caseSourceHash: string): RowContext => ({
  batchId: context.batchId,
  startedAt: context.startedAt,
  mode: context.mode,
  repoSha: context.repoSha,
  caseSourceHash,
});

/** `2026-12-03T10-00-00-000Z-live`: sortable, and safe as a directory name. */
export const batchIdOf = (startedAt: string, mode: Row['mode']): string =>
  `${startedAt.replace(/[:.]/g, '-')}-${mode}`;

/**
 * The staging user of one variant in one batch: fresh per batch, the same every time it is
 * derived, and prefixed so the suite's users can be told apart on staging.
 */
export const userIdOf = (batchId: string, rowId: string): string =>
  firstTaskConfig.userIdPrefix +
  createHash('sha256').update(`${batchId}\n${rowId}`).digest('hex').slice(0, 20);

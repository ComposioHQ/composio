/** The case registry. */
import { createHash } from 'node:crypto';
import type { JourneyCase, Rubric } from '../case';
import { DIAGNOSTIC_CASES } from './diagnostics';
import {
  migrationDecision,
  migrationDecisionParaphrase,
  migrationDecisionRegistrarOnly,
} from './migration';
import { SEED_CASES } from './seeds';
import type { FirstTaskCase } from './types';

export const ALL_CASES: ReadonlyArray<FirstTaskCase> = [
  migrationDecision,
  migrationDecisionRegistrarOnly,
  migrationDecisionParaphrase,
  ...SEED_CASES,
  ...DIAGNOSTIC_CASES,
];

export const caseById = (id: string): FirstTaskCase | undefined =>
  ALL_CASES.find(each => each.id === id);

/** Any case can be hashed; one without `rubrics` is hashed as using none. */
type HashableCase = Pick<JourneyCase, 'userTurns' | 'session' | 'scorerRevision'> & {
  readonly rubrics?: ReadonlyArray<Rubric>;
};

const rubricRevisionsOf = (journeyCase: HashableCase): ReadonlyArray<readonly [string, number]> =>
  (journeyCase.rubrics ?? [])
    .map(rubric => [rubric.id, rubric.revision] as const)
    .sort(([left], [right]) => left.localeCompare(right));

/**
 * Identifies what a result or a recording was produced from: the request text, the initial
 * session, the scorer revision and the revisions of the rubrics the scorer uses. Any change
 * to one of them changes the hash.
 */
export const sourceHashOf = (journeyCase: HashableCase): string =>
  createHash('sha256')
    .update(
      JSON.stringify({
        userTurns: journeyCase.userTurns,
        session: {
          toolkits: journeyCase.session.toolkits,
          search: journeyCase.session.search,
        },
        scorerRevision: journeyCase.scorerRevision,
        rubrics: rubricRevisionsOf(journeyCase),
      })
    )
    .digest('hex')
    .slice(0, 16);

export {
  CLI_OPERATION_CASES,
  cliOperationCaseId,
  cliOperationOfCase,
  type CliOperationCase,
} from './cli-operations';
export { DIAGNOSTIC_CASES } from './diagnostics';
export * from './expectations';
export {
  FINDINGS,
  findingsFor,
  type FindingEntry,
  type FindingKind,
  type FindingStatus,
} from './findings';
export {
  READ_ONLY_TOOL_SNAPSHOT,
  classifyCall,
  classifySlug,
  readOnlyGuard,
  type ClassifiedCall,
  type ToolKind,
} from './guard';
export {
  migrationDecision,
  migrationDecisionParaphrase,
  migrationDecisionRegistrarOnly,
} from './migration';
export { SEED_CASES, seedCloudflareGuide, seedGleifApple, seedHn8863 } from './seeds';
export type { FirstTaskCase } from './types';

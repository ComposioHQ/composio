/**
 * What a row and a gate make of the official reference a live batch refreshed. The reference
 * holds each statement twice: as the Composio docs tools returned it, and as the official
 * page states it when fetched directly. Only the second is independent of what is under test,
 * so only it decides whether the expected verdicts still stand.
 */
import type { FirstTaskCase } from '../cases/types';
import type { Row } from '../domain';
import { migrationRubric } from '../judge/rubrics';
import type { Manifest } from './manifest';

export type Reference = NonNullable<Manifest['reference']>;

/** True for a case whose expected verdicts rest on the official reference. */
export const restsOnReference = (kase: Pick<FirstTaskCase, 'rubrics'>): boolean =>
  kase.rubrics.some(rubric => rubric.id === migrationRubric.id);

/**
 * `stated`: every official page answered and states its requirement. `not-stated`: a page
 * answered and no longer states it. `unknown`: a page did not answer, or was never fetched.
 */
export type ReferenceState = 'stated' | 'not-stated' | 'unknown';

export const referenceStateOf = (reference: Reference | undefined): ReferenceState => {
  const passages = reference?.independent?.passages ?? [];

  if (passages.some(passage => passage.status === 200 && !passage.found)) return 'not-stated';

  return passages.length > 0 && passages.every(passage => passage.status === 200 && passage.found)
    ? 'stated'
    : 'unknown';
};

/** Why rows resting on the reference must not be graded, or null while it still holds. */
export const referenceChange = (
  reference: Reference | undefined
): { readonly detail: string; readonly evidence: string } | null => {
  const independent = reference?.independent;

  if (independent === undefined || referenceStateOf(reference) !== 'not-stated') return null;

  const gone = independent.passages.filter(passage => passage.status === 200 && !passage.found);

  return {
    detail:
      'the official reference no longer states the requirement the expected verdicts rest on (' +
      gone.map(passage => passage.id).join(', ') +
      '): review the case before grading it again',
    evidence:
      'fetched directly at ' +
      independent.fetchedAt +
      ': ' +
      gone.map(passage => passage.url + ' answered HTTP 200 without the passage').join('; '),
  };
};

/** Whether what the tools returned states every passage: `not-found` names the ones it does not. */
const viaToolsState = (reference: Reference): string => {
  if (reference.passages.length === 0) return 'not-asked';

  const viaTools = reference.passages.filter(passage => !passage.found).map(passage => passage.id);

  return viaTools.length === 0 ? 'found' : 'not-found: ' + viaTools.join(',');
};

/** The row artifacts a reference adds. A row with no reference gets none of them. */
export interface ReferenceArtifacts {
  readonly referenceFetchedAt?: string;
  readonly referenceIndependent?: ReferenceState;
  readonly referenceIndependentPassages?: string;
  readonly referenceViaTools?: string;
}

/** The reference as row artifacts: when it was read, and whether each source still states it. */
export const referenceArtifacts = (reference: Reference | undefined): ReferenceArtifacts => {
  if (reference === undefined) return {};

  return {
    referenceFetchedAt: reference.independent?.fetchedAt ?? reference.fetchedAt,
    referenceIndependent: referenceStateOf(reference),
    ...(reference.independent !== undefined && {
      referenceIndependentPassages: reference.independent.passages
        .map(passage => passage.id + '=' + (passage.found ? 'found' : 'not-found'))
        .join(','),
    }),
    referenceViaTools: viaToolsState(reference),
  };
};

/**
 * The hook a batch runs every row through: a row whose case rests on the reference carries
 * when the reference was read and what it said. Other rows are returned as they are.
 */
export const stampReference = (
  row: Row,
  kase: Pick<FirstTaskCase, 'rubrics'> | undefined,
  reference: Reference | undefined
): Row =>
  kase === undefined || reference === undefined || !restsOnReference(kase)
    ? row
    : { ...row, artifacts: { ...referenceArtifacts(reference), ...row.artifacts } };

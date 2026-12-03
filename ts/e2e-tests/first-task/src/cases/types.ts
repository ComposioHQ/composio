import type { JourneyCase, Rubric } from '../case';
import type { FixedLookup } from '../loop/fixed-lookup';

/** A journey case plus what the registry needs to hash it and to run it without a model. */
export interface FirstTaskCase extends JourneyCase {
  /** The rubrics the grader puts to the judge. Their revisions are part of the source hash. */
  readonly rubrics: ReadonlyArray<Rubric>;
  /**
   * The one tool call that answers the request, when the case can also run with no model:
   * `runFixedLookup` executes it and `grade` scores the resulting trace on the record alone.
   */
  readonly fixedLookup?: FixedLookup;
}

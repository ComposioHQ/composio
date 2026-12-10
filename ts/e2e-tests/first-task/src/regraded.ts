/**
 * The mark an offline regrade leaves on a row: the verdict shown is what the current graders
 * give the recorded run, which was not repeated.
 */
import { Option, Schema } from 'effect';
import type { Row } from './domain';
import { parseJson } from './graders/text';

/** The key of the mark in `Row.artifacts`. */
export const REGRADED_ARTIFACT = 'regraded';

/**
 * What a regraded row says about it. A row regraded more than once keeps the hash and the
 * status its live run was graded with, and `changed` stays relative to that first grading.
 */
export const RegradedArtifact = Schema.Struct({
  at: Schema.String,
  fromSourceHash: Schema.String,
  toSourceHash: Schema.String,
  liveStatus: Schema.optional(Schema.String),
  changed: Schema.Array(
    Schema.Struct({ turn: Schema.Number, checks: Schema.Array(Schema.String) })
  ),
});

const decodeRegraded = Schema.decodeUnknownOption(RegradedArtifact);

export const regradedOf = (row: Row): typeof RegradedArtifact.Type | null => {
  const text = row.artifacts[REGRADED_ARTIFACT];

  if (text === undefined) return null;

  return Option.getOrNull(Option.flatMap(parseJson(text), decodeRegraded));
};

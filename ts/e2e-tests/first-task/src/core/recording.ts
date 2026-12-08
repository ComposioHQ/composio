import { Data, Effect, Schema } from 'effect';
import type { EvaluationCase } from './case';
import { Trace } from './trace';

const TraceRecording = Schema.Struct({
  format: Schema.Literal(1),
  caseId: Schema.String,
  trace: Trace,
});
export type TraceRecording = typeof TraceRecording.Type;

export const decodeRecording = Schema.decodeUnknownEffect(Schema.fromJsonString(TraceRecording));

/** A single piece of frozen evidence for grader replay. The caller supplies the redaction policy. */
export const recordTrace = (
  kase: Pick<EvaluationCase<unknown>, 'id'>,
  trace: Trace,
  sanitize: (trace: Trace) => Trace
): TraceRecording => ({ format: 1, caseId: kase.id, trace: sanitize(trace) });

export class WrongCase extends Data.TaggedError('first-task/WrongCase')<{
  readonly expected: string;
  readonly recorded: string;
}> {}

/** Score the recorded evidence again with the current grader. No subject model or tool runs. */
export const replayGrade = <Verdict, E, R>(
  kase: EvaluationCase<Verdict, E, R>,
  recording: TraceRecording
): Effect.Effect<Verdict, E | WrongCase, R> =>
  recording.caseId === kase.id
    ? kase.grade(recording.trace)
    : Effect.fail(new WrongCase({ expected: kase.id, recorded: recording.caseId }));

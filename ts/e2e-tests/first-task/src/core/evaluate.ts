import { Effect } from 'effect';
import { runJourney, type RunJourneyParams } from './agent-loop';
import type { EvaluationCase } from './case';

/** Run one controlled case. Keep its trace even when the grader fails to produce a verdict. */
export const evaluate = <Verdict, E, R>(
  kase: EvaluationCase<Verdict, E, R>,
  runtime: Omit<RunJourneyParams, 'userTurns' | 'guard'>
) =>
  Effect.gen(function* () {
    const trace = yield* runJourney({ ...runtime, userTurns: kase.userTurns, guard: kase.guard });
    const verdict = yield* Effect.result(kase.grade(trace));

    return { trace, verdict };
  });

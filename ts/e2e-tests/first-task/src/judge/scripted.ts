/** A judge that returns labels a test wrote down, and records what it was asked. */
import { Effect, Layer } from 'effect';
import { Judge, JudgeError, type Rubric, type RubricLabels } from '../case';

export interface JudgeRequest {
  readonly rubric: Rubric;
  readonly context: string;
  readonly answer: string;
}

/**
 * One set of labels for every request, a list consumed one request at a time (running out is
 * a `JudgeError`), or a function of the request.
 */
export type JudgeScript =
  | RubricLabels
  | ReadonlyArray<RubricLabels>
  | ((request: JudgeRequest, position: number) => RubricLabels);

const isLabelList = (script: JudgeScript): script is ReadonlyArray<RubricLabels> =>
  Array.isArray(script);

export const ScriptedJudge = (
  script: JudgeScript,
  /** Every request the judge receives is appended here. */
  requests: Array<JudgeRequest> = []
): Layer.Layer<Judge> =>
  Layer.succeed(
    Judge,
    Judge.of({
      label: request =>
        Effect.suspend(() => {
          const position = requests.length;

          requests.push(request);

          if (typeof script === 'function') return Effect.succeed(script(request, position));

          if (!isLabelList(script)) return Effect.succeed(script);

          const labels: RubricLabels | undefined = script[position];

          return labels === undefined
            ? Effect.fail(
                new JudgeError({
                  rubric: request.rubric.id,
                  message: `scripted judge has ${script.length} label set(s) and was asked for number ${position + 1}`,
                })
              )
            : Effect.succeed(labels);
        }),
    })
  );

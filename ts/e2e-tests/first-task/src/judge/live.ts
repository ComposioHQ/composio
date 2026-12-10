/** The judge for real runs: the model `first-task.config.ts` names, through `ModelClient`. */
import { Effect, Layer } from 'effect';
import { Judge, JudgeError } from '../case';
import { firstTaskConfig, modelByLabel } from '../config';
import { ModelClient } from '../services';
import { makeModelJudge } from './model-judge';

export const JudgeLive: Layer.Layer<Judge, JudgeError, ModelClient> = Layer.effect(
  Judge,
  Effect.gen(function* () {
    const client = yield* ModelClient;
    const model = modelByLabel(firstTaskConfig.judge.model);

    if (model === undefined || model.catalogId === null) {
      return yield* new JudgeError({
        rubric: '*',
        message: `judge model ${firstTaskConfig.judge.model} has no catalog ID in the config`,
      });
    }

    return Judge.of(
      makeModelJudge(client, { model, maxOutputTokens: firstTaskConfig.judge.maxOutputTokens })
    );
  })
);

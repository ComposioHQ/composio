/**
 * The one place judge output is checked. A judge's labels are accepted only when every rubric
 * field is present with a value of its type and nothing else is; anything short of that is a
 * `JudgeError`, never a default label.
 */
import { Effect, Schema } from 'effect';
import { Judge, JudgeError, type Rubric, type RubricLabels } from '../case';
import type { JsonObject, ToolDefinition } from '../domain';

/** The tool a judge model answers through. */
export const LABEL_TOOL_NAME = 'record_labels';

/** Asked for first and dropped before decoding: writing the reason down steadies the labels. */
export const RATIONALE_FIELD = 'rationale';

export const labelsSchema = (rubric: Rubric) =>
  Schema.Struct(
    Object.fromEntries(
      Object.entries(rubric.fields).map(([name, field]) => [
        name,
        field.type === 'boolean' ? Schema.Boolean : Schema.Literals(field.values),
      ])
    )
  );

/** The tool definition a judge model is given: one property per rubric field, all required. */
export const labelTool = (rubric: Rubric): ToolDefinition => {
  const properties: Record<string, JsonObject> = {
    [RATIONALE_FIELD]: {
      type: 'string',
      description: 'One or two sentences quoting what in the answer decides the labels.',
    },
  };

  for (const [name, field] of Object.entries(rubric.fields)) {
    properties[name] =
      field.type === 'boolean'
        ? { type: 'boolean', description: field.description }
        : { type: 'string', enum: [...field.values], description: field.description };
  }

  return {
    name: LABEL_TOOL_NAME,
    description: `Record the labels for the answer under the "${rubric.id}" rubric.`,
    inputSchema: {
      type: 'object',
      properties,
      required: Object.keys(properties),
      additionalProperties: false,
    },
  };
};

/**
 * True when the judge could not be asked at all (its `cause` is the model client's error:
 * a missing key, a timeout, a provider failure). Any other `JudgeError` means the judge
 * answered and the answer was not usable labels.
 */
export const isJudgeUnavailable = (error: JudgeError): boolean =>
  typeof error.cause === 'object' &&
  error.cause !== null &&
  '_tag' in error.cause &&
  error.cause._tag === 'first-task/ModelError';

/** Decodes labels against the rubric's own fields: all present, right types, nothing extra. */
export const decodeLabels = (
  rubric: Rubric,
  value: unknown
): Effect.Effect<RubricLabels, JudgeError> =>
  Schema.decodeUnknownEffect(labelsSchema(rubric), { onExcessProperty: 'error' })(value).pipe(
    Effect.mapError(
      cause =>
        new JudgeError({
          rubric: rubric.id,
          message: `judge labels do not match the rubric: ${cause.message}`,
          cause,
        })
    )
  );

/** Decodes labels into a rubric's typed form. */
export const decodeTyped = <S extends Schema.Top>(
  rubric: Rubric,
  schema: S,
  value: unknown
): Effect.Effect<S['Type'], JudgeError, S['DecodingServices']> =>
  Schema.decodeUnknownEffect(schema, { onExcessProperty: 'error' })(value).pipe(
    Effect.mapError(
      cause =>
        new JudgeError({
          rubric: rubric.id,
          message: `judge labels do not match the rubric: ${cause.message}`,
          cause,
        })
    )
  );

/** Asks the judge in context for one answer's labels and checks them against the rubric. */
export const labelAnswer = (params: {
  readonly rubric: Rubric;
  readonly context: string;
  readonly answer: string;
}): Effect.Effect<RubricLabels, JudgeError, Judge> =>
  Effect.gen(function* () {
    const judge = yield* Judge;
    const labels = yield* judge.label(params);

    return yield* decodeLabels(params.rubric, labels);
  });

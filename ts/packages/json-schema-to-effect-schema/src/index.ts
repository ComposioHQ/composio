import type { Validator } from '@cfworker/json-schema';
import {
  createJsonSchemaValidator,
  validationIssues,
  type JsonSchemaDraft,
  type JsonSchemaValidationIssue,
} from '@composio/json-schema-to-zod/validation';
import { Schema } from 'effect';

export type { JsonSchemaValidationIssue };

export type JsonSchemaToEffectSchemaOptions = {
  /** Validate with this dialect instead of the document's own `$schema`. */
  readonly draft?: JsonSchemaDraft;
  readonly formatIssues?: (
    issues: ReadonlyArray<JsonSchemaValidationIssue>
  ) => ReadonlyArray<string>;
};

type JsonObject = Record<string, unknown>;

const defaultFormatIssues = (
  issues: ReadonlyArray<JsonSchemaValidationIssue>
): ReadonlyArray<string> =>
  issues.map(issue => {
    const location = issue.path.length > 0 ? issue.path.join('.') : '<root>';

    return `${location}: ${issue.message}`;
  });

// Validation is expressed as a filter over `Schema.Unknown` rather than a
// `Schema.declare` codec: the interpreter already owns the whole decision, so
// there is nothing to decode, and a filter reports every failure through the
// `{ path, issue }` shape Effect normalizes for us (`Schema.makeFilter`
// returns a `FilterOutput`; a string is the shorthand for a single
// `SchemaIssue.InvalidValue` carrying that message).
export const jsonSchemaToEffectSchema = (
  jsonSchema: JsonObject | boolean,
  options: JsonSchemaToEffectSchemaOptions = {}
): Schema.Codec<unknown> => {
  const validate = createJsonSchemaValidator(jsonSchema, options.draft);
  const formatIssues = options.formatIssues ?? defaultFormatIssues;

  return Schema.Unknown.check(
    Schema.makeFilter((input): Schema.FilterOutput => {
      let validation: ReturnType<Validator['validate']>;

      try {
        validation = validate(input);
      } catch (error) {
        // Schema defects are rejected at construction, so what reaches here is
        // input the interpreter cannot represent at all — a `bigint`, `symbol`,
        // `function`, or `undefined`. That is a property of the input, so it
        // belongs in the filter. A string is the filter's shorthand for the
        // `SchemaIssue.InvalidValue` issue Effect would otherwise build by hand.
        return `JSON Schema validation failed: ${error instanceof Error ? error.message : 'Unsupported input'}`;
      }

      if (validation.valid) {
        return true;
      }

      const messages = formatIssues(validationIssues(validation.errors, input));

      if (messages.length === 0) {
        return 'Input does not match the JSON schema.';
      }

      // `formatIssues` may fan one issue out into several messages, so the
      // location stays inside the message (as it always has) instead of being
      // reported as a structural path.
      return messages.map(message => ({ path: [], issue: message }));
    })
  );
};

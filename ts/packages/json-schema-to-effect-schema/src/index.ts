import type { OutputUnit, Validator } from '@cfworker/json-schema';
import { decodeJsonPointer } from '@composio/json-schema-to-zod/schema-policy';
import {
  createJsonSchemaValidator,
  type JsonSchemaDraft,
} from '@composio/json-schema-to-zod/validation';
import { Schema } from 'effect';

export type JsonSchemaValidationIssue = {
  readonly code: string;
  readonly keys?: ReadonlyArray<string>;
  readonly message: string;
  readonly path: ReadonlyArray<PropertyKey>;
};

export type JsonSchemaToEffectSchemaOptions = {
  /** Validate with this dialect instead of the document's own `$schema`. */
  readonly draft?: JsonSchemaDraft;
  readonly formatIssues?: (
    issues: ReadonlyArray<JsonSchemaValidationIssue>
  ) => ReadonlyArray<string>;
};

type JsonObject = Record<string, unknown>;

/**
 * The instance path an interpreter location (`#/a/0`) names; `[]` for the
 * root. The interpreter encodes these pointers itself, so they always decode.
 */
const instancePath = (location: string): ReadonlyArray<PropertyKey> =>
  decodeJsonPointer(location.slice(1))!.map(part =>
    /^(?:0|[1-9]\d*)$/.test(part) ? Number(part) : part
  );

// The interpreter reports property names only inside its messages. A message
// that does not match leaves the issue at its location instead of failing.
const propertyNameFromError = (error: OutputUnit): string | undefined =>
  /^Property "([\s\S]*)" does not match additional properties schema\./.exec(error.error)?.[1];

const requiredNameFromError = (error: OutputUnit): string | undefined =>
  /required property "([\s\S]*)"/.exec(error.error)?.[1];

const hasSpecificChildError = (errors: ReadonlyArray<OutputUnit>, error: OutputUnit): boolean =>
  errors.some(
    candidate =>
      candidate !== error &&
      candidate.instanceLocation.startsWith(`${error.instanceLocation}/`) &&
      candidate.keyword !== 'additionalProperties'
  );

const mapValidationErrors = (
  errors: ReadonlyArray<OutputUnit>
): ReadonlyArray<JsonSchemaValidationIssue> => {
  const ignored = new Set<OutputUnit>();
  const unknownByLocation = new Map<string, Array<string>>();

  for (const [index, error] of errors.entries()) {
    if (error.keyword !== 'additionalProperties') {
      continue;
    }

    ignored.add(error);
    const key = propertyNameFromError(error);
    // The interpreter emits the failed child immediately after its wrapper.
    // A direct false child identifies authored additionalProperties:false;
    // schema-valued constraints keep their more specific child diagnostics.
    const child = errors[index + 1];

    if (key === undefined || child?.keyword !== 'false') {
      continue;
    }

    ignored.add(child);
    const keys = unknownByLocation.get(error.instanceLocation) ?? [];

    keys.push(key);
    unknownByLocation.set(error.instanceLocation, keys);
  }

  const issues: Array<JsonSchemaValidationIssue> = [];

  for (const [location, keys] of unknownByLocation) {
    issues.push({
      code: 'unrecognized_keys',
      keys,
      message: `Unknown key${keys.length === 1 ? '' : 's'}: ${keys.join(', ')}`,
      path: instancePath(location),
    });
  }

  for (const error of errors) {
    if (ignored.has(error)) {
      continue;
    }

    if (
      (error.keyword === 'properties' ||
        error.keyword === 'patternProperties' ||
        error.keyword === '$ref') &&
      hasSpecificChildError(errors, error)
    ) {
      continue;
    }

    const path = [...instancePath(error.instanceLocation)];
    const requiredName = error.keyword === 'required' ? requiredNameFromError(error) : undefined;

    if (requiredName !== undefined) {
      path.push(requiredName);
    }

    issues.push({ code: error.keyword, message: error.error, path });
  }

  return issues;
};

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

      const issues = mapValidationErrors(validation.errors);
      const messages = formatIssues(issues);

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

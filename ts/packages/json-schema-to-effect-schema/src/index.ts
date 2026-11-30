import type { Validator } from '@cfworker/json-schema';
import { createJsonSchemaValidator } from '@composio/json-schema-to-zod/validation';
import type { OutputUnit, SchemaDraft } from '@cfworker/json-schema';
import { Schema } from 'effect';

export type JsonSchemaValidationIssue = {
  readonly code: string;
  readonly keys?: ReadonlyArray<string>;
  readonly message: string;
  readonly path: ReadonlyArray<PropertyKey>;
};

export type JsonSchemaToEffectSchemaOptions = {
  readonly draft?: SchemaDraft;
  readonly formatIssues?: (
    issues: ReadonlyArray<JsonSchemaValidationIssue>
  ) => ReadonlyArray<string>;
};

type JsonObject = Record<string, unknown>;

const decodePointer = (pointer: string): ReadonlyArray<string> => {
  if (pointer === '#' || pointer === '') {
    return [];
  }

  const fragment = pointer.slice(1);
  return decodeURIComponent(fragment)
    .split('/')
    .slice(1)
    .map(part => part.replace(/~1/g, '/').replace(/~0/g, '~'));
};

const instancePath = (pointer: string): ReadonlyArray<PropertyKey> =>
  decodePointer(pointer).map(part => (/^(?:0|[1-9]\d*)$/.test(part) ? Number(part) : part));

const propertyNameFromError = (error: OutputUnit): string =>
  error.error.match(/^Property "([\s\S]*)" does not match additional properties schema\./)![1];

const requiredNameFromError = (error: OutputUnit): string =>
  error.error.match(/required property "([\s\S]*)"/)![1];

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
    const key = propertyNameFromError(error);
    // The interpreter emits the failed child immediately after its wrapper.
    // A direct false child identifies authored additionalProperties:false;
    // schema-valued constraints keep their more specific child diagnostics.
    const child = errors[index + 1]!;
    if (child.keyword === 'false') {
      ignored.add(child);
      const keys = unknownByLocation.get(error.instanceLocation) ?? [];
      keys.push(key);
      unknownByLocation.set(error.instanceLocation, keys);
      ignored.add(error);
    } else {
      ignored.add(error);
    }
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

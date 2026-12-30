import type { OutputUnit } from '@cfworker/json-schema';

import { decodeJsonPointer } from './json-pointer';

export type JsonSchemaValidationIssue = {
  readonly code: string;
  readonly keys?: ReadonlyArray<string>;
  readonly message: string;
  readonly path: ReadonlyArray<PropertyKey>;
};

/**
 * The path in `instance` an interpreter location (`#/a/0`) names; `[]` for the
 * root, and for a location that is not a pointer.
 */
const instancePath = (location: string, instance: unknown): ReadonlyArray<PropertyKey> => {
  let node = instance;

  return (decodeJsonPointer(location.slice(1)) ?? []).map(part => {
    const key = Array.isArray(node) ? Number(part) : part;

    const members: Record<PropertyKey, unknown> = Object(node);

    node = members[key];
    return key;
  });
};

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

/**
 * The interpreter's errors about `instance` as issues at the part they concern. Wrapper
 * errors give way to the specific failures below them, and unknown keys are
 * grouped per object. An invalid value always has at least one issue.
 */
export const validationIssues = (
  errors: ReadonlyArray<OutputUnit>,
  instance: unknown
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
      path: instancePath(location, instance),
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

    const path = [...instancePath(error.instanceLocation, instance)];
    const requiredName = error.keyword === 'required' ? requiredNameFromError(error) : undefined;

    if (requiredName !== undefined) {
      path.push(requiredName);
    }

    issues.push({ code: error.keyword, message: error.error, path });
  }

  if (errors.length > 0 && issues.length === 0) {
    const message = 'Input does not match the JSON schema.';

    return [{ code: 'schema', message, path: [] }];
  }

  return issues;
};

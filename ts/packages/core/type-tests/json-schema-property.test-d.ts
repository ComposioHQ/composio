import type { JSONSchemaProperty, Tool } from '../src';

const recursiveSchema: JSONSchemaProperty = {
  type: 'object',
  properties: {
    filters: {
      anyOf: [
        { type: 'string', enum: ['active', 'archived'] },
        {
          type: 'array',
          items: { type: 'integer', minimum: 1 },
        },
      ],
    },
  },
  additionalProperties: false,
  default: { filters: 'active' },
  'x-composio-metadata': { source: 'type-test' },
};

const defaultValue: unknown = recursiveSchema.default;
void defaultValue;

declare const tool: Tool;
const inputProperties: Record<string, JSONSchemaProperty | boolean> | undefined =
  tool.inputParameters?.properties;
void inputProperties;

const extensionType: JSONSchemaProperty = { type: 'file' };
void extensionType;

// @ts-expect-error a type name must still be a string
const invalidType: JSONSchemaProperty = { type: 5 };
void invalidType;

// @ts-expect-error recursive properties must contain JSON Schema nodes
const invalidProperty: JSONSchemaProperty = { properties: { query: 'string' } };
void invalidProperty;

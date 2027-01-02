import { z } from 'zod/v3';
import {
  ignoresJsonSchemaReferenceSiblings,
  isJsonSchemaKeywordActive,
  jsonSchemaDraft,
  schemaChildPosition,
} from '@composio/json-schema-to-zod/schema-policy';
import { CustomConnectionDataSchema } from './connectedAccountAuthStates.types';
import { TransformToolSchemaModifier } from './modifiers.types';
import { normalizeToolSchema } from '../utils/jsonSchema';
import { isPlainObject } from '../utils/modifiers/FileToolModifier.utils.neutral';

/**
 * Toolkit is the collection of tools,
 * A toolkit can be thought of as an app which provides a set of tools/actions/triggers.
 *
 * eg. Google Toolkit, which provides tools like Google Search, Google Maps, Google Translate, etc.
 */
export const ToolkitSchema = z.object({
  slug: z.string().describe('The slug of the toolkit'),
  name: z.string().describe('The name of the toolkit'),
  logo: z.string().describe('The logo of the toolkit').optional(),
});
export type Toolkit = z.infer<typeof ToolkitSchema>;

/** A JSON Schema type name. A name JSON Schema does not define is a type no value has. */
type JSONSchemaTypeName =
  'string' | 'number' | 'integer' | 'boolean' | 'object' | 'array' | 'null' | (string & {});

const JSONSchemaType = z.custom<JSONSchemaTypeName>(
  value => typeof value === 'string',
  'Expected a JSON Schema type name'
);

// JSON Schema property definition
export interface JSONSchemaProperty {
  [key: string]: unknown;
  type?: JSONSchemaTypeName | JSONSchemaTypeName[];
  description?: string;
  anyOf?: JSONSchemaValue[];
  oneOf?: JSONSchemaValue[];
  allOf?: JSONSchemaValue[];
  not?: JSONSchemaValue;
  title?: string;
  default?: unknown;
  nullable?: boolean;
  properties?: Record<string, JSONSchemaValue>;
  required?: string[];
  file_uploadable?: boolean;
  file_downloadable?: boolean;
  items?: JSONSchemaValue | JSONSchemaValue[];
  prefixItems?: JSONSchemaValue[];
  additionalItems?: JSONSchemaValue;
  enum?: unknown[];
  const?: unknown;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number | boolean;
  exclusiveMaximum?: number | boolean;
  multipleOf?: number;
  minLength?: number;
  maxLength?: number;
  pattern?: string;
  format?: string;
  minItems?: number;
  maxItems?: number;
  uniqueItems?: boolean;
  minProperties?: number;
  maxProperties?: number;
  patternProperties?: Record<string, JSONSchemaValue>;
  additionalProperties?: JSONSchemaValue;
  examples?: unknown[];
  readOnly?: boolean;
  writeOnly?: boolean;
  if?: JSONSchemaValue;
  then?: JSONSchemaValue;
  else?: JSONSchemaValue;
  $ref?: string;
  definitions?: Record<string, JSONSchemaValue>;
  $defs?: Record<string, JSONSchemaValue>;
}

export type JSONSchemaValue = boolean | JSONSchemaProperty;

const JSONSchemaValueSchema: z.ZodType<JSONSchemaValue> = z.lazy(() =>
  z.union([z.boolean(), JSONSchemaPropertySchema])
);

// Zod v3's object merger discards `__proto__`, including valid schema names.
// Parse map children independently and build own data properties for every key.
class JsonSchemaValueMap extends z.ZodType<Record<string, JSONSchemaValue>> {
  _parse(input: z.ParseInput): z.SyncParseReturnType<Record<string, JSONSchemaValue>> {
    const context = this._getOrReturnCtx(input);
    const prototype =
      context.parsedType === z.ZodParsedType.object
        ? Object.getPrototypeOf(context.data)
        : undefined;

    if (
      context.parsedType !== z.ZodParsedType.object ||
      (prototype !== Object.prototype && prototype !== null)
    ) {
      z.addIssueToContext(context, {
        code: z.ZodIssueCode.invalid_type,
        expected: z.ZodParsedType.object,
        received: context.parsedType,
        message: 'Expected a plain JSON Schema map object',
      });
      return z.INVALID;
    }

    const entries: [string, JSONSchemaValue][] = [];

    let failed = false;

    for (const [key, value] of Object.entries(context.data)) {
      const child = JSONSchemaValueSchema.safeParse(value, {
        path: [...context.path, key],
        errorMap: context.common.contextualErrorMap,
      });

      if (child.success) entries.push([key, child.data]);
      else {
        context.common.issues.push(...child.error.issues);
        failed = true;
      }
    }

    return failed ? z.INVALID : z.OK(Object.fromEntries(entries));
  }
}
const JSONSchemaValueMapSchema = new JsonSchemaValueMap({});

// Unknown schema annotations also pass through as own data, even when their
// name is `__proto__`. Known fields still use Zod's parsed results.
class JsonSchemaObject<Shape extends z.ZodRawShape> extends z.ZodObject<Shape, 'passthrough'> {
  _parse(input: z.ParseInput): z.ParseReturnType<this['_output']> {
    const preserve = (result: z.SyncParseReturnType<this['_output']>) => {
      if (result.status !== 'aborted' && Object.hasOwn(input.data, '__proto__')) {
        Object.defineProperty(result.value, '__proto__', {
          configurable: true,
          enumerable: true,
          writable: true,
          value: input.data.__proto__,
        });
      }

      return result;
    };

    // Older drafts put a boolean required on individual properties.
    if (
      input.data &&
      Object.hasOwn(input.data, 'required') &&
      typeof input.data.required === 'boolean'
    ) {
      const data = { ...input.data };

      delete data.required;
      input = { ...input, data };
    }

    const parsed = super._parse(input);

    return z.isAsync(parsed) ? parsed.then(preserve) : preserve(parsed);
  }
}
const jsonSchemaObject = <Shape extends z.ZodRawShape>(shape: Shape) =>
  new JsonSchemaObject(z.object(shape).passthrough()._def);

const propertyObject = jsonSchemaObject({
  type: z.union([JSONSchemaType, z.array(JSONSchemaType)]).optional(),
  description: z.string().optional(),
  anyOf: z.lazy(() => z.array(JSONSchemaValueSchema)).optional(),
  oneOf: z.lazy(() => z.array(JSONSchemaValueSchema)).optional(),
  allOf: z.lazy(() => z.array(JSONSchemaValueSchema)).optional(),
  not: JSONSchemaValueSchema.optional(),
  title: z.string().optional(),
  default: z.unknown().optional(),
  nullable: z.boolean().optional(),
  properties: JSONSchemaValueMapSchema.optional(),
  required: z.array(z.string()).optional(),
  file_uploadable: z.boolean().optional(),
  file_downloadable: z.boolean().optional(),
  items: z.lazy(() => z.union([JSONSchemaValueSchema, z.array(JSONSchemaValueSchema)])).optional(),
  prefixItems: z.lazy(() => z.array(JSONSchemaValueSchema)).optional(),
  additionalItems: JSONSchemaValueSchema.optional(),
  enum: z.array(z.unknown()).optional(),
  const: z.unknown().optional(),
  minimum: z.number().optional(),
  maximum: z.number().optional(),
  exclusiveMinimum: z.union([z.number(), z.boolean()]).optional(),
  exclusiveMaximum: z.union([z.number(), z.boolean()]).optional(),
  multipleOf: z.number().optional(),
  minLength: z.number().optional(),
  maxLength: z.number().optional(),
  pattern: z.string().optional(),
  format: z.string().optional(),
  minItems: z.number().optional(),
  maxItems: z.number().optional(),
  uniqueItems: z.boolean().optional(),
  minProperties: z.number().optional(),
  maxProperties: z.number().optional(),
  patternProperties: JSONSchemaValueMapSchema.optional(),
  additionalProperties: JSONSchemaValueSchema.optional(),
  examples: z.array(z.unknown()).optional(),
  readOnly: z.boolean().optional(),
  writeOnly: z.boolean().optional(),
  if: JSONSchemaValueSchema.optional(),
  then: JSONSchemaValueSchema.optional(),
  else: JSONSchemaValueSchema.optional(),
  $ref: z.string().optional(),
  definitions: JSONSchemaValueMapSchema.optional(),
  $defs: JSONSchemaValueMapSchema.optional(),
});

export const JSONSchemaPropertySchema: z.ZodType<JSONSchemaProperty> = propertyObject;

const parameterObject = jsonSchemaObject({
  type: z.literal('object'),
  anyOf: z.array(JSONSchemaValueSchema).optional(),
  oneOf: z.array(JSONSchemaValueSchema).optional(),
  allOf: z.array(JSONSchemaValueSchema).optional(),
  not: JSONSchemaValueSchema.optional(),
  properties: JSONSchemaValueMapSchema.optional(),
  required: z.array(z.string()).optional(),
  title: z.string().optional(),
  default: z.unknown().optional(),
  nullable: z.boolean().optional(),
  description: z.string().optional(),
  // Dynamic-key constraints the Composio API ships at the parameters root.
  // Both were previously lost on parse: `patternProperties` was stripped as an
  // unknown key, and a schema-valued `additionalProperties` was rejected
  // outright by the boolean-only schema. Omission still stays omission —
  // downstream converters, not the parser, decide the implicit policy.
  patternProperties: JSONSchemaValueMapSchema.optional(),
  additionalProperties: JSONSchemaValueSchema.optional(),
  // Definition blocks targeted by `$ref` pointers. The Composio API ships
  // these at the parameters root (e.g. `data` → `$ref` → `#/$defs/...`), but
  // because `z.object` strips unknown keys they were being dropped on parse —
  // leaving every nested `$ref` dangling and unresolvable downstream
  // (providers, file modifiers). `JSONSchemaPropertySchema` already accepts
  // both keywords; the parameters root must too.
  $defs: JSONSchemaValueMapSchema.optional(),
  definitions: JSONSchemaValueMapSchema.optional(),
});

// Preserve ignored data where possible, including definition blocks used by references.
const ParametersSchema = z.preprocess(source => {
  const draft = jsonSchemaDraft(source);
  const old = ignoresJsonSchemaReferenceSiblings(source);
  const fields: z.ZodRawShape = propertyObject.shape;

  return normalizeToolSchema(source, node => {
    // A definition in another dialect is data until a reference uses it, which fails later.
    const ignored =
      (old && typeof node.$ref === 'string') ||
      (node.$schema !== undefined && jsonSchemaDraft(node) !== draft);

    for (const [key, value] of Object.entries(node)) {
      const inactive =
        ignored ||
        !isJsonSchemaKeywordActive(key, draft) ||
        (draft === '2020-12' && key === 'items' && Array.isArray(value));

      if (!inactive || !Object.hasOwn(fields, key) || fields[key].safeParse(value).success)
        continue;

      // A reference can still target the valid entries of an ignored map.
      if (schemaChildPosition('schema', key, value) === 'schema-map' && isPlainObject(value))
        node[key] = Object.fromEntries(
          Object.entries(value).filter(
            ([, entry]) => JSONSchemaValueSchema.safeParse(entry).success
          )
        );
      else delete node[key];
    }
  });
}, parameterObject);

/**
 * Tool is a single action that can be performed by a toolkit.
 * Tool is simlar to an action that an app can perform.
 *
 * eg. Google Search, Google Maps, Google Translate, etc.
 */
export const ToolSchema = z.object({
  slug: z.string().describe('The slug of the tool. eg. "GOOGLE_SEARCH"'),
  name: z.string().describe(`The name of the tool. eg. "Google Search"`),
  description: z.string().optional().describe('The description of the tool'),
  inputParameters: ParametersSchema.optional().describe('The input parameters of the tool'),
  outputParameters: ParametersSchema.optional().describe('The output parameters of the tool'),
  tags: z.array(z.string()).describe('The tags of the tool. eg: Important').default([]).optional(),
  toolkit: ToolkitSchema.describe('The toolkit of the tool').optional(),
  version: z.string().describe('The version of the tool, e.g. "20250909_00"').optional(),
  isDeprecated: z.boolean().describe('Whether the tool is deprecated').optional(),
  availableVersions: z
    .array(z.string())
    .describe('Available versions of the tool.')
    .default([])
    .optional(),
  scopes: z.array(z.string()).describe('The scopes of the tool. eg: ["task:add"]').optional(),
  isNoAuth: z.boolean().describe('Do the tool support no auth?').optional(),
});
export type Tool = z.infer<typeof ToolSchema>;

/**
 * ToolListResponse Schema
 */
export const ToolListResponseSchema = z.object({
  items: z.array(ToolSchema),
  nextCursor: z.string().nullable().optional(),
  totalPages: z.number(),
});
export type ToolListResponse = z.infer<typeof ToolListResponseSchema>;

/**
 * Plain SDK level Tool List
 */
export type ToolList = Array<Tool>;

export const ToolkitLatestVersionSchema = z.literal('latest');
/**
 * latest toolkit version param
 */
export type ToolkitLatestVersion = z.infer<typeof ToolkitLatestVersionSchema>;

export const ToolkitVersionSchema = z.union([ToolkitLatestVersionSchema, z.string()]);
/**
 * Versioning a tool based on it's toolkit version, either 'latest' or actual tool version as string '20250902_00'
 * @example
 * 'latest'
 * '20250902_00'
 */
export type ToolkitVersion = z.infer<typeof ToolkitVersionSchema>;

export const ToolkitVersionsSchema = z.record(z.string(), ToolkitVersionSchema);
/**
 * Versioning multiple toolkits
 *  @example
 * { 'github': 'latest', 'slack': '20250902_00' }
 */
export type ToolkitVersions = Record<string, ToolkitVersion>;

export const ToolkitVersionParamSchema = z
  .union([ToolkitVersionsSchema, ToolkitLatestVersionSchema, z.undefined()])
  .describe('The versioning of the toolkits. eg: { "github": "latest", "slack": "20250902_00" }');
/**
 * Versioning a tool based on it's toolkit version
 * @example
 * ```json
 * { 'github': 'latest', 'slack': '20250902_00' }
 * ```
 */
export type ToolkitVersionParam = z.infer<typeof ToolkitVersionParamSchema>;

export const ToolListParamsSchema = z.object({
  tools: z.array(z.string()).optional(),
  toolkits: z.array(z.string()).optional(),
  scopes: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  limit: z.number().optional(),
  search: z.string().optional(),
  authConfigIds: z.array(z.string()).optional(),
  important: z.boolean().optional(),
});

type BaseParams = {
  limit?: number;
  search?: string;
  scopes?: string[];
  tags?: string[];
};

// tools only
type ToolsOnlyParams = {
  tools: string[];
  toolkits?: never;
  scopes?: never;
  search?: never;
  tags?: never;
};
// toolkits only
type ToolkitsOnlyParams = {
  toolkits: string[];
  tools?: never;
  scopes?: never;
  important?: boolean;
} & Pick<BaseParams, 'limit' | 'search' | 'tags'>;

// toolkit + scopes (single toolkit only)
type ToolkitScopeOnlyParams = {
  toolkits: [string];
  tools?: never;
  scopes: string[];
  important?: boolean;
} & Pick<BaseParams, 'limit' | 'search' | 'tags'>;

// tags only
type TagsOnlyParams = {
  toolkits?: string[];
  tags: string[];
  tools?: never;
  search?: never;
} & Pick<BaseParams, 'limit'>;

// search only
type SearchOnlyParams = {
  search: string;
  tools?: never;
  toolkits?: never;
  scopes?: never;
  limit?: never;
  tags?: never;
};

// tools by auth config ids only
type AuthConfigIdsOnlyParams = {
  authConfigIds: string[];
  tools?: never;
  toolkits?: never;
} & Pick<BaseParams, 'limit' | 'search' | 'tags'>;
/**
 * ToolListParams is the parameters for the list of tools.
 * You must provide either tools or toolkits, but not both.
 */
export type ToolListParams =
  | ToolsOnlyParams
  | ToolkitsOnlyParams
  | ToolkitScopeOnlyParams
  | SearchOnlyParams
  | TagsOnlyParams
  | AuthConfigIdsOnlyParams;

/**
 * CustomAuthParams is the parameters for the custom authentication.
 */
export const CustomAuthParamsSchema = z.object({
  baseURL: z.string().optional(),
  body: z.record(z.string(), z.unknown()).optional(),
  parameters: z.array(
    z.object({
      in: z.enum(['query', 'header']),
      name: z.string(),
      value: z.union([z.string(), z.number()]),
    })
  ),
});
export type CustomAuthParams = z.infer<typeof CustomAuthParamsSchema>;

/**
 * Parameters for tool execution.
 *
 * @property {boolean} [allowTracing] - Enable tracing for this tool execution
 * @property {string} [connectedAccountId] - Connected account ID, or `instant_account` to explicitly use the Composio Instant account
 * @property {CustomAuthParams} [customAuthParams] - Custom authentication parameters
 * @property {CustomConnectionData} [customConnectionData] - Custom connection data (takes priority over customAuthParams)
 * @property {Record<string, unknown>} [arguments] - The arguments to pass to the tool
 * @property {string} [userId] - The user ID to execute the tool for (required for no-auth apps)
 * @property {string} [version] - The specific version of the tool to execute (e.g., "20250909_00" or "latest")
 * @property {boolean} [dangerouslySkipVersionCheck] - Skip version validation when using "latest" version.
 *   **Warning:** This may cause unexpected behavior when new toolkit versions are released.
 *   Only use this if you understand the risks. Recommended alternatives:
 *   - Specify a concrete version in the `version` parameter
 *   - Configure toolkit versions at SDK initialization level
 *   - Set toolkit version via environment variable (COMPOSIO_TOOLKIT_VERSION_<TOOLKIT_SLUG>)
 * @property {string} [text] - Additional text input for the tool
 *
 * @example Recommended: Execute with a specific version
 * ```typescript
 * const params: ToolExecuteParams = {
 *   userId: 'default',
 *   version: '20250909_00',
 *   arguments: { owner: 'composio', repo: 'sdk' }
 * };
 * ```
 *
 * @example With dangerouslySkipVersionCheck (use with caution)
 * ```typescript
 * const params: ToolExecuteParams = {
 *   userId: 'default',
 *   dangerouslySkipVersionCheck: true,
 *   arguments: { userId: 'pg' }
 * };
 * ```
 */
export const ToolExecuteParamsSchema = z.object({
  allowTracing: z.boolean().optional(),
  connectedAccountId: z.string().optional(),
  customAuthParams: CustomAuthParamsSchema.optional(),
  customConnectionData: CustomConnectionDataSchema.optional(),
  arguments: z.record(z.string(), z.unknown()).optional(),
  userId: z.string().optional(),
  version: z.union([z.literal('latest'), z.string()]).optional(),
  dangerouslySkipVersionCheck: z.boolean().optional(),
  text: z.string().optional(),
});
export type ToolExecuteParams = z.infer<typeof ToolExecuteParamsSchema>;

export const ToolExecuteMetaParamsSchema = z.object({
  sessionId: z.string(),
  arguments: z.record(z.string(), z.unknown()).optional(),
});
export type ToolExecuteMetaParams = z.infer<typeof ToolExecuteMetaParamsSchema>;

/**
 * ToolResponse Schema
 */
export const ToolExecuteResponseSchema = z.object({
  data: z.record(z.string(), z.unknown()),
  error: z.string().nullable(),
  successful: z.boolean(),
  logId: z.string().optional(),
  sessionInfo: z.unknown().optional(),
  /** Actual Instant usage charge when the Session opts into returning it. */
  instantCharge: z.unknown().optional(),
});
export type ToolExecuteResponse = z.infer<typeof ToolExecuteResponseSchema>;

export const ToolProxyParamsSchema = z.object({
  endpoint: z.string(),
  method: z.enum(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']),
  body: z.unknown().optional(),
  parameters: z
    .array(
      z.object({
        in: z.enum(['query', 'header']),
        name: z.string(),
        value: z.union([z.string(), z.number()]),
      })
    )
    .optional(),
  connectedAccountId: z.string().optional(),
  /**
   * The user the connected account belongs to. Projects with 2FA enabled check it
   * against the connected account, and require it for orgs created on or after
   */
  userId: z.string().optional(),
  /**
   * @deprecated
   */
  customConnectionData: CustomConnectionDataSchema.describe(
    'DEPRECATED: This field is deprecated and will be removed in the future.'
  ).optional(),
});
export type ToolProxyParams = z.infer<typeof ToolProxyParamsSchema>;

export type SchemaModifierOptions = {
  modifySchema: TransformToolSchemaModifier;
};

/**
 * Options for retrieving tools from Composio API
 */
export type ToolRetrievalOptions = {
  /**
   * Optional function to transform the tool schema after retrieval
   */
  modifySchema?: TransformToolSchemaModifier;

  /**
   * Override the toolkit version for tool retrieval.
   * Takes precedence over SDK-level toolkitVersions.
   *
   * @example Override with specific version
   * ```typescript
   * const tool = await tools.getRawComposioToolBySlug('GITHUB_CREATE_AN_ISSUE', {
   *   version: '20250909_00'
   * });
   * ```
   * ```
   */
  version?: ToolkitVersion;
};

import { APIError, type APIErrorBody } from '@composio/client';
import { ComposioError, ComposioErrorOptions } from './ComposioError';
import { ComposioConnectedAccountNotFoundError } from './ConnectedAccountsErrors';
import { getRetryAfterSeconds, isRateLimitResponse } from '../utils/rateLimit';
import {
  apiErrorSuggestedFixes,
  sanitizeApiErrorText,
  withApiErrorMessage,
} from './apiErrorDetails';

export const ToolErrorCodes = {
  TOOLSET_NOT_DEFINED: 'TOOLSET_NOT_DEFINED',
  TOOL_NOT_FOUND: 'TOOL_NOT_FOUND',
  TOOL_FETCH_ERROR: 'TOOL_FETCH_ERROR',
  TOOL_SCHEMA_INVALID: 'TOOL_SCHEMA_INVALID',
  INVALID_MODIFIER: 'INVALID_MODIFIER',
  TOOL_EXECUTION_ERROR: 'TOOL_EXECUTION_ERROR',
  INVALID_TOOL_ARGUMENTS: 'INVALID_TOOL_ARGUMENTS',
  INVALID_EXECUTE_FUNCTION: 'INVALID_EXECUTE_FUNCTION',
  GLOBAL_EXECUTE_TOOL_FN_NOT_SET: 'GLOBAL_EXECUTE_TOOL_FN_NOT_SET',
  TOOL_VERSION_REQUIRED: 'TOOL_VERSION_REQUIRED',
} as const;

export class ComposioProviderNotDefinedError extends ComposioError {
  constructor(
    message: string = 'Provider not defined',
    options: Omit<ComposioErrorOptions, 'code'> = {}
  ) {
    super(message, {
      ...options,
      code: ToolErrorCodes.TOOLSET_NOT_DEFINED,
      possibleFixes: options.possibleFixes || [
        'Ensure that the provider is defined in the Composio project and passed into the tool instance',
      ],
    });
    this.name = 'ComposioProviderNotDefinedError';
  }
}

export class ComposioToolNotFoundError extends ComposioError {
  constructor(
    message: string = 'Tool not found',
    options: Omit<ComposioErrorOptions, 'code' | 'statusCode'> = {}
  ) {
    super(message, {
      ...options,
      code: ToolErrorCodes.TOOL_NOT_FOUND,
      possibleFixes: options.possibleFixes || [
        'Ensure the tool slug is correct and exists in the Composio project',
      ],
    });
    this.name = 'ComposioToolNotFoundError';
  }
}

/**
 * Error thrown when a tool schema could not be fetched for a reason other than
 * the tool not existing (for example an invalid API key, a server error, or a
 * network failure). The underlying client error is preserved as `cause`.
 */
export class ComposioToolFetchError extends ComposioError {
  constructor(
    message: string = 'Failed to fetch tool',
    options: Omit<ComposioErrorOptions, 'code'> = {}
  ) {
    super(message, {
      ...options,
      code: ToolErrorCodes.TOOL_FETCH_ERROR,
      possibleFixes: options.possibleFixes || [
        'Ensure the tool slug is valid',
        'Ensure you are using the correct API key',
        'Ensure you are using the correct API endpoint / Base URL and it is working',
      ],
    });
    this.name = 'ComposioToolFetchError';
  }
}

/**
 * Error thrown when a tool was retrieved but its declared parameters cannot be
 * parsed, so the tool cannot be offered. Distinct from
 * `ComposioToolNotFoundError`: the tool exists, its schema is what is broken,
 * and a caller that treats `TOOL_NOT_FOUND` as "no such tool" would otherwise
 * report a real tool as missing.
 */
export class ComposioToolSchemaInvalidError extends ComposioError {
  constructor(
    message: string = 'Tool schema is invalid',
    options: Omit<ComposioErrorOptions, 'code' | 'statusCode'> = {}
  ) {
    super(message, {
      ...options,
      code: ToolErrorCodes.TOOL_SCHEMA_INVALID,
      possibleFixes: options.possibleFixes || [
        'The tool exists but its declared input schema could not be parsed',
        'Report the tool slug to Composio so the schema can be corrected',
      ],
    });
    this.name = 'ComposioToolSchemaInvalidError';
  }
}

/** Error options for a 429. Leaves out an unknown wait, as `ComposioError` does for unset fields. */
const rateLimitOptions = (cause: APIError, meta: Record<string, unknown>) => {
  const retryAfterSeconds = getRetryAfterSeconds(cause);

  return {
    retryAfterSeconds,
    cause,
    statusCode: 429,
    meta: retryAfterSeconds === undefined ? meta : { ...meta, retryAfterSeconds },
    possibleFixes: apiErrorSuggestedFixes(cause.details) ?? [
      retryAfterSeconds === undefined
        ? 'Wait before retrying'
        : `Wait ${Math.ceil(retryAfterSeconds)} seconds, then retry`,
      'Reduce how many requests your organization sends per minute',
    ],
  };
};

/**
 * A tool schema fetch rejected with a 429. It is a `ComposioToolFetchError`, so existing handlers
 * still catch it. Use `isComposioRateLimitError` to catch rate limits from fetching and executing.
 */
export class ComposioToolFetchRateLimitError extends ComposioToolFetchError {
  /** How long the API asked to wait, when the response said. */
  declare public readonly retryAfterSeconds?: number;

  constructor(message: string, cause: APIError, meta: Record<string, unknown> = {}) {
    const { retryAfterSeconds, ...options } = rateLimitOptions(cause, meta);

    super(message, options);

    if (retryAfterSeconds !== undefined) {
      this.retryAfterSeconds = retryAfterSeconds;
    }

    this.name = 'ComposioToolFetchRateLimitError';
  }
}

export class ComposioInvalidModifierError extends ComposioError {
  constructor(
    message: string = 'Invalid modifier',
    options: Omit<ComposioErrorOptions, 'code'> = {}
  ) {
    super(message, {
      ...options,
      code: ToolErrorCodes.INVALID_MODIFIER,
      possibleFixes: options.possibleFixes || [
        'Ensure the modifier is a function and returns a valid result',
      ],
    });
    this.name = 'ComposioInvalidModifierError';
  }
}

/** Options for a `ComposioToolExecutionError`. */
export type ComposioToolExecutionErrorOptions = ComposioErrorOptions;

export class ComposioToolExecutionError extends ComposioError {
  constructor(
    message: string = 'Tool execution error',
    options: ComposioToolExecutionErrorOptions = {}
  ) {
    super(message, {
      ...options,
      code: options.code || ToolErrorCodes.TOOL_EXECUTION_ERROR,
      cause: options.cause,
      possibleFixes: options.possibleFixes || [
        'Ensure the tool is correctly configured and the input is valid',
        'Ensure the userId is correct and has an active connected account for the user in case of non NoAuth toolkits',
      ],
    });

    this.name = 'ComposioToolExecutionError';
  }
}

/**
 * A tool execution rejected with a 429. It is a `ComposioToolExecutionError`, so existing handlers
 * still catch it. Use `isComposioRateLimitError` to catch rate limits from fetching and executing.
 */
export class ComposioToolExecutionRateLimitError extends ComposioToolExecutionError {
  /** How long the API asked to wait, when the response said. */
  declare public readonly retryAfterSeconds?: number;

  constructor(message: string, cause: APIError, meta: Record<string, unknown> = {}) {
    const { retryAfterSeconds, ...options } = rateLimitOptions(cause, meta);

    super(message, options);

    if (retryAfterSeconds !== undefined) {
      this.retryAfterSeconds = retryAfterSeconds;
    }

    this.name = 'ComposioToolExecutionRateLimitError';
  }
}

/** Whether an error from fetching or executing a tool is the API rejecting the request with a 429. */
export function isComposioRateLimitError(
  error: unknown
): error is ComposioToolFetchRateLimitError | ComposioToolExecutionRateLimitError {
  return (
    error instanceof ComposioToolFetchRateLimitError ||
    error instanceof ComposioToolExecutionRateLimitError
  );
}

export class ComposioInvalidToolArgumentsError extends ComposioError {
  constructor(
    message: string = 'Invalid tool arguments',
    options: Omit<ComposioErrorOptions, 'code'> = {}
  ) {
    super(message, {
      ...options,
      code: ToolErrorCodes.INVALID_TOOL_ARGUMENTS,
      possibleFixes: options.possibleFixes || [
        'Tool arguments must be a JSON object (or a string that parses to one)',
        'If a model emitted the arguments as a string, ensure it is valid JSON',
      ],
    });
    this.name = 'ComposioInvalidToolArgumentsError';
  }
}

export class ComposioInvalidExecuteFunctionError extends ComposioError {
  constructor(
    message: string = 'Invalid execute function',
    options: Omit<ComposioErrorOptions, 'code'> = {}
  ) {
    super(message, {
      ...options,
      code: ToolErrorCodes.INVALID_EXECUTE_FUNCTION,
      possibleFixes: options.possibleFixes || [
        'Ensure the execute function is a valid function and returns a valid result',
      ],
    });
    this.name = 'ComposioInvalidExecuteFunctionError';
  }
}

export class ComposioGlobalExecuteToolFnNotSetError extends ComposioError {
  constructor(
    message: string = 'Global execute tool function not set',
    options: Omit<ComposioErrorOptions, 'code'> = {}
  ) {
    super(message, {
      ...options,
      code: ToolErrorCodes.GLOBAL_EXECUTE_TOOL_FN_NOT_SET,
      possibleFixes: options.possibleFixes || [
        'Ensure the global execute tool function is set in the provider',
      ],
    });
    this.name = 'ComposioGlobalExecuteToolFnNotSetError';
  }
}

/**
 * Error thrown when toolkit version is not specified for manual tool execution.
 *
 * This error is thrown when attempting to execute a tool manually (via `tools.execute()`)
 * and the resolved version is "latest" without `dangerouslySkipVersionCheck` set to true.
 *
 * **Why this error exists:**
 * Using "latest" version in manual execution can lead to unexpected behavior when new
 * toolkit versions are released, potentially breaking your application. For production
 * use, it's recommended to pin specific toolkit versions.
 *
 * **How to fix:**
 * 1. Specify a concrete version in the execute call
 * 2. Configure toolkit versions at SDK initialization
 * 3. Set toolkit version via environment variable
 * 4. Use dangerouslySkipVersionCheck (not recommended for production)
 *
 * @example ❌ This will throw ComposioToolVersionRequiredError if toolkitVersions is 'latest'
 * ```typescript
 * await composio.tools.execute('GITHUB_GET_REPOS', {
 *   userId: 'default',
 *   arguments: { owner: 'composio' }
 * });
 * ```
 *
 * @example ✅ Fix 1: Pass specific version in execute call
 * ```typescript
 * await composio.tools.execute('GITHUB_GET_REPOS', {
 *   userId: 'default',
 *   version: '20250909_00',
 *   arguments: { owner: 'composio' }
 * });
 * ```
 *
 * @example ✅ Fix 2: Configure toolkit versions at SDK level
 * ```typescript
 * const composio = new Composio({
 *   toolkitVersions: { github: '20250909_00' }
 * });
 * await composio.tools.execute('GITHUB_GET_REPOS', {
 *   userId: 'default',
 *   arguments: { owner: 'composio' }
 * });
 * ```
 *
 * @example ✅ Fix 3: Use environment variable
 * ```typescript
 * // Set: COMPOSIO_TOOLKIT_VERSION_GITHUB=20250909_00
 * await composio.tools.execute('GITHUB_GET_REPOS', {
 *   userId: 'default',
 *   arguments: { owner: 'composio' }
 * });
 * ```
 *
 * @example ⚠️ Fix 4: Skip version check (not recommended for production)
 * ```typescript
 * await composio.tools.execute('GITHUB_GET_REPOS', {
 *   userId: 'default',
 *   dangerouslySkipVersionCheck: true,
 *   arguments: { owner: 'composio' }
 * });
 * ```
 */
export class ComposioToolVersionRequiredError extends ComposioError {
  constructor(
    message: string = 'Toolkit version not specified. For manual execution of the tool please pass a specific toolkit version',
    options: Omit<ComposioErrorOptions, 'code'> = {}
  ) {
    super(message, {
      ...options,
      code: ToolErrorCodes.TOOL_VERSION_REQUIRED,
      possibleFixes: options.possibleFixes || [
        'Pass the toolkit version as a parameter to the execute function ("latest" is not supported in manual execution)',
        'Set the toolkit versions in the Composio config (toolkitVersions: { <toolkit-slug>: "<toolkit-version>" })',
        'Set the toolkit version in the environment variable (COMPOSIO_TOOLKIT_VERSION_<TOOLKIT_SLUG>)',
        'Set dangerouslySkipVersionCheck to true (this might cause unexpected behavior when new versions of the tools are released)',
      ],
    });
    this.name = 'ComposioToolVersionRequiredError';
  }
}
/** The error envelope of a Composio API error response, as `@composio/client` validates it. */
export type ComposioAPIServerErrorBody = APIErrorBody;

type APIErrorDetails = NonNullable<APIError['details']>;

// Map of error codes to their corresponding error constructors
const ERROR_CODE_HANDLERS = new Map<
  number,
  (details: APIErrorDetails, cause: APIError) => ComposioError
>([
  [
    1803,
    (details, cause) =>
      new ComposioConnectedAccountNotFoundError(
        sanitizeApiErrorText(details.message || 'An error occurred'),
        {
          cause,
          statusCode: cause.status,
          possibleFixes: apiErrorSuggestedFixes(details),
        }
      ),
  ],
  // Add more error code handlers here as needed
]);

/** What to try when the API rejected an execution without a `suggested_fix`, by HTTP status. */
const fallbackExecutionFixes = (status: number | undefined): string[] => {
  if (status === 401) {
    return ['Ensure you are using a valid Composio API key for this project'];
  }

  if (status === 402) {
    return ['Check the plan and billing limits of your Composio organization'];
  }

  if (status === 403) {
    return ['Ensure your API key and the connected account are allowed to run this tool'];
  }

  if (status === 410) {
    return ['The tool or the resource it acts on is no longer available; see the error message'];
  }

  if (status !== undefined && status >= 500) {
    return [
      'The Composio API failed to process the request; retry later',
      'If it keeps failing, contact Composio support with the request id',
    ];
  }

  return ['Ensure the tool slug is correct and the input arguments for the tool is valid'];
};

export const handleToolExecutionError = (tool: string, actualError: Error): ComposioError => {
  // Already an SDK error, including a caller cancellation: keep its type.
  if (actualError instanceof ComposioError) {
    return actualError;
  }

  const apiError = actualError instanceof APIError ? actualError : undefined;
  const details = apiError?.details;

  // Handle specific API error codes
  if (apiError && details && ERROR_CODE_HANDLERS.has(details.code)) {
    return ERROR_CODE_HANDLERS.get(details.code)!(details, apiError);
  }

  if (isRateLimitResponse(actualError)) {
    return new ComposioToolExecutionRateLimitError(
      withApiErrorMessage(`Rate limited while executing the tool ${tool}`, actualError.details),
      actualError,
      { slug: tool }
    );
  }

  // Keep the reason of a failure that never reached the API (timeout,
  // connection error, a non-API throw). An HTTP response without the error
  // envelope keeps the tool context alone, as its raw body is unvalidated.
  const originalMessage = apiError?.status === undefined ? actualError.message : undefined;

  // Default error for all other cases. `statusCode`, `requestId` and `apiErrorCode`
  // come from the APIError cause.
  return new ComposioToolExecutionError(
    withApiErrorMessage(`Error executing the tool ${tool}`, details, originalMessage),
    {
      cause: actualError,
      possibleFixes: apiErrorSuggestedFixes(details) ?? fallbackExecutionFixes(apiError?.status),
    }
  );
};

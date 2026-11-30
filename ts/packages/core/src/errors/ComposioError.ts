/**
 * @fileoverview Error class for Composio.
 *
 * This error class is used to create custom errors for Composio.
 * It extends the built-in Error class and adds additional properties for code, status code, cause, meta, and possible fixes.
 *
 * @author Musthaq Ahamad <musthaq@composio.dev>
 * @module errors/ComposioError
 * @see {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Error}
 */
import { describeThrown } from '../utils/userCallback';
import pc from 'picocolors';
import { ZodError } from 'zod/v3';
import { APIError } from '@composio/client';
import logger from '../utils/logger';
import { sanitizeApiErrorText } from './apiErrorDetails';

/**
 * Options for error handling
 */
export interface ErrorHandleOptions {
  /** Whether to include the stack trace in the output */
  includeStack?: boolean;
  /** @deprecated Use ComposioError.handleAndThrow() instead. This option will be removed in a future version. */
  exitProcess?: boolean;
  /** @deprecated This option is no longer used. */
  exitCode?: number;
}

/**
 * Options for creating a ComposioError
 */
export type ComposioErrorOptions = {
  /** Error code for categorizing errors */
  code?: string;
  /** HTTP status code associated with the error. Defaults to the status of an `APIError` cause. */
  statusCode?: number;
  /** Request id the API assigned. Defaults to the request id of an `APIError` cause. */
  requestId?: string;
  /** Numeric `error.code` of a Composio API error response. Defaults to the code of an `APIError` cause. */
  apiErrorCode?: number;
  /** The underlying cause of the error */
  cause?: unknown;
  /** Additional metadata associated with the error */
  meta?: Record<string, unknown>;
  /** Suggested fixes for the error */
  possibleFixes?: string[];
  /** Custom stack trace */
  stack?: string;
};

/**
 * Structure containing the error data used for formatting
 * @private
 */
interface ErrorFormatData {
  name: string;
  message: string;
  code?: string;
  statusCode?: number;
  apiErrorCode?: number;
  cause?: string;
  meta?: Record<string, unknown>;
  possibleFixes?: string[];
  stack?: string[];
}

/**
 * Base error class for all Composio errors
 */
export class ComposioError extends Error {
  /** @readonly Error name */
  public name = 'ComposioError';
  public code?: string;
  public possibleFixes?: string[];
  /** @deprecated The SDK no longer assigns it; always `undefined`. */
  public errorId?: string;
  /** HTTP status of the response behind the error, when there was one. */
  declare public readonly statusCode?: number;
  /** Request id the Composio API assigned to the request behind the error, when it sent one. */
  declare public readonly requestId?: string;
  /** Numeric `error.code` the Composio API sent, when the response carried one. */
  declare public readonly apiErrorCode?: number;
  /** Additional metadata associated with the error. */
  declare public readonly meta?: Record<string, unknown>;

  /**
   * Creates a new ComposioError
   * @param message Error message
   * @param options Additional error options
   */
  constructor(message: string, options: ComposioErrorOptions = {}) {
    super(message);

    // Captures stack trace excluding the constructor frame first
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }

    // Transport metadata: explicit options win, otherwise read it from an API error cause
    const apiCause = options.cause instanceof APIError ? options.cause : undefined;
    const statusCode = options.statusCode ?? apiCause?.status;
    const requestId = options.requestId ?? apiCause?.requestId;
    const apiErrorCode = options.apiErrorCode ?? apiCause?.details?.code;

    this.code = `TS-SDK::${options.code}`;
    // format the possible fixes
    this.possibleFixes = options.possibleFixes;

    // Only define properties that have values to avoid showing undefined in error display
    // Node.js by default shows all the properties of the error object, so we are doing it conditionally
    this.definePropertyIfExists('statusCode', statusCode);
    this.definePropertyIfExists('requestId', requestId);
    this.definePropertyIfExists('apiErrorCode', apiErrorCode);
    this.definePropertyIfExists('cause', options.cause);

    const combinedStack =
      options.cause instanceof Error
        ? ComposioError.combineStackTraces(options.cause.stack, this.stack)
        : (options.stack ?? this.stack);
    this.definePropertyIfExists('stack', combinedStack);

    if (options.meta && Object.keys(options.meta).length > 0) {
      this.definePropertyIfExists('meta', options.meta);
    }
  }

  /**
   * Helper method to define a property only if it has a value
   * @param propertyName Name of the property to define
   * @param value Value to assign to the property
   * @private
   */
  private definePropertyIfExists(propertyName: string, value: unknown): void {
    if (value !== undefined) {
      Object.defineProperty(this, propertyName, {
        value,
        enumerable: true,
        writable: false,
        configurable: true,
      });
    }
  }

  /**
   * Helper method to combine stack traces when wrapping errors
   * This ensures the full call chain is preserved
   * @param originalStack The stack of the error being wrapped
   * @param currentStack The stack of the wrapper error
   * @returns Combined stack trace
   * @private
   */
  private static combineStackTraces(
    originalStack?: string,
    currentStack?: string
  ): string | undefined {
    if (!originalStack) return currentStack;
    if (!currentStack) return originalStack;

    const currentHeader = currentStack.split('\n')[0];
    const originalStackBody = originalStack.split('\n').slice(1).join('\n');

    return `${currentHeader}\n${currentStack.split('\n').slice(1).join('\n')}\n\nCaused by:\n${originalStackBody}`;
  }

  /**
   * Extract and normalize error data for formatting
   * @param includeStack Whether to include stack trace information
   * @returns Structured error data for formatting
   * @private
   */
  private getErrorData(includeStack = false): ErrorFormatData {
    const data: ErrorFormatData = {
      name: this.name,
      message: this.message,
    };

    const { cause, code, stack, statusCode, apiErrorCode, meta, possibleFixes } = this;

    // Format cause properly if it exists. An API cause is server-controlled text.
    if (cause !== undefined) {
      const rawCause = cause;
      data.cause =
        rawCause instanceof APIError
          ? sanitizeApiErrorText(rawCause.message)
          : rawCause instanceof Error
            ? rawCause.message
            : sanitizeApiErrorText(describeThrown(rawCause));
    }

    // Add code if exists
    if (code) {
      data.code = code;
    }

    // Add status code if exists
    if (statusCode !== undefined) {
      data.statusCode = statusCode;
    }

    // Add the API's numeric error code if exists
    if (apiErrorCode !== undefined) {
      data.apiErrorCode = apiErrorCode;
    }

    // Add meta if exists
    if (meta) {
      data.meta = meta;
    }

    // Add possible fixes if exists
    if (possibleFixes) {
      data.possibleFixes = possibleFixes;
    }

    // Add stack trace if requested
    if (includeStack && stack) {
      if (stack.includes('Caused by:')) {
        const [currentStack, causeStack] = stack.split('Caused by:');
        data.stack = [
          ...currentStack.split('\n').slice(1),
          'Caused by:',
          ...causeStack.split('\n'),
        ];
      } else {
        data.stack = stack.split('\n').slice(1);
      }
    }

    return data;
  }

  /**
   * Prints a user-friendly, colorful representation of the error to the logger
   * @param includeStack Whether to include the stack trace in the output (default: false)
   */
  prettyPrint(includeStack = false): void {
    const data = this.getErrorData(includeStack);

    let output =
      '\n' + pc.bgRed(pc.white(pc.bold(' ERROR '))) + ' ' + pc.white(pc.bold(data.message)) + '\n';

    if (data.code) {
      output += pc.yellow(`Error Code: ${data.code}`) + '\n';
    }

    if (data.statusCode !== undefined) {
      output += pc.yellow(`Status: ${data.statusCode}`) + '\n';
    }

    if (data.apiErrorCode !== undefined) {
      output += pc.yellow(`API Error Code: ${data.apiErrorCode}`) + '\n';
    }

    if (data.cause) {
      output += pc.gray('Reason:') + '\n';
      output += '  ' + pc.white(data.cause) + '\n';
    }

    if (data.meta) {
      output += pc.gray('Additional Information:') + '\n';
      output += '  ' + pc.white(JSON.stringify(data.meta, null, 2).replace(/\n/g, '\n  ')) + '\n';
    }

    if (data.possibleFixes?.length) {
      output += '\n' + pc.cyan(pc.bold('Try the following:')) + '\n';
      const fixes = data.possibleFixes?.map((fix, index) => ` ${index + 1}. ` + pc.white(fix));
      output += fixes?.join('\n') + '\n';
    }

    if (data.stack?.length) {
      output += '\n' + pc.gray('Stack Trace:') + '\n';
      output += pc.gray(data.stack.join('\n')) + '\n';
    }

    output += '\n'; // Add a trailing empty line

    logger.error(output);
  }

  /**
   * Static factory method to create and pretty print an error in one step
   * @param message Error message
   * @param options Error options
   * @param includeStack Whether to include the stack trace in the output
   * @returns The created error instance
   */
  static createAndPrint(
    message: string,
    options: ComposioErrorOptions = {},
    includeStack = false
  ): ComposioError {
    const error = new ComposioError(message, options);
    error.prettyPrint(includeStack);
    return error;
  }

  /**
   * Utility function to handle errors in a consistent way
   * This properly displays the error without throwing
   * @param error The error to handle
   * @param options Options for error handling
   */
  static handle(error: unknown, options: ErrorHandleOptions = {}): void {
    const { includeStack = false, exitProcess = false } = options;

    if (error instanceof ComposioError) {
      // For Composio errors, use pretty printing
      error.prettyPrint(includeStack);
    } else if (error instanceof ZodError) {
      // For Zod errors, create a specialized formatted output
      this.handleZodError(error, includeStack);
    } else if (error instanceof Error) {
      // For standard errors, create a basic formatted output
      this.handleStandardError(error, includeStack);
    } else {
      // For unknown errors
      this.handleUnknownError(error);
    }

    // @deprecated - exitProcess is deprecated, use handleAndThrow() instead
    if (exitProcess) {
      this.throwError(error);
    }
  }

  /**
   * Utility function to handle errors and then throw them
   * This properly displays the error and then throws it, allowing callers to catch it.
   * Use this for fatal errors that should stop execution.
   * @param error The error to handle and throw
   * @param includeStack Whether to include the stack trace in the output
   * @throws ComposioError - Always throws after displaying the error
   */
  static handleAndThrow(error: unknown, includeStack = false): never {
    this.handle(error, { includeStack });
    this.throwError(error);
  }

  /**
   * Helper method to throw an error as a ComposioError
   * @param error The error to throw
   * @private
   */
  private static throwError(error: unknown): never {
    if (error instanceof ComposioError) {
      throw error;
    } else if (error instanceof Error) {
      throw new ComposioError(error.message, { cause: error });
    } else {
      throw new ComposioError(String(error));
    }
  }

  /**
   * Helper method to handle Zod validation errors
   * @param error The Zod error to handle
   * @param includeStack Whether to include the stack trace
   * @private
   */
  private static handleZodError(error: ZodError, includeStack: boolean): void {
    logger.error(
      '\n' + pc.bgRed(pc.white(pc.bold(' ERROR '))) + ' ' + pc.white(pc.bold(error.message))
    );

    // print the invalid parameters
    logger.error(pc.gray('Invalid parameters:'));
    error.errors.forEach(err => {
      logger.error(pc.yellow(err.path.join('.')) + ' ' + pc.white(err.message));
    });

    logger.error(pc.gray('Expected parameters:'));
    error.errors.forEach(err => {
      logger.error(pc.yellow(err.path.join('.')) + ' ' + pc.white(err.message));
    });

    if (includeStack) {
      logger.error('\n' + pc.gray('Validation Errors:'));
      error.errors.forEach(err => {
        const path = err.path.join('.');
        logger.error(pc.gray('  • ') + pc.yellow(path ? `${path}: ` : '') + pc.white(err.message));
      });

      if (error.stack) {
        logger.error('\n' + pc.gray('Stack Trace:'));
        const stackLines = error.stack.split('\n').slice(1);
        logger.error(pc.gray(stackLines.join('\n')));
      }
    }

    logger.error(''); // Add a trailing empty line
  }

  /**
   * Helper method to handle standard Error objects
   * @param error The standard error to handle
   * @param includeStack Whether to include the stack trace
   * @private
   */
  private static handleStandardError(error: Error, includeStack: boolean): void {
    logger.error(
      '\n' + pc.bgRed(pc.white(pc.bold(' ERROR '))) + ' ' + pc.white(pc.bold(error.message))
    );

    if (includeStack && error.stack) {
      logger.error('\n' + pc.gray('Stack Trace:'));
      const stackLines = error.stack.split('\n').slice(1);
      logger.error(pc.gray(stackLines.join('\n')));
    }

    logger.error(''); // Add a trailing empty line
  }

  /**
   * Helper method to handle unknown error types
   * @param error The unknown error value
   * @private
   */
  private static handleUnknownError(error: unknown): void {
    logger.error(
      '\n' +
        pc.bgRed(pc.white(pc.bold(' ERROR '))) +
        ' ' +
        pc.white(pc.bold('Unknown error occurred'))
    );

    if (error !== null && error !== undefined) {
      logger.error(pc.gray('Error details:'));
      logger.error('  ' + pc.white(describeThrown(error)));
    }

    logger.error(''); // Add a trailing empty line
  }
}

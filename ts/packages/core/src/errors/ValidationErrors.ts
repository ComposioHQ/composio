// packages/core/src/errors/ValidationError.ts

import { ZodError } from 'zod';
import { ComposioError, ComposioErrorOptions } from './ComposioError';

/**
 * Represents an input validation error using Zod.
 */
export const ValidationErrorCodes = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  JSON_SCHEMA_TO_ZOD_ERROR: 'JSON_SCHEMA_TO_ZOD_ERROR',
  JSON_SCHEMA_REF_RESOLUTION_ERROR: 'JSON_SCHEMA_REF_RESOLUTION_ERROR',
} as const;

export class ValidationError extends ComposioError {
  constructor(message: string = 'Input validation failed', options: ComposioErrorOptions = {}) {
    // Extract and process the ZodError
    const { cause: providedZodError, ...restOptions } = options;

    // Determine the ZodError instance to use
    let zodErrorInstance: ZodError;

    if (providedZodError instanceof ZodError) {
      zodErrorInstance = providedZodError;
    } else {
      zodErrorInstance = new ZodError([
        {
          path: [],
          message: 'Invalid input',
          code: 'custom',
        },
      ]);
    }

    // Format validation issues for the cause
    const issues = zodErrorInstance.issues.map(
      issue => `[${issue.code}] ${issue.path.join('.')} - ${issue.message}`
    );

    super(message, {
      ...restOptions,
      code: options.code || ValidationErrorCodes.VALIDATION_ERROR,
      possibleFixes: issues,
      cause: zodErrorInstance,
    });

    this.name = 'ValidationError';

    // Create a friendly error message for users
    const userFriendlyMessage = this.generateUserFriendlyMessage();

    this.message = `${message}: ${userFriendlyMessage}`;
  }

  private generateUserFriendlyMessage(): string {
    // Extract the most relevant information from the ZodError
    if (this.cause instanceof ZodError && this.cause.issues.length > 0) {
      const issue = this.cause.issues[0];
      const path = issue.path.join('.');
      const param = path || 'parameter';

      // Create specific messages based on error code
      if (issue.code === 'invalid_type') {
        // Zod 4 only reports the received type in its default message.
        const received = /, received (.+)$/.exec(issue.message)?.[1];

        if (received)
          return `The ${param} should be a ${issue.expected}, but you provided a ${received}`;
      }

      return issue.message;
    }

    return 'Please check your input parameters';
  }
}

export class JsonSchemaToZodError extends ComposioError {
  constructor(
    message: string = 'Failed to convert JSON schema to Zod schema',
    options: ComposioErrorOptions = {}
  ) {
    super(message, {
      ...options,
      code: options.code || ValidationErrorCodes.JSON_SCHEMA_TO_ZOD_ERROR,
    });
    this.name = 'JsonSchemaToZodError';
  }
}

/**
 * Thrown when a JSON Schema `$ref` pointer cannot be resolved against the
 * document. Used by `dereferenceJsonSchema` to surface malformed pointers,
 * missing `$defs`/`definitions` targets, or chains exceeding the depth cap.
 */
export class JsonSchemaRefResolutionError extends ComposioError {
  constructor(
    message: string = 'Failed to resolve JSON Schema $ref',
    options: ComposioErrorOptions = {}
  ) {
    super(message, {
      ...options,
      code: options.code || ValidationErrorCodes.JSON_SCHEMA_REF_RESOLUTION_ERROR,
    });
    this.name = 'JsonSchemaRefResolutionError';
  }
}

import { z } from 'zod/v3';
import { ValidationError } from '../errors/ValidationErrors';

const SESSION_CONFIG_CONFLICT_MARKER = 'sessionConfigConflict';

export const addSessionConfigConflictIssue = (ctx: z.RefinementCtx, field: string): void => {
  ctx.addIssue({
    code: z.ZodIssueCode.custom,
    message: `experimental.sessionConfigId cannot be combined with ${field}. Remove ${field} or sessionConfigId.`,
    path: ['experimental', 'sessionConfigId'],
    params: { [SESSION_CONFIG_CONFLICT_MARKER]: true },
  });
};

/**
 * Parses session create or update input. A saved Session config combined with
 * hooks or local tools throws `ValidationError`; any other failure rethrows the original
 * `ZodError`, as `schema.parse()` would.
 */
export const parseSessionConfigInput = <TSchema extends z.ZodTypeAny>(
  schema: TSchema,
  input: unknown
): z.output<TSchema> => {
  const result = schema.safeParse(input);

  if (result.success) {
    return result.data;
  }

  const isConflict = result.error.issues.some(
    issue => issue.code === z.ZodIssueCode.custom && issue.params?.[SESSION_CONFIG_CONFLICT_MARKER]
  );

  if (isConflict) {
    throw new ValidationError('Invalid session config', { cause: result.error });
  }

  throw result.error;
};

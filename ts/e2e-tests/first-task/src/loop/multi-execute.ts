/**
 * The batch meta tool. A call to it carries other tool calls, so anything that decides or
 * scores by tool slug (the guard, the loop, the graders) has to read the inner calls.
 */
import { Option, Schema } from 'effect';
import type { JsonObject } from '../domain';

export const MULTI_EXECUTE_TOOL = 'COMPOSIO_MULTI_EXECUTE_TOOL';

export interface InnerCall {
  readonly slug: string;
  readonly arguments: JsonObject;
}

const MultiExecuteArguments = Schema.Struct({
  tools: Schema.Array(
    Schema.Struct({
      tool_slug: Schema.String,
      arguments: Schema.optional(Schema.NullOr(Schema.Record(Schema.String, Schema.Unknown))),
    })
  ),
});

const decodeArguments = Schema.decodeUnknownOption(MultiExecuteArguments);

export type CallShape =
  | { readonly kind: 'single' }
  | { readonly kind: 'batch'; readonly calls: ReadonlyArray<InnerCall> }
  /** A batch call whose inner calls cannot be read, so nothing can vouch for what it would run. */
  | { readonly kind: 'malformed-batch'; readonly reason: string };

/** Reads the inner calls of a batch call. Every other tool is `single`. */
export const callShapeOf = (name: string, args: JsonObject): CallShape => {
  if (name.toUpperCase() !== MULTI_EXECUTE_TOOL) return { kind: 'single' };
  return Option.match(decodeArguments(args), {
    onNone: () => ({
      kind: 'malformed-batch' as const,
      reason: '"tools" must be an array of { tool_slug: string, arguments: object }',
    }),
    onSome: decoded =>
      decoded.tools.length === 0
        ? { kind: 'malformed-batch' as const, reason: '"tools" is empty' }
        : {
            kind: 'batch' as const,
            calls: decoded.tools.map(tool => ({
              slug: tool.tool_slug,
              arguments: tool.arguments ?? {},
            })),
          },
  });
};

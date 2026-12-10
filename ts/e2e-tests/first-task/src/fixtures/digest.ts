/**
 * Content digests. A bundle is versioned by what it was recorded from, so the same value
 * must always hash the same way: object keys are ordered before hashing.
 */
import { createHash } from 'node:crypto';
import type { JourneyCase } from '../case';
import type { ToolDefinition } from '../domain';

export const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/** Code-unit order, the same on every machine (unlike `localeCompare`). */
const compareText = (a: string, b: string): number => {
  if (a < b) return -1;

  return a > b ? 1 : 0;
};

/** Sorts object keys at every level; arrays and leaves keep their shape, so the type holds. */
function ordered<A>(value: A): A;

function ordered(value: unknown) {
  if (Array.isArray(value)) return value.map(ordered);

  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => compareText(a, b))
        .map(([key, item]) => [key, ordered(item)])
    );
  }

  return value;
}

/** JSON with object keys in a fixed order, so equal values give equal text. */
export const stableStringify = (value: unknown): string => JSON.stringify(ordered(value));

export const digestOf = (value: unknown): string => 'sha256:' + sha256(stableStringify(value));

/**
 * Digest of the tool definitions a subject saw. Tools are ordered by name first: a
 * backend that lists the same tools in another order has not changed the schema.
 */
export const toolSchemaDigest = (tools: ReadonlyArray<ToolDefinition>): string =>
  digestOf(
    [...tools]
      .sort((a, b) => compareText(a.name, b.name))
      .map(tool => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      }))
  );

/** The hash a row records for its case: request text, initial environment, scorer revision. */
export const caseSourceHash = (
  source: Pick<JourneyCase, 'id' | 'userTurns' | 'session' | 'scorerRevision'>
): string =>
  digestOf({
    id: source.id,
    userTurns: source.userTurns,
    session: source.session,
    scorerRevision: source.scorerRevision,
  });

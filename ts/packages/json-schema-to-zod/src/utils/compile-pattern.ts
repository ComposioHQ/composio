import { MAX_PATTERN_LENGTH } from '../contract-constants';
import {
  boundaryInput,
  createPatternMatcher,
  MAX_BACKTRACKING_INPUT_LENGTH,
  patternMatches,
  splitFlagGroup,
  type PatternMatcher,
} from './linear-pattern';

/**
 * Longest `pattern` / `patternProperties` key this package compiles. Tool
 * schemas come from third-party toolkit definitions; anything past this is
 * far outside what a format constraint needs and is rejected before it can
 * cost anything at validation time.
 */
export { MAX_PATTERN_LENGTH };

export type InvalidPatternReason = 'syntax' | 'too-long' | 'unsupported';

/**
 * Raised at conversion time when a schema `pattern` cannot be turned into a
 * `RegExp`. Conversion fails eagerly, in line with how this package and
 * `@composio/json-schema-to-effect-schema` treat other schema defects: a broken
 * schema is the tool author's bug, so it surfaces once at construction rather
 * than on every validation as if the caller's input were wrong.
 */
export class InvalidPatternError extends Error {
  override readonly name = 'InvalidPatternError';

  constructor(
    readonly keyword: 'pattern' | 'patternProperties',
    readonly pattern: string,
    readonly path: ReadonlyArray<string | number>,
    readonly reason: InvalidPatternReason,
    detail: string,
    options?: ErrorOptions
  ) {
    const location = path.length > 0 ? path.join('.') : '<root>';

    super(
      `Invalid ${keyword} regular expression ${JSON.stringify(pattern)} at ${location}: ${detail}`,
      options
    );
  }
}

/**
 * A schema pattern as a `RegExp` whose matching cannot be made to backtrack
 * catastrophically. `source` keeps the authored pattern, leading flag group
 * included, so JSON Schema emitted from the Zod schema still carries the
 * original pattern for the model, while `test` and `exec` go through a
 * {@link PatternMatcher}: RE2 where it can run the pattern, otherwise a
 * statically vetted, explicitly length-bounded native match.
 */
export class SchemaPatternRegExp extends RegExp {
  readonly matcher: PatternMatcher;
  readonly #authored: string;

  constructor(pattern: string, matcher: PatternMatcher) {
    const { flags } = splitFlagGroup(pattern);

    super(matcher.kind === 'backtracking' ? matcher.regex.source : matcher.unicode, flags + 'u');
    this.matcher = matcher;
    this.#authored = pattern;
  }

  override get source(): string {
    return this.#authored;
  }

  override test(input: string): boolean {
    return patternMatches(this.matcher, String(input));
  }

  override exec(input: string): RegExpExecArray | null {
    const string = String(input);

    switch (this.matcher.kind) {
      case 'linear': {
        if (!this.matcher.foldBoundaries) {
          // SAFETY: RE2JS documents native exec results including index and input, but types them as arrays.
          return this.matcher.regex.exec(string) as RegExpExecArray | null;
        }

        // Folding K and S preserves UTF-16 offsets. Slice the original input
        // so captures keep their exact spelling.
        const match = this.matcher.regex.matcher(boundaryInput(string));

        if (!match.find()) return null;

        const captures = Array.from({ length: match.groupCount() + 1 }, (_, group) =>
          match.start(group) < 0 ? undefined : string.slice(match.start(group), match.end(group))
        );

        // SAFETY: find() guarantees group 0. Unmatched optional groups are undefined
        // in native exec results too, though RegExpExecArray declares only strings.
        return Object.assign(captures, { index: match.start(), input: string }) as RegExpExecArray;
      }
      case 'backtracking':
        return patternMatches(this.matcher, string) ? this.matcher.regex.exec(string) : null;
    }
  }

  // `split` and `matchAll` build a derived regex through the species
  // constructor, whose signature this class does not share. Only `test` and
  // `exec`, which Zod and the guard call, are protected.
  static override get [Symbol.species](): RegExpConstructor {
    return RegExp;
  }
}

/**
 * Compile a schema pattern, rejecting anything that does not compile or that
 * exceeds {@link MAX_PATTERN_LENGTH}.
 *
 * Matching is protected against catastrophic backtracking (ReDoS): tool
 * arguments come from a model that may be steered by untrusted content, and
 * object keys are as attacker-influenced as values. Patterns run on RE2,
 * which is linear-time. A `pattern` RE2 cannot express (lookaround) falls back
 * to the native engine only when it passes a conservative static check, and
 * only when the schema declares a supported input bound. Unsupported patterns
 * fail at construction. A `patternProperties`
 * key decides which schema applies to a property, so it is never silently
 * skipped: one RE2 cannot express is rejected at conversion.
 */
export const compilePattern = (
  keyword: 'pattern' | 'patternProperties',
  pattern: string,
  refs: { path: ReadonlyArray<string | number>; maxLength?: unknown }
): SchemaPatternRegExp => {
  const path = keyword === 'pattern' ? refs.path : [...refs.path, 'patternProperties', pattern];

  if (
    pattern.length > MAX_PATTERN_LENGTH * 2 ||
    (pattern.length > MAX_PATTERN_LENGTH && Array.from(pattern).length > MAX_PATTERN_LENGTH)
  ) {
    throw new InvalidPatternError(
      keyword,
      pattern,
      path,
      'too-long',
      `pattern exceeds ${MAX_PATTERN_LENGTH} characters`
    );
  }

  const matcher = createPatternMatcher(pattern);

  if (!matcher) {
    try {
      const { flags, body } = splitFlagGroup(pattern);

      new RegExp(body, flags);
    } catch (cause) {
      // SAFETY: RegExp throws SyntaxError for invalid pattern or flag strings.
      const detail = (cause as SyntaxError).message;

      throw new InvalidPatternError(keyword, pattern, path, 'syntax', detail, { cause });
    }
  }

  if (
    !matcher ||
    (keyword === 'pattern' &&
      matcher.kind === 'backtracking' &&
      !(
        typeof refs.maxLength === 'number' &&
        Number.isInteger(refs.maxLength) &&
        refs.maxLength >= 0 &&
        refs.maxLength <= MAX_BACKTRACKING_INPUT_LENGTH
      ))
  ) {
    throw new InvalidPatternError(
      keyword,
      pattern,
      path,
      'unsupported',
      !matcher
        ? 'unsupported pattern syntax or unsafe backtracking'
        : `native fallback requires maxLength at most ${MAX_BACKTRACKING_INPUT_LENGTH}`
    );
  }

  if (keyword === 'patternProperties' && matcher.kind !== 'linear') {
    throw new InvalidPatternError(
      keyword,
      pattern,
      path,
      'unsupported',
      'patternProperties keys must not use lookaround or backreferences'
    );
  }

  return new SchemaPatternRegExp(pattern, matcher);
};

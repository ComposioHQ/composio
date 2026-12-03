/**
 * The secret and personal-data scanner. Everything the suite writes to disk or uploads
 * (fixtures, traces, rows, command output, headers, paths) passes through `scrub` and is
 * then checked with `assertClean`, which is the gate: a finding fails the write.
 */
import { Data, Effect } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import type { PlatformError } from 'effect/PlatformError';
import { firstTaskConfig } from '../config';
import {
  HEADER_PLACEHOLDER,
  isStandIn,
  RULES,
  SENSITIVE_HEADERS,
  type EnvCredential,
  type Hit,
  type ScanContext,
} from './rules';

export { RULE_IDS, SENSITIVE_HEADERS, type EnvCredential } from './rules';

export interface ScanOptions {
  /** Credentials compared by value. Defaults to the ones present in the environment. */
  readonly credentials?: ReadonlyArray<EnvCredential>;
  /** The home directory to replace. Defaults to HOME; `null` disables the literal match. */
  readonly home?: string | null;
  /** Exact values that are known stand-ins and are left as they are. */
  readonly allow?: ReadonlyArray<string>;
}

/** Where a finding sits. The matched text is deliberately not part of it. */
export interface Finding {
  readonly rule: string;
  /**
   * The file a finding is in, relative to the scanned root, or the label of a text. It is
   * scrubbed like any other text: a file named with a secret is shown by its placeholder.
   */
  readonly source: string | null;
  /** `content`: inside the text. `path`: in the file's own name. */
  readonly where: 'content' | 'path';
  readonly line: number;
  readonly column: number;
}

const describe = (finding: Finding): string => {
  const source = finding.source === null ? '' : finding.source + ':';
  return finding.where === 'path'
    ? finding.rule + ' in the path ' + (finding.source ?? '') + ' (column ' + finding.column + ')'
    : finding.rule + ' at ' + source + finding.line + ':' + finding.column;
};

/** Something that must not be written was found. The message names rules and places only. */
export class UncleanError extends Data.TaggedError('first-task/UncleanError')<{
  readonly findings: ReadonlyArray<Finding>;
  readonly message: string;
}> {}

const uncleanError = (findings: ReadonlyArray<Finding>): UncleanError =>
  new UncleanError({
    findings,
    message:
      findings.length +
      ' unscrubbed ' +
      (findings.length === 1 ? 'value' : 'values') +
      ': ' +
      findings.slice(0, 20).map(describe).join('; ') +
      (findings.length > 20 ? '; and ' + (findings.length - 20) + ' more' : ''),
  });

const CREDENTIAL_NAME = /(?:API_?KEY|TOKEN|SECRET|PASSWORD|PASSWD|CREDENTIALS?|PRIVATE_KEY)$/i;

/** The environment variables the config names as credentials. */
const configuredCredentialNames = (): ReadonlyArray<string> => [
  firstTaskConfig.environment.projectKeyEnv,
  firstTaskConfig.environment.userKeyEnv,
  ...Object.values(firstTaskConfig.providers).map(provider => provider.credentialEnv),
  ...firstTaskConfig.hosts.map(host => host.credentialEnv),
];

/**
 * The credentials an environment holds: every variable the config names as one, and every
 * variable whose name ends like one. Values stay inside the returned objects.
 */
export const credentialsFromEnv = (
  env: Readonly<Record<string, string | undefined>>
): ReadonlyArray<EnvCredential> => {
  const configured = new Set(configuredCredentialNames());
  return Object.entries(env)
    .flatMap(([name, value]) =>
      value !== undefined && value !== '' && (configured.has(name) || CREDENTIAL_NAME.test(name))
        ? [{ name, value }]
        : []
    )
    .sort((a, b) => a.name.localeCompare(b.name));
};

const contextOf = (options: ScanOptions | undefined): ScanContext => ({
  credentials: options?.credentials ?? credentialsFromEnv(process.env),
  home: options?.home !== undefined ? options.home : (process.env['HOME'] ?? null),
  allow: options?.allow ?? [],
});

const pending = (
  text: string,
  context: ScanContext,
  hits: ReadonlyArray<Hit>
): ReadonlyArray<Hit> =>
  hits.filter(hit => {
    const current = text.slice(hit.start, hit.end);
    return current !== hit.replacement && !isStandIn(current, context);
  });

const scrubOnce = (text: string, context: ScanContext): string =>
  RULES.reduce((current, rule) => {
    const hits = pending(current, context, rule.find(current, context));
    if (hits.length === 0) return current;
    let result = '';
    let cursor = 0;
    for (const hit of hits) {
      if (hit.start < cursor) continue;
      result += current.slice(cursor, hit.start) + hit.replacement;
      cursor = hit.end;
    }
    return result + current.slice(cursor);
  }, text);

/** More passes than any input needs; a text still changing after them is left to `assertClean`. */
const MAX_SCRUB_PASSES = 6;

/**
 * One pass is not enough: a replacement can give a later value the token boundary its rule
 * waits for (a key glued to a home path), so the passes repeat until nothing changes.
 */
const scrubWith = (text: string, context: ScanContext): string => {
  let current = text;
  for (let pass = 0; pass < MAX_SCRUB_PASSES; pass += 1) {
    const next = scrubOnce(current, context);
    if (next === current) break;
    current = next;
  }
  return current;
};

/**
 * Replaces every secret and every piece of personal data with a fixed placeholder. The
 * same input always gives the same output, and scrubbing twice changes nothing.
 */
export const scrub = (text: string, options?: ScanOptions): string =>
  scrubWith(text, contextOf(options));

const sensitiveKeys = new Set(SENSITIVE_HEADERS.flatMap(name => [name, name.replace(/-/g, '_')]));

const scrubValue = (value: unknown, context: ScanContext, underSensitiveKey: boolean): unknown => {
  if (typeof value === 'string') {
    if (!underSensitiveKey) return scrubWith(value, context);
    return isStandIn(value, context) ? value : HEADER_PLACEHOLDER;
  }
  if (Array.isArray(value)) {
    return value.map(item => scrubValue(item, context, underSensitiveKey));
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        scrubWith(key, context),
        scrubValue(item, context, sensitiveKeys.has(key.toLowerCase())),
      ])
    );
  }
  return value;
};

/**
 * `scrub` for a JSON value: every string and key is scrubbed in place, and the value under a
 * credential header name is replaced whole. The result always serializes to valid JSON,
 * which scrubbing serialized text cannot promise for every input.
 */
export const scrubJson = <A>(value: A, options?: ScanOptions): A =>
  // Scrubbing replaces strings with strings and keeps every other shape.
  scrubValue(value, contextOf(options), false) as A;

const position = (text: string, offset: number): { line: number; column: number } => {
  const before = text.slice(0, offset);
  const lastBreak = before.lastIndexOf('\n');
  return {
    line: before.length - before.replaceAll('\n', '').length + 1,
    column: offset - lastBreak,
  };
};

/** Stands in for a source that scrubbing could not make clean. */
const SOURCE_WITHHELD = '<redacted:source>';

/**
 * A source as a finding and its error may show it. A path or label can itself hold what the
 * scanner looks for (a file named after a mailbox or a key), so it is scrubbed first.
 */
const displaySource = (source: string, context: ScanContext): string => {
  const scrubbed = scrubWith(source, context);
  const clean = RULES.every(
    rule => pending(scrubbed, context, rule.find(scrubbed, context)).length === 0
  );
  return clean ? scrubbed : SOURCE_WITHHELD;
};

const findingsIn = (
  text: string,
  context: ScanContext,
  source: string | null,
  where: Finding['where']
): ReadonlyArray<Finding> => {
  const hits = RULES.reduce<Array<Hit>>((kept, rule) => {
    // A value two rules recognize is one finding, named by the more specific rule.
    const fresh = pending(text, context, rule.find(text, context)).filter(
      hit => !kept.some(earlier => hit.start < earlier.end && earlier.start < hit.end)
    );
    return [...kept, ...fresh];
  }, []).sort((a, b) => a.start - b.start);
  if (hits.length === 0) return [];
  const shown = source === null ? null : displaySource(source, context);
  return hits.map(hit => ({ rule: hit.rule, source: shown, where, ...position(text, hit.start) }));
};

/** Every finding in a text, in order of position. Empty when the text is clean. */
export const findings = (
  text: string,
  options?: ScanOptions & { readonly source?: string }
): ReadonlyArray<Finding> =>
  findingsIn(text, contextOf(options), options?.source ?? null, 'content');

const treeFindings = (root: string, context: ScanContext) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const entries = (yield* fs.readDirectory(root, { recursive: true })).sort();
    const perEntry = yield* Effect.forEach(entries, entry =>
      Effect.gen(function* () {
        const inName = findingsIn(entry, context, entry, 'path');
        const info = yield* fs.stat(path.join(root, entry));
        if (info.type !== 'File') return inName;
        const content = yield* fs.readFileString(path.join(root, entry));
        return [...inName, ...findingsIn(content, context, entry, 'content')];
      })
    );
    return perEntry.flat();
  });

/**
 * Fails when a text, or any file or file name under `tree`, still holds a secret or personal
 * data. The failure names the rule and the place of each finding and never the value: the
 * path of a file whose own name holds one is shown scrubbed.
 */
export function assertClean(
  text: string,
  options?: ScanOptions & { readonly source?: string }
): Effect.Effect<void, UncleanError>;
export function assertClean(
  target: { readonly tree: string },
  options?: ScanOptions
): Effect.Effect<void, UncleanError | PlatformError, FileSystem.FileSystem | Path.Path>;
export function assertClean(
  target: string | { readonly tree: string },
  options?: ScanOptions & { readonly source?: string }
): Effect.Effect<void, UncleanError | PlatformError, FileSystem.FileSystem | Path.Path> {
  const context = contextOf(options);
  const found =
    typeof target === 'string'
      ? Effect.succeed(findingsIn(target, context, options?.source ?? null, 'content'))
      : treeFindings(target.tree, context);
  return Effect.flatMap(found, list =>
    list.length === 0 ? Effect.void : Effect.fail(uncleanError(list))
  );
}

/** What `scrubbedWrite` takes: text, or a value to serialize as JSON. */
export type ScrubbedContent =
  | string
  | {
      readonly json: unknown;
      /** One line, for a JSON Lines file. Indented by two spaces otherwise. */
      readonly compact?: boolean;
    };

export interface ScrubbedWriteOptions extends ScanOptions {
  /** Append to the file instead of replacing it. */
  readonly append?: boolean;
}

/**
 * The one way a generated file reaches the disk: the content is scrubbed, checked with
 * `assertClean`, and only then written. A finding fails the write and nothing is created.
 * A JSON value is scrubbed string by string, so the file is valid JSON whatever was replaced.
 */
export const scrubbedWrite = (
  file: string,
  content: ScrubbedContent,
  options?: ScrubbedWriteOptions
): Effect.Effect<void, UncleanError | PlatformError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const text =
      typeof content === 'string'
        ? scrub(content, options)
        : JSON.stringify(scrubJson(content.json, options), null, content.compact ? 0 : 2) + '\n';
    // The directory can sit under the home directory; a finding names the file alone.
    yield* assertClean(text, { ...options, source: path.basename(file) });
    yield* fs.makeDirectory(path.dirname(file), { recursive: true });
    yield* fs.writeFileString(file, text, options?.append === true ? { flag: 'a' } : {});
  });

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
import { identitiesIn, usernamesFromEnv } from './identity';
import {
  HEADER_PLACEHOLDER,
  identityPlaceholder,
  isPrivateIdentity,
  isSecretField,
  isStandIn,
  MIN_CREDENTIAL_LENGTH,
  RULES,
  SECRET_PLACEHOLDER,
  SENSITIVE_HEADERS,
  type EnvCredential,
  type Hit,
  type Identity,
  type IdentityKind,
  type ScanContext,
} from './rules';

export { identitiesIn, usernamesFromEnv } from './identity';
export {
  IDENTITY_PLACEHOLDERS,
  identityPlaceholder,
  MIN_CREDENTIAL_LENGTH,
  RULE_IDS,
  SENSITIVE_HEADERS,
  type EnvCredential,
  type Identity,
  type IdentityKind,
} from './rules';

export interface ScanOptions {
  /** Credentials compared by value. Defaults to the ones present in the environment. */
  readonly credentials?: ReadonlyArray<EnvCredential>;
  /** The home directory to replace. Defaults to HOME; `null` disables the literal match. */
  readonly home?: string | null;
  /** Exact values that are known stand-ins and are left as they are. */
  readonly allow?: ReadonlyArray<string>;
  /**
   * Private values replaced by value: org IDs and names, the local username. Defaults to the
   * username of the environment and every identity this process has learned. Either way the
   * org identities the scanned value shows itself are added.
   */
  readonly identities?: ReadonlyArray<Identity>;
}

/** Where a finding sits. The matched text is deliberately not part of it. */
export interface ScanFinding {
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

const describe = (finding: ScanFinding): string => {
  const source = finding.source === null ? '' : finding.source + ':';

  return finding.where === 'path'
    ? finding.rule + ' in the path ' + (finding.source ?? '') + ' (column ' + finding.column + ')'
    : finding.rule + ' at ' + source + finding.line + ':' + finding.column;
};

/** Something that must not be written was found. The message names rules and places only. */
export class UncleanError extends Data.TaggedError('first-task/UncleanError')<{
  readonly findings: ReadonlyArray<ScanFinding>;
  readonly message: string;
}> {}

const uncleanError = (findings: ReadonlyArray<ScanFinding>): UncleanError =>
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

const identityKey = (identity: Identity): string => identity.kind + '\u0000' + identity.value;

/**
 * The org identities this process has seen in a scanned value, in the order it saw them.
 * Something the backend recorder scrubbed (an org list) is then also replaced where it comes
 * back later on its own (a model quoting the org name in its answer).
 */
const learned = new Map<string, Identity>();

/** Adds the org identities `value` shows to what this process replaces from now on. */
export const learnIdentities = (value: unknown): ReadonlyArray<Identity> => {
  const found = identitiesIn(value);

  for (const identity of found) learned.set(identityKey(identity), identity);

  return found;
};

/** The identities learned so far. For tests and diagnostics; the values are private. */
export const learnedIdentities = (): ReadonlyArray<Identity> => [...learned.values()];

/** Forgets every learned identity. For tests. */
export const forgetLearnedIdentities = (): void => learned.clear();

/**
 * Puts each learned value back in place of its placeholder, for a request that goes on to the
 * real backend: a subject answered with a sanitized body sends the placeholder back. Values
 * of a kind are numbered in the order they were learned, which is the order the scrub numbers
 * their placeholders in, so every placeholder is put back as exactly the value it stood for.
 */
export const restoreIdentities = (text: string): string => {
  const ordinals = new Map<IdentityKind, number>();

  let restored = text;

  for (const { kind, value } of learned.values()) {
    const ordinal = ordinals.get(kind) ?? 0;

    ordinals.set(kind, ordinal + 1);
    restored = restored.split(identityPlaceholder(kind, ordinal)).join(value);
  }

  return restored;
};

/**
 * Credentials present in `env` that the scanner cannot replace, because a value shorter than
 * `MIN_CREDENTIAL_LENGTH` is too likely to occur by chance to be rewritten everywhere. Names
 * only: the value never leaves the scan module. A run whose credential is on this list keeps
 * that value out of nothing, so preflight reports it rather than passing silently.
 */
export const unscannableCredentials = (
  env: Readonly<Record<string, string | undefined>>
): ReadonlyArray<string> =>
  credentialsFromEnv(env)
    .filter(credential => credential.value.length < MIN_CREDENTIAL_LENGTH)
    .map(credential => credential.name);

const uniqueIdentities = (identities: ReadonlyArray<Identity>): ReadonlyArray<Identity> => [
  ...new Map(
    identities.flatMap(identity =>
      isPrivateIdentity(identity) ? [[identityKey(identity), identity] as const] : []
    )
  ).values(),
];

/**
 * The context to scan `input` in. With no `identities` option, what `input` shows is also
 * learned for the rest of the process.
 */
const contextOf = (options: ScanOptions | undefined, input?: unknown): ScanContext => {
  const identitiesOf = options?.identities === undefined ? learnIdentities : identitiesIn;
  const shown = input === undefined ? [] : identitiesOf(input);
  const known = options?.identities ?? [...usernamesFromEnv(process.env), ...learned.values()];

  return {
    credentials: options?.credentials ?? credentialsFromEnv(process.env),
    home: options?.home !== undefined ? options.home : (process.env['HOME'] ?? null),
    allow: options?.allow ?? [],
    identities: uniqueIdentities([...known, ...shown]),
  };
};

/** `context` with the org identities `text` shows added, for one text of a tree. */
const withShown = (context: ScanContext, text: string): ScanContext => {
  const shown = identitiesIn(text);

  return shown.length === 0
    ? context
    : { ...context, identities: uniqueIdentities([...context.identities, ...shown]) };
};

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
  scrubWith(text, contextOf(options, text));

const sensitiveKeys = new Set(SENSITIVE_HEADERS.flatMap(name => [name, name.replace(/-/g, '_')]));

/** What replaces a string under `key` whole, or null for a key whose value is scrubbed. */
const wholeValuePlaceholder = (key: string): string | null => {
  if (sensitiveKeys.has(key.toLowerCase())) return HEADER_PLACEHOLDER;

  if (isSecretField(key)) return SECRET_PLACEHOLDER;

  return null;
};

/** Scrubbing replaces strings with strings and keeps every other shape, so the type holds. */
function scrubValue<A>(value: A, context: ScanContext, placeholder: string | null): A;

function scrubValue(value: unknown, context: ScanContext, placeholder: string | null) {
  if (typeof value === 'string') {
    if (placeholder === null) return scrubWith(value, context);

    return isStandIn(value, context) ? value : placeholder;
  }

  if (Array.isArray(value)) {
    return value.map(item => scrubValue(item, context, placeholder));
  }

  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        scrubWith(key, context),
        scrubValue(item, context, wholeValuePlaceholder(key)),
      ])
    );
  }

  return value;
}

/**
 * `scrub` for a JSON value: every string and key is scrubbed in place, and the value under a
 * credential header name or a secret field (`webhook_secret`) is replaced whole. The result always serializes to valid JSON,
 * which scrubbing serialized text cannot promise for every input.
 */
export const scrubJson = <A>(value: A, options?: ScanOptions): A =>
  scrubValue(value, contextOf(options, value), null);

const position = (text: string, offset: number) => {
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

const scanFindingsIn = (
  text: string,
  context: ScanContext,
  source: string | null,
  where: ScanFinding['where']
): ReadonlyArray<ScanFinding> => {
  const hits = RULES.reduce<Array<Hit>>((kept, rule) => {
    // A value two rules recognize is one finding, named by the more specific rule.
    const fresh = pending(text, context, rule.find(text, context)).filter(
      hit => !kept.some(earlier => hit.start < earlier.end && earlier.start < hit.end)
    );

    kept.push(...fresh);

    return kept;
  }, []).sort((a, b) => a.start - b.start);

  if (hits.length === 0) return [];

  const shown = source === null ? null : displaySource(source, context);

  return hits.map(hit => ({ rule: hit.rule, source: shown, where, ...position(text, hit.start) }));
};

/** Every finding in a text, in order of position. Empty when the text is clean. */
export const scanFindings = (
  text: string,
  options?: ScanOptions & { readonly source?: string }
): ReadonlyArray<ScanFinding> =>
  scanFindingsIn(text, contextOf(options, text), options?.source ?? null, 'content');

const treeFindings = (root: string, context: ScanContext) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const entries = (yield* fs.readDirectory(root, { recursive: true })).sort();
    const perEntry = yield* Effect.forEach(entries, entry =>
      Effect.gen(function* () {
        const inName = scanFindingsIn(entry, context, entry, 'path');
        const info = yield* fs.stat(path.join(root, entry));

        if (info.type !== 'File') return inName;

        const content = yield* fs.readFileString(path.join(root, entry));

        return [
          ...inName,
          ...scanFindingsIn(content, withShown(context, content), entry, 'content'),
        ];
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
  const context = contextOf(options, typeof target === 'string' ? target : undefined);
  const found =
    typeof target === 'string'
      ? Effect.succeed(scanFindingsIn(target, context, options?.source ?? null, 'content'))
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

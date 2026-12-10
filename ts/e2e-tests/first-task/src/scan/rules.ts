/**
 * What the scanner recognizes as a secret or as personal data, and what replaces it.
 *
 * A rule only ever reports where a match sits and which placeholder stands in for it;
 * the matched text never leaves this module, so no caller can print it by accident.
 */

/** A credential present in the environment, compared by value. */
export interface EnvCredential {
  readonly name: string;
  readonly value: string;
}

/**
 * Whose identity a private value gives away: the Composio org of the account that recorded
 * (its ID and its name), the project that org owns (`project_id`, `project_name`,
 * `project_nano_id` on the session info), the user that owns it, or the account of the machine
 * that ran the suite.
 */
export type IdentityKind =
  | 'org-id'
  | 'org-name'
  | 'project-id'
  | 'project-name'
  | 'project-nano-id'
  | 'user-id'
  | 'username';

/**
 * A private value learned at runtime, never written in source: an org as the account's own
 * org list and whoami show it, or the local username. Compared by value, at word boundaries.
 */
export interface Identity {
  readonly kind: IdentityKind;
  readonly value: string;
}

export interface ScanContext {
  readonly credentials: ReadonlyArray<EnvCredential>;
  /** Private values replaced wherever they stand as a whole word. */
  readonly identities: ReadonlyArray<Identity>;
  /** The home directory of the user running the suite, when known. */
  readonly home: string | null;
  /** Exact values that are known stand-ins (recorder placeholders) and stay as they are. */
  readonly allow: ReadonlyArray<string>;
}

export interface Hit {
  readonly rule: string;
  readonly start: number;
  readonly end: number;
  readonly replacement: string;
}

export interface Rule {
  readonly id: string;
  readonly find: (text: string, context: ScanContext) => ReadonlyArray<Hit>;
}

export const HEADER_PLACEHOLDER = '<redacted:header>';
export const HOME_PLACEHOLDER = '<home>';
export const TEMP_PLACEHOLDER = '<tmp>';

/**
 * What stands in for the first value of each kind of identity. A later value of the same kind
 * (a second org, or the UUID an org also goes by) gets the same placeholder with its number,
 * so every placeholder stands for exactly one value: see `identityPlaceholder`.
 */
export const IDENTITY_PLACEHOLDERS: Readonly<Record<IdentityKind, string>> = {
  'org-id': '<redacted:composio-org-id>',
  'org-name': '<redacted:org-name>',
  'project-id': '<redacted:composio-project-id>',
  'project-name': '<redacted:composio-project-name>',
  'project-nano-id': '<redacted:composio-project-nano-id>',
  'user-id': '<redacted:composio-user-id>',
  username: '<redacted:username>',
};

/**
 * The placeholder of the value of `kind` that was known `ordinal`-th (from 0): the kind's own
 * placeholder for the first, `<redacted:composio-org-id:2>` and so on for the ones after.
 */
export const identityPlaceholder = (kind: IdentityKind, ordinal: number): string =>
  ordinal === 0
    ? IDENTITY_PLACEHOLDERS[kind]
    : IDENTITY_PLACEHOLDERS[kind].replace(/>$/, ':' + (ordinal + 1) + '>');

/** The rule that reports each kind of identity. */
const IDENTITY_RULE_IDS: Readonly<Record<IdentityKind, string>> = {
  'org-id': 'composio-org-id',
  'org-name': 'org-name',
  'project-id': 'composio-project-id',
  'project-name': 'composio-project-name',
  'project-nano-id': 'composio-project-nano-id',
  'user-id': 'composio-user-id',
  username: 'username',
};

/** A Composio org ID (`ok_` and a nano ID), whole. */
export const ORG_ID = /^ok_[A-Za-z0-9_-]{8,}$/;

/** The UUID the backend also identifies an org by (`project.org_id` in the session info). */
const ORG_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A project's ID and the nano IDs the backend also gives it (`project_name`, `project_nano_id`). */
const PROJECT_NAME_ID = /^cp_[A-Za-z0-9_-]{4,}$/;
const PROJECT_NANO_ID = /^pr_[A-Za-z0-9_-]{4,}$/;

/** A project named after its org (`<org>_first_project`): a word, spaces, dots and dashes. */
const NAMED_PROJECT = /^[A-Za-z0-9][A-Za-z0-9 _.-]{7,}$/;

/** Header names whose value is a credential or a session, whatever it looks like. */
export const SENSITIVE_HEADERS: ReadonlyArray<string> = [
  'authorization',
  'proxy-authorization',
  'x-api-key',
  'x-user-api-key',
  'x-org-api-key',
  'x-composio-api-key',
  'x-goog-api-key',
  'api-key',
  'cookie',
  'set-cookie',
];

export const SECRET_PLACEHOLDER = '<redacted:secret>';

/**
 * A field whose value is a secret whatever it looks like: `secret`, `webhook_secret`,
 * `client-secret`, `signingSecret`. The backend returns a project's webhook secret in plain
 * text in the session info.
 */
const SECRET_FIELD_NAME =
  '(?:[A-Za-z0-9]+[-_])*(?:secret|Secret|SECRET)|[a-z][A-Za-z0-9]*Secret' +
  '|(?:access|refresh|id)[_-]token|(?:access|refresh|id)Token' +
  '|api[_-]key|apiKey|private[_-]key|privateKey|password|passwd';

const SECRET_FIELD = new RegExp('^(?:' + SECRET_FIELD_NAME + ')$');

/** True for a JSON key whose string value is a secret. */
export const isSecretField = (key: string): boolean => SECRET_FIELD.test(key);

const PLACEHOLDER = /^(?:(?:Bearer|Basic)\s+)?<(?:redacted:[A-Za-z0-9_:.-]+|home|tmp)>$/;

/** The placeholder key AIMock clients send; the recorder swaps the real key in upstream. */
const KNOWN_STAND_INS = /^(?:(?:Bearer)\s+)?sk-aimock-[a-z0-9-]+$/;

/** True for text the scanner itself produced, or that the caller declared a stand-in. */
export const isStandIn = (value: string, context: ScanContext): boolean =>
  PLACEHOLDER.test(value) || KNOWN_STAND_INS.test(value) || context.allow.includes(value);

interface PatternOptions {
  /** The capture group that holds the secret. The whole match when omitted. */
  readonly group?: number;
  readonly replacement: string;
  /** Returns false for a match that is not a secret after all. */
  readonly keep?: (match: RegExpExecArray, text: string) => boolean;
}

const pattern = (id: string, source: RegExp, options: PatternOptions): Rule => {
  const flags = new Set(source.flags + 'gd');
  const expression = new RegExp(source.source, [...flags].join(''));

  return {
    id,
    find: text => {
      const hits: Array<Hit> = [];

      for (const match of text.matchAll(expression)) {
        const span = match.indices?.[options.group ?? 0];

        if (span === undefined) continue;

        if (options.keep !== undefined && !options.keep(match, text)) continue;

        hits.push({ rule: id, start: span[0], end: span[1], replacement: options.replacement });
      }

      return hits;
    },
  };
};

const literal = (id: string, needle: string, replacement: string, text: string): Array<Hit> => {
  const hits: Array<Hit> = [];

  if (needle === '') return hits;

  for (let at = text.indexOf(needle); at !== -1; at = text.indexOf(needle, at + needle.length)) {
    hits.push({ rule: id, start: at, end: at + needle.length, replacement });
  }

  return hits;
};

/** A value shorter than this is too likely to occur by chance to be replaced everywhere. */
export const MIN_CREDENTIAL_LENGTH = 8;

/** The forms a credential takes on the wire: verbatim, inside a JSON string, in a URL. */
const encodings = (value: string): ReadonlyArray<string> => [
  ...new Set([value, JSON.stringify(value).slice(1, -1), encodeURIComponent(value)]),
];

/**
 * The credential as a base64 blob. Tokens reach a cassette inside a base64 body or a base64
 * cursor, and a base64 of the whole value is the one form a value comparison can still meet.
 */
const base64Of = (value: string): string => Buffer.from(value, 'utf8').toString('base64');

const withoutOverlaps = (hits: ReadonlyArray<Hit>): ReadonlyArray<Hit> => {
  const sorted = [...hits].sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: Array<Hit> = [];

  for (const hit of sorted) {
    const last = kept[kept.length - 1];

    if (last === undefined || hit.start >= last.end) kept.push(hit);
  }

  return kept;
};

const environmentCredentials: Rule = {
  id: 'environment-credential',
  find: (text, context) =>
    withoutOverlaps(
      [...context.credentials]
        .filter(credential => credential.value.length >= MIN_CREDENTIAL_LENGTH)
        .sort((a, b) => b.value.length - a.value.length || a.name.localeCompare(b.name))
        .flatMap(credential =>
          [...encodings(credential.value), base64Of(credential.value)].flatMap(encoded =>
            literal(
              'environment-credential',
              encoded,
              '<redacted:env:' + credential.name + '>',
              text
            )
          )
        )
    ),
};

const headerNames = SENSITIVE_HEADERS.map(name => name.replace(/-/g, '[-_]')).join('|');

/** A header serialized as a pair: `{"name": "x-api-key", "value": "…"}`. */
const jsonHeaderPair = pattern(
  'sensitive-header',
  new RegExp(
    '"name"\\s*:\\s*"(?:' + headerNames + ')"\\s*,\\s*"value"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"',
    'i'
  ),
  { group: 1, replacement: HEADER_PLACEHOLDER }
);

/** "authorization": "…" in JSON, with a string or an array of strings as the value. */
const jsonHeader = pattern(
  'sensitive-header',
  new RegExp('"(?:' + headerNames + ')"\\s*:\\s*(?:\\[\\s*)?"((?:\\\\.|[^"\\\\])*)"', 'i'),
  { group: 1, replacement: HEADER_PLACEHOLDER }
);

/** Further elements of a JSON header array: every set-cookie after the first. */
const jsonHeaderArrayTail: Rule = {
  id: 'sensitive-header',
  find: text => {
    const hits: Array<Hit> = [];
    const opener = new RegExp('"(?:' + headerNames + ')"\\s*:\\s*\\[', 'gi');
    const element = /\s*"((?:\\.|[^"\\])*)"\s*(,?)/dy;

    for (const match of text.matchAll(opener)) {
      element.lastIndex = match.index + match[0].length;

      for (let item = element.exec(text); item !== null; item = element.exec(text)) {
        const span = item.indices?.[1];

        if (span !== undefined) {
          hits.push({
            rule: 'sensitive-header',
            start: span[0],
            end: span[1],
            replacement: HEADER_PLACEHOLDER,
          });
        }

        if (item[2] !== ',') break;
      }
    }

    return hits;
  },
};

/**
 * An org name's URL slug: the form the backend and the dashboard use in paths and queries, and
 * the form the name itself never appears in.
 */
const orgSlug = (value: string): string =>
  value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * The slug of a known org, replaced only where it stands as a URL path segment or a query
 * value. Prose is left alone: an org called `Acme` must not turn every use of that word into
 * a placeholder.
 */
const orgSlugInUrl: Rule = {
  id: 'org-slug',
  find: (text, context) => {
    const hits: Array<Hit> = [];
    const slugs = new Set(
      context.identities
        .filter(each => each.kind === 'org-name')
        .filter(each => isPrivateIdentity({ kind: 'org-name', value: each.value }))
        .map(each => orgSlug(each.value))
        .filter(slug => slug.length >= 3)
    );

    for (const slug of slugs) {
      for (let at = text.indexOf(slug); at !== -1; at = text.indexOf(slug, at + slug.length)) {
        const before = text[at - 1] ?? '';
        const after = text[at + slug.length] ?? '';

        if (/[A-Za-z0-9_-]/.test(before) || /[A-Za-z0-9_-]/.test(after)) continue;

        const inPath = before === '/';
        const inQuery = /[?&][A-Za-z0-9_.-]+=$/.test(text.slice(Math.max(0, at - 64), at));

        if (!inPath && !inQuery) continue;

        hits.push({
          rule: 'org-slug',
          start: at,
          end: at + slug.length,
          replacement: '<redacted:org-slug>',
        });
      }
    }

    return withoutOverlaps(hits);
  },
};

const escapedJsonHeader = pattern(
  'sensitive-header',
  new RegExp('\\\\"(?:' + headerNames + ')\\\\"\\s*:\\s*\\\\"((?:(?!\\\\").)*?)\\\\"', 'i'),
  { group: 1, replacement: HEADER_PLACEHOLDER }
);

/**
 * A header line as HTTP tools print it ("> authorization: …"). A line starts at a real line
 * break or, inside a JSON string, at an escaped one. Escape sequences are taken as units so
 * that the surrounding JSON stays valid. A value ends where a line does: at a line break, at
 * an escaped one, and at an escaped backslash before `n`, `r` or `t`, which is how a text
 * that holds a written `\n` (source code, a JS string in a log) reads once it is serialized.
 * Without that last stop, the scan of a serialized trace would take a value scrubbed in the
 * text it came from to run on into the next line, and refuse the trace.
 */
const headerLine = pattern(
  'sensitive-header',
  new RegExp(
    '(?:^|\\\\[nr])[ \\t]*(?:[<>*][ \\t]*)?(?:' +
      headerNames +
      ')[ \\t]*:[ \\t]*((?:\\\\\\\\(?![nrt])|\\\\"|\\\\[^nrt"\\\\]|[^\\r\\n"\\\\])+)',
    'im'
  ),
  { group: 1, replacement: HEADER_PLACEHOLDER }
);

/** "webhook_secret": "…" in JSON: a secret field with a non-empty string value. */
const jsonSecretField = pattern(
  'secret-field',
  new RegExp('"(?:' + SECRET_FIELD_NAME + ')"\\s*:\\s*"((?:\\\\.|[^"\\\\])+)"'),
  { group: 1, replacement: SECRET_PLACEHOLDER }
);

/** The same pair one level down: JSON carried inside a JSON string. */
const escapedJsonSecretField = pattern(
  'secret-field',
  new RegExp('\\\\"(?:' + SECRET_FIELD_NAME + ')\\\\"\\s*:\\s*\\\\"((?:(?!\\\\").)+?)\\\\"'),
  { group: 1, replacement: SECRET_PLACEHOLDER }
);

const KEY_BODY = '[A-Za-z0-9_-]';

const keyShapes: ReadonlyArray<Rule> = [
  pattern('anthropic-key', new RegExp('\\bsk-ant-' + KEY_BODY + '{6,}'), {
    replacement: '<redacted:anthropic-key>',
  }),
  pattern('openai-key', new RegExp('\\bsk-(?:proj|svcacct|admin)-' + KEY_BODY + '{6,}'), {
    replacement: '<redacted:openai-key>',
  }),
  pattern('openrouter-key', new RegExp('\\bsk-or-' + KEY_BODY + '{6,}'), {
    replacement: '<redacted:openrouter-key>',
  }),
  pattern('google-key', new RegExp('\\bAIza' + KEY_BODY + '{20,}'), {
    replacement: '<redacted:google-key>',
  }),
  pattern('composio-user-key', new RegExp('\\buak_' + KEY_BODY + '{6,}'), {
    replacement: '<redacted:composio-user-key>',
  }),
  pattern('composio-org-key', new RegExp('\\boak_' + KEY_BODY + '{6,}'), {
    replacement: '<redacted:composio-org-key>',
  }),
  pattern('composio-project-key', new RegExp('\\bak_' + KEY_BODY + '{6,}'), {
    replacement: '<redacted:composio-project-key>',
  }),
  // Not a credential, but it names the org that recorded, and models quote it.
  pattern('composio-org-id', new RegExp('\\bok_' + KEY_BODY + '{8,}'), {
    replacement: IDENTITY_PLACEHOLDERS['org-id'],
  }),
  pattern('github-token', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/, {
    replacement: '<redacted:github-token>',
  }),
  pattern('jwt', /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/, {
    replacement: '<redacted:jwt>',
  }),
  pattern('secret-key', new RegExp('\\bsk-' + KEY_BODY + '{20,}'), {
    replacement: '<redacted:secret-key>',
  }),
  pattern('bearer-token', /\b(?:Bearer|Basic)\s+([A-Za-z0-9._~+/=-]{16,})/i, {
    group: 1,
    replacement: '<redacted:bearer-token>',
  }),
  pattern(
    'query-credential',
    /[?&](?:api[_-]?key|access_token|refresh_token|client_secret)=([^&\s"'\\<>]{8,})/i,
    { group: 1, replacement: '<redacted:query-credential>' }
  ),
];

const email = pattern(
  'email',
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}\b/,
  {
    replacement: '<redacted:email>',
    // "git@github.com:owner/repo" is an SSH remote, not a mailbox.
    keep: (match, text) =>
      !(match[0].startsWith('git@') && text[match.index + match[0].length] === ':'),
  }
);

/** A HOME this short ("/", "/root") names no person and would match half of every path. */
const MIN_HOME_LENGTH = 7;

const ownHome: Rule = {
  id: 'home-path',
  find: (text, context) =>
    context.home === null || context.home.length < MIN_HOME_LENGTH
      ? []
      : withoutOverlaps(
          encodings(context.home).flatMap(encoded =>
            literal('home-path', encoded, HOME_PLACEHOLDER, text)
          )
        ),
};

const homePaths: ReadonlyArray<Rule> = [
  ownHome,
  pattern('home-path', /\/(?:Users|home)\/[A-Za-z0-9._-]+/, {
    replacement: HOME_PLACEHOLDER,
    keep: match => match[0] !== '/Users/Shared',
  }),
  pattern('home-path', /\b[A-Za-z]:\\{1,2}Users\\{1,2}[^\\/\s"<>|:*?]+/, {
    replacement: HOME_PLACEHOLDER,
  }),
  // macOS per-user temporary directories carry a hash of the account.
  pattern('temp-path', /(?:\/private)?\/var\/folders\/[A-Za-z0-9_]+\/[A-Za-z0-9_]+\/T\b/, {
    replacement: TEMP_PLACEHOLDER,
  }),
];

/** Below these lengths a value is too likely to be an ordinary word to replace everywhere. */
const MIN_IDENTITY_LENGTH: Readonly<Record<IdentityKind, number>> = {
  'org-id': 11,
  'org-name': 3,
  'project-id': 36,
  'project-name': 8,
  'project-nano-id': 8,
  'user-id': 36,
  username: 4,
};

/** Account names that CI runners, containers and shared machines use, which name no person. */
const GENERIC_USERNAMES: ReadonlySet<string> = new Set([
  'admin',
  'agent',
  'build',
  'builder',
  'circleci',
  'claude',
  'codespace',
  'codex',
  'composio',
  'daemon',
  'default',
  'docker',
  'ec2-user',
  'gitpod',
  'guest',
  'home',
  'jenkins',
  'node',
  'nobody',
  'root',
  'runner',
  'shared',
  'test',
  'ubuntu',
  'user',
  'vagrant',
  'vscode',
  'worker',
]);

/** What `whoami` prints when it could not read an org name. */
const NOT_AN_ORG_NAME: ReadonlySet<string> = new Set([
  'n/a',
  'none',
  'null',
  'undefined',
  'unknown',
]);

const ANY_PLACEHOLDER = /<(?:redacted:[A-Za-z0-9_:.-]+|home|tmp)>/g;

/**
 * Whether a value is worth replacing as an identity: long enough, not a generic account or a
 * stand-in for a missing org, and not containing a placeholder of the scanner's own.
 */
export const isPrivateIdentity = (identity: Identity): boolean => {
  const { kind, value } = identity;

  if (value !== value.trim() || value.length < MIN_IDENTITY_LENGTH[kind]) return false;

  if (/[<>]/.test(value) || /[\r\n]/.test(value)) return false;

  switch (kind) {
    case 'org-id':
    case 'user-id':
      return ORG_ID.test(value) || ORG_UUID.test(value);
    case 'project-id':
      return ORG_UUID.test(value);
    case 'project-name':
      return PROJECT_NAME_ID.test(value) || NAMED_PROJECT.test(value);
    case 'project-nano-id':
      return PROJECT_NANO_ID.test(value);
    case 'org-name':
      return !NOT_AN_ORG_NAME.has(value.toLowerCase());
    case 'username':
      return (
        /^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(value) && !GENERIC_USERNAMES.has(value.toLowerCase())
      );
  }
};

/**
 * What a whole-word match must not touch on either side. A username stops at any word
 * character, so `name_dev` is left alone. An org name stops at letters and digits only: the
 * backend names an org's default project after it (`<org>_first_project`), and that name
 * gives the org away as much as the org name does.
 */
const WORD_CHARS: Readonly<Record<IdentityKind, RegExp>> = {
  'org-id': /[A-Za-z0-9_]/,
  'org-name': /[A-Za-z0-9]/,
  'project-id': /[A-Za-z0-9_]/,
  'project-name': /[A-Za-z0-9_]/,
  'project-nano-id': /[A-Za-z0-9_]/,
  'user-id': /[A-Za-z0-9_]/,
  username: /[A-Za-z0-9_]/,
};

/**
 * Whether the character before `at` ends a word. An escape sequence (`\n` in serialized JSON)
 * counts as a break, not as the letter it is written with.
 */
const breakBefore = (text: string, at: number, word: RegExp): boolean =>
  at === 0 ||
  !word.test(text[at - 1] ?? '') ||
  (text[at - 2] === '\\' && /[nrt]/.test(text[at - 1] ?? ''));

const breakAfter = (text: string, at: number, word: RegExp): boolean =>
  at >= text.length || !word.test(text[at] ?? '');

/**
 * Occurrences of `needle` that stand as a whole word: an edge that is a word character must
 * meet a non-word character. One inside a placeholder is not an occurrence.
 */
const wordLiteral = (
  kind: IdentityKind,
  needle: string,
  replacement: string,
  text: string
): Array<Hit> => {
  const word = WORD_CHARS[kind];
  const placeholders = [...text.matchAll(ANY_PLACEHOLDER)].map(match => [
    match.index,
    match.index + match[0].length,
  ]);
  const startsWord = word.test(needle[0] ?? '');
  const endsWord = word.test(needle[needle.length - 1] ?? '');

  return literal(IDENTITY_RULE_IDS[kind], needle, replacement, text).filter(
    hit =>
      (!startsWord || breakBefore(text, hit.start, word)) &&
      (!endsWord || breakAfter(text, hit.end, word)) &&
      !placeholders.some(([start = 0, end = 0]) => hit.start < end && start < hit.end)
  );
};

/**
 * Each value of `kind` in the context is replaced by its own placeholder, numbered in the
 * order the context lists the values, so a placeholder can be put back as exactly one value.
 */
const identityRule = (kind: IdentityKind): Rule => ({
  id: IDENTITY_RULE_IDS[kind],
  find: (text, context) => {
    // The ordinal counts only the private values, so they are filtered before numbering.
    const values = [
      ...new Set(context.identities.flatMap(each => (each.kind === kind ? [each.value] : []))),
    ].filter(value => isPrivateIdentity({ kind, value }));

    return withoutOverlaps(
      values
        .map((value, ordinal) => ({ value, replacement: identityPlaceholder(kind, ordinal) }))
        .sort((a, b) => b.value.length - a.value.length || a.value.localeCompare(b.value))
        .flatMap(({ value, replacement }) =>
          encodings(value).flatMap(encoded => wordLiteral(kind, encoded, replacement, text))
        )
    );
  },
});

/**
 * The identities known by value. The org ID shape is matched by `composio-org-id` too; the
 * literal gives each known org ID its own placeholder, and catches the UUID an org also goes by.
 */
const identities: ReadonlyArray<Rule> = [
  identityRule('org-name'),
  identityRule('project-id'),
  identityRule('project-name'),
  identityRule('project-nano-id'),
  identityRule('user-id'),
  identityRule('username'),
];

/**
 * Applied in this order. Values known exactly come first, then whole header and secret field
 * values, then key shapes from the most specific prefix to the least, then personal data.
 */
export const RULES: ReadonlyArray<Rule> = [
  environmentCredentials,
  jsonHeader,
  jsonHeaderArrayTail,
  escapedJsonHeader,
  jsonHeaderPair,
  headerLine,
  jsonSecretField,
  escapedJsonSecretField,
  // Before the `ok_` key shape, which would give every org ID the first org's placeholder.
  identityRule('org-id'),
  ...keyShapes,
  orgSlugInUrl,
  email,
  ...homePaths,
  // After the home paths, so a username inside `/Users/<name>` goes with its path.
  ...identities,
];

/** Rule ids, for reports and tests. */
export const RULE_IDS: ReadonlyArray<string> = [...new Set(RULES.map(rule => rule.id))];

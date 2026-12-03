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

export interface ScanContext {
  readonly credentials: ReadonlyArray<EnvCredential>;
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
const MIN_CREDENTIAL_LENGTH = 8;

/** The forms a credential takes on the wire: verbatim, inside a JSON string, in a URL. */
const encodings = (value: string): ReadonlyArray<string> => [
  ...new Set([value, JSON.stringify(value).slice(1, -1), encodeURIComponent(value)]),
];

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
          encodings(credential.value).flatMap(encoded =>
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

/** The same pair one level down: JSON carried inside a JSON string. */
const escapedJsonHeader = pattern(
  'sensitive-header',
  new RegExp('\\\\"(?:' + headerNames + ')\\\\"\\s*:\\s*\\\\"((?:(?!\\\\").)*?)\\\\"', 'i'),
  { group: 1, replacement: HEADER_PLACEHOLDER }
);

/**
 * A header line as HTTP tools print it ("> authorization: …"). A line starts at a real line
 * break or, inside a JSON string, at an escaped one. Escape sequences are taken as units so
 * that the surrounding JSON stays valid.
 */
const headerLine = pattern(
  'sensitive-header',
  new RegExp(
    '(?:^|\\\\[nr])[ \\t]*(?:[<>*][ \\t]*)?(?:' +
      headerNames +
      ')[ \\t]*:[ \\t]*((?:\\\\\\\\|\\\\"|\\\\[^nrt"\\\\]|[^\\r\\n"\\\\])+)',
    'im'
  ),
  { group: 1, replacement: HEADER_PLACEHOLDER }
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

/**
 * Applied in this order. Values known exactly come first, then whole header values, then
 * key shapes from the most specific prefix to the least, then personal data.
 */
export const RULES: ReadonlyArray<Rule> = [
  environmentCredentials,
  jsonHeader,
  jsonHeaderArrayTail,
  escapedJsonHeader,
  headerLine,
  ...keyShapes,
  email,
  ...homePaths,
];

/** Rule ids, for reports and tests. */
export const RULE_IDS: ReadonlyArray<string> = [...new Set(RULES.map(rule => rule.id))];

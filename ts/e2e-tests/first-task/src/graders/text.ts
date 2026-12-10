/** Text handling shared by the graders: entity decoding, URLs, and JSON found inside strings. */
import { Option, Schema } from 'effect';

/** A table from a name found in text to the text it stands for. */
interface TextByName {
  readonly [name: string]: string;
}

const NAMED_ENTITIES: TextByName = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/**
 * The character a numeric entity names. A number that is no character (past U+10FFFF, a
 * surrogate, or zero) becomes U+FFFD, as a browser shows it.
 */
const characterOf = (code: number): string =>
  code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff)
    ? String.fromCodePoint(code)
    : '\ufffd';

const decodeEntities = (text: string): string =>
  text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body.startsWith('#x') || body.startsWith('#X')) {
      return characterOf(Number.parseInt(body.slice(2), 16));
    }

    if (body.startsWith('#')) return characterOf(Number.parseInt(body.slice(1), 10));

    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });

/** Repeated until nothing changes, so a tag that only forms once another is removed goes too. */
const withoutTags = (html: string): string => {
  let text = html;

  for (;;) {
    const next = text.replace(/<[^>]+>/g, '');

    if (next === text) return text;

    text = next;
  }
};

/** Hacker News stores comments as HTML with entities; this is the text a reader sees. */
export const plainText = (html: string): string =>
  decodeEntities(withoutTags(html.replace(/<p>/gi, '\n\n')))
    .replace(/[ \t]+/g, ' ')
    .trim();

/** Lower-case words and digits only, for comparing a title or a name across punctuation. */
export const words = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/**
 * A URL with a scheme, or a bare `host.tld/path` as answers sometimes write a link. It ends at
 * whitespace and at the characters prose and Markdown put around a link, typographic quotes,
 * dashes and the ellipsis included.
 */
const URL_PATTERN =
  /(?:https?:\/\/|(?<![\w@/.:-])(?=(?:[a-z0-9-]+\.)+(?:com|org|net|dev|io)\/))[^\s<>"'`)\]}|~\\\u2018\u2019\u201c\u201d\u2013\u2014\u2026]+/gi;

const HAS_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;

const withScheme = (url: string): string => (HAS_SCHEME.test(url) ? url : `https://${url}`);

/** URLs written in a text, without the punctuation that follows them in prose. */
export const urlsIn = (text: string): ReadonlyArray<string> =>
  (text.match(URL_PATTERN) ?? []).map(url => withScheme(url.replace(/[.,;:!?*_]+$/, '')));

const decodeUrl = Schema.decodeUnknownOption(Schema.URLFromString);

export const parseUrl = (text: string): URL | null => Option.getOrNull(decodeUrl(text));

/**
 * Host and path of a page in lower case, without scheme, fragment, query, trailing slash or
 * a trailing `index.md` (the "view as Markdown" form of a docs page).
 */
export const pageKey = (url: string): string | null => {
  const parsed = parseUrl(withScheme(url.trim()));

  if (parsed === null) return null;

  const path = parsed.pathname
    .toLowerCase()
    .replace(/\/index\.(?:mdx?|html?)$/, '')
    .replace(/\/+$/, '');

  return `${parsed.hostname.toLowerCase()}${path}`;
};

const HN_HOST = 'news.ycombinator.com';

/**
 * The item a Hacker News link points at. `item?id=N` names item N; the in-thread form
 * `item?id=STORY#N` names the story and anchors a comment in it.
 */
export const hnItemRef = (
  url: string
): { readonly id: number; readonly anchor: number | null } | null => {
  const parsed = parseUrl(withScheme(url.trim()));

  if (parsed === null || parsed.hostname.toLowerCase() !== HN_HOST) return null;

  if (parsed.pathname.replace(/\/+$/, '') !== '/item') return null;

  const id = /^\d+/.exec(parsed.searchParams.get('id') ?? '')?.[0];

  if (id === undefined) return null;

  const anchor = /^#(\d+)$/.exec(parsed.hash)?.[1];

  return { id: Number(id), anchor: anchor === undefined ? null : Number(anchor) };
};

export const hostOf = (url: string): string | null => parseUrl(url)?.hostname.toLowerCase() ?? null;

const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** The JSON value a string holds, when the whole string is JSON. */
export const parseJson = (text: string): Option.Option<unknown> => {
  const trimmed = text.trim();

  if (!/^[[{"]/.test(trimmed)) return Option.none();

  return decodeJson(trimmed);
};

const MAX_EMBEDDED_VALUES = 64;

/**
 * JSON objects and arrays embedded in other text, such as a command's stdout between log
 * lines. Each top-level balanced `{…}` or `[…]` that parses is returned.
 */
export const embeddedJson = (text: string): ReadonlyArray<unknown> => {
  const found: Array<unknown> = [];

  let index = 0;

  while (index < text.length && found.length < MAX_EMBEDDED_VALUES) {
    const open = text[index];

    if (open !== '{' && open !== '[') {
      index += 1;
      continue;
    }

    const end = balancedEnd(text, index);

    if (end === null) {
      index += 1;
      continue;
    }

    const parsed = decodeJson(text.slice(index, end + 1));

    if (Option.isSome(parsed)) {
      found.push(parsed.value);
      index = end + 1;
    } else {
      index += 1;
    }
  }

  return found;
};

const PYTHON_CONSTANTS: TextByName = {
  True: 'true',
  False: 'false',
  None: 'null',
};

const PYTHON_ESCAPES: TextByName = { n: '\n', t: '\t', r: '\r', '0': '\0' };

/** How many hex digits follow `\x`, `\u` or `\U`; 0 after any other escape letter. */
const hexEscapeWidth = (letter: string): number => {
  switch (letter) {
    case 'x':
      return 2;
    case 'u':
      return 4;
    case 'U':
      return 8;
    default:
      return 0;
  }
};

/**
 * Rewrites the Python literal that starts at `start` (a dict, list or tuple as `print` shows
 * it: single-quoted strings, `True`, `None`, trailing commas) as JSON text. `null` when the
 * text there is not a literal, for example when it holds a name or a call.
 */
const pythonLiteralAt = (
  text: string,
  start: number
): { readonly json: string; readonly end: number } | null => {
  const out: Array<string> = [];
  const closers: Array<string> = [];

  let index = start;

  while (index < text.length) {
    const char = text[index] ?? '';

    if (char === "'" || char === '"') {
      let value = '';
      let cursor = index + 1;

      for (; cursor < text.length && text[cursor] !== char; cursor += 1) {
        if (text[cursor] !== '\\') {
          value += text[cursor];
          continue;
        }

        const escaped = text[cursor + 1] ?? '';
        const width = hexEscapeWidth(escaped);

        if (width > 0) {
          const code = Number.parseInt(text.slice(cursor + 2, cursor + 2 + width), 16);

          if (Number.isNaN(code) || code > 0x10ffff) return null;

          value += String.fromCodePoint(code);
        } else {
          value += PYTHON_ESCAPES[escaped] ?? escaped;
        }

        cursor += 1 + width;
      }

      if (cursor >= text.length) return null;

      out.push(JSON.stringify(value));
      index = cursor + 1;
      continue;
    }

    if (char === '{' || char === '[' || char === '(') {
      out.push(char === '{' ? '{' : '[');
      closers.push(char === '{' ? '}' : ']');
      index += 1;
      continue;
    }

    if (char === '}' || char === ']' || char === ')') {
      const closer = char === '}' ? '}' : ']';

      if (closers.pop() !== closer) return null;

      // `(1,)` and `[1, 2,]` are valid Python and not valid JSON.
      while (out.length > 0 && (out.at(-1) ?? '').trim() === '') out.pop();

      if (out.at(-1) === ',') out.pop();

      out.push(closer);

      if (closers.length === 0) return { json: out.join(''), end: index };

      index += 1;
      continue;
    }

    const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(text.slice(index, index + 40))?.[0];

    if (word !== undefined) {
      const next = text[index + word.length];

      // A string prefix such as b'…' or r"…" is dropped; the string itself is read next.
      if (/^(?:[bru]|rb|br)$/i.test(word) && (next === "'" || next === '"')) {
        index += word.length;
        continue;
      }

      const constant = PYTHON_CONSTANTS[word];

      if (constant === undefined) return null;

      out.push(constant);
      index += word.length;
      continue;
    }

    out.push(char);
    index += 1;
  }

  return null;
};

const MAX_PYTHON_ATTEMPTS = 512;

/**
 * Python dicts, lists and tuples printed into other text, as a sandbox variant's `print(result)`
 * leaves them. A span that is already valid JSON is skipped: `embeddedJson` returns it.
 */
export const embeddedPython = (text: string): ReadonlyArray<unknown> => {
  const found: Array<unknown> = [];

  let attempts = 0;
  let index = 0;

  while (
    index < text.length &&
    found.length < MAX_EMBEDDED_VALUES &&
    attempts < MAX_PYTHON_ATTEMPTS
  ) {
    const open = text[index];

    if (open !== '{' && open !== '[' && open !== '(') {
      index += 1;
      continue;
    }

    attempts += 1;
    const literal = pythonLiteralAt(text, index);

    if (literal === null) {
      index += 1;
      continue;
    }

    const parsed = decodeJson(literal.json);
    const alreadyJson = Option.isSome(decodeJson(text.slice(index, literal.end + 1)));

    if (Option.isSome(parsed) && !alreadyJson) found.push(parsed.value);

    index = Option.isSome(parsed) ? literal.end + 1 : index + 1;
  }

  return found;
};

/** Index of the bracket that closes the one at `start`, skipping brackets inside strings. */
const balancedEnd = (text: string, start: number): number | null => {
  let depth = 0;
  let inString = false;

  for (let index = start; index < text.length; index += 1) {
    const char = text[index];

    if (inString) {
      if (char === '\\') index += 1;
      else if (char === '"') inString = false;

      continue;
    }

    if (char === '"') inString = true;
    else if (char === '{' || char === '[') depth += 1;
    else if (char === '}' || char === ']') {
      depth -= 1;

      if (depth === 0) return index;
    }
  }

  return null;
};

export const clip = (text: string, max = 160): string => {
  const flat = text.replace(/\s+/g, ' ').trim();

  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`;
};

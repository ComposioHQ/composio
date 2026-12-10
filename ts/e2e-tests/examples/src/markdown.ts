/**
 * Fence and heading scanner for README files, which are plain CommonMark and never MDX.
 * Docs pages are not scanned here: they go through the docs' own extractor (docs-blocks.mjs).
 */

export interface ScannedFence {
  readonly index: number;
  /** 1-based line of the opening fence. */
  readonly line: number;
  readonly language: string;
  readonly info: string;
  readonly code: string;
  readonly heading: string | null;
}

export interface ScannedHeading {
  readonly line: number;
  readonly text: string;
}

// Leading whitespace is unbounded on purpose: fences nested in list items are indented past
// the three columns CommonMark allows at the top level.
const OPENING = /^\s*(?:>\s?)*(`{3,}|~{3,})(.*)$/;
const QUOTE_PREFIX = /^\s*(?:>\s?)+/;

interface Scan {
  readonly fences: ReadonlyArray<ScannedFence>;
  readonly headings: ReadonlyArray<ScannedHeading>;
}

/** One pass over the source: fences are found first so a `#` inside code is never a heading. */
export const scanMarkdown = (source: string): Scan => {
  const lines = source.split('\n');
  const fences: Array<ScannedFence> = [];
  const headings: Array<ScannedHeading> = [];

  let open: {
    marker: string;
    line: number;
    info: string;
    indent: number;
    quoted: boolean;
    body: Array<string>;
  } | null = null;

  for (const [offset, raw] of lines.entries()) {
    const written = raw.endsWith('\r') ? raw.slice(0, -1) : raw;
    // Inside a fence that opened in a blockquote, every line carries the quote marker too.
    const line: string = open?.quoted === true ? written.replace(QUOTE_PREFIX, '') : written;

    if (open !== null) {
      const closing = line.trim();

      if (closing.startsWith(open.marker) && /^(`+|~+)$/.test(closing)) {
        const info = open.info.trim();

        fences.push({
          index: fences.length,
          line: open.line,
          language: (info.split(/\s+/)[0] ?? '').toLowerCase(),
          info,
          code: open.body.join('\n'),
          heading: headings.at(-1)?.text ?? null,
        });
        open = null;
      } else {
        const indent = open.indent;

        open.body.push(line.slice(0, indent).trim() === '' ? line.slice(indent) : line.trimStart());
      }

      continue;
    }

    const match = OPENING.exec(line);

    if (match !== null) {
      const marker = match[1] ?? '```';
      const info = match[2] ?? '';

      // A backtick fence cannot carry backticks in its info string: that is inline code.
      if (!(marker.startsWith('`') && info.includes('`'))) {
        const quoted = QUOTE_PREFIX.test(line);
        const indent: number = line.replace(QUOTE_PREFIX, '').indexOf(marker);

        open = { marker, line: offset + 1, info, indent, quoted, body: [] };
        continue;
      }
    }

    const heading = /^ {0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);

    if (heading !== null) headings.push({ line: offset + 1, text: heading[2] ?? '' });
  }

  return { fences, headings };
};

/** The heading in force at `line`, for blocks located by another parser. */
export const headingAt = (headings: ReadonlyArray<ScannedHeading>, line: number): string | null => {
  let found: string | null = null;

  for (const heading of headings) {
    if (heading.line > line) break;

    found = heading.text;
  }

  return found;
};

/**
 * The text `install.sh --help` prints, read from the `print_usage` function: the installer
 * documents its commands there and nowhere else in the script.
 */
export const installerUsage = (
  script: string
): { readonly line: number; readonly text: string } | null => {
  const lines = script.split('\n');
  const start = lines.findIndex(line => /^print_usage\(\)\s*\{/.test(line));

  if (start < 0) return null;

  const end = lines.findIndex((line, index) => index > start && line.startsWith('}'));

  if (end < 0) return null;

  const text: Array<string> = [];

  for (const line of lines.slice(start + 1, end)) {
    const literal = /^\s*(['"])(.*)\1\s*\\?\s*$/.exec(line);

    if (literal === null) continue;

    const body = literal[2] ?? '';

    text.push(literal[1] === '"' ? body.replace(/\\([$`"\\])/g, '$1') : body);
  }

  return text.length === 0 ? null : { line: start + 1, text: text.join('\n') };
};

const unquote = (literal: string): string | null => {
  const match = /^(['"])((?:\\.|(?!\1).)*)\1$/.exec(literal);

  if (match === null) return null;

  return (match[2] ?? '').replace(/\\(.)/g, (_, char: string) => (char === 'n' ? '\n' : char));
};

export interface LiteralFences {
  /** Fences written out as consecutive string literals: a published snippet with fixed bytes. */
  readonly literal: ReadonlyArray<{
    readonly line: number;
    readonly language: string;
    readonly code: string;
  }>;
  /** Fences whose body is computed at request time (for instance from the OpenAPI document). */
  readonly computed: number;
}

/**
 * Finds Markdown fences a TypeScript generator emits as string literals, one array element
 * per line. A fence whose body is not made of plain literals is counted, not extracted.
 */
export const literalFences = (source: string): LiteralFences => {
  const lines = source.split('\n');
  const literal: Array<{ line: number; language: string; code: string }> = [];

  let computed = 0;

  for (let index = 0; index < lines.length; index++) {
    const opening = /^\s*(['"])```(\w+)\1,\s*$/.exec(lines[index] ?? '');

    if (opening === null) {
      if (/```\w+/.test(lines[index] ?? '')) computed += 1;

      continue;
    }

    const body: Array<string> = [];

    let closed = false;
    let cursor = index + 1;

    for (; cursor < lines.length; cursor++) {
      const element = /^\s*((['"]).*\2),\s*$/.exec(lines[cursor] ?? '');
      const value = element === null ? null : unquote(element[1] ?? '');

      if (value === null) break;

      if (value === '```') {
        closed = true;
        break;
      }

      body.push(value);
    }

    if (closed) {
      literal.push({ line: index + 1, language: opening[2] ?? '', code: body.join('\n') });
      index = cursor;
    } else {
      computed += 1;
    }
  }

  return { literal, computed };
};

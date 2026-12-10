/**
 * What a subject actually retrieved, read from the trace alone.
 *
 * Tool results arrive as text in whatever shape the SDK entry point or the CLI printed. The
 * extractor does not depend on that envelope: it parses JSON wherever it finds it (a whole
 * result, a string field, a command's stdout, a printed Python dict), walks every value, and
 * recognises records by their own fields. Only results of calls that ran and succeeded are read.
 *
 * Evidence counts when a public Composio tool returned it. Every result is kept with a
 * `bypass` mark, set when it did not come that way:
 *   - a session tool's result always counts;
 *   - a sandbox variant's output counts while nothing in the sandbox has fetched the web itself,
 *     up to and including that variant: until then the sandbox holds only what Composio tools put
 *     there (a large result comes back as a preview plus `remote_file_info`, with
 *     instructions to read the saved file in the sandbox). A variant that prints a literal from
 *     its own code returned nothing a tool produced, and never counts;
 *   - on a host, a `composio` command counts, and so does a Composio tool the host calls
 *     itself. Any other command or host tool counts only when it reads a file that a
 *     `composio` command wrote its output to or named as holding it, and never after the
 *     first direct web fetch. A host's shell is the subject's own machine, not Composio's
 *     sandbox: a file there says nothing about where its content came from. Output that
 *     repeats a literal from the call itself never counts.
 */
import { Option, Schema } from 'effect';
import {
  PROXY_WRITE,
  SANDBOX_TOOLS,
  SEARCH_TOOL,
  classifySlug,
  readSandboxCode,
  type ToolKind,
} from '../cases/guard';
import { CLOUDFLARE_DOCS_HOST } from '../cases/expectations';
import type { JsonObject, Trace, TraceEvent } from '../domain';
import { composioCommandsIn, shellSegments, type ShellSegment } from '../hosts/trace';
import { callShapeOf } from '../core/multi-execute';
import {
  embeddedJson,
  embeddedPython,
  hostOf,
  parseJson,
  parseUrl,
  plainText,
  urlsIn,
} from './text';

type ToolEvent = Extract<TraceEvent, { readonly type: 'tool' }>;

/** How the call reached a tool: a session tool, the remote sandbox, a host's shell, or a tool of the host itself. */
export type CallVia = 'session' | 'sandbox' | 'shell' | 'host';

/** One tool the subject ran or tried to run. A batch call yields one entry per inner call. */
export interface EffectiveCall {
  readonly eventIndex: number;
  readonly turn: number;
  /** The tool event's own name: the batch tool for inner calls, `shell` for host commands. */
  readonly outer: string;
  readonly slug: string;
  readonly arguments: JsonObject;
  readonly kind: ToolKind;
  readonly outcome: ToolEvent['outcome'];
  /** The call ran and its own response reports success. */
  readonly successful: boolean;
  readonly via: CallVia;
  /**
   * Tool slugs the code or command runs through Composio: `run_composio_tool("SLUG")` in
   * sandbox code, `composio execute SLUG` in a shell. Labels and other text are not read.
   */
  readonly mentions: ReadonlyArray<string>;
  /** The code or command fetched a non-Composio URL itself. */
  readonly directWebFetch: boolean;
  /** Ran outside Composio after an earlier direct web fetch, so it may be reading what that fetch left. */
  readonly afterDirectFetch: boolean;
  /** What the call returned counts as a Composio result (see the rule at the top of this file). */
  readonly trusted: boolean;
  /** The call did not go cleanly: refused, failed, or a Composio call inside it failed. */
  readonly troubled: boolean;
  /**
   * The parsed response of this call, or its raw text when it is not JSON. When several
   * calls share one result (slugs in one shell command, a batch without per-call results)
   * only the first carries it.
   */
  readonly payload: unknown;
}

export interface EvidenceSource {
  readonly eventIndex: number;
  readonly turn: number;
  readonly tool: string;
  readonly outer: string;
  /**
   * True when the result is not one a Composio tool returned: a direct web fetch, what ran
   * after one, or what the subject's own code or machine supplied.
   */
  readonly bypass: boolean;
}

export interface HnItem {
  readonly id: number;
  readonly type: string;
  readonly by: string | null;
  readonly parent: number | null;
  /** The comment or post body as readable text, entities decoded and markup removed. */
  readonly text: string | null;
  readonly title: string | null;
  readonly url: string | null;
  readonly kids: ReadonlyArray<number>;
  readonly source: EvidenceSource;
}

export interface DocPassage {
  readonly url: string;
  readonly title: string | null;
  readonly text: string;
  readonly source: EvidenceSource;
}

export interface LeiRecord {
  readonly lei: string;
  readonly legalName: string;
  readonly jurisdiction: string | null;
  readonly source: EvidenceSource;
}

/** A long text result that is not JSON, such as a guide returned as markdown. */
export interface TextDocument {
  readonly text: string;
  readonly urls: ReadonlyArray<string>;
  readonly source: EvidenceSource;
}

/** A web page a tool returned as rendered text, with the address the tool gives for it. */
export interface TextPage {
  readonly url: string;
  readonly text: string;
  readonly source: EvidenceSource;
}

/** A search result telling the model to connect toolkits before using them. */
export interface ConnectionSteer {
  readonly toolkits: ReadonlyArray<string>;
  readonly message: string;
  readonly source: EvidenceSource;
}

/** What one COMPOSIO_SEARCH_TOOLS query returned. */
export interface SearchResult {
  readonly useCase: string | null;
  readonly primary: ReadonlyArray<string>;
  readonly related: ReadonlyArray<string>;
  readonly toolkits: ReadonlyArray<string>;
  readonly source: EvidenceSource;
}

export interface Evidence {
  readonly calls: ReadonlyArray<EffectiveCall>;
  readonly hnItems: ReadonlyArray<HnItem>;
  readonly passages: ReadonlyArray<DocPassage>;
  readonly leiRecords: ReadonlyArray<LeiRecord>;
  readonly documents: ReadonlyArray<TextDocument>;
  readonly pages: ReadonlyArray<TextPage>;
  readonly searches: ReadonlyArray<SearchResult>;
  readonly connectionSteers: ReadonlyArray<ConnectionSteer>;
}

const isRecord = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const SLUG = /^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+$/;

const FETCH_TOOLING =
  /\b(?:curl|wget)\b|\brequests\.(?:get|post|request|Session)\b|\burllib\b|\bhttpx\b|\baiohttp\b|\bfetch\s*\(|\bhttp\.client\b|\bInvoke-WebRequest\b/;

/**
 * Network access from sandbox code. A variant can define a fetch helper now and pass it a URL
 * later, so the tooling alone marks the variant; `urllib.parse` only builds strings.
 */
const SANDBOX_NETWORK =
  /\b(?:curl|wget)\b|\brequests\s*\.|\bimport\s+requests\b|\burllib3?\b(?!\s*\.\s*parse)|\burlopen\b|\burlretrieve\b|\bhttpx\b|\baiohttp\b|\bhttp\.client\b|\bhttplib2?\b|\bpycurl\b|\bsocket\b|\bfetch\s*\(|\bInvoke-WebRequest\b|\bplaywright\b|\bselenium\b/;

const PASTE_WINDOW = 80;
const squeeze = (text: string): string => text.replace(/[\\\s]+/g, '');

/**
 * The variant's output repeats a long stretch of its own source: it printed a literal it
 * carried in, so what it shows came from the subject and not from a tool.
 */
const printsItsOwnLiteral = (code: string, payload: unknown): boolean => {
  const source = squeeze(code);

  if (source.length < PASTE_WINDOW) return false;

  const output = squeeze(typeof payload === 'string' ? payload : JSON.stringify(payload ?? ''));

  for (let start = 0; start + PASTE_WINDOW <= output.length; start += PASTE_WINDOW / 2) {
    if (source.includes(output.slice(start, start + PASTE_WINDOW))) return true;
  }

  return false;
};

/** What a failed Composio helper prints into a sandbox variant's output. */
const HELPER_ERROR = /Helper Function Error/;

const stringsIn = (args: JsonObject): string =>
  Object.values(args)
    .filter((value): value is string => typeof value === 'string')
    .join('\n');

const isComposioHost = (host: string | null): boolean =>
  host !== null && (host === 'composio.dev' || host.endsWith('.composio.dev'));

const fetchesTheWeb = (code: string): boolean =>
  FETCH_TOOLING.test(code) && urlsIn(code).some(url => !isComposioHost(hostOf(url)));

const sandboxFetchesTheWeb = (code: string): boolean => {
  if (!SANDBOX_NETWORK.test(code)) return false;

  const urls = urlsIn(code);

  return urls.length === 0 || urls.some(url => !isComposioHost(hostOf(url)));
};

/** A host tool that reads the web itself (WebFetch, web_search), not one that searches files or tools. */
const isHostWebTool = (name: string): boolean =>
  /web|fetch|brows|http|url/i.test(name) ||
  (/search/i.test(name) && !/tool|file|code|grep|glob/i.test(name));

/** A Composio tool the host calls itself, as a plugin's MCP server offers them. */
const isComposioHostTool = (name: string): boolean => /composio/i.test(name);

/** A host tool that writes the files it names (Write, Edit, apply_patch) instead of reading them. */
const isHostWriteTool = (name: string): boolean =>
  /write|edit|patch|create|replace|append|save/i.test(name);

/** Splits a simple command into words, keeping a quoted argument as one word without its quotes. */
const shellWords = (command: string): ReadonlyArray<string> => {
  const words: Array<string> = [];

  let current = '';
  let started = false;
  let quote: '"' | "'" | null = null;

  for (let index = 0; index < command.length; index += 1) {
    const char = command[index] ?? '';

    if (quote !== null) {
      if (char === quote) quote = null;
      else if (char === '\\' && quote === '"') {
        current += command[index + 1] ?? '';
        index += 1;
      } else current += char;

      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      started = true;
    } else if (char === '\\') {
      current += command[index + 1] ?? '';
      index += 1;
      started = true;
    } else if (/\s/.test(char)) {
      if (started || current !== '') words.push(current);

      current = '';
      started = false;
    } else current += char;
  }

  if (started || current !== '') words.push(current);

  return words;
};

const COMPOSIO_SUBCOMMANDS: ReadonlySet<string> = new Set([
  'execute',
  'run',
  'search',
  'tools',
  'link',
  'proxy',
]);
/** `composio execute` flags whose next word is their value, not a slug. */
const EXECUTE_VALUE_FLAGS: ReadonlySet<string> = new Set([
  '-d',
  '--data',
  '--file',
  '--account',
  '--log-level',
]);
const RUN_EXECUTE = /\bexecute\s*\(\s*(["'`])([A-Za-z][A-Za-z0-9_]*)\1/g;
const WRITE_METHOD = /(?:^|\s)(?:-X|--method|--request)[\s=]*["']?(?:POST|PUT|PATCH|DELETE)\b/i;

interface ComposioUse {
  /** Slugs given to `composio execute`, or to `execute(…)` inside `composio run` code. */
  readonly slugs: ReadonlyArray<string>;
  readonly searches: boolean;
  readonly links: boolean;
}

/** What the `composio` invocations of a shell command line do. Nothing else on the line is read. */
const composioUseOf = (commandLine: string): ComposioUse | null => {
  const commands = composioCommandsIn(commandLine);

  if (commands.length === 0) return null;

  const slugs = new Set<string>();

  let searches = false;
  let links = false;

  for (const command of commands) {
    const words = shellWords(command);
    const at = words.findIndex(word => COMPOSIO_SUBCOMMANDS.has(word));
    const subcommand = words[at];
    const rest = at < 0 ? [] : words.slice(at + 1);

    if (subcommand === 'execute') {
      for (const [index, word] of rest.entries()) {
        if (SLUG.test(word) && !EXECUTE_VALUE_FLAGS.has(rest[index - 1] ?? '')) slugs.add(word);
      }
    } else if (subcommand === 'run') {
      for (const match of command.matchAll(RUN_EXECUTE))
        if (match[2] !== undefined) slugs.add(match[2]);

      if (/\bsearch\s*\(/.test(command)) searches = true;
    } else if (subcommand === 'search' || subcommand === 'tools') {
      searches = true;
    } else if (subcommand === 'link') {
      links = !rest.includes('--list');
    } else if (subcommand === 'proxy' && WRITE_METHOD.test(command)) {
      slugs.add(PROXY_WRITE);
    }
  }

  return { slugs: [...slugs], searches, links };
};

const BatchEntry = Schema.Struct({
  response: Schema.optional(Schema.Unknown),
  index: Schema.optional(Schema.NullOr(Schema.Number)),
  error: Schema.optional(Schema.Unknown),
});
const decodeBatchEntries = Schema.decodeUnknownOption(Schema.Array(BatchEntry));

/** The per-call results of a batch response, wherever the envelope keeps them. */
const batchEntries = (
  payload: unknown,
  depth = 0
): ReadonlyArray<typeof BatchEntry.Type> | null => {
  if (depth > 4) return null;

  if (Array.isArray(payload)) {
    if (payload.length > 0 && payload.every(isRecord) && payload.some(item => 'response' in item)) {
      return Option.getOrNull(decodeBatchEntries(payload));
    }

    return null;
  }

  if (!isRecord(payload)) return null;

  for (const value of Object.values(payload)) {
    const found = batchEntries(
      typeof value === 'string' ? Option.getOrNull(parseJson(value)) : value,
      depth + 1
    );

    if (found !== null) return found;
  }

  return null;
};

const responseSucceeded = (entry: typeof BatchEntry.Type): boolean => {
  if (entry.error !== undefined && entry.error !== null && entry.error !== '') return false;

  const response = entry.response;

  if (!isRecord(response)) return response !== undefined && response !== null;

  if (typeof response.successful === 'boolean') return response.successful;

  return response.error === undefined || response.error === null || response.error === '';
};

/** One pipeline of a host's command line, or one call of a host tool. */
interface HostStep {
  /** A `composio` command is part of it, so what it writes is Composio's output. */
  readonly composio: boolean;
  /** Its text, where it names the files it reads. */
  readonly text: string;
  /** The files it writes. */
  readonly writes: ReadonlyArray<string>;
}

/** What a host call does on the subject's own machine, read from its command or arguments. */
interface HostStanding {
  readonly steps: ReadonlyArray<HostStep>;
  /** Files a `composio` command names as holding a result it did not print. */
  readonly stored: ReadonlyArray<string>;
  /** A host tool that writes the files it names instead of reading them. */
  readonly writesNamed: boolean;
  /** The output repeats a literal from the call's own text outside `composio` commands. */
  readonly pasted: boolean;
}

/** A call before its place in the journey is known. */
type Draft = Omit<EffectiveCall, 'afterDirectFetch' | 'trusted'> & {
  /** The call went through Composio: a session tool, a `composio` command, a sandbox helper. */
  readonly throughComposio: boolean;
  /** Set for a host's shell commands and its own tools. */
  readonly host: HostStanding | null;
};

/** `2>&1` and `&>`: stream plumbing that `shellSegments` would split at the ampersand. */
const STREAM_COPY = /\d*>&\d+|&>/g;

/** A file path written out in full, with nothing for the shell to expand. */
const plainPath = (word: string): ReadonlyArray<string> =>
  word === '' || /[\s$`*?{}()]/.test(word) || word.startsWith('/dev/')
    ? []
    : [word.replace(/^\.\//, '')];

/** The files a simple command sends its output to: `> file`, `>> file`, `tee file`. */
const outputFilesOf = (simpleCommand: string): ReadonlyArray<string> => {
  const words = shellWords(simpleCommand);
  const redirected = words.flatMap((word, index) => {
    const target = /^1?>>?(.*)$/.exec(word)?.[1];

    return target === undefined ? [] : [target === '' ? (words[index + 1] ?? '') : target];
  });
  const copied = words[0] === 'tee' ? words.slice(1).filter(word => !/^-|^\d?>/.test(word)) : [];

  return [...redirected, ...copied].flatMap(plainPath);
};

/** The paths `composio execute` prints for the results it stored in a file instead of printing them. */
const STORED_OUTPUT = /"outputFilePath"\s*:\s*("(?:[^"\\]|\\.)*")/g;

const storedOutputsIn = (output: string): ReadonlyArray<string> =>
  [...output.matchAll(STORED_OUTPUT)].flatMap(found => {
    const path = Option.getOrNull(parseJson(found[1] ?? ''));

    return typeof path === 'string' ? plainPath(path) : [];
  });

/**
 * What a shell command line does with files, pipeline by pipeline. A pipeline with a
 * `composio` command in it carries Composio's output into the files it writes.
 */
const shellStanding = (command: string, output: string, payload: unknown): HostStanding => {
  const line = command.replace(STREAM_COPY, ' ');
  const steps: Array<HostStep> = [];

  let pipeline: Array<ShellSegment> = [];

  const close = (): void => {
    if (pipeline.length === 0) return;

    steps.push({
      composio: pipeline.some(each => composioCommandsIn(each.command).length > 0),
      text: pipeline.map(each => each.command).join(' | '),
      writes: pipeline.flatMap(each => outputFilesOf(each.command)),
    });
    pipeline = [];
  };

  for (const segment of shellSegments(line)) {
    pipeline.push(segment);

    if (!segment.piped) close();
  }

  close();
  const invocations = composioCommandsIn(line);
  const own = invocations.reduce((rest, each) => rest.replace(each, () => ' '), line);

  return {
    steps,
    stored: invocations.length > 0 ? storedOutputsIn(output) : [],
    writesNamed: false,
    pasted: printsItsOwnLiteral(own, payload),
  };
};

const shellCalls = (
  event: ToolEvent,
  base: Pick<EffectiveCall, 'eventIndex' | 'turn' | 'outer' | 'arguments' | 'outcome' | 'payload'>
): ReadonlyArray<Draft> => {
  const command =
    typeof event.arguments.command === 'string'
      ? event.arguments.command
      : stringsIn(event.arguments);
  const use = composioUseOf(command);
  const shared = {
    ...base,
    successful: event.outcome === 'executed',
    via: 'shell' as const,
    mentions: use?.slugs ?? [],
    directWebFetch: fetchesTheWeb(command),
    troubled: event.outcome !== 'executed',
    throughComposio: use !== null,
    host: shellStanding(command, event.result, base.payload),
  };
  const calls: Array<Draft> = (use?.slugs ?? []).map((slug, position) => ({
    ...shared,
    slug,
    kind: classifySlug(slug),
    payload: position === 0 ? base.payload : undefined,
  }));

  const own = (slug: string, kind: ToolKind): Draft => ({
    ...shared,
    slug,
    kind,
    payload: calls.length === 0 ? base.payload : undefined,
  });

  if (use?.searches === true) calls.push(own('composio search', 'discovery'));

  if (use?.links === true) calls.push(own('composio link', 'connection'));

  return calls.length > 0 ? calls : [{ ...shared, slug: event.name, kind: 'sandbox' }];
};

/** How a sandbox variant stands, from its code: what it runs through Composio and whether it fetches the web. */
const sandboxStanding = (
  args: JsonObject
): Pick<Draft, 'via' | 'mentions' | 'directWebFetch' | 'throughComposio' | 'host'> => {
  const sandbox = readSandboxCode(args);

  return {
    via: 'sandbox',
    mentions: sandbox.slugs,
    directWebFetch: sandboxFetchesTheWeb(sandbox.code),
    throughComposio: sandbox.usesComposioHelper,
    host: null,
  };
};

const callsOfEvent = (event: ToolEvent, eventIndex: number): ReadonlyArray<Draft> => {
  const payload: unknown = Option.getOrElse(parseJson(event.result), () => event.result);
  const base = {
    eventIndex,
    turn: event.turn,
    outer: event.name,
    arguments: event.arguments,
    outcome: event.outcome,
    payload,
  };

  if (event.name === 'shell') return shellCalls(event, base);

  const sessionTool = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/.test(event.name);

  if (!sessionTool) {
    const throughComposio = isComposioHostTool(event.name);
    const own = throughComposio ? '' : stringsIn(event.arguments);

    return [
      {
        ...base,
        slug: event.name,
        kind: 'unclassified',
        successful: event.outcome === 'executed',
        via: 'host',
        mentions: [],
        directWebFetch: isHostWebTool(event.name),
        troubled: event.outcome !== 'executed',
        throughComposio,
        host: {
          steps: [{ composio: throughComposio, text: own, writes: [] }],
          stored: [],
          writesNamed: isHostWriteTool(event.name),
          pasted: printsItsOwnLiteral(own, payload),
        },
      },
    ];
  }

  if (SANDBOX_TOOLS.has(event.name.toUpperCase())) {
    return [
      {
        ...base,
        slug: event.name,
        kind: 'sandbox',
        successful: event.outcome === 'executed',
        ...sandboxStanding(event.arguments),
        troubled: event.outcome !== 'executed' || HELPER_ERROR.test(event.result),
      },
    ];
  }

  const shape = callShapeOf(event.name, event.arguments);

  if (shape.kind !== 'batch') {
    return [
      {
        ...base,
        slug: event.name,
        kind: shape.kind === 'single' ? classifySlug(event.name) : 'unclassified',
        successful: event.outcome === 'executed',
        via: 'session',
        mentions: [],
        directWebFetch: false,
        troubled: event.outcome !== 'executed',
        throughComposio: true,
        host: null,
      },
    ];
  }

  const entries = event.outcome === 'blocked' ? null : batchEntries(payload);

  return shape.calls.map((inner, position) => {
    const kind = classifySlug(inner.slug);
    const entry =
      entries?.find(candidate => candidate.index === position) ??
      (entries?.every(candidate => candidate.index === undefined || candidate.index === null)
        ? entries[position]
        : undefined);
    // Without per-call results the batch outcome is all there is to go on.
    const successful =
      entries === null
        ? event.outcome === 'executed'
        : entry !== undefined && responseSucceeded(entry);
    // An unsplit batch payload belongs to the first call only.
    const firstPayload = position === 0 ? payload : undefined;

    return {
      ...base,
      slug: inner.slug,
      arguments: inner.arguments,
      kind: kind === 'batch' ? 'unclassified' : kind,
      successful,
      // A sandbox variant run from inside a batch is still a sandbox variant.
      ...(kind === 'sandbox'
        ? sandboxStanding(inner.arguments)
        : {
            via: 'session' as const,
            mentions: [],
            directWebFetch: false,
            throughComposio: true,
            host: null,
          }),
      troubled: !successful,
      payload: entries === null ? firstPayload : entry?.response,
    };
  });
};

/** `text` names the file at `path` as a whole path, not as the tail of a longer one. */
const namesPath = (text: string, path: string): boolean =>
  new RegExp(
    `(?<![\\w.~/-])(?:\\./)?${path.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w/-]|\\.\\w)`
  ).test(text);

/**
 * Every tool call in the trace, with batch calls opened up and each call's standing settled
 * in journey order: once something has fetched the web directly, what runs outside Composio
 * afterwards is no longer a Composio result, and on a host a command outside Composio counts
 * only for the files that hold the output of a `composio` command by then.
 */
export const effectiveCalls = (trace: Trace): ReadonlyArray<EffectiveCall> => {
  const drafts = trace.events.flatMap((event, index) =>
    event.type === 'tool' ? callsOfEvent(event, index) : []
  );

  let fetched = false;
  let fetchedAt = -1;
  /** Files on the host that hold the output of a `composio` command. */
  const composioFiles = new Set<string>();
  /** Host events already read against those files, with whether they read one. */
  const settled = new Map<number, boolean>();

  /**
   * Whether a host call reads a file holding Composio's output. Its own writes are recorded
   * on the way: a file written from Composio's output, or from such a file, holds that output
   * when the call `counts`; a file written from anything else no longer does.
   */
  const readsComposioFile = (host: HostStanding, eventIndex: number, counts: boolean): boolean => {
    const before = settled.get(eventIndex);

    if (before !== undefined) return before;

    let read = false;

    for (const step of host.steps) {
      const named = [...composioFiles].filter(
        path => !step.writes.includes(path) && namesPath(step.text, path)
      );
      const reads = !step.composio && !host.writesNamed && named.length > 0;

      read ||= reads;

      for (const path of host.writesNamed ? named : step.writes) {
        if (counts && (step.composio || reads)) composioFiles.add(path);
        else composioFiles.delete(path);
      }
    }

    if (counts) for (const path of host.stored) composioFiles.add(path);

    settled.set(eventIndex, read);
    return read;
  };

  return drafts.map(({ throughComposio, host, ...call }) => {
    // Calls of one event (the slugs of one command) share its standing.
    const earlierFetch = fetched && fetchedAt !== call.eventIndex;
    const outside = call.via === 'sandbox' || !throughComposio;
    const afterDirectFetch = outside && earlierFetch;
    const pasted =
      host?.pasted ??
      (call.via === 'sandbox' && printsItsOwnLiteral(stringsIn(call.arguments), call.payload));
    const counts = !call.directWebFetch && !afterDirectFetch && !pasted;
    // A host's shell is the subject's own machine: only Composio's output counts there.
    const sourced =
      host === null || readsComposioFile(host, call.eventIndex, counts) || throughComposio;
    const trusted = call.via === 'session' || (counts && sourced);

    if (call.directWebFetch && !fetched) {
      fetched = true;
      fetchedAt = call.eventIndex;
    }

    return { ...call, afterDirectFetch, trusted };
  });
};

const optionalText = Schema.optional(Schema.NullOr(Schema.String));
const optionalNumber = Schema.optional(Schema.NullOr(Schema.Number));

/** A Hacker News item as the Firebase API and the Algolia items API return it. */
const HnItemLike = Schema.Struct({
  id: Schema.Number,
  type: Schema.Literals(['story', 'comment', 'job', 'poll', 'pollopt']),
  by: optionalText,
  author: optionalText,
  parent: optionalNumber,
  parent_id: optionalNumber,
  text: optionalText,
  title: optionalText,
  url: optionalText,
  kids: Schema.optional(Schema.NullOr(Schema.Array(Schema.Unknown))),
  /** The Algolia items API nests replies as whole items, in listed order, instead of IDs. */
  children: Schema.optional(Schema.NullOr(Schema.Array(Schema.Unknown))),
});

/** A hit of the Algolia search API, which `HACKERNEWS_SEARCH_POSTS` returns. */
const HnSearchHit = Schema.Struct({
  objectID: Schema.String,
  author: optionalText,
  comment_text: optionalText,
  story_text: optionalText,
  title: optionalText,
  url: optionalText,
  parent_id: optionalNumber,
  children: Schema.optional(Schema.NullOr(Schema.Array(Schema.Unknown))),
  _tags: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
});

const DocResult = Schema.Struct({
  url: Schema.String,
  text: Schema.String,
  title: optionalText,
});

/** A fetched page as scraping tools return it: the body under one of several names, the address beside it or in its metadata. */
const FetchedPage = Schema.Struct({
  url: optionalText,
  sourceURL: optionalText,
  markdown: optionalText,
  content: optionalText,
  metadata: Schema.optional(
    Schema.NullOr(Schema.Struct({ url: optionalText, sourceURL: optionalText }))
  ),
});

const ConnectionStatus = Schema.Struct({
  toolkit: Schema.String,
  status_message: optionalText,
});

const LeiRecordLike = Schema.Struct({
  lei: Schema.String,
  legal_name: Schema.String,
  jurisdiction: optionalText,
});

const SearchEntry = Schema.Struct({
  use_case: optionalText,
  primary_tool_slugs: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
  related_tool_slugs: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
  toolkits: Schema.optional(Schema.NullOr(Schema.Array(Schema.String))),
});

const decodeHnItem = Schema.decodeUnknownOption(HnItemLike);
const decodeHnSearchHit = Schema.decodeUnknownOption(HnSearchHit);
const decodeDocResult = Schema.decodeUnknownOption(DocResult);
const decodeFetchedPage = Schema.decodeUnknownOption(FetchedPage);
const decodeConnectionStatus = Schema.decodeUnknownOption(ConnectionStatus);
const decodeLeiRecord = Schema.decodeUnknownOption(LeiRecordLike);
const decodeSearchEntry = Schema.decodeUnknownOption(SearchEntry);

const numbersIn = (values: ReadonlyArray<unknown> | null | undefined): ReadonlyArray<number> =>
  (values ?? []).filter((value): value is number => typeof value === 'number');

/** IDs of replies given as whole items. */
const idsOf = (values: ReadonlyArray<unknown> | null | undefined): ReadonlyArray<number> =>
  (values ?? []).flatMap(value =>
    isRecord(value) && typeof value.id === 'number' ? [value.id] : []
  );

const CONNECT_STEER = /COMPOSIO_MANAGE_CONNECTIONS/;

/** What a search payload says about connecting: per toolkit, and as a general next step. */
const steersIn = (record: JsonObject, source: EvidenceSource): ReadonlyArray<ConnectionSteer> => {
  const steers: Array<ConnectionSteer> = [];
  const statuses = Array.isArray(record.toolkit_connection_statuses)
    ? record.toolkit_connection_statuses
    : [];

  for (const status of statuses) {
    const decoded = Option.getOrNull(decodeConnectionStatus(status));
    const message = decoded?.status_message ?? '';

    if (decoded !== null && CONNECT_STEER.test(message)) {
      steers.push({ toolkits: [decoded.toolkit.toLowerCase()], message, source });
    }
  }

  const guidance = Array.isArray(record.next_steps_guidance) ? record.next_steps_guidance : [];
  const step = guidance.find(
    (line): line is string => typeof line === 'string' && CONNECT_STEER.test(line)
  );

  if (step !== undefined) {
    const offered = (Array.isArray(record.results) ? record.results : []).flatMap(result =>
      isRecord(result) && Array.isArray(result.toolkits)
        ? result.toolkits.filter((toolkit): toolkit is string => typeof toolkit === 'string')
        : []
    );

    steers.push({
      toolkits: [...new Set(offered.map(toolkit => toolkit.toLowerCase()))],
      message: step,
      source,
    });
  }

  return steers;
};

const MIN_DOCUMENT_LENGTH = 200;
const MAX_DEPTH = 16;

interface Sink {
  readonly hnItems: Array<HnItem>;
  readonly passages: Array<DocPassage>;
  readonly leiRecords: Array<LeiRecord>;
  readonly documents: Array<TextDocument>;
  readonly pages: Array<TextPage>;
  readonly searches: Array<SearchResult>;
  readonly connectionSteers: Array<ConnectionSteer>;
}

const walkChildren = (
  record: JsonObject,
  source: EvidenceSource,
  sink: Sink,
  depth: number,
  options: { readonly strings: boolean }
): void => {
  for (const [key, value] of Object.entries(record)) {
    // Algolia repeats every matched field here with highlight markup.
    if (key === '_highlightResult') continue;

    if (typeof value === 'string' && !options.strings) continue;

    walk(value, source, sink, depth + 1);
  }
};

const walk = (value: unknown, source: EvidenceSource, sink: Sink, depth: number): void => {
  if (depth > MAX_DEPTH) return;

  if (typeof value === 'string') {
    const whole = parseJson(value);

    if (Option.isSome(whole)) {
      if (typeof whole.value !== 'string') walk(whole.value, source, sink, depth + 1);

      return;
    }

    const embedded = value.includes('{') || value.includes('[') ? embeddedJson(value) : [];
    // `print(result)` in a sandbox variant shows a Python dict, not JSON.
    const printed = value.includes("'") ? embeddedPython(value) : [];
    const structured = [...embedded, ...printed].filter(
      item => typeof item === 'object' && item !== null
    );

    for (const item of structured) walk(item, source, sink, depth + 1);

    if (value.length >= MIN_DOCUMENT_LENGTH) {
      sink.documents.push({ text: value, urls: urlsIn(value), source });
    }

    return;
  }

  if (Array.isArray(value)) {
    for (const item of value) walk(item, source, sink, depth + 1);

    return;
  }

  if (!isRecord(value)) return;

  const item = decodeHnItem(value);

  if (Option.isSome(item)) {
    const found = item.value;

    sink.hnItems.push({
      id: found.id,
      type: found.type,
      by: found.by ?? found.author ?? null,
      parent: found.parent ?? found.parent_id ?? null,
      text: typeof found.text === 'string' ? plainText(found.text) : null,
      title: found.title ?? null,
      url: found.url ?? null,
      kids: numbersIn(found.kids).length > 0 ? numbersIn(found.kids) : idsOf(found.children),
      source,
    });
    walkChildren(value, source, sink, depth, { strings: false });
    return;
  }

  const hit = decodeHnSearchHit(value);

  if (Option.isSome(hit) && /^\d+$/.test(hit.value.objectID)) {
    const found = hit.value;
    const tags = found._tags ?? [];
    const body = found.comment_text ?? found.story_text ?? null;

    sink.hnItems.push({
      id: Number(found.objectID),
      type:
        tags.includes('comment') || typeof found.comment_text === 'string' ? 'comment' : 'story',
      by: found.author ?? null,
      parent: found.parent_id ?? null,
      text: body === null ? null : plainText(body),
      title: found.title ?? null,
      url: found.url ?? null,
      kids: numbersIn(found.children),
      source,
    });
    return;
  }

  const doc = decodeDocResult(value);

  if (Option.isSome(doc) && hostOf(doc.value.url) === CLOUDFLARE_DOCS_HOST) {
    sink.passages.push({
      url: doc.value.url,
      title: doc.value.title ?? null,
      text: doc.value.text,
      source,
    });
    walkChildren(value, source, sink, depth, { strings: false });
    return;
  }

  const fetched = Option.getOrNull(decodeFetchedPage(value));
  const body =
    (Option.isSome(doc) ? doc.value.text : null) ?? fetched?.markdown ?? fetched?.content ?? null;
  const address =
    fetched?.url ??
    fetched?.sourceURL ??
    fetched?.metadata?.sourceURL ??
    fetched?.metadata?.url ??
    null;

  if (body !== null && address !== null && parseUrl(address) !== null) {
    sink.pages.push({ url: address, text: body, source });
    // The body is walked as well: a fetch of a JSON API returns the record as text.
    walkChildren(value, source, sink, depth, { strings: true });
    return;
  }

  sink.connectionSteers.push(...steersIn(value, source));

  const lei = decodeLeiRecord(value);

  if (Option.isSome(lei)) {
    sink.leiRecords.push({
      lei: lei.value.lei,
      legalName: lei.value.legal_name,
      jurisdiction: lei.value.jurisdiction ?? null,
      source,
    });
  }

  const search = decodeSearchEntry(value);

  if (Option.isSome(search) && Array.isArray(value.primary_tool_slugs)) {
    sink.searches.push({
      useCase: search.value.use_case ?? null,
      primary: search.value.primary_tool_slugs ?? [],
      related: search.value.related_tool_slugs ?? [],
      toolkits: search.value.toolkits ?? [],
      source,
    });
  }

  walkChildren(value, source, sink, depth, { strings: true });
};

/** The page a text document describes: the first official docs link it carries. */
const documentUrl = (document: TextDocument): string | null =>
  document.urls.find(url => hostOf(url) === CLOUDFLARE_DOCS_HOST && parseUrl(url) !== null) ?? null;

/** The line a fetch or search tool puts above each page it returns as text. */
const SOURCE_LINE = /^[ \t]*(?:URL|Source(?: URL)?)[ \t]*:[ \t]*(\S+)[ \t]*$/gim;

const urlsInArguments = (value: unknown, depth = 0): ReadonlyArray<string> => {
  if (depth > 4) return [];

  if (typeof value === 'string') return parseUrl(value.trim()) === null ? [] : [value.trim()];

  if (Array.isArray(value)) return value.flatMap(item => urlsInArguments(item, depth + 1));

  return isRecord(value)
    ? Object.values(value).flatMap(item => urlsInArguments(item, depth + 1))
    : [];
};

/**
 * The pages a text result holds. A tool that returns several pages heads each with its
 * address; a result with no such line is the one page the call asked for, when it asked for
 * exactly one.
 */
const pagesOf = (document: TextDocument, args: JsonObject): ReadonlyArray<TextPage> => {
  const marks = [...document.text.matchAll(SOURCE_LINE)].filter(
    mark => parseUrl(mark[1] ?? '') !== null
  );

  if (marks.length === 0) {
    const [asked, ...others] = urlsInArguments(args);

    return asked !== undefined && others.length === 0
      ? [{ url: asked, text: document.text, source: document.source }]
      : [];
  }

  return marks.map((mark, position) => ({
    url: mark[1] ?? '',
    text: document.text.slice(
      (mark.index ?? 0) + mark[0].length,
      marks[position + 1]?.index ?? document.text.length
    ),
    source: document.source,
  }));
};

export const extractEvidence = (trace: Trace): Evidence => {
  const calls = effectiveCalls(trace);
  const sink: Sink = {
    hnItems: [],
    passages: [],
    leiRecords: [],
    documents: [],
    pages: [],
    searches: [],
    connectionSteers: [],
  };

  for (const call of calls) {
    if (!call.successful || call.payload === undefined) continue;

    const documentsBefore = sink.documents.length;
    const pagesBefore = sink.pages.length;

    walk(
      call.payload,
      {
        eventIndex: call.eventIndex,
        turn: call.turn,
        tool: call.slug,
        outer: call.outer,
        bypass: !call.trusted,
      },
      sink,
      0
    );

    for (const document of sink.documents.slice(documentsBefore)) {
      const pages = pagesOf(document, call.arguments);

      sink.pages.push(...pages);

      // A docs tool that returns a page as plain text is a passage of the page it links to.
      if (pages.length === 0 && document.source.tool.toUpperCase().startsWith('CLOUDFLARE_DOCS')) {
        const url = documentUrl(document);

        if (url !== null) {
          sink.passages.push({ url, title: null, text: document.text, source: document.source });
        }
      }
    }

    // Any public Composio tool may return the official page as rendered text.
    for (const page of sink.pages.slice(pagesBefore)) {
      if (hostOf(page.url) === CLOUDFLARE_DOCS_HOST) {
        sink.passages.push({ url: page.url, title: null, text: page.text, source: page.source });
      }
    }
  }

  return { calls, ...sink };
};

/** Discovery calls that ran: the search meta tool, or the CLI's search command. */
export const discoveryCalls = (evidence: Evidence): ReadonlyArray<EffectiveCall> =>
  evidence.calls.filter(
    call =>
      call.successful &&
      (call.slug.toUpperCase() === SEARCH_TOOL || call.slug === 'composio search')
  );

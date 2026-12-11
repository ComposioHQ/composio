import { Config, Duration, Effect, FileSystem, Layer, Option, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';
import { FetchHttpClient, HttpClient } from 'effect/http';
import { attempt, exitWithFailure, fromPromise } from './lib/errors';
import { formatJson, parseJson, sha256Hex } from './lib/files';
import { messageOf, runCommand } from './lib/runtime';

interface Snippet {
  readonly source?: string;
  readonly text: string;
  readonly generationDate?: string;
}

type Status = 'PASS' | 'FAIL' | 'ERROR';

interface Result {
  readonly status: Status;
  readonly missing?: ReadonlyArray<ReadonlyArray<string>>;
  readonly snippets?: ReadonlyArray<Snippet>;
  readonly error?: string;
}

const ContextResponse = Schema.Struct({
  codeSnippets: Schema.Array(
    Schema.Struct({
      codeId: Schema.optionalKey(Schema.String),
      codeTitle: Schema.optionalKey(Schema.String),
      codeDescription: Schema.optionalKey(Schema.String),
      generationDate: Schema.optionalKey(Schema.String),
      codeList: Schema.Array(Schema.Struct({ code: Schema.optionalKey(Schema.Unknown) })),
    })
  ),
  infoSnippets: Schema.Array(
    Schema.Struct({
      pageId: Schema.optionalKey(Schema.String),
      content: Schema.optionalKey(Schema.Unknown),
    })
  ),
  rules: Schema.optionalKey(Schema.Unknown),
});

export type ContextResponse = typeof ContextResponse.Type;

const Suite = Schema.Struct({
  libraryId: Schema.String,
  queries: Schema.Array(
    Schema.Struct({
      id: Schema.String,
      query: Schema.String,
      source: Schema.String,
      expect: Schema.Array(Schema.Array(Schema.String)),
    })
  ),
});

export type Suite = typeof Suite.Type;

export interface RunSuiteOptions {
  readonly apiKey?: string;
  readonly fetchImpl?: (input: URL | RequestInfo, init?: RequestInit) => Promise<Response>;
  readonly log?: (line: string) => void;
}

const endpoint = 'https://context7.com/api/v2/context';
const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim();

// Only retrieved content counts as evidence, never titles, URLs, or injected rules.
export function evaluate(query: Suite['queries'][number], payload: ContextResponse): Result {
  if (!Array.isArray(payload.codeSnippets) || !Array.isArray(payload.infoSnippets)) {
    throw new Error('Invalid Context7 response: expected codeSnippets and infoSnippets arrays');
  }

  const snippets = [
    ...payload.codeSnippets.flatMap(snippet => {
      if (!Array.isArray(snippet.codeList)) throw new Error('Invalid Context7 codeList');

      return snippet.codeList.map((example: { readonly code?: unknown }) => ({
        source: snippet.codeId,
        text: example.code,
        generationDate: snippet.generationDate,
      }));
    }),
    ...payload.infoSnippets.map(snippet => ({ source: snippet.pageId, text: snippet.content })),
  ];
  const texts = snippets.flatMap(snippet =>
    typeof snippet.text === 'string' ? [{ ...snippet, text: snippet.text }] : []
  );

  if (texts.length !== snippets.length) throw new Error('Invalid Context7 snippet content');

  const content = texts.map(snippet => normalize(snippet.text));
  const missing = query.expect.filter(
    alternatives => !alternatives.some(term => content.some(text => text.includes(normalize(term))))
  );

  return { status: missing.length ? 'FAIL' : 'PASS', missing, snippets: texts };
}

const retrieve = (suite: Suite, query: Suite['queries'][number], apiKey: string | undefined) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const url = new URL(endpoint);

    url.search = new URLSearchParams({
      libraryId: suite.libraryId,
      query: query.query,
      type: 'json',
    }).toString();

    const response = yield* client
      .get(url, { headers: apiKey ? { Authorization: `Bearer ${apiKey}` } : {} })
      .pipe(Effect.timeout(Duration.seconds(60)));

    // 202 means indexing is pending, not a successful retrieval.
    if (response.status !== 200) {
      return yield* Effect.fail(
        new Error(`Context7 HTTP ${response.status}; no retrieval evidence`)
      );
    }

    const payload = yield* response.json.pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(ContextResponse)),
      Effect.mapError(error =>
        Schema.isSchemaError(error)
          ? new Error('Invalid Context7 response: expected codeSnippets and infoSnippets arrays')
          : error
      )
    );

    return yield* attempt(() => evaluate(query, payload));
  });

/** The message of a failed retrieval: a transport failure reports its underlying cause. */
const failureMessage = (error: unknown) =>
  error instanceof Error && error.cause instanceof Error ? error.cause.message : messageOf(error);

export async function runSuite(
  suite: Suite,
  { apiKey, fetchImpl = fetch, log = console.log }: RunSuiteOptions = {}
) {
  const client = FetchHttpClient.layer.pipe(
    Layer.provide(
      Layer.succeed(
        FetchHttpClient.Fetch,
        Object.assign((input: URL | RequestInfo, init?: RequestInit) => fetchImpl(input, init), {
          preconnect: fetch.preconnect,
        })
      )
    ),
    Layer.provide(Layer.succeed(FetchHttpClient.RequestInit, { redirect: 'error' }))
  );
  const program = Effect.gen(function* () {
    const results = [];

    for (const query of suite.queries) {
      const result: Result = yield* retrieve(suite, query, apiKey).pipe(
        // Don't print server bodies, request headers, or credentials.
        Effect.catch(error =>
          Effect.succeed({
            status: 'ERROR' as const,
            error: failureMessage(error).replaceAll(apiKey || '\0', '[REDACTED]'),
          })
        )
      );

      results.push({ ...query, ...result });
      log(
        `${result.status} ${query.id}${result.missing?.length ? ` missing ${JSON.stringify(result.missing)}` : ''}${result.error ? `: ${result.error}` : ''}`
      );
    }

    const totals: Record<Status, number> = { PASS: 0, FAIL: 0, ERROR: 0 };

    for (const result of results) totals[result.status]++;

    log(
      `${results.length} queries: ${totals.PASS} passed, ${totals.FAIL} failed, ${totals.ERROR} errors`
    );

    return { libraryId: suite.libraryId, endpoint, totals, results };
  });

  return Effect.runPromise(program.pipe(Effect.provide(client)));
}

const main = Effect.fnUntraced(function* (output: Option.Option<string>) {
  const fs = yield* FileSystem.FileSystem;
  const suiteText = yield* fs.readFileString(`${import.meta.dir}/context7-queries.json`);
  const suite = yield* parseJson(Suite, suiteText);
  const suiteSha256 = yield* sha256Hex(suiteText);
  const startedAt = new Date().toISOString();
  const apiKey = yield* Config.String('CONTEXT7_API_KEY').pipe(Config.withDefault(''));
  const report = yield* fromPromise(() => runSuite(suite, { apiKey: apiKey || undefined }));

  if (Option.isSome(output) && output.value) {
    const configText = yield* fs.readFileString(`${import.meta.dir}/../context7.json`);
    const config: unknown = yield* attempt(() => JSON.parse(configText));

    yield* fs.writeFileString(
      output.value,
      formatJson({
        startedAt,
        completedAt: new Date().toISOString(),
        suiteSha256,
        config,
        ...report,
      })
    );
  }

  if (report.totals.FAIL || report.totals.ERROR) return yield* exitWithFailure;
});

const command = Command.make(
  'context7-check',
  {
    output: Flag.String('output').pipe(
      Flag.withDescription('Write the retrieval report to this JSON file.'),
      Flag.optional
    ),
  },
  ({ output }) => main(output)
).pipe(Command.withDescription('Check that Context7 retrieves the facts each query expects.'));

if (import.meta.main) runCommand(command, { annotate: false, print: 'message' });

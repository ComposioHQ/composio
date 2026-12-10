/**
 * The behavioral assertions executed examples are held to. Each one reads typed fields from
 * what the example's SDK actually exchanged (captured by the proxy) and compares them with
 * an independent source or a fixed identifier; stdout is checked only for agreement with
 * those fields, never parsed for them. Everything here is pure.
 */
import { Option, Predicate, Schema } from 'effect';
import type { Check } from '../../first-task/src/domain';
import type { Assertion, ExampleWire } from './plan';
import type { CapturedExchange } from './proxy';

const quote = (value: unknown, limit = 160): string => {
  const text = typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));

  return text.length <= limit ? text : `${text.slice(0, limit)}…`;
};

const check = (id: string, passed: boolean, evidence: string, diagnostic?: boolean): Check =>
  diagnostic === true ? { id, passed, evidence, diagnostic } : { id, passed, evidence };

/** Every value stored under `key` anywhere inside `value`. */
export const valuesAt = (value: unknown, key: string, depth = 0): ReadonlyArray<unknown> => {
  if (depth > 8) return [];

  if (Array.isArray(value)) return value.flatMap(item => valuesAt(item, key, depth + 1));

  if (!Predicate.isObject(value)) return [];

  return Object.entries(value).flatMap(([name, item]) => [
    ...(name === key ? [item] : []),
    ...valuesAt(item, key, depth + 1),
  ]);
};

const ToolExecuteResponse = Schema.Struct({
  successful: Schema.Boolean,
  data: Schema.Unknown,
  error: Schema.optional(Schema.NullOr(Schema.String)),
});

/** https://hacker-news.firebaseio.com/v0/user/<id>.json */
export const HackerNewsUser = Schema.Struct({
  id: Schema.String,
  karma: Schema.Number,
  about: Schema.optional(Schema.String),
});
export type HackerNewsUser = typeof HackerNewsUser.Type;

/** The public API returns `about` as HTML; tools return it as text. */
const plainText = (html: string): string =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();

export interface Evidence {
  readonly stdout: string;
  readonly backend: ReadonlyArray<CapturedExchange>;
  readonly model: ReadonlyArray<CapturedExchange>;
  /** The wire the example's model SDK speaks. */
  readonly provider: ExampleWire | null;
  /** The public Hacker News record for the asserted user, or why it could not be fetched. */
  readonly hackerNews: HackerNewsUser | string | null;
  /** The user ID the proxy put in place of the one the code hard-codes, when it did. */
  readonly suppliedUserId?: string | null;
  /** The namespace every user the suite creates must sit in. */
  readonly userIdPrefix?: string;
  readonly exitCode?: number;
  /** The published code, for output it documents in a trailing comment. */
  readonly code?: string;
}

const userProfile = (username: string, evidence: Evidence): Array<Check> => {
  const route = `/tools/execute/HACKERNEWS_GET_USER`;
  const exchange = evidence.backend.find(
    item => item.method === 'POST' && item.path.endsWith(route)
  );

  if (exchange === undefined) {
    return [
      check(
        'tool-response',
        false,
        `the example sent no POST …${route} through the configured base URL`
      ),
    ];
  }

  const decoded = Schema.decodeUnknownOption(ToolExecuteResponse)(exchange.response);

  if (exchange.status !== 200 || Option.isNone(decoded)) {
    return [
      check('tool-response', false, `HTTP ${exchange.status}: ${quote(exchange.responseText)}`),
    ];
  }

  const response = decoded.value;
  const checks = [
    check(
      'tool-response',
      response.successful,
      `HTTP 200 successful=${response.successful} error=${quote(response.error ?? null)}`
    ),
  ];
  const names = [...valuesAt(response.data, 'username'), ...valuesAt(response.data, 'id')];
  const about = valuesAt(response.data, 'about').filter(value => typeof value === 'string');
  const karma = valuesAt(response.data, 'karma').filter(value => typeof value === 'number');

  checks.push(
    check('profile-identity', names.includes(username), `username/id in tool data: ${quote(names)}`)
  );
  const source = evidence.hackerNews;

  if (source === null || typeof source === 'string') {
    checks.push(
      check('independent-source', false, source ?? 'the public Hacker News record was not fetched')
    );
  } else {
    const sameUser = source.id === username;
    // Karma moves between two reads, so it is compared within two percent; the bio is exact.
    const closeKarma = karma.some(
      value => Math.abs(value - source.karma) <= Math.max(50, source.karma * 0.02)
    );
    const sourceAbout = plainText(source.about ?? '');
    const sameAbout = sourceAbout === '' || about.some(value => plainText(value) === sourceAbout);

    checks.push(
      check(
        'independent-source',
        sameUser && closeKarma && sameAbout,
        `hacker-news.firebaseio.com: id=${source.id} karma=${source.karma} about=${quote(sourceAbout, 60)}; ` +
          `tool data: karma=${quote(karma)} about=${quote(about, 60)}`
      )
    );
  }

  const printed = karma.find(value => evidence.stdout.includes(String(value)));

  checks.push(
    check(
      'stdout-agrees',
      evidence.stdout.includes(username) && (printed !== undefined || karma.length === 0),
      printed === undefined
        ? `stdout does not show the karma the tool returned (${quote(karma)}): ${quote(evidence.stdout, 200)}`
        : `stdout shows ${username} and karma ${printed}`
    )
  );
  return checks;
};

const BackendTool = Schema.Struct({
  slug: Schema.String,
  toolkit: Schema.Struct({ slug: Schema.String }),
  input_parameters: Schema.Struct({ properties: Schema.Record(Schema.String, Schema.Unknown) }),
});

const parameters = Schema.Struct({ properties: Schema.Record(Schema.String, Schema.Unknown) });

/** What either SDK prints for a raw tool: snake_case from Python, camelCase from TypeScript. */
const PrintedTool = Schema.fromJsonString(
  Schema.Struct({
    slug: Schema.String,
    toolkit: Schema.optional(Schema.NullOr(Schema.Struct({ slug: Schema.String }))),
    input_parameters: Schema.optional(parameters),
    inputParameters: Schema.optional(parameters),
  })
);

const rawTool = (slug: string, toolkit: string, evidence: Evidence): Array<Check> => {
  const exchange = evidence.backend.find(
    item => item.method === 'GET' && item.path.endsWith(`/tools/${slug}`)
  );
  const backend = Option.flatMap(Option.fromNullishOr(exchange), item =>
    Schema.decodeUnknownOption(BackendTool)(item.response)
  );

  if (exchange === undefined || Option.isNone(backend)) {
    return [
      check(
        'tool-response',
        false,
        exchange === undefined
          ? `the example sent no GET …/tools/${slug} through the configured base URL`
          : `HTTP ${exchange.status}: ${quote(exchange.responseText)}`
      ),
    ];
  }

  const checks = [
    check(
      'tool-response',
      exchange.status === 200 &&
        backend.value.slug === slug &&
        backend.value.toolkit.slug === toolkit,
      `HTTP ${exchange.status} slug=${backend.value.slug} toolkit=${backend.value.toolkit.slug}`
    ),
  ];
  const printed = Schema.decodeUnknownOption(PrintedTool)(evidence.stdout.trim());

  if (Option.isNone(printed)) {
    checks.push(
      check(
        'stdout-agrees',
        false,
        `stdout is not the tool as JSON: ${quote(evidence.stdout, 200)}`
      )
    );
    return checks;
  }

  const expected = Object.keys(backend.value.input_parameters.properties).sort();
  const shown = Object.keys(
    (printed.value.inputParameters ?? printed.value.input_parameters)?.properties ?? {}
  ).sort();

  checks.push(
    check(
      'stdout-agrees',
      printed.value.slug === slug &&
        (printed.value.toolkit?.slug ?? toolkit) === toolkit &&
        expected.join() === shown.join(),
      `printed slug=${printed.value.slug} toolkit=${printed.value.toolkit?.slug ?? '(not printed)'} ` +
        `parameters=[${shown.join(', ')}]; backend parameters=[${expected.join(', ')}]`
    )
  );
  return checks;
};

const Usage = Schema.optional(
  Schema.Struct({
    input_tokens: Schema.optional(Schema.Number),
    output_tokens: Schema.optional(Schema.Number),
  })
);

const AnthropicResponse = Schema.Struct({
  model: Schema.String,
  content: Schema.Array(
    Schema.Struct({
      type: Schema.String,
      text: Schema.optional(Schema.String),
      name: Schema.optional(Schema.String),
      input: Schema.optional(Schema.Unknown),
    })
  ),
  usage: Usage,
});

const OpenAiResponse = Schema.Struct({
  model: Schema.String,
  output: Schema.Array(
    Schema.Struct({
      type: Schema.String,
      name: Schema.optional(Schema.String),
      arguments: Schema.optional(Schema.String),
      content: Schema.optional(
        Schema.Array(Schema.Struct({ type: Schema.String, text: Schema.optional(Schema.String) }))
      ),
    })
  ),
  usage: Usage,
});

const ChatResponse = Schema.Struct({
  model: Schema.String,
  choices: Schema.Array(
    Schema.Struct({
      message: Schema.Struct({
        content: Schema.optional(Schema.NullOr(Schema.String)),
        tool_calls: Schema.optional(
          Schema.NullOr(
            Schema.Array(
              Schema.Struct({
                function: Schema.Struct({ name: Schema.String, arguments: Schema.String }),
              })
            )
          )
        ),
      }),
    })
  ),
  usage: Schema.optional(
    Schema.Struct({
      prompt_tokens: Schema.optional(Schema.Number),
      completion_tokens: Schema.optional(Schema.Number),
      /** OpenRouter reports the request's cost in the chat-completions usage object. */
      cost: Schema.optional(Schema.Number),
    })
  ),
});

const GeminiResponse = Schema.Struct({
  modelVersion: Schema.optional(Schema.String),
  candidates: Schema.Array(
    Schema.Struct({
      content: Schema.optional(
        Schema.Struct({
          parts: Schema.optional(
            Schema.Array(
              Schema.Struct({
                text: Schema.optional(Schema.String),
                functionCall: Schema.optional(
                  Schema.Struct({ name: Schema.String, args: Schema.optional(Schema.Unknown) })
                ),
              })
            )
          ),
        })
      ),
    })
  ),
  usageMetadata: Schema.optional(
    Schema.Struct({
      promptTokenCount: Schema.optional(Schema.Number),
      candidatesTokenCount: Schema.optional(Schema.Number),
    })
  ),
});

/** Gemini names the model in the path: `/v1beta/models/<id>:generateContent`. */
export const geminiModelIn = (path: string): string | null =>
  /\/models\/([^/:]+):/.exec(path)?.[1] ?? null;

const RequestModel = Schema.Struct({ model: Schema.String });
const parseUnknown = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown));

/** What the model exchange amounted to, whichever wire it used. */
export interface Transcript {
  /** Model IDs the example put in its requests, after any override. */
  readonly requestedModels: ReadonlyArray<string>;
  /** Model IDs the provider echoed. */
  readonly observedModels: ReadonlyArray<string>;
  readonly toolCalls: ReadonlyArray<{ readonly name: string; readonly arguments: unknown }>;
  /** Tool results as the example sent them back to the model. */
  readonly toolPayloads: ReadonlyArray<string>;
  /** Text of the last model response. */
  readonly finalAnswer: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
  /** What the provider reported for the whole conversation, when it reports a cost at all. */
  readonly reportedCost: number | null;
  readonly calls: number;
}

const textOf = (value: unknown): string => {
  if (typeof value === 'string') return value;

  if (Array.isArray(value)) {
    return value
      .map(item => (Predicate.isObject(item) && typeof item.text === 'string' ? item.text : ''))
      .join('');
  }

  return value === undefined ? '' : JSON.stringify(value);
};

export const transcriptOf = (
  provider: ExampleWire,
  exchanges: ReadonlyArray<CapturedExchange>
): Transcript => {
  const requestedModels: Array<string> = [];
  const observedModels: Array<string> = [];
  const toolCalls: Array<{ name: string; arguments: unknown }> = [];
  const toolPayloads: Array<string> = [];

  let finalAnswer = '';
  let inputTokens = 0;
  let outputTokens = 0;
  let reportedCost: number | null = null;
  const completed = exchanges.filter(item => item.method === 'POST');

  for (const exchange of completed) {
    const requested = Schema.decodeUnknownOption(RequestModel)(exchange.request);

    if (Option.isSome(requested)) requestedModels.push(requested.value.model);

    if (provider === 'gemini') {
      const inPath = geminiModelIn(exchange.path);

      if (inPath !== null) requestedModels.push(inPath);

      for (const sent of valuesAt(exchange.request, 'functionResponse')) {
        toolPayloads.push(textOf(Predicate.isObject(sent) ? sent.response : sent));
      }

      const response = Schema.decodeUnknownOption(GeminiResponse)(exchange.response);

      if (Option.isNone(response)) continue;

      observedModels.push(response.value.modelVersion ?? inPath ?? '');
      inputTokens += response.value.usageMetadata?.promptTokenCount ?? 0;
      outputTokens += response.value.usageMetadata?.candidatesTokenCount ?? 0;
      const parts = response.value.candidates.flatMap(candidate => candidate.content?.parts ?? []);

      for (const part of parts) {
        if (part.functionCall !== undefined) {
          toolCalls.push({ name: part.functionCall.name, arguments: part.functionCall.args ?? {} });
        }
      }

      finalAnswer = parts.map(part => part.text ?? '').join('');
      continue;
    }

    if (provider === 'openai-chat') {
      for (const message of collectRole(exchange.request, 'tool')) {
        toolPayloads.push(textOf(message.content));
      }

      const response = Schema.decodeUnknownOption(ChatResponse)(exchange.response);

      if (Option.isNone(response)) continue;

      observedModels.push(response.value.model);
      inputTokens += response.value.usage?.prompt_tokens ?? 0;
      outputTokens += response.value.usage?.completion_tokens ?? 0;

      if (response.value.usage?.cost !== undefined) {
        reportedCost = (reportedCost ?? 0) + response.value.usage.cost;
      }

      const message = response.value.choices[0]?.message;

      for (const call of message?.tool_calls ?? []) {
        toolCalls.push({
          name: call.function.name,
          arguments: Option.getOrElse(
            parseUnknown(call.function.arguments || '{}'),
            () => call.function.arguments
          ),
        });
      }

      finalAnswer = message?.content ?? '';
      continue;
    }

    const payloadType = provider === 'anthropic' ? 'tool_result' : 'function_call_output';

    for (const item of valuesAt(exchange.request, 'type').length > 0
      ? collect(exchange.request, payloadType)
      : []) {
      toolPayloads.push(textOf(provider === 'anthropic' ? item.content : item.output));
    }

    if (provider === 'anthropic') {
      const response = Schema.decodeUnknownOption(AnthropicResponse)(exchange.response);

      if (Option.isNone(response)) continue;

      observedModels.push(response.value.model);
      inputTokens += response.value.usage?.input_tokens ?? 0;
      outputTokens += response.value.usage?.output_tokens ?? 0;

      for (const block of response.value.content) {
        if (block.type === 'tool_use' && block.name !== undefined) {
          toolCalls.push({ name: block.name, arguments: block.input ?? {} });
        }
      }

      finalAnswer = response.value.content
        .map(block => (block.type === 'text' ? (block.text ?? '') : ''))
        .join('');
    } else {
      const response = Schema.decodeUnknownOption(OpenAiResponse)(exchange.response);

      if (Option.isNone(response)) continue;

      observedModels.push(response.value.model);
      inputTokens += response.value.usage?.input_tokens ?? 0;
      outputTokens += response.value.usage?.output_tokens ?? 0;

      for (const item of response.value.output) {
        if (item.type === 'function_call' && item.name !== undefined) {
          toolCalls.push({
            name: item.name,
            arguments: Option.getOrElse(parseUnknown(item.arguments ?? '{}'), () => item.arguments),
          });
        }
      }

      finalAnswer = response.value.output
        .flatMap(item => (item.type === 'message' ? (item.content ?? []) : []))
        .map(part => part.text ?? '')
        .join('');
    }
  }

  return {
    requestedModels,
    observedModels,
    toolCalls,
    toolPayloads,
    finalAnswer,
    inputTokens,
    outputTokens,
    reportedCost,
    calls: completed.length,
  };
};

/** Objects anywhere in `value` whose `type` is `type`. */
const collect = (
  value: unknown,
  type: string,
  depth = 0
): Array<Readonly<Record<string, unknown>>> => {
  if (depth > 8) return [];

  if (Array.isArray(value)) return value.flatMap(item => collect(item, type, depth + 1));

  if (!Predicate.isObject(value)) return [];

  return [
    ...(value.type === type ? [value] : []),
    ...Object.values(value).flatMap(item => collect(item, type, depth + 1)),
  ];
};

/** Chat messages anywhere in `value` whose `role` is `role`. */
const collectRole = (value: unknown, role: string): Array<Readonly<Record<string, unknown>>> => {
  const messages = Predicate.isObject(value) && Array.isArray(value.messages) ? value.messages : [];

  return messages.filter(
    (item): item is Readonly<Record<string, unknown>> =>
      Predicate.isObject(item) && item.role === role
  );
};

/** Figures of four or more digits in prose, with thousands separators removed. */
export const figuresIn = (text: string): ReadonlyArray<number> =>
  [...text.matchAll(/(?<![\w.])\d{1,3}(?:,\d{3})+(?![\w])|(?<![\w.,])\d{4,}(?![\w])/g)].map(match =>
    Number(match[0].replaceAll(',', ''))
  );

/**
 * A figure in the answer agrees with the tool result when the result holds that number, or
 * when the answer rounded a number the result holds (trailing zeros, within one percent).
 * Calendar years are skipped: they are derived from timestamps, not quoted from the result.
 */
export const unsupportedFigures = (answer: string, payload: string): ReadonlyArray<number> => {
  const known = [...payload.matchAll(/\d{3,}/g)].map(match => Number(match[0]));

  return figuresIn(answer).filter(figure => {
    if (figure >= 1900 && figure <= 2100) return false;

    if (known.includes(figure)) return false;

    const rounded = figure % 100 === 0;

    return !(rounded && known.some(value => value > 0 && Math.abs(value - figure) / value <= 0.01));
  });
};

interface ModelToolCall {
  readonly checks: Array<Check>;
  /** Null when there is nothing further to read. */
  readonly transcript: Transcript | null;
}

/**
 * The model exchange up to the tool call: a request went through the provider base URL, the
 * provider accepted it, and the model asked for the asserted tool with the asserted arguments.
 * `transcript` is null when there is nothing further to read.
 */
const modelToolCall = (
  assertion: { readonly tool: string; readonly arguments: Readonly<Record<string, string>> },
  evidence: Evidence
): ModelToolCall => {
  const none = (evidenceText: string) => ({
    checks: [check('model-call', false, evidenceText)],
    transcript: null,
  });

  if (evidence.provider === null) return none('the plan names no model provider');

  const transcript = transcriptOf(evidence.provider, evidence.model);

  if (transcript.calls === 0) {
    return none('the example sent no model request through the provider base URL');
  }

  const failed = evidence.model.find(item => item.status >= 400);

  if (failed !== undefined) {
    return none(`HTTP ${failed.status} from the provider: ${quote(failed.responseText, 240)}`);
  }

  const call = transcript.toolCalls.find(item => item.name === assertion.tool);
  const wanted = Object.entries(assertion.arguments);
  const given = call?.arguments;
  const argumentsMatch =
    Predicate.isObject(given) && wanted.every(([name, value]) => given[name] === value);

  return {
    transcript,
    checks: [
      check(
        'model-call',
        true,
        `${transcript.calls} model call(s); observed ${[...new Set(transcript.observedModels)].join(', ')}`
      ),
      check(
        'tool-call',
        argumentsMatch,
        `model called: ${quote(transcript.toolCalls.map(item => `${item.name}(${JSON.stringify(item.arguments)})`))}`
      ),
    ],
  };
};

/** Whether an execution says it succeeded. An error body that omits `successful` does not decode. */
const ExecutionOutcome = Schema.Struct({ successful: Schema.Boolean });

/** JSON with object keys in one order, so two serializations of a record compare equal. */
const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;

  if (Predicate.isObject(value)) {
    return `{${Object.keys(value)
      .sort()
      .map(key => `${JSON.stringify(key)}:${canonical(value[key])}`)
      .join(',')}}`;
  }

  return JSON.stringify(value) ?? 'null';
};

/**
 * A tool payload shows the model `record` when it is that record as JSON, or the execution
 * response holding it under `data`. The provider packages send one or the other.
 */
const showsRecord = (payload: string, record: unknown): boolean =>
  Option.match(parseUnknown(payload), {
    onNone: () => false,
    onSome: shown =>
      [shown, ...(Predicate.isObject(shown) ? [shown.data] : [])].some(
        candidate => canonical(candidate) === canonical(record)
      ),
  });

interface ExecutionShown {
  readonly passed: boolean;
  readonly evidence: string;
}

/**
 * What the backend's executions amount to for an asserted tool call: every execution answered
 * HTTP 200 with `successful: true`, one of them ran the asserted tool with the asserted
 * arguments, and the record it returned is the one the example sent to the model. A response
 * that does not state `successful` is not a success.
 */
const executionShown = (
  assertion: { readonly tool: string; readonly arguments: Readonly<Record<string, string>> },
  evidence: Evidence,
  payloads: ReadonlyArray<string>
): ExecutionShown => {
  const executed = evidence.backend.filter(item => item.path.includes('/execute'));

  if (executed.length === 0) {
    return { passed: false, evidence: 'no tool execution reached the backend' };
  }

  const responses = executed.map(item => ({
    item,
    successful: Option.map(
      Schema.decodeUnknownOption(ExecutionOutcome)(item.response),
      response => response.successful
    ),
  }));
  const sent = responses
    .map(
      ({ item, successful }) =>
        `${item.method} ${item.path} ${item.status} successful=` +
        Option.match(successful, { onNone: () => 'not stated', onSome: String })
    )
    .join('; ');
  const refused = responses.find(
    ({ item, successful }) => item.status !== 200 || !Option.getOrElse(successful, () => false)
  );

  if (refused !== undefined) {
    return {
      passed: false,
      evidence: `${sent}; an execution did not report successful=true: ${quote(refused.item.responseText)}`,
    };
  }

  const route = `/tools/execute/${assertion.tool}`;
  const wanted = Object.entries(assertion.arguments);
  const records = executed.flatMap(item => {
    const given = Predicate.isObject(item.request) ? item.request.arguments : undefined;

    return item.method === 'POST' &&
      item.path.endsWith(route) &&
      Predicate.isObject(given) &&
      wanted.every(([name, value]) => given[name] === value) &&
      Predicate.isObject(item.response)
      ? [item.response.data]
      : [];
  });

  if (records.length === 0) {
    return {
      passed: false,
      evidence: `${sent}; none is POST …${route} with ${JSON.stringify(assertion.arguments)}`,
    };
  }

  const shown = records.some(record => payloads.some(payload => showsRecord(payload, record)));

  return {
    passed: shown,
    evidence: shown
      ? sent
      : `${sent}; the result shown to the model is not the record the backend returned: ${quote(records[0])}`,
  };
};

const agreement = (
  assertion: Extract<Assertion, { kind: 'llm-tool-agreement' }>,
  evidence: Evidence
): Array<Check> => {
  const { checks, transcript } = modelToolCall(assertion, evidence);

  if (transcript === null) return checks;

  const wanted = Object.entries(assertion.arguments);
  const payload = transcript.toolPayloads.join('\n');
  const execution = executionShown(assertion, evidence, transcript.toolPayloads);

  checks.push(
    check(
      'tool-result',
      execution.passed,
      `${execution.evidence}; result shown to the model: ${quote(payload, 200)}`
    )
  );
  const unsupported = unsupportedFigures(transcript.finalAnswer, payload);
  const subject = wanted.every(([, value]) => transcript.finalAnswer.includes(value));
  const figures = figuresIn(transcript.finalAnswer).filter(
    figure => figure < 1900 || figure > 2100
  );

  checks.push(
    check(
      'answer-agrees',
      transcript.finalAnswer !== '' && subject && unsupported.length === 0 && figures.length > 0,
      transcript.finalAnswer === ''
        ? 'the last model response has no text'
        : `figures in the answer: ${quote(figures)}; not in the tool result: ${quote(unsupported)}; ` +
            `answer: ${quote(transcript.finalAnswer, 240)}`
    )
  );
  checks.push(
    check(
      'stdout-agrees',
      evidence.stdout.includes(transcript.finalAnswer.trim().slice(0, 80)),
      'the example printed the final answer the model returned'
    )
  );
  return checks;
};

/**
 * Tool Router meta-tools do not have a fixed Hacker News slug or arguments to assert. Require
 * the observable chain instead: a parsed successful model response, a model tool call, an HTTP
 * 2xx backend execution, and the final model text in the example's own stdout.
 */
const toolRouterAnswer = (evidence: Evidence): Array<Check> => {
  const provider = evidence.provider;

  if (provider === null) {
    return [check('model-call', false, 'the plan names no model provider')];
  }

  const successfulExchanges = evidence.model.filter(
    item => item.method === 'POST' && item.status >= 200 && item.status < 300
  );
  const transcript = transcriptOf(provider, successfulExchanges);
  const successfulResponses = successfulExchanges.filter(
    item => transcriptOf(provider, [item]).observedModels.length > 0
  );
  const executions = evidence.backend.filter(
    item => item.method === 'POST' && item.path.includes('/execute')
  );
  const successfulExecutions = executions.filter(item => item.status >= 200 && item.status < 300);
  const answer = transcript.finalAnswer.trim();

  return [
    check(
      'model-call',
      successfulResponses.length > 0,
      successfulResponses.length > 0
        ? `${successfulResponses.length} successful model response(s); observed ${[...new Set(transcript.observedModels)].join(', ')}`
        : 'no successful model response could be parsed from the provider capture'
    ),
    check(
      'tool-call',
      transcript.toolCalls.length > 0,
      transcript.toolCalls.length > 0
        ? `model called: ${quote(transcript.toolCalls.map(item => `${item.name}(${JSON.stringify(item.arguments)})`))}`
        : 'the model made no tool call'
    ),
    check(
      'tool-result',
      successfulExecutions.length > 0,
      successfulExecutions.length > 0
        ? `backend tool execution(s): ${successfulExecutions.map(item => `${item.method} ${item.path} ${item.status}`).join('; ')}`
        : `no backend tool execution returned HTTP 2xx: ${quote(executions.map(item => `${item.method} ${item.path} ${item.status}`))}`
    ),
    check(
      'answer-agrees',
      answer !== '',
      answer === ''
        ? 'the last model response has no text'
        : `final model answer: ${quote(answer, 240)}`
    ),
    check(
      'stdout-agrees',
      answer !== '' && evidence.stdout.includes(answer),
      answer !== '' && evidence.stdout.includes(answer)
        ? 'the example printed the complete final answer the model returned'
        : `stdout does not contain the non-empty final model answer: ${quote(answer, 160)}`
    ),
  ];
};

const toolRecord = (
  assertion: Extract<Assertion, { kind: 'llm-tool-record' }>,
  evidence: Evidence
): Array<Check> => {
  const { checks, transcript } = modelToolCall(assertion, evidence);

  if (transcript === null) return checks;

  return [...checks, ...userProfile(assertion.username, evidence)];
};

const SessionCreated = Schema.Struct({ session_id: Schema.String });

/** Tool definitions anywhere in a response: objects with a slug, a description and an input schema. */
const toolDefinitionsIn = (value: unknown, depth = 0): ReadonlyArray<string> => {
  if (depth > 8) return [];

  if (Array.isArray(value)) return value.flatMap(item => toolDefinitionsIn(item, depth + 1));

  if (!Predicate.isObject(value)) return [];

  const schema = value.input_parameters ?? value.inputParameters;
  const complete =
    typeof value.slug === 'string' &&
    typeof value.description === 'string' &&
    value.description !== '' &&
    Predicate.isObject(schema) &&
    Predicate.isObject(schema.properties);

  return [
    ...(complete && typeof value.slug === 'string' ? [value.slug] : []),
    ...Object.values(value).flatMap(item => toolDefinitionsIn(item, depth + 1)),
  ];
};

const sessionMetaTools = (
  assertion: Extract<Assertion, { kind: 'session-meta-tools' }>,
  evidence: Evidence
): Array<Check> => {
  const created = evidence.backend.find(
    item => item.method === 'POST' && /\/tool_router\/session\/?$/.test(item.path)
  );

  if (created === undefined) {
    return [
      check(
        'session-created',
        false,
        'the example sent no POST …/tool_router/session through the configured base URL'
      ),
    ];
  }

  const session = Schema.decodeUnknownOption(SessionCreated)(created.response);
  const users = valuesAt(created.request, 'user_id');
  const supplied = evidence.suppliedUserId ?? null;
  const prefix = evidence.userIdPrefix ?? '';
  const checks = [
    check(
      'session-created',
      created.status >= 200 && created.status < 300 && Option.isSome(session),
      Option.isSome(session)
        ? `HTTP ${created.status} session_id=${session.value.session_id}`
        : `HTTP ${created.status}: ${quote(created.responseText)}`
    ),
    check(
      'session-user',
      supplied !== null &&
        prefix !== '' &&
        supplied.startsWith(prefix) &&
        users.length > 0 &&
        users.every(user => user === supplied),
      `session requested for user_id=${quote(users)}; supplied by the proxy: ${quote(supplied)}; required prefix: ${prefix}`
    ),
  ];
  const returned = [
    ...new Set(evidence.backend.flatMap(item => toolDefinitionsIn(item.response))),
  ].sort();
  const missing = assertion.tools.filter(slug => !returned.includes(slug));

  checks.push(
    check(
      'tool-response',
      missing.length === 0,
      missing.length === 0
        ? `tool definitions returned for the session: ${returned.join(', ')}`
        : `missing ${missing.join(', ')}; returned with a description and an input schema: ${returned.join(', ') || 'none'}`
    )
  );
  return checks;
};

/**
 * Output a snippet documents on the line that prints it: `console.log(x); // { a: 1 }`. Only
 * a comment that is a literal value counts; `print(url)  # the endpoint` describes, it does
 * not promise bytes.
 */
export const documentedOutput = (code: string): ReadonlyArray<string> =>
  [...code.matchAll(/^\s*(?:console\.log|print)\(.*\);?[ \t]*(?:\/\/|#)[ \t]*(\S.*)$/gm)].flatMap(
    match => {
      const text = (match[1] ?? '').trim();

      return /^(?:[{[\d"'`-]|true\b|false\b|null\b|None\b|True\b|False\b)/.test(text) ? [text] : [];
    }
  );

/** Runtimes differ in quotes, line breaks and trailing commas when they print a value. */
const loose = (text: string): string =>
  text
    .replace(/["'`]/g, "'")
    .replace(/\s+/g, '')
    .replace(/,(?=[}\]])/g, '');

/**
 * An offline run: the snippet sent nothing to the backend or a model provider, and printed the
 * output it documents. The fixture stands in for those two endpoints only, so a request the
 * snippet or a dependency sends to any other origin is not seen here.
 */
const offlineRun = (evidence: Evidence): Array<Check> => {
  const reached = [...evidence.backend, ...evidence.model];
  const checks = [
    check(
      'no-backend-or-model-request',
      reached.length === 0,
      reached.length === 0
        ? 'no request reached the offline fixture standing in for the backend and the model providers; requests to any other origin are not observed'
        : `${reached.length} request(s) reached the backend or model provider endpoints: ${quote(reached.map(item => `${item.method} ${item.path}`))}`
    ),
  ];
  const documented = documentedOutput(evidence.code ?? '');

  if (documented.length > 0) {
    const printed = loose(evidence.stdout);
    const absent = documented.filter(text => !printed.includes(loose(text)));

    checks.push(
      check(
        'stdout-agrees',
        absent.length === 0,
        absent.length === 0
          ? `stdout shows the documented output: ${quote(documented)}`
          : `documented output not printed: ${quote(absent)}; stdout: ${quote(evidence.stdout, 200)}`
      )
    );
  }

  return checks;
};

export const assertExample = (assertion: Assertion, evidence: Evidence): ReadonlyArray<Check> => {
  switch (assertion.kind) {
    case 'llm-tool-record':
      return toolRecord(assertion, evidence);
    case 'session-meta-tools':
      return sessionMetaTools(assertion, evidence);
    case 'offline-run':
      return offlineRun(evidence);
    case 'hackernews-user-profile':
      return userProfile(assertion.username, evidence);
    case 'raw-tool-definition':
      return rawTool(assertion.slug, assertion.toolkit, evidence);
    case 'llm-tool-agreement':
      return agreement(assertion, evidence);
    case 'llm-tool-router-answer':
      return toolRouterAnswer(evidence);
  }
};

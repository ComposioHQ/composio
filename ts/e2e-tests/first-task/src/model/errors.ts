/**
 * Turns a provider's failure into a `ModelError` kind. Status decides first; the body is
 * read only where a status is ambiguous: a model the provider rejects with 400, a 200 that
 * carries an error, and the 502 AIMock's recorder answers with for any upstream failure.
 */
import { Option, Schema } from 'effect';
import { clip } from '../graders/text';
import { ModelError } from '../services';

const ErrorDetail = Schema.Struct({
  message: Schema.optional(Schema.Unknown),
  type: Schema.optional(Schema.Unknown),
  code: Schema.optional(Schema.Unknown),
  status: Schema.optional(Schema.Unknown),
});

const ErrorBody = Schema.fromJsonString(
  Schema.Struct({
    error: Schema.optional(Schema.Union([Schema.String, ErrorDetail])),
    message: Schema.optional(Schema.Unknown),
    type: Schema.optional(Schema.Unknown),
  })
);

const decodeErrorBody = Schema.decodeUnknownOption(ErrorBody);

export interface ErrorDetails {
  readonly message: string;
  /** Provider error identifiers (`type`, `code`, `status`), lower-cased. */
  readonly labels: ReadonlyArray<string>;
}

const scalar = (value: unknown): string | undefined => {
  if (typeof value === 'string') return value;

  return typeof value === 'number' ? String(value) : undefined;
};

/** How much of a provider's error body is quoted in `ErrorDetails.message`. */
const MAX_MESSAGE = 500;

export const errorDetails = (body: string): ErrorDetails =>
  Option.match(decodeErrorBody(body), {
    onNone: () => ({ message: clip(body.trim(), MAX_MESSAGE), labels: [] }),
    onSome: decoded => {
      const detail = typeof decoded.error === 'string' ? { message: decoded.error } : decoded.error;
      const fields: { type?: unknown; code?: unknown; status?: unknown } = detail ?? {};
      const labels = [fields.type, fields.code, fields.status, decoded.type].flatMap(field => {
        const label = scalar(field);

        return label === undefined ? [] : [label.toLowerCase()];
      });
      const message = scalar(detail?.message) ?? scalar(decoded.message) ?? body.trim();

      return { message: clip(message, MAX_MESSAGE), labels };
    },
  });

/** AIMock answers 503 in strict mode and 404 otherwise when no fixture matches a request. */
const isFixtureMiss = (status: number, details: ErrorDetails): boolean =>
  (status === 503 || status === 404) &&
  (details.labels.includes('no_fixture_match') ||
    details.message.startsWith('Strict mode:') ||
    /no fixture match/i.test(details.message));

/**
 * Provider wordings for an unknown model. OpenRouter answers 400 "… is not a valid model ID",
 * OpenAI 404 `model_not_found`, Anthropic 404 `not_found_error` "model: …", Gemini 404
 * `NOT_FOUND` "This model … is no longer available".
 */
const MODEL_NOT_FOUND =
  /model[^.]{0,80}(not found|does not exist|no longer available)|not a valid model|no such model|unknown model/i;

const NOT_FOUND_LABELS = ['model_not_found', 'not_found_error', 'not_found'];
const CREDENTIAL_LABELS = [
  'authentication_error',
  'permission_error',
  'invalid_api_key',
  'unauthenticated',
  'permission_denied',
];
const RATE_LIMIT_LABELS = ['rate_limit_error', 'rate_limit_exceeded', 'resource_exhausted'];

/** The status AIMock's recorder uses for every upstream failure; the body is the upstream's. */
const RECORDER_RELAY_STATUS = 502;

const hasAny = (labels: ReadonlyArray<string>, wanted: ReadonlyArray<string>): boolean =>
  wanted.some(label => labels.includes(label));

const kindOf = (status: number, details: ErrorDetails): ModelError['kind'] => {
  if (isFixtureMiss(status, details)) return 'no-fixture-match';

  if (status === 401 || status === 403) return 'missing-credential';

  if (status === 404) return 'model-not-found';

  if (status === 429) return 'rate-limited';

  if (details.labels.includes('model_not_found') || MODEL_NOT_FOUND.test(details.message)) {
    return 'model-not-found';
  }

  if (status === RECORDER_RELAY_STATUS || (status >= 200 && status < 300)) {
    if (hasAny(details.labels, NOT_FOUND_LABELS) || details.labels.includes('404')) {
      return 'model-not-found';
    }

    if (hasAny(details.labels, CREDENTIAL_LABELS) || hasAny(details.labels, ['401', '403'])) {
      return 'missing-credential';
    }

    if (hasAny(details.labels, RATE_LIMIT_LABELS) || details.labels.includes('429')) {
      return 'rate-limited';
    }
  }

  return 'provider-error';
};

export const failureFromDetails = (
  model: string,
  status: number,
  details: ErrorDetails
): ModelError =>
  new ModelError({
    kind: kindOf(status, details),
    model,
    status,
    message: `HTTP ${status}: ${details.message}`,
  });

export const classifyFailure = (model: string, status: number, body: string): ModelError =>
  failureFromDetails(model, status, errorDetails(body));

/** Infrastructure failures worth another attempt: 429, 5xx, and no response at all. */
export const isRetryable = (error: ModelError): boolean =>
  error.kind === 'rate-limited' ||
  (error.kind === 'provider-error' && (error.status === null || error.status >= 500));

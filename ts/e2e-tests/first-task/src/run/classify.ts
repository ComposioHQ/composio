/**
 * Turns the ways a variant can fail to run into the distinct block reasons a row carries. A
 * wrong answer is never classified here: it is a graded trace.
 */
import { Data } from 'effect';
import { firstTaskConfig, type ModelConfig } from '../config';
import type { Trace } from '../domain';
import { clip } from '../graders/text';
import { hostBlockOf } from '../hosts/blocked';
import { sameModel } from '../model/catalog';
import type { BlockInfo } from '../plan';
import type { HostError, ModelError, SdkDriverError } from '../services';

/** A variant that could not run, with the reason its row will carry. */
export class VariantBlocked extends Data.TaggedError('first-task/VariantBlocked')<{
  readonly block: BlockInfo;
  /** True for an infrastructure failure worth another attempt within `budget.infraRetries`. */
  readonly retryable: boolean;
  /** What the variant had done when it stopped, when it had started a journey: evidence, and spend. */
  readonly trace?: Trace;
}> {}

/** How much of a blocked variant's evidence a row quotes, in characters. */
const EVIDENCE_LIMIT = 600;

type ModelFailure = Pick<ModelError, 'kind' | 'status' | 'model' | 'message'>;

/** `who` names whose request failed: the subject model, or the judge. */
export const blockFromModelFailure = (failure: ModelFailure, who: string): BlockInfo => {
  const evidence = clip(
    `${who}: ModelError ${failure.kind}${failure.status === null ? '' : ` (HTTP ${failure.status})`} for ${failure.model}: ${failure.message}`,
    EVIDENCE_LIMIT
  );

  switch (failure.kind) {
    case 'missing-credential':
      return {
        reason: 'missing-credential',
        detail:
          failure.status === null
            ? `${who} needs a provider key that is not set: ${failure.message}`
            : `the provider refused the ${who} key (HTTP ${failure.status})`,
        evidence,
      };
    case 'model-not-found':
      return {
        reason: 'model-unavailable',
        detail:
          failure.status === null
            ? `${failure.model} has no catalog ID, so no request was sent`
            : `${failure.model} is listed and the provider refused it at inference (HTTP ${failure.status})`,
        evidence,
      };
    case 'timeout':
      return {
        reason: 'provider-timeout',
        detail: `no complete response from ${failure.model} within ${firstTaskConfig.budget.modelRequestTimeoutSeconds} s`,
        evidence,
      };
    case 'rate-limited':
      return {
        reason: 'provider-rate-limited',
        detail: `the provider kept rate-limiting ${failure.model}${
          failure.status === null ? '' : ` (HTTP ${failure.status})`
        } through ${firstTaskConfig.budget.infraRetries} retries; the model itself is available`,
        evidence,
      };
    case 'provider-error':
    case 'malformed-response':
      return {
        reason: 'provider-error',
        detail: `the provider failed a request to ${failure.model}: ${failure.kind}${
          failure.status === null ? '' : ` (HTTP ${failure.status})`
        } after ${firstTaskConfig.budget.infraRetries} retries`,
        evidence,
      };
    case 'no-fixture-match':
      return {
        reason: 'fixture-drift',
        detail: `${failure.model} replay missed the recorded fixture: ${failure.kind}${
          failure.status === null ? '' : ` (HTTP ${failure.status})`
        }`,
        evidence,
      };
  }
};

const MODEL_ERROR_IN_TEXT = /ModelError ([a-z-]+)(?: \(HTTP (\d+)\))? for (\S+): /;
const MODEL_ERROR_KINDS: ReadonlyArray<ModelError['kind']> = [
  'missing-credential',
  'model-not-found',
  'timeout',
  'rate-limited',
  'provider-error',
  'no-fixture-match',
  'malformed-response',
];

/**
 * The loop and the judge report a `ModelError` as text (`ModelError <kind> (HTTP n) for
 * <model>: …`). This reads the kind back; null when the text holds none.
 */
export const modelFailureIn = (text: string): ModelFailure | null => {
  const match = MODEL_ERROR_IN_TEXT.exec(text);
  const kind = MODEL_ERROR_KINDS.find(candidate => candidate === match?.[1]);

  if (match === null || kind === undefined) {
    // The judge formats its failure without the model: "ModelError <kind>: <message>".
    const short = /ModelError ([a-z-]+): /.exec(text);
    const shortKind = MODEL_ERROR_KINDS.find(candidate => candidate === short?.[1]);

    if (shortKind === undefined) return null;

    const status = /HTTP (\d+)/.exec(text)?.[1];

    return {
      kind: shortKind,
      status: status === undefined ? null : Number(status),
      model: firstTaskConfig.judge.model,
      message: text,
    };
  }

  return {
    kind,
    status: match[2] === undefined ? null : Number(match[2]),
    model: match[3] ?? '',
    message: text.slice(match.index + match[0].length),
  };
};

const SDK_TRANSPORT_ERROR =
  /\b(?:ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENETUNREACH|EHOSTUNREACH|ENOTFOUND|EAI_AGAIN|UND_ERR_[A-Z_]+|APIConnectionError|APITimeoutError|ConnectError|ConnectTimeout|ReadTimeout|RemoteProtocolError)\b|\b(?:fetch failed|failed to fetch|network error|socket hang up)\b/i;

export const blockFromSdkError = (
  error: Pick<SdkDriverError, 'entryPoint' | 'operation' | 'message'>
): VariantBlocked => {
  const evidence = clip(
    `SdkDriverError in ${error.entryPoint} ${error.operation}: ${error.message}`,
    EVIDENCE_LIMIT
  );
  const status = Number(/\bHTTP (\d{3})\b/.exec(error.message)?.[1]);

  if (
    status === 401 ||
    status === 407 ||
    (error.operation === 'credential' && error.message.endsWith(' is not set'))
  ) {
    return new VariantBlocked({
      block: { reason: 'missing-credential', detail: error.message, evidence },
      retryable: false,
    });
  }

  const setup = ['credential', 'provision', 'spawn'].includes(error.operation);
  const transport =
    status === 408 ||
    status === 429 ||
    (status >= 500 && status <= 599) ||
    SDK_TRANSPORT_ERROR.test(error.message);

  if (!setup && !transport) {
    return new VariantBlocked({
      block: {
        reason: 'sdk-runtime-error',
        detail: `the ${error.entryPoint} SDK driver failed during ${error.operation}`,
        evidence,
      },
      retryable: false,
    });
  }

  return new VariantBlocked({
    block: {
      reason: 'environment-unreachable',
      detail: `the ${error.entryPoint} entry point could not complete ${error.operation} against the Composio backend`,
      evidence,
    },
    retryable: !setup,
  });
};

/** The block behind a journey that ended on an infrastructure error, or null for any other ending. */
export const blockFromTrace = (trace: Trace): VariantBlocked | null => {
  const final = trace.events.flatMap(event => (event.type === 'final' ? [event] : [])).at(-1);

  if (final === undefined || final.ended !== 'error') return null;

  const detail = final.detail ?? '';
  const failure = modelFailureIn(detail);

  if (failure !== null) {
    return new VariantBlocked({
      block: blockFromModelFailure(failure, 'subject'),
      retryable: false,
      trace,
    });
  }

  const sdk = /SdkDriverError in (\S+) (\S+): ([\s\S]*)/.exec(detail);

  if (sdk?.[1] !== undefined && sdk[2] !== undefined && sdk[3] !== undefined) {
    const error = blockFromSdkError({ entryPoint: sdk[1], operation: sdk[2], message: sdk[3] });

    return new VariantBlocked({
      block: error.block,
      retryable: error.retryable && !trace.events.some(event => event.type === 'model'),
      trace,
    });
  }

  return new VariantBlocked({
    block: {
      reason: 'environment-unreachable',
      detail: 'a session operation failed outside the tool it was running',
      evidence: clip(detail, EVIDENCE_LIMIT),
    },
    // A journey that already called the model cannot be resumed, and starting it over
    // would spend the same again for an answer to a different conversation.
    retryable: !trace.events.some(event => event.type === 'model'),
    trace,
  });
};

/**
 * A silent fallback: the provider answered as a model other than the advertised one. A dated
 * snapshot of the advertised ID is the same model.
 */
export const silentFallbackOf = (model: ModelConfig, trace: Trace): BlockInfo | null => {
  const advertised = model.catalogId;

  if (advertised === null) return null;

  const observed = trace.events.flatMap(event =>
    event.type === 'model' && event.observedModelId !== '' ? [event.observedModelId] : []
  );
  const other = observed.find(id => !sameModel(advertised, id));

  return other === undefined
    ? null
    : {
        reason: 'model-silent-fallback',
        detail: `asked for ${advertised} and the provider answered as ${other}`,
        evidence: `observed model IDs across ${observed.length} response(s): ${[...new Set(observed)].join(', ')}`,
      };
};

export const blockFromHostError = (error: HostError): BlockInfo => {
  const block = hostBlockOf(error);
  const evidence = clip(
    [error.message, block?.step, block?.observed, block?.evidence]
      .filter(part => part !== undefined && part !== '')
      .join(' | '),
    EVIDENCE_LIMIT
  );

  const reasonOf = (): BlockInfo['reason'] => {
    switch (block?.reason ?? error.kind) {
      case 'binary-not-installed':
      case 'not-installed':
        return 'host-not-installed';
      case 'version-mismatch':
        return 'host-version-mismatch';
      case 'provider-credential-missing':
      case 'composio-user-key-missing':
      case 'missing-credential':
        return 'missing-credential';
      case 'model-unresolved':
        return 'model-unavailable';
      case 'timeout':
        return 'provider-timeout';
      case 'setup-failed':
        return 'environment-unreachable';
      case 'cannot-run-unattended':
      case 'malformed-output':
        return 'host-cannot-run-unattended';
    }
  };

  return { reason: reasonOf(), detail: clip(error.message, 300), evidence };
};

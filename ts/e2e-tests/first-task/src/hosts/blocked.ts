/**
 * Why a host variant could not be driven, as distinct outcomes.
 *
 * `HostError.kind` has one `missing-credential` for both the provider key and the Composio
 * user key, so every error raised here also carries a `HostBlock` as its `cause`: the report
 * reads the exact reason from `hostBlockOf` instead of parsing the message.
 */
import { Data } from 'effect';
import type { HostCondition, HostId } from '../config';
import { HostError } from '../services';

export type HostBlockReason =
  | 'binary-not-installed'
  | 'version-mismatch'
  | 'provider-credential-missing'
  | 'composio-user-key-missing'
  | 'cannot-run-unattended'
  | 'setup-failed'
  | 'model-unresolved'
  | 'timeout'
  | 'malformed-output';

export class HostBlock extends Data.TaggedClass('first-task/HostBlock')<{
  readonly reason: HostBlockReason;
  readonly host: HostId;
  /** The environment variable NAME of a missing credential. Never a value. */
  readonly credentialName?: string;
  readonly expected?: string;
  readonly observed?: string;
  /** The setup or run step that failed, such as `composio-installer`. */
  readonly step?: string;
  /** Tail of the failing command's output, already scrubbed of credentials. */
  readonly evidence?: string;
  /**
   * True when the step belongs to Composio's own published setup: the installer, the CLI it
   * leaves behind, the plugin it configures. That failure is the product's, so the variant fails
   * at the setup step; any other setup failure is the harness's or the network's and blocks it.
   */
  readonly publishedSetup?: boolean;
}> {}

const KIND: Readonly<Record<HostBlockReason, HostError['kind']>> = {
  'binary-not-installed': 'not-installed',
  'version-mismatch': 'version-mismatch',
  'provider-credential-missing': 'missing-credential',
  'composio-user-key-missing': 'missing-credential',
  'cannot-run-unattended': 'cannot-run-unattended',
  'setup-failed': 'setup-failed',
  'model-unresolved': 'setup-failed',
  timeout: 'timeout',
  'malformed-output': 'malformed-output',
};

const fail = (block: HostBlock, message: string): HostError =>
  new HostError({ host: block.host, kind: KIND[block.reason], message, cause: block });

/** The structured reason behind a `HostError` raised by this package, or `null` for a foreign one. */
export const hostBlockOf = (error: HostError): HostBlock | null =>
  error.cause instanceof HostBlock ? error.cause : null;

export const binaryNotInstalled = (host: HostId, binary: string, detail: string): HostError =>
  fail(
    new HostBlock({ reason: 'binary-not-installed', host, observed: detail }),
    `${binary} is not installed: ${detail}`
  );

export const versionMismatch = (host: HostId, expected: string, observed: string): HostError =>
  fail(
    new HostBlock({ reason: 'version-mismatch', host, expected, observed }),
    `${host} is version ${observed}, but first-task.config.ts pins ${expected}`
  );

export const providerCredentialMissing = (host: HostId, credentialName: string): HostError =>
  fail(
    new HostBlock({ reason: 'provider-credential-missing', host, credentialName }),
    `${host} needs the provider credential ${credentialName}, which is not configured`
  );

export const composioUserKeyMissing = (host: HostId, credentialName: string): HostError =>
  fail(
    new HostBlock({ reason: 'composio-user-key-missing', host, credentialName }),
    `the Composio CLI accepts only a user API key, and ${credentialName} is not configured; ` +
      `a project key cannot log the CLI in, so the ${host} variant cannot reach Composio`
  );

export const cannotRunUnattended = (host: HostId, detail: string, evidence?: string): HostError =>
  fail(
    new HostBlock({ reason: 'cannot-run-unattended', host, observed: detail, evidence }),
    `${host} cannot run unattended: ${detail}`
  );

export const setupFailed = (
  host: HostId,
  step: string,
  detail: string,
  evidence?: string
): HostError =>
  fail(
    new HostBlock({ reason: 'setup-failed', host, step, observed: detail, evidence }),
    `${host} setup failed at ${step}: ${detail}`
  );

/** The steps of the published setup a variant can fail at, in the order they run. */
export type PublishedSetupStep =
  | 'release-checksum'
  | 'composio-installer'
  | 'composio-binary'
  | 'composio-version'
  | 'composio-binary-checksum'
  | 'plugin-setup'
  | 'plugin-opt-out';

export const publishedSetupFailed = (
  host: HostId,
  step: PublishedSetupStep,
  detail: string,
  evidence?: string
): HostError =>
  fail(
    new HostBlock({
      reason: 'setup-failed',
      host,
      step,
      observed: detail,
      evidence,
      publishedSetup: true,
    }),
    `Composio's published setup failed at ${step}: ${detail}`
  );

/** The block of a published-setup failure, or `null` for every other error. */
export const publishedSetupFailureOf = (error: HostError): HostBlock | null => {
  const block = hostBlockOf(error);

  return block?.publishedSetup === true ? block : null;
};

export const modelUnresolved = (host: HostId, label: string, detail: string): HostError =>
  fail(
    new HostBlock({ reason: 'model-unresolved', host, step: 'model', observed: detail }),
    `${host} cannot run model ${label}: ${detail}`
  );

export const timedOut = (host: HostId, step: string, seconds: number): HostError =>
  fail(
    new HostBlock({ reason: 'timeout', host, step }),
    `${host} did not finish ${step} within ${seconds}s`
  );

export const malformedOutput = (host: HostId, step: string, detail: string): HostError =>
  fail(
    new HostBlock({ reason: 'malformed-output', host, step, observed: detail }),
    `${host} produced output the runner cannot read at ${step}: ${detail}`
  );

/** `<host>-<condition>-<model label>`, safe as a directory name. */
export const variantNameOf = (host: HostId, condition: HostCondition, modelLabel: string): string =>
  `${host}-${condition}-${modelLabel}`.toLowerCase().replace(/[^a-z0-9_.-]+/g, '-');

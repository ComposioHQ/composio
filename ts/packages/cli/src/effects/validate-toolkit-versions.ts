import { Data, Effect } from 'effect';
import { ExpectedFailure } from 'src/effects/expected-failure';
import colors from 'picocolors';
import { S_BAR, unicodeOr } from '@clack/prompts';
import { TerminalUI } from 'src/services/terminal-ui';
import type { ComposioToolkitsRepositoryShape } from 'src/services/composio-clients';
import { CLIENT_API_ERROR_TAGS } from 'src/services/composio-errors';
import type { InvalidVersionDetail } from 'src/services/toolkit-version-validation';
import type { ToolkitVersionOverrides } from './toolkit-version-overrides';

/**
 * Custom error class for invalid toolkit versions that preserves structured data.
 * This allows consumers to access both the human-readable message and the machine-readable data.
 */
export class InvalidToolkitVersionsValidationError extends Data.TaggedError(
  'effects/InvalidToolkitVersionsValidationError'
)<{
  readonly invalidVersions: ReadonlyArray<InvalidVersionDetail>;
  readonly message: string;
}> {
  constructor(invalidVersions: ReadonlyArray<InvalidVersionDetail>) {
    super({
      invalidVersions,
      message: formatInvalidVersionsError(invalidVersions),
    });
  }

  get [ExpectedFailure]() {
    return true;
  }

  /**
   * Returns a JSON-serializable representation of the error for programmatic access.
   */
  toJSON(): { error: string; invalidVersions: ReadonlyArray<InvalidVersionDetail> } {
    return {
      error: 'InvalidToolkitVersionsValidationError',
      invalidVersions: this.invalidVersions,
    };
  }
}

export class ToolkitVersionValidationError extends Data.TaggedError(
  'effects/ToolkitVersionValidationError'
)<{
  readonly cause?: unknown;
  readonly message: string;
  readonly reason: 'invalid-toolkit' | 'request' | 'decode' | 'client-unavailable';
}> {
  /** Only an override naming an unknown toolkit; request, decoding, and client failures are defects. */
  get [ExpectedFailure]() {
    return this.reason === 'invalid-toolkit';
  }
}

const MAX_VERSIONS_TO_SHOW = 5;
const S_CORNER_BOTTOM_LEFT = unicodeOr('╰', '+');
const S_STEP_ERROR = unicodeOr('▲', 'x');

/**
 * Formats an InvalidToolkitVersionsError into a user-friendly error message.
 *
 * NOTE: We avoid using `: ` (colon-space) in the error message because effect-errors
 * splits on that pattern and converts the result to an array, which then renders
 * with commas instead of colons when converted back to string.
 */
export function formatInvalidVersionsError(
  invalidVersions: ReadonlyArray<InvalidVersionDetail>
): string {
  const lines: string[] = [];

  // Header
  lines.push(
    `${colors.red(S_STEP_ERROR)} ${colors.red('Invalid toolkit version override')}${invalidVersions.length > 1 ? 's' : ''}`
  );
  lines.push('');

  for (let i = 0; i < invalidVersions.length; i++) {
    const { toolkit, requestedVersion, availableVersions } = invalidVersions[i];
    const isLast = i === invalidVersions.length - 1;
    const connector = isLast ? S_CORNER_BOTTOM_LEFT : S_BAR;

    // Toolkit header with version
    lines.push(
      `${colors.gray(connector)} ${colors.cyan(toolkit.toUpperCase())} ${colors.dim('→')} version ${colors.yellow(`"${requestedVersion}"`)} ${colors.red('not found')}`
    );

    // Available versions (use → instead of : to avoid effect-errors split issue)
    if (availableVersions.length === 0) {
      lines.push(
        `${colors.gray(isLast ? ' ' : S_BAR)}   ${colors.dim('No versions available (toolkit may not support versioning)')}`
      );
    } else {
      const versionsToShow = availableVersions.slice(0, MAX_VERSIONS_TO_SHOW);
      const remaining = availableVersions.length - MAX_VERSIONS_TO_SHOW;

      let versionList = versionsToShow.map(v => colors.green(v)).join(colors.dim(', '));

      if (remaining > 0) {
        versionList += colors.dim(` (+${remaining} more)`);
      }

      lines.push(
        `${colors.gray(isLast ? ' ' : S_BAR)}   ${colors.dim('Available →')} ${versionList}`
      );
    }

    // Tip (use → instead of : to avoid effect-errors split issue)
    const envVarName = `COMPOSIO_TOOLKIT_VERSION_${toolkit.toUpperCase()}`;

    lines.push(
      `${colors.gray(isLast ? ' ' : S_BAR)}   ${colors.dim('Tip →')} Use ${colors.cyan('"latest"')} or unset ${colors.cyan(envVarName)}`
    );

    // Add spacing between toolkits (except for the last one)
    if (!isLast) {
      lines.push(colors.gray(S_BAR));
    }
  }

  return lines.join('\n');
}

/**
 * Options for validateToolkitVersionOverrides
 */
export interface ValidateVersionsOptions {
  /** Map of toolkit slug to requested version */
  readonly versionOverrides: ToolkitVersionOverrides;
  /** Optional array of toolkit slugs to filter (from --toolkits flag) */
  readonly toolkitSlugsFilter: ReadonlyArray<string> | null;
  /** The ComposioToolkitsRepository client */
  readonly client: ComposioToolkitsRepositoryShape;
}

/**
 * Result of version validation
 */
export interface ValidateVersionsResult {
  /** The validated overrides (only includes relevant toolkits) */
  readonly validatedOverrides: ToolkitVersionOverrides;
}

/**
 * Validates toolkit version overrides before fetching data.
 *
 * This function should be called early in the generate command flow,
 * before any tool/trigger data is fetched. It will:
 * 1. Log detected version overrides
 * 2. Validate versions against the API's available_versions
 * 3. Warn about unused overrides (when --toolkits filter excludes them)
 * 4. Fail with a descriptive error if any versions are invalid
 *
 * @example
 * ```typescript
 * const { validatedOverrides } = yield* validateToolkitVersionOverrides({
 *   versionOverrides,
 *   toolkitSlugsFilter,
 *   client,
 * });
 * ```
 */
export const validateToolkitVersionOverrides = ({
  versionOverrides,
  toolkitSlugsFilter,
  client,
}: ValidateVersionsOptions): Effect.Effect<
  ValidateVersionsResult,
  InvalidToolkitVersionsValidationError | ToolkitVersionValidationError,
  TerminalUI
> =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;

    // Skip if no overrides
    if (versionOverrides.size === 0) {
      return { validatedOverrides: versionOverrides };
    }

    // Log detected overrides
    const overrideLines = [...versionOverrides]
      .map(([toolkit, version]) => `  ${toolkit}: ${version}`)
      .join('\n');

    yield* ui.log.info(`Detected toolkit version overrides:\n${overrideLines}`);

    const { validatedOverrides, warnings } = yield* client
      .validateToolkitVersions(versionOverrides, toolkitSlugsFilter ?? undefined)
      .pipe(
        Effect.catchTag('services/InvalidToolkitVersionsError', error =>
          Effect.fail(new InvalidToolkitVersionsValidationError(error.invalidVersions))
        ),
        Effect.catchTag('services/InvalidToolkitsError', error =>
          Effect.fail(
            new ToolkitVersionValidationError({
              cause: error,
              message:
                `Invalid toolkit(s) in version overrides: ${error.invalidToolkits.join(', ')}. ` +
                `Check that the toolkit slug is correct (e.g., COMPOSIO_TOOLKIT_VERSION_GMAIL, not COMPOSIO_TOOLKIT_VERSION_GMAL).`,
              reason: 'invalid-toolkit',
            })
          )
        ),
        Effect.catchTag(CLIENT_API_ERROR_TAGS, error =>
          Effect.fail(
            new ToolkitVersionValidationError({
              cause: error,
              message: 'Failed to validate toolkit versions',
              reason: 'request',
            })
          )
        ),
        Effect.catchTag('services/HttpDecodingError', error =>
          Effect.fail(
            new ToolkitVersionValidationError({
              cause: error,
              message: 'Failed to decode toolkit response',
              reason: 'decode',
            })
          )
        ),
        Effect.catchTag('NoSuchElementError', () =>
          Effect.fail(
            new ToolkitVersionValidationError({
              message: 'API client not initialized',
              reason: 'client-unavailable',
            })
          )
        ),
        Effect.catchTag(
          ['services/ComposioClientConfigurationError', '@composio/client/ConfigurationError'],
          error =>
            Effect.fail(
              new ToolkitVersionValidationError({
                cause: error,
                message: error.message,
                reason: 'client-unavailable',
              })
            )
        )
      );

    // Log warnings for unused overrides
    for (const warning of warnings) {
      yield* ui.log.warn(`${warning}`);
    }

    return { validatedOverrides };
  });

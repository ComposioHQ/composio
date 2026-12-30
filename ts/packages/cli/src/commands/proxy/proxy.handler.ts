import { Effect, Result, Option } from 'effect';
import type { SessionProxyExecuteParams } from '@composio/client/resources/tool-router/session';
import { resolveExplicitTextInput } from 'src/effects/resolve-optional-text-input';
import {
  getFreshConsumerConnectedToolkitsFromCache,
  refreshConsumerConnectedToolkitsCache,
} from 'src/services/consumer-short-term-cache';
import { TerminalUI } from 'src/services/terminal-ui';
import { escapeTerminalLines, escapeTerminalText } from 'src/ui/escape-terminal-text';
import { ComposioClientSingleton } from 'src/services/composio-clients';
import { actingUser, warnOnStderr } from 'src/commands/surface';
import { Stdin } from 'src/services/stdin';
import {
  ComposioNoActiveConnectionError,
  mapComposioError,
} from 'src/services/composio-error-overrides';
import { parseJsonRecord } from 'src/utils/parse-json';
import { printBillingRecovery, resolveBillingRecovery } from 'src/services/billing-recovery';
import type { BillingRefusalContext } from 'src/services/billing-workspace';
import { findBillingRefusal, billingRecoveryText } from 'src/services/billing-refusal';
import { PROXY_METHODS } from 'src/services/run-proxy-protocol';
import { ReportedProxyCommandError } from './proxy.errors';
import {
  formatProxyErrorOutput,
  formatProxyNotConnectedOutput,
  formatProxyOutput,
} from './proxy.format';
import { openProxySession, sendProxyRequest } from './proxy.request';

/** The argument and flags of `composio proxy`. */
export type ProxyParams = {
  readonly endpoint: string;
  readonly toolkit: string;
  readonly account: Option.Option<string>;
  readonly method: string;
  readonly headers: ReadonlyArray<string>;
  readonly data: Option.Option<string>;
  readonly skipConnectionCheck: boolean;
};

export const normalizeProxyMethod = (value: string): (typeof PROXY_METHODS)[number] => {
  const normalized = value.trim().toUpperCase();
  const supported = PROXY_METHODS.find(method => method === normalized);

  if (!supported) {
    throw new Error('Unsupported method. Use one of GET, POST, PUT, DELETE, PATCH.');
  }

  return supported;
};

export const parseProxyHeader = (value: string): { name: string; value: string } => {
  const idx = value.indexOf(':');

  if (idx <= 0) {
    throw new Error(`Invalid header "${value}". Use "Name: value".`);
  }

  const name = value.slice(0, idx).trim();
  const headerValue = value.slice(idx + 1).trim();

  if (!name) {
    throw new Error(`Invalid header "${value}". Missing header name.`);
  }

  return { name, value: headerValue };
};

export const parseProxyBody = (raw: string): unknown =>
  Result.getOrElse(parseJsonRecord(raw), (): unknown => raw);

/**
 * Reports a proxied call that was not made, on stderr and as JSON on stdout, then fails. Without a
 * `billingContext`, a billing refusal is reported like any other failure.
 */
export const handleProxyExecutionError = (params: {
  readonly ui: TerminalUI;
  readonly error: unknown;
  readonly toolkit: string;
  readonly endpoint: string;
  readonly billingContext?: BillingRefusalContext;
}) =>
  Effect.gen(function* () {
    const mapped = mapComposioError({
      error: params.error,
      toolkit: params.toolkit,
    });
    // The message can quote the upstream API; the stdout result keeps it as it is.
    const displayMessage = escapeTerminalText(mapped.message);
    // A response from the proxied API is a result. Only Composio's refusal gets billing guidance.
    const billingRefusal = findBillingRefusal(params.error);

    if (Option.isSome(billingRefusal) && params.billingContext) {
      const recovery = yield* resolveBillingRecovery(billingRefusal.value, params.billingContext);

      yield* params.ui.log.error(escapeTerminalText(recovery.headline));
      yield* printBillingRecovery(params.ui, recovery);
      yield* params.ui.output(
        formatProxyErrorOutput({
          error: billingRecoveryText(recovery),
          toolkit: params.toolkit,
          endpoint: params.endpoint,
          slug: billingRefusal.value.details.slug,
          action_url: recovery.url,
        })
      );
      return yield* Effect.fail(mapped.normalized);
    }

    if (mapped.normalized instanceof ComposioNoActiveConnectionError) {
      yield* params.ui.log.error(displayMessage);
      yield* params.ui.note(
        [
          `Link the toolkit first: composio link ${params.toolkit}`,
          'Then retry the proxy call.',
        ].join('\n'),
        'Tips'
      );
    } else {
      yield* params.ui.log.error(displayMessage);
    }

    const output = formatProxyErrorOutput({
      error: mapped.message,
      toolkit: params.toolkit,
      endpoint: params.endpoint,
      slug: mapped.slugValue,
    });

    yield* params.ui.output(output);
    return yield* Effect.fail(mapped.normalized);
  });

const runProxyConnectedToolkitFailFast = (params: {
  readonly toolkit: string;
  readonly ui: TerminalUI;
  readonly resolvedProject: {
    readonly projectType: 'CONSUMER' | 'DEVELOPER';
    readonly orgId: string;
  };
  readonly resolvedUserId: string;
  readonly endpoint: string;
  readonly skipConnectionCheck: boolean;
}) =>
  Effect.gen(function* () {
    if (params.skipConnectionCheck) return;

    if (params.resolvedProject.projectType !== 'CONSUMER') return;

    yield* refreshConsumerConnectedToolkitsCache({
      orgId: params.resolvedProject.orgId,
      consumerUserId: params.resolvedUserId,
    }).pipe(
      Effect.catch(() => Effect.void),
      Effect.forkDetach,
      Effect.asVoid
    );

    const cachedToolkits = yield* getFreshConsumerConnectedToolkitsFromCache({
      orgId: params.resolvedProject.orgId,
      consumerUserId: params.resolvedUserId,
    });

    if (Option.isSome(cachedToolkits) && !cachedToolkits.value.includes(params.toolkit)) {
      const message = `Toolkit "${params.toolkit}" is not connected for this user (cached within the last 5 minutes). If you just connected the account, use --skip-connection-check.`;

      yield* params.ui.log.error(message);
      yield* params.ui.note(
        [
          `Link the toolkit first: composio link ${params.toolkit}`,
          'Then retry the proxy call.',
        ].join('\n'),
        'Tips'
      );
      yield* params.ui.output(
        formatProxyNotConnectedOutput({
          error: message,
          toolkit: params.toolkit,
          endpoint: params.endpoint,
        })
      );
      return yield* new ReportedProxyCommandError({
        message,
        toolkit: params.toolkit,
        endpoint: params.endpoint,
      });
    }
  });

export const runProxy = (params: ProxyParams) =>
  Effect.gen(function* () {
    const { endpoint, toolkit, account, method, headers, data, skipConnectionCheck } = params;
    const ui = yield* TerminalUI;
    const clientSingleton = yield* ComposioClientSingleton;
    const { userId: consumerUserId, project: resolvedProject } = yield* actingUser();
    const normalizedToolkit = toolkit.toLowerCase();

    yield* runProxyConnectedToolkitFailFast({
      toolkit: normalizedToolkit,
      ui,
      resolvedProject,
      resolvedUserId: consumerUserId,
      endpoint,
      skipConnectionCheck,
    });

    const normalizedMethod = normalizeProxyMethod(method);
    const headerParameters: NonNullable<SessionProxyExecuteParams['parameters']> = headers.map(
      header => {
        const parsed = parseProxyHeader(header);

        return {
          name: parsed.name,
          type: 'header',
          value: parsed.value,
        };
      }
    );
    // Only `-d -` reads stdin: reading a pipe the caller left open would hang the request before
    // it is sent, and agents run with such pipes.
    const rawBody = yield* resolveExplicitTextInput(data, { command: 'proxy', flag: '--data' });

    if (rawBody === undefined && normalizedMethod !== 'GET' && !(yield* Stdin).isTTY()) {
      // A body piped in without `-d` used to be sent; say why it no longer is, without reading
      // stdin, which an agent harness may hold open. A GET stays quiet: it is the bodiless read
      // agents run with such a pipe, and a warning on every one would be noise.
      yield* warnOnStderr(
        'Sending the request without a body: composio proxy reads stdin only with -d -. Pass -d - to send piped input as the body.'
      );
    }

    const parsedBody = rawBody === undefined ? undefined : parseProxyBody(rawBody);
    const result = yield* ui.withSpinner(
      `Proxying ${normalizedMethod} ${endpoint} via ${normalizedToolkit}...`,
      Effect.gen(function* () {
        const client = yield* clientSingleton.getFor({
          orgId: resolvedProject.orgId,
          projectId: resolvedProject.projectId,
        });
        const { sessionId } = yield* openProxySession({
          client,
          toolkit: normalizedToolkit,
          account,
          orgId: resolvedProject.orgId,
          projectId: resolvedProject.projectId,
          consumerUserId,
        });

        return yield* sendProxyRequest(client, sessionId, {
          toolkit_slug: normalizedToolkit,
          endpoint,
          method: normalizedMethod,
          // JSON leaves out a field that is undefined.
          body: parsedBody,
          parameters: headerParameters.length > 0 ? headerParameters : undefined,
        }).pipe(
          Effect.matchEffect({
            onFailure: error =>
              handleProxyExecutionError({
                ui,
                error,
                toolkit: normalizedToolkit,
                endpoint,
                billingContext: {
                  orgId: resolvedProject.orgId,
                  projectMode:
                    resolvedProject.projectType === 'CONSUMER' ? 'consumer' : 'developer',
                },
              }),
            onSuccess: Effect.succeed,
          })
        );
      })
    );
    const output = formatProxyOutput(result);

    yield* ui.log.info(`Status: ${escapeTerminalText(String(result.status ?? 'unknown'))}`);

    if (output) {
      // The note shows the response on the terminal; redirected stdout gets the body as it is.
      yield* ui.note(escapeTerminalLines(output), 'Proxy Response');
      yield* ui.output(output);
    }
  });

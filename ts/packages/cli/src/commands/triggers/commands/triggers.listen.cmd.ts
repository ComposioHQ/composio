import { withCommandMeta } from 'src/invocation/command-identity';
import { reportFailure } from 'src/effects/report-failure';
import { eventCount, finishAcceptedEvents, makeSinkFailures } from '../sink-failures';
import { Command, Flag } from 'effect/cli';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { Deferred, Effect, FiberSet, Option } from 'effect';
import { APP_CONFIG } from 'src/config';
import { CommandSurface, resolveSurfaceProject } from 'src/commands/surface';
import { TerminalUI } from 'src/services/terminal-ui';
import { escapeTerminalLines, escapeTerminalText } from 'src/ui/escape-terminal-text';
import { TriggersRealtime } from 'src/services/triggers-realtime';
import { LISTENER_STOP, ShutdownSignal } from 'src/services/shutdown-signal';
import { matchesTriggerListenFilters } from '../filter';
import {
  formatTriggerListenSummary,
  formatTriggerListenTableHeader,
  formatTriggerListenTableRow,
} from '../format';
import { parseCsv } from '../parse-csv';
import { parseTriggerListenEvent } from '../parse';
import type { TriggerListenFilters } from '../types';

const toolkits = Flag.String('toolkits').pipe(
  Flag.withDescription('Filter by toolkit slugs, comma-separated (e.g. "gmail" or "gmail,slack")'),
  Flag.optional
);

const triggerId = Flag.String('trigger-id').pipe(
  Flag.withDescription('Filter by trigger id'),
  Flag.optional
);

const connectedAccountId = Flag.String('connected-account-id').pipe(
  Flag.withDescription('Filter by connected account id'),
  Flag.optional
);

const triggerSlug = Flag.String('trigger-slug').pipe(
  Flag.withDescription('Filter by trigger slug, comma-separated (e.g. "GMAIL_NEW_GMAIL_MESSAGE")'),
  Flag.optional
);

const json = Flag.Boolean('json').pipe(
  Flag.withDefault(false),
  Flag.withDescription('Show raw event payload as JSON in interactive mode')
);

const table = Flag.Boolean('table').pipe(
  Flag.withDefault(false),
  Flag.withDescription(
    'Show compact table rows: timestamp, trigger_id, trigger_slug, toolkit, user_id, connected_account_id'
  )
);

const maxEvents = Flag.Int('max-events').pipe(
  Flag.withDescription('Stop after receiving N matching events'),
  Flag.optional
);

const forward = Flag.String('forward').pipe(
  Flag.withDescription(
    'Forward each matching event to the given URL (signed with COMPOSIO_WEBHOOK_SECRET)'
  ),
  Flag.optional
);

const out = Flag.String('out').pipe(
  Flag.withDescription('Append each matching event to this file'),
  Flag.optional
);

const failFast = Flag.Boolean('fail-fast').pipe(
  Flag.withDescription(
    'Stop at the first event that fails to forward or to append to --out, and exit 1'
  ),
  Flag.withDefault(false)
);

/** Runs one event's callback on a fiber the listener interrupts when it stops. */
type RunEvent = (effect: Effect.Effect<void>) => unknown;

const randomUUID = () => crypto.randomUUID();

const signWebhookPayload = async ({
  secret,
  webhookId,
  webhookTimestamp,
  payload,
}: {
  secret: string;
  webhookId: string;
  webhookTimestamp: string;
  payload: string;
}) => {
  const toSign = `${webhookId}.${webhookTimestamp}.${payload}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(toSign));
  const bytes = new Uint8Array(signature);
  const digest = btoa(String.fromCharCode(...bytes));

  return `v1,${digest}`;
};

const detectWebhookPayloadVersion = (eventData: Record<string, unknown>): 'V1' | 'V2' | 'V3' => {
  if (
    typeof eventData.id === 'string' &&
    typeof eventData.type === 'string' &&
    typeof eventData.timestamp === 'string' &&
    typeof eventData.metadata === 'object' &&
    eventData.metadata !== null &&
    typeof eventData.data === 'object' &&
    eventData.data !== null
  ) {
    return 'V3';
  }

  if (
    typeof eventData.type === 'string' &&
    typeof eventData.timestamp === 'string' &&
    typeof eventData.log_id === 'string' &&
    typeof eventData.data === 'object' &&
    eventData.data !== null
  ) {
    return 'V2';
  }

  return 'V1';
};

const emitTableLine = (line: string, ui: TerminalUI): Effect.Effect<void> =>
  Effect.gen(function* () {
    yield* ui.log.message(line);
    yield* ui.output(line);
  });

/**
 * Listen to realtime trigger events for your project.
 *
 * @example
 * ```bash
 * composio dev triggers listen --toolkits gmail --table
 * composio dev triggers listen --trigger-slug GMAIL_NEW_GMAIL_MESSAGE --json --max-events 5
 * composio dev triggers listen --forward "http://localhost:8080/webhook" --out events.jsonl
 * ```
 */
export const triggersCmd$Listen = Command.make(
  'listen',
  {
    toolkits,
    triggerId,
    connectedAccountId,
    triggerSlug,
    json,
    table,
    maxEvents,
    forward,
    out,
    failFast,
  },
  ({
    toolkits,
    triggerId,
    connectedAccountId,
    triggerSlug,
    json,
    table,
    maxEvents,
    forward,
    out,
    failFast,
  }) =>
    Effect.gen(function* () {
      const surface = yield* CommandSurface;
      const { userId } = surface;
      const ui = yield* TerminalUI;
      const project = yield* resolveSurfaceProject('developer');
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const realtime = yield* TriggersRealtime;
      const shutdown = yield* ShutdownSignal;
      const forwardUrl = Option.getOrUndefined(forward);
      const generatedWebhookSecret = `composio-forward-secret-${randomUUID()}`;
      const configuredWebhookSecret = yield* APP_CONFIG.WEBHOOK_SECRET;
      const webhookSecret = configuredWebhookSecret ?? generatedWebhookSecret;
      const outputFilePathOption = Option.getOrUndefined(out);
      const outputFilePath = outputFilePathOption ? path.resolve(outputFilePathOption) : undefined;

      if (outputFilePath) {
        // Ensure output directory exists before listening.
        yield* fs
          .makeDirectory(path.dirname(outputFilePath), { recursive: true })
          .pipe(Effect.tapError(error => ui.log.error(String(error))));
      }

      const filters: TriggerListenFilters = {
        toolkits: Option.isSome(toolkits) ? parseCsv(toolkits.value) : undefined,
        triggerId: Option.getOrUndefined(triggerId),
        connectedAccountId: Option.getOrUndefined(connectedAccountId),
        triggerSlug: Option.isSome(triggerSlug) ? parseCsv(triggerSlug.value) : undefined,
        userId: Option.getOrUndefined(userId),
      };
      const maxEventsLimit = Option.getOrUndefined(maxEvents);
      const stopWhenDone = yield* Deferred.make<'max-events' | 'failed'>();

      let matchingEvents = 0;
      // Its own signal, so a --fail-fast failure also ends finishAcceptedEvents' wait.
      const failed = yield* Deferred.make<void>();
      const stopOnFailure = Effect.andThen(
        Deferred.succeed(failed, undefined),
        Deferred.succeed(stopWhenDone, 'failed')
      ).pipe(Effect.asVoid);
      const forwardFailures = makeSinkFailures({
        ui,
        failFast,
        stop: stopOnFailure,
        summary: count =>
          `${eventCount(count)} failed to forward to ${forwardUrl} while listening.`,
      });
      const outputWriteFailures = makeSinkFailures({
        ui,
        failFast,
        stop: stopOnFailure,
        summary: count =>
          `${eventCount(count)} failed to append to ${outputFilePath} while listening.`,
      });

      let tableHeaderPrinted = false;

      yield* ui.intro('composio dev triggers listen');

      if (forwardUrl) {
        if (configuredWebhookSecret) {
          yield* ui.note(
            `Forward URL: ${forwardUrl}\nSigning secret: ${webhookSecret}`,
            'Forwarding'
          );
        } else {
          yield* ui.log.warn(
            'No COMPOSIO_WEBHOOK_SECRET found. Generating a signing secret for this session.'
          );
          yield* ui.note(
            `Forward URL: ${forwardUrl}\nGenerated signing secret: ${webhookSecret}`,
            'Forwarding'
          );
        }
      }

      yield* ui.log.info('Listening for realtime trigger events. Press Ctrl+C to stop.');

      if (outputFilePath) {
        yield* ui.log.info(`Writing matching events to: ${outputFilePath}`);
      }

      if (maxEventsLimit !== undefined) {
        yield* ui.log.info(`Auto-stop after ${maxEventsLimit} matching events.`);
      }

      const onEvent = (runEvent: RunEvent) => (eventData: Record<string, unknown>) => {
        runEvent(
          Effect.gen(function* () {
            const parsed = parseTriggerListenEvent(eventData);

            if (!matchesTriggerListenFilters(filters, parsed)) {
              return;
            }

            matchingEvents += 1;

            if (table) {
              if (!tableHeaderPrinted) {
                yield* emitTableLine(formatTriggerListenTableHeader(), ui);
                tableHeaderPrinted = true;
              }

              const tableLine = formatTriggerListenTableRow({
                timestamp:
                  typeof eventData.timestamp === 'string'
                    ? eventData.timestamp
                    : new Date().toISOString(),
                event: parsed,
              });

              yield* emitTableLine(tableLine, ui);
            } else if (json) {
              // Shown JSON escapes the DEL and C1 controls JSON leaves as they are; the
              // decoded values do not change. --out and --forward get the original JSON.
              yield* ui.note(formatTriggerListenSummary(parsed), `Event #${matchingEvents}`);
              yield* ui.log.message(escapeTerminalLines(JSON.stringify(eventData, null, 2)));
              yield* ui.output(escapeTerminalText(JSON.stringify(eventData)));
            } else {
              yield* ui.note(formatTriggerListenSummary(parsed), `Event #${matchingEvents}`);
              yield* ui.log.message(escapeTerminalLines(JSON.stringify(parsed.payload, null, 2)));
              yield* ui.output(escapeTerminalText(JSON.stringify(eventData)));
            }

            const payloadForForwarding = JSON.stringify(eventData);
            const logLine = `${payloadForForwarding}\n`;

            if (outputFilePath) {
              yield* fs
                .writeFileString(outputFilePath, logLine, { flag: 'a' })
                .pipe(Effect.catch(error => outputWriteFailures.record(String(error))));
            }

            if (forwardUrl && webhookSecret) {
              yield* Effect.gen(function* () {
                const webhookId =
                  typeof eventData.id === 'string' && eventData.id.length > 0
                    ? eventData.id
                    : randomUUID();
                const webhookTimestamp = `${Math.floor(Date.now() / 1000)}`;
                const webhookSignature = yield* Effect.tryPromise({
                  try: () =>
                    signWebhookPayload({
                      secret: webhookSecret,
                      webhookId,
                      webhookTimestamp,
                      payload: payloadForForwarding,
                    }),
                  catch: error => new Error(`Failed to sign webhook payload: ${String(error)}`),
                });
                const webhookVersion = detectWebhookPayloadVersion(eventData);

                yield* Effect.tryPromise({
                  try: async () => {
                    const response = await fetch(forwardUrl, {
                      method: 'POST',
                      headers: {
                        'content-type': 'application/json',
                        'webhook-id': webhookId,
                        'webhook-timestamp': webhookTimestamp,
                        'webhook-signature': webhookSignature,
                        'webhook-version': webhookVersion,
                      },
                      body: payloadForForwarding,
                    });

                    if (!response.ok) {
                      throw new Error(`Forwarding failed with HTTP ${response.status}`);
                    }
                  },
                  catch: error =>
                    new Error(`Failed forwarding event to ${forwardUrl}: ${String(error)}`),
                });
              }).pipe(Effect.catch(error => forwardFailures.record(String(error))));
            }

            if (maxEventsLimit !== undefined && matchingEvents >= maxEventsLimit) {
              yield* Deferred.succeed(stopWhenDone, 'max-events').pipe(Effect.ignore);
            }
          })
        );
      };

      // From the subscription on, Ctrl-C and SIGTERM stop the listener instead of interrupting it.
      const listenOptions = { onSubscribed: shutdown.cooperate(LISTENER_STOP) };

      // The default credentials serve the configured project; a named one needs its own.
      const listenEffect = (runEvent: RunEvent) =>
        (Option.isSome(surface.projectName)
          ? realtime.listenInProject(
              { orgId: project.orgId, projectId: project.projectId },
              onEvent(runEvent),
              listenOptions
            )
          : realtime.listen(onEvent(runEvent), listenOptions)
        ).pipe(
          Effect.onInterrupt(() => ui.log.info('Stopped listening for realtime trigger events.'))
        );

      yield* Effect.gen(function* () {
        // Scoped below: a stop other than --max-events interrupts the event callbacks still
        // running before the summaries print.
        const events = yield* FiberSet.make();
        const runEvent = yield* FiberSet.runtime(events)();
        // Without --max-events or --fail-fast nothing resolves stopWhenDone, so this waits on
        // the listener until Ctrl-C or SIGTERM stops it, a reader closes stdout
        // (`--json | head -1`), or another signal interrupts it.
        const stopReason = yield* Effect.raceAllFirst([
          listenEffect(runEvent),
          Deferred.await(stopWhenDone),
          shutdown.requested,
          Effect.as(ui.stdoutClosed, 'stdout-closed' as const),
        ]);

        // Events already accepted still finish their --out and --forward steps; once stdout is
        // closed their own writes there are dropped.
        if (stopReason === 'max-events' || stopReason === 'stdout-closed') {
          yield* finishAcceptedEvents(events, failed);
        }

        if (stopReason === 'max-events') {
          yield* ui.outro(`Stopped after receiving ${matchingEvents} matching events.`);
        }
      }).pipe(
        Effect.scoped,
        // An onExit finalizer, so the summaries print on every stop — including an
        // interruption (a signal before the subscription, or SIGHUP), where the code after this
        // block would not run. With --fail-fast a summary fails the command, so the second one
        // still prints after it.
        Effect.onExit(() =>
          Effect.gen(function* () {
            const forwarded = yield* Effect.exit(forwardFailures.report);

            yield* outputWriteFailures.report;
            yield* forwarded;
          })
        ),
        Effect.catchTag('services/TriggerRealtimeSubscriptionError', error =>
          reportFailure(
            ui,
            `Could not subscribe to realtime trigger events: ${error.message}. Check your network connection or run \`composio login\`.`
          )
        )
      );
    })
).pipe(
  Command.withDescription(
    'Listen to realtime trigger events for your developer project and optionally forward them into your local dev environment.'
  ),
  withCommandMeta({ requiresLogin: true })
);

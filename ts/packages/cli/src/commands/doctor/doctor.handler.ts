import { Effect, Match, Option } from 'effect';
import { ReportedFailure } from 'src/effects/report-failure';
import { HOOK_HOSTS, type HookHost } from 'src/services/agent-host';
import { hasHostConfigDirectory } from 'src/services/agent-host-env';
import { TerminalUI } from 'src/services/terminal-ui';
import {
  authCheck,
  cliVersionCheck,
  type DoctorCheck,
  hookChecks,
  skillAssignmentCheck,
  skillInstalledCheck,
  telemetryCheck,
} from './doctor.checks';
import { formatCheck, formatPlainCheck, formatSummary } from './doctor.format';

/**
 * Runs every check without changing anything, prints a checklist on stderr and the checks as
 * JSON on stdout when it is piped, and fails when a check fails.
 */
export const runDoctor = ({
  host,
  online,
}: {
  readonly host: Option.Option<HookHost>;
  readonly online: boolean;
}) =>
  Effect.gen(function* () {
    const ui = yield* TerminalUI;
    const hosts = yield* Option.match(host, {
      onSome: host => Effect.succeed([host]),
      onNone: () => Effect.filter(HOOK_HOSTS, hasHostConfigDirectory),
    });
    const noHost: ReadonlyArray<DoctorCheck> =
      hosts.length === 0
        ? [
            {
              id: 'hosts',
              status: 'skip',
              detail: 'Found no Claude Code or Codex configuration. Pass --host to check one.',
            },
          ]
        : [];
    const [general, perHost] = yield* Effect.all(
      [
        Effect.all(
          [
            cliVersionCheck,
            authCheck(online),
            skillInstalledCheck(hosts),
            skillAssignmentCheck(online, hosts),
          ],
          { concurrency: 'unbounded' }
        ),
        Effect.forEach(hosts, hookChecks, { concurrency: 'unbounded' }),
      ],
      { concurrency: 'unbounded' }
    );
    const checks = [...general, ...noHost, ...perHost.flat(), yield* telemetryCheck];
    const { canDecorate, stdoutIsTTY } = yield* ui.capabilities;

    if (canDecorate) {
      for (const check of checks) {
        const log = Match.value(check.status).pipe(
          Match.when('ok', () => ui.log.success),
          Match.when('warn', () => ui.log.warn),
          Match.when('fail', () => ui.log.error),
          Match.when('skip', () => ui.log.info),
          Match.exhaustive
        );

        yield* log(formatCheck(check));
      }

      yield* ui.log.message(formatSummary(checks));
    } else if (stdoutIsTTY) {
      for (const check of checks) yield* ui.error(formatPlainCheck(check));

      yield* ui.error(formatSummary(checks));
    }

    yield* ui.output(
      JSON.stringify({ ok: checks.every(check => check.status !== 'fail'), checks })
    );

    const failed = checks.filter(check => check.status === 'fail');

    if (failed.length > 0) {
      return yield* new ReportedFailure({
        message: `composio doctor: ${failed.map(check => check.id).join(', ')} failed`,
      });
    }
  });

import * as process from 'node:process';

/**
 * A `cliPrefix` for `installRunHelpers` that stands in for the CLI `proxy()` asks before each
 * request: it prints `answer` when run as `internal proxy-gate <toolkit>`, and fails otherwise.
 */
export const proxyGateCli = (answer: {
  readonly successful: boolean;
  readonly connected_account_id?: string | null;
  readonly error?: string;
}): ReadonlyArray<string> => [
  process.execPath,
  '-e',
  [
    "if (!process.argv.join(' ').includes('internal proxy-gate ')) process.exit(64);",
    `console.log(${JSON.stringify(JSON.stringify(answer))});`,
    `process.exit(${answer.successful ? 0 : 1});`,
  ].join('\n'),
];

/** The CLI's answer when the call may be sent and the toolkit has no connected account. */
export const allowingProxyGateCli = proxyGateCli({ successful: true, connected_account_id: null });

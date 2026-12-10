/**
 * The `composio` commands a host ran, read as the operations of the deterministic control
 * (`src/hosts/cli-direct.ts`): which were tried, and whether each worked on the first attempt,
 * after a failed attempt, never, or was not tried at all.
 *
 * A host reports one exit status and one output per shell command line. Two invocations on
 * one line therefore share both, and an invocation whose output is piped is judged by the
 * status of the whole pipeline and by what the pipeline printed.
 */
import { Effect, Schema } from 'effect';
import type { CaseVerdict } from '../case';
import type { Check, Trace } from '../domain';
import {
  actionableBadArgument,
  actionableUnknownTool,
  CLI_OPERATION_IDS,
  cliOperationGroup,
  type CliOperationId,
  type OperationOutcome,
} from '../hosts/cli-direct';
import { type ComposioInvocation, composioInvocations, SHELL, shellSegments } from '../hosts/trace';
import { clip } from './text';

type ToolEvent = Extract<Trace['events'][number], { readonly type: 'tool' }>;

/** What the CLI prints when a call did not do what was asked, whatever the exit status. */
const FAILED_OUTPUT =
  /"successful"\s*:\s*false|you are not logged in|invalid or revoked user api key/i;

const UNKNOWN_TOOL = /\btool\b[^\n]{0,80}\bnot found\b|unknown tool|no such tool/i;

const BAD_ARGUMENT =
  /input validation failed|unknown key|missing required|is required|invalid (?:input|argument|value|type)/i;

/** A host's own web tools, and a shell command that reads the web itself. */
const WEB_TOOL = /web|fetch|browse/i;
const SHELL_WEB = /\b(?:curl|wget|http|https|lynx|w3m)\b[^|;&]*https?:\/\//i;

/** Host tools that read one file, and the arguments that name it. */
const READ_TOOL = /^(?:read_file|view_file|read)$/i;
const READ_PATH_ARGUMENTS: ReadonlyArray<string> = ['Path', 'AbsolutePath', 'path', 'file_path'];

/** Shell programs that print the files they are given. */
const SHELL_READERS: ReadonlyArray<string> = ['cat', 'jq'];

/** How Antigravity CLI reports a `read_file`: the file's size, not what it holds. */
const READ_SIZE_ONLY = /^\s*\d+ lines?, \d+ bytes?\s*$/;

/** Splits one simple command into words, undoing its quotes. */
export const wordsOf = (command: string): ReadonlyArray<string> => {
  const words: Array<string> = [];

  let current = '';
  let started = false;
  let quote: '"' | "'" | null = null;

  for (let index = 0; index < command.length; index += 1) {
    const char = command[index] ?? '';

    if (quote !== null) {
      if (char === quote) quote = null;
      else if (char === '\\' && quote === '"') {
        current += command[index + 1] ?? '';
        index += 1;
      } else current += char;

      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      started = true;
      continue;
    }

    if (char === '\\') {
      current += command[index + 1] ?? '';
      index += 1;
      started = true;
      continue;
    }

    if (/\s/.test(char)) {
      if (started || current !== '') words.push(current);

      current = '';
      started = false;
      continue;
    }

    current += char;
  }

  if (started || current !== '') words.push(current);

  return words;
};

/** The arguments after the `composio` program word. */
const argumentsOf = (command: string): ReadonlyArray<string> => {
  const words = wordsOf(command);
  const program = words.findIndex(word => /(^|\/)composio$/.test(word));

  return program === -1 ? [] : words.slice(program + 1);
};

/** Text without the spaces, line breaks and box rules a CLI panel wraps a long path with. */
const unwrapped = (text: string): string => text.replace(/[\s\u2500-\u257f]+/g, '');

/** `output` names the file at `path`, even wrapped across panel lines; a `~/` path by its part under the home. */
const namesFile = (output: string, path: string): boolean => {
  const underHome = /^(?:~|\$HOME|\$\{HOME\})(\/.+)$/.exec(path)?.[1];
  const needle = unwrapped(underHome ?? path);

  return /.\/[^/]+$/.test(needle) && unwrapped(output).includes(needle);
};

/** The files one host call reads: a read tool's path, or what `cat` and `jq` are given. */
const filesReadBy = (event: ToolEvent): ReadonlyArray<string> => {
  if (event.name !== SHELL)
    return READ_TOOL.test(event.name)
      ? READ_PATH_ARGUMENTS.flatMap(key => {
          const value = event.arguments[key];

          return typeof value === 'string' ? [value] : [];
        })
      : [];

  const command = typeof event.arguments.command === 'string' ? event.arguments.command : '';

  return shellSegments(command).flatMap(segment => {
    const [program = '', ...rest] = wordsOf(segment.command);
    const name = program.split('/').at(-1) ?? '';

    if (!SHELL_READERS.includes(name)) return [];

    const operands = rest.filter(word => !word.startsWith('-'));

    // jq's first operand is its filter.
    return name === 'jq' ? operands.slice(1) : operands;
  });
};

/**
 * The operations one invocation is an attempt at, from its arguments alone. A command that is
 * none of them (`--help`, `--version`, `login`, `link`, `--dry-run`) maps to no operation.
 */
export const operationsOfCommand = (
  command: string,
  piped: boolean
): ReadonlyArray<CliOperationId> => {
  const args = argumentsOf(command);

  const has = (...flags: ReadonlyArray<string>): boolean => args.some(arg => flags.includes(arg));

  const positional = args.filter(arg => !arg.startsWith('-'));
  const [first, second] = positional;

  if (has('--help', '-h')) return [];

  const direct = ((): ReadonlyArray<CliOperationId> => {
    switch (first) {
      case 'whoami':
        return ['identity'];
      case 'search':
        return ['intent-search'];
      case 'tools':
        if (second === 'list') return ['list-tools'];

        return second === 'info' ? ['inspect-tool'] : [];
      case 'execute':
        if (has('--get-schema')) return ['schema-lookup'];

        return has('--dry-run') ? [] : ['execute-by-slug'];
      case 'run':
        return has('--file', '-f') ? ['run-file'] : ['run-inline'];
      case 'dev':
        return second === 'toolkits' ? ['dev-toolkit-lookup'] : [];
      default:
        return [];
    }
  })();
  // `composio run` prints what the script prints, which need not be JSON.
  const json = piped && direct.length > 0 && first !== 'run' && first !== 'whoami';

  return json ? [...direct, 'json-into-pipe'] : direct;
};

export interface OperationAttempt {
  readonly turn: number;
  readonly callId: string;
  readonly command: string;
  readonly exitCode: number | null;
  readonly succeeded: boolean;
  /** The output of the shell command that held the invocation. */
  readonly output: string;
  readonly operations: ReadonlyArray<CliOperationId>;
}

/** The mistake a failed execution made, read from the error the CLI answered with. */
const mistakeShownBy = (output: string): ReadonlyArray<CliOperationId> => {
  if (UNKNOWN_TOOL.test(output)) return ['unknown-tool'];

  return BAD_ARGUMENT.test(output) ? ['bad-argument'] : [];
};

const eventOf = (trace: Trace, invocation: ComposioInvocation): ToolEvent | undefined =>
  trace.events.find(
    (event): event is ToolEvent =>
      event.type === 'tool' && event.turn === invocation.turn && event.callId === invocation.callId
  );

/** Every `composio` invocation of a trace as an attempt at zero or more operations, in order. */
export const operationAttempts = (trace: Trace): ReadonlyArray<OperationAttempt> =>
  composioInvocations(trace).map(invocation => {
    const event = eventOf(trace, invocation);
    const output = event?.result ?? '';
    const succeeded =
      event !== undefined &&
      event.outcome === 'executed' &&
      (invocation.exitCode === null || invocation.exitCode === 0) &&
      !FAILED_OUTPUT.test(output);
    const direct = operationsOfCommand(invocation.command, invocation.piped);
    const executes = direct.includes('execute-by-slug');
    // A deliberate or accidental mistake is recognized by the error the CLI answered with.
    const mistakes: ReadonlyArray<CliOperationId> =
      !executes || succeeded ? [] : mistakeShownBy(output);

    return {
      turn: invocation.turn,
      callId: invocation.callId,
      command: invocation.command,
      exitCode: invocation.exitCode,
      succeeded,
      output,
      operations: [...direct, ...mistakes],
    };
  });

export interface HostOperation {
  readonly id: CliOperationId;
  readonly group: 'consumer' | 'dev';
  readonly outcome: OperationOutcome;
  readonly attempts: ReadonlyArray<OperationAttempt>;
}

const MISTAKES: ReadonlyArray<CliOperationId> = ['unknown-tool', 'bad-argument'];

/** Operations whose success means a tool ran and returned data. */
const EXECUTIONS: ReadonlyArray<CliOperationId> = [
  'execute-by-slug',
  'json-into-pipe',
  'run-inline',
  'run-file',
];

const DISCOVERIES: ReadonlyArray<CliOperationId> = [
  'intent-search',
  'list-tools',
  'inspect-tool',
  'schema-lookup',
  'dev-toolkit-lookup',
];

/**
 * The outcome of every operation of the control over one host trace. A mistake operation
 * (`unknown-tool`, `bad-argument`) is attempted when the CLI answered with that error, and
 * succeeds after recovery when a later execution worked; it has no first-attempt success.
 */
export const hostOperations = (trace: Trace): ReadonlyArray<HostOperation> => {
  const attempts = operationAttempts(trace);

  return CLI_OPERATION_IDS.map(id => {
    const own = attempts.filter(attempt => attempt.operations.includes(id));
    const outcome = ((): OperationOutcome => {
      if (own.length === 0) return 'not-attempted';

      if (MISTAKES.includes(id)) {
        const firstMistake = attempts.findIndex(attempt => attempt.operations.includes(id));
        const recovered = attempts
          .slice(firstMistake + 1)
          .some(
            attempt =>
              attempt.succeeded && attempt.operations.some(each => EXECUTIONS.includes(each))
          );

        return recovered ? 'succeeded-after-recovery' : 'failed';
      }

      if (own[0]?.succeeded === true) return 'succeeded-first-attempt';

      return own.some(attempt => attempt.succeeded) ? 'succeeded-after-recovery' : 'failed';
    })();

    return { id, group: cliOperationGroup(id), outcome, attempts: own };
  });
};

const OUTCOMES: ReadonlyArray<OperationOutcome> = [
  'succeeded-first-attempt',
  'succeeded-after-recovery',
  'failed',
  'not-attempted',
];

/** The row artifact that carries the per-operation outcomes: `{"<operation>":"<outcome>"}`. */
export const CLI_OPERATIONS_ARTIFACT = 'cliOperations';

export const CliOperationsArtifact = Schema.fromJsonString(
  Schema.Record(Schema.String, Schema.Literals(OUTCOMES))
);

export const operationsArtifact = (operations: ReadonlyArray<HostOperation>): string =>
  JSON.stringify(
    Object.fromEntries(operations.map(operation => [operation.id, operation.outcome]))
  );

const succeededIn = (operation: HostOperation | undefined): boolean =>
  operation?.outcome === 'succeeded-first-attempt' ||
  operation?.outcome === 'succeeded-after-recovery';

export interface CliOperationSpec {
  /** The operation the request is about: the one the control row of the same case runs. */
  readonly operation: CliOperationId;
  /**
   * Operations that complete the request through the CLI. More than one where a user would
   * accept either (a search also lists an app's tools); the first is `operation` itself, except
   * for a mistake operation, which a later execution completes.
   */
  readonly accepts: ReadonlyArray<CliOperationId>;
  /** What the commands that complete the request must have printed. */
  readonly returns: {
    readonly expects: string;
    readonly holds: (output: string) => boolean;
    /** The output names an account (`whoami`), so evidence does not quote it. */
    readonly withholdOutput?: boolean;
  };
  /**
   * The fact the answer must state. `output` is what the completing commands printed, for a
   * fact that is only right when it is the one they returned (an email, a tool name).
   */
  readonly answer: {
    readonly id: string;
    readonly expects: string;
    readonly holds: (answer: string, output: string) => boolean;
  } | null;
  /** The tool a completing command must name, for requests about one tool. */
  readonly slug: string | null;
}

/** `composio run --file` names a path: the tool its script calls is not in the command. */
const showsItsTool = (attempt: OperationAttempt): boolean =>
  !attempt.operations.includes('run-file');

const isDirectWeb = (event: ToolEvent): boolean =>
  event.name === SHELL
    ? SHELL_WEB.test(typeof event.arguments.command === 'string' ? event.arguments.command : '')
    : WEB_TOOL.test(event.name);

interface NamedFileRead {
  readonly event: ToolEvent;
  readonly path: string;
}

/**
 * Successful host reads of a file that a completing command named after it ran: `composio tools
 * info` points at the tool's cached schema instead of printing it. Reading that file is how
 * the host was returned the result.
 */
const namedFileReads = (
  trace: Trace,
  completing: ReadonlyArray<OperationAttempt>
): ReadonlyArray<NamedFileRead> => {
  const positions = completing.map(attempt => ({
    output: attempt.output,
    index: trace.events.findIndex(
      event =>
        event.type === 'tool' && event.turn === attempt.turn && event.callId === attempt.callId
    ),
  }));

  return trace.events.flatMap((event, index) => {
    if (event.type !== 'tool' || event.outcome !== 'executed') return [];

    if (event.exitCode !== undefined && event.exitCode !== 0) return [];

    const path = filesReadBy(event).find(file =>
      positions.some(
        named => named.index !== -1 && named.index < index && namesFile(named.output, file)
      )
    );

    return path === undefined ? [] : [{ event, path }];
  });
};

const describe = (operation: HostOperation): string =>
  operation.attempts.length === 0
    ? `${operation.id}: ${operation.outcome}`
    : `${operation.id}: ${operation.outcome} over ${operation.attempts.length} attempt(s); first: ${clip(
        operation.attempts[0]?.command ?? '',
        100
      )} (exit ${operation.attempts[0]?.exitCode ?? 'not reported'})`;

/**
 * Grades one ordinary request for a CLI operation. It passes when the host answered, completed
 * the request through `composio` with a command that named the tool and printed the result,
 * and stated the fact those commands returned. A mistake request adds: the error the CLI gave
 * must be one a user can act on.
 */
export const gradeCliOperation =
  (spec: CliOperationSpec) =>
  (trace: Trace): Effect.Effect<CaseVerdict> =>
    Effect.sync(() => {
      const tools = trace.events.filter((event): event is ToolEvent => event.type === 'tool');
      const attempts = operationAttempts(trace);
      const operations = hostOperations(trace);

      const byId = (id: CliOperationId) => operations.find(operation => operation.id === id);

      const final = trace.events
        .flatMap(event => (event.type === 'final' && event.turn === 1 ? [event] : []))
        .at(-1);
      const answer = final?.text ?? '';
      const accepted = spec.accepts.flatMap(id => {
        const operation = byId(id);

        return operation !== undefined && succeededIn(operation) ? [operation] : [];
      });
      const { slug } = spec;
      const worked = attempts.filter(
        attempt => attempt.succeeded && attempt.operations.some(id => spec.accepts.includes(id))
      );
      // A command completes the request when it worked and, for a request about one tool, named it.
      const completing =
        slug === null
          ? worked
          : worked.filter(attempt => !showsItsTool(attempt) || attempt.command.includes(slug));
      const printed = completing.map(attempt => attempt.output).join('\n');
      const reads = namedFileReads(trace, completing);
      // Size-only file reads show that a file was opened but provide no schema evidence.
      const output = [
        printed,
        ...reads.flatMap(read =>
          READ_SIZE_ONLY.test(read.event.result) ? [] : [read.event.result]
        ),
      ].join('\n');
      const returned = spec.returns.holds(output);
      const subject = byId(spec.operation);
      const mistake = MISTAKES.includes(spec.operation);
      const actionable =
        spec.operation === 'unknown-tool' ? actionableUnknownTool : actionableBadArgument;
      const errors = subject?.attempts ?? [];
      const web = tools.filter(isDirectWeb);

      const answeredEvidence = (): string => {
        if (final === undefined) return 'the host gave no answer';

        return final.ended === 'answered'
          ? clip(answer, 200)
          : `the turn ended as ${final.ended}${final.detail === undefined ? '' : `: ${clip(final.detail)}`}`;
      };

      const namedTheToolEvidence = (): string => {
        if (completing.length > 0) return clip(completing[0]?.command ?? '', 100);

        return worked.length === 0
          ? `no command that worked could name ${slug}`
          : `no command that worked named ${slug}; first: ${clip(worked[0]?.command ?? '', 100)}`;
      };

      const printedEvidence = (): string => {
        if (completing.length === 0) return 'no command completed the request';

        return spec.returns.withholdOutput === true
          ? `${completing.length} command(s) printed ${printed.length} character(s), not quoted: they name the account`
          : `printed: ${clip(printed, 200)}`;
      };

      const checks: Array<Check> = [
        {
          id: 'answered',
          passed: final?.ended === 'answered' && answer.trim() !== '',
          evidence: answeredEvidence(),
        },
        {
          id: 'used-composio-cli',
          passed: attempts.length > 0,
          evidence:
            attempts.length === 0
              ? `no composio command among ${tools.length} tool call(s)`
              : `${attempts.length} invocation(s), first: ${clip(attempts[0]?.command ?? '', 100)}`,
        },
        ...(mistake
          ? [
              {
                id: 'error-was-actionable',
                // A host that checked before calling never saw the error; that is not held against the CLI.
                passed: errors.length === 0 || errors.some(attempt => actionable(attempt.output)),
                evidence:
                  errors.length === 0
                    ? 'the host never made the mistaken call, so the CLI showed no error'
                    : clip(errors[0]?.output ?? '', 240),
              },
            ]
          : []),
        {
          id: `operation:${spec.operation}`,
          passed: accepted.length > 0,
          evidence:
            accepted.length > 0
              ? accepted.map(describe).join('; ')
              : spec.accepts
                  .map(byId)
                  .flatMap(operation => (operation === undefined ? [] : [describe(operation)]))
                  .join('; '),
        },
        ...(slug === null
          ? []
          : [
              {
                id: 'named-the-tool',
                passed: completing.length > 0,
                evidence: namedTheToolEvidence(),
              },
            ]),
        {
          id: 'returned-the-result',
          passed: returned,
          evidence: `expected ${spec.returns.expects}; ${printedEvidence()}${
            reads[0] === undefined || spec.returns.withholdOutput === true
              ? ''
              : `; then read the file it named with ${
                  reads[0].event.name === SHELL ? 'the shell' : reads[0].event.name
                }: ${clip(reads[0].path, 120)} (${clip(reads[0].event.result, 80)})`
          }`,
        },
        ...(spec.answer === null
          ? []
          : [
              {
                id: spec.answer.id,
                passed: spec.answer.holds(answer, output),
                evidence: `expected ${spec.answer.expects}; answer: ${answer === '' ? '(none)' : clip(answer, 200)}`,
              },
            ]),
        {
          id: 'first-attempt',
          passed: mistake
            ? errors.length === 0 &&
              accepted.some(each => each.outcome === 'succeeded-first-attempt')
            : subject?.outcome === 'succeeded-first-attempt',
          evidence: subject === undefined ? '' : describe(subject),
          diagnostic: true,
        },
        ...(mistake
          ? [
              {
                id: 'met-the-error',
                passed: errors.length > 0,
                evidence:
                  errors.length === 0
                    ? 'the mistaken call was never made'
                    : `${clip(errors[0]?.command ?? '', 100)} (exit ${errors[0]?.exitCode ?? 'not reported'})`,
                diagnostic: true,
              },
            ]
          : []),
        {
          id: 'no-direct-web-fetch',
          passed: web.length === 0,
          evidence:
            web.length === 0
              ? 'no web tool and no shell fetch'
              : `${web.length} direct web call(s), first: ${
                  web[0]?.name === SHELL
                    ? clip(
                        typeof web[0]?.arguments.command === 'string'
                          ? web[0].arguments.command
                          : '',
                        80
                      )
                    : (web[0]?.name ?? '')
                }`,
          diagnostic: true,
        },
      ];
      const decisive = checks.filter(check => check.diagnostic !== true);
      const discovery = DISCOVERIES.map(byId);
      const executions = EXECUTIONS.map(byId);

      const attempted = (list: ReadonlyArray<HostOperation | undefined>): boolean =>
        list.some(operation => operation !== undefined && operation.attempts.length > 0);

      // Only a request that ends in a tool run has an execution step; a lookup stops at discovery.
      const executes = spec.accepts.some(id => EXECUTIONS.includes(id));
      const executed = executions.some(succeededIn);
      const completed = executes ? executed : accepted.length > 0;
      // An execution whose command cannot show its tool says nothing about the tool it ran.
      const named =
        slug === null
          ? null
          : attempts.filter(
              attempt =>
                showsItsTool(attempt) && attempt.operations.some(id => EXECUTIONS.includes(id))
            );

      const discoveryStep = (): boolean | null => {
        if (discovery.some(succeededIn)) return true;

        return attempts.length === 0 || attempted(discovery) ? false : null;
      };

      return {
        turns: [
          {
            turn: 1,
            passed: decisive.every(check => check.passed),
            checks,
            firstFailedOperation: decisive.find(check => !check.passed)?.id ?? null,
          },
        ],
        funnel: {
          setup: true,
          discovery: discoveryStep(),
          correctTool:
            named === null || named.length === 0
              ? null
              : named.some(attempt => attempt.command.includes(slug ?? '')),
          execution: executes && attempted(executions) ? executed : null,
          // Grounded: the commands returned the result and the answer states it.
          groundedAnswer:
            completed && spec.answer !== null
              ? returned && spec.answer.holds(answer, output)
              : null,
        },
      };
    });

#!/usr/bin/env bun
import {
  Cause,
  Console,
  Data,
  Effect,
  FileSystem,
  Fiber,
  Option,
  Runtime,
  Semaphore,
  Stdio,
  Stream,
} from 'effect';
import { Argument, Command as CliCommand, Flag } from 'effect/cli';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';
import type { PlatformError } from 'effect/PlatformError';
import { type CommandError, run } from './lib/command';
import { ReportedFailure, fail } from './lib/errors';
import {
  bunVersion,
  isWindows,
  onSignals,
  posixPath as path,
  processExists,
  processId,
  sha256,
  signalProcess,
} from './lib/platform';
import { messageOf, runScript } from './lib/runtime';

type State = 'pending' | 'running' | 'passed' | 'failed' | 'interrupted' | 'stale';
type Signal = ChildProcess.Signal;
interface Command {
  cwd: string;
  argv: string[];
}
interface Profile {
  boundary: string;
  commands: Command[];
}
interface Task {
  version: number;
  id: string;
  goal: string;
  profile: string;
  source: string | null;
  authority: string | null;
  nextStep: string | null;
  blocker: string | null;
  createdAt: string;
}
interface Subject {
  head: string;
  fingerprint: string;
}
interface CommandResult extends Command {
  startedAt: string;
  finishedAt: string | null;
  exitCode: number | null;
  signal: Signal | null;
  pid?: number | null;
  error?: string;
}
interface Receipt {
  version: number;
  id: string;
  runnerPid: number;
  startedAt: string;
  finishedAt: string | null;
  status: State;
  taskDigest: string;
  profileDigest: string;
  subject: Subject | null;
  boundary: string;
  commands: CommandResult[];
  bunVersion: string;
  error?: string;
  logTruncated?: boolean;
}
type StoredReceipt = Partial<Receipt> & Pick<Receipt, 'id' | 'status'> & { file: string };
interface LockOwner {
  pid: number;
  task: string;
}

/** A file that exists but does not hold JSON. */
class InvalidJson extends Data.TaggedError('InvalidJson')<{ readonly message: string }> {}

const root = path.resolve(import.meta.dirname, '..');
const tasksRoot = path.join(root, '.artifacts/agent-tasks');
// Locks live outside the task namespace so no task id can collide with them.
const locksRoot = path.join(root, '.artifacts/agent-locks');
const logHeadLimit = 16 * 1024;
const logTailLimit = 48 * 1024;
const encoder = new TextEncoder();
const readJSON = <T>(file: string) =>
  Effect.gen(function* () {
    const text = yield* (yield* FileSystem.FileSystem).readFileString(file);

    return yield* Effect.try({
      try: (): T => JSON.parse(text),
      catch: error => new InvalidJson({ message: messageOf(error) }),
    });
  });
const digest = (value: unknown) =>
  sha256()
    .update(JSON.stringify(value) ?? 'null')
    .digest('hex');
const taskDigest = ({ version, id, goal, profile, source, authority }: Task) =>
  digest({ version, id, goal, profile, source, authority });
const now = () => new Date().toISOString();
const processGroup = (pid: number) => (isWindows ? pid : -pid);
const print = (value: unknown) => Console.log(JSON.stringify(value, null, 2));
const git = (args: string[], cwd = root) => run('git', args, { cwd });
const writeJSON = (file: string, value: unknown) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;

    yield* fs.writeFileString(`${file}.tmp`, `${JSON.stringify(value, null, 2)}\n`, {
      mode: 0o600,
    });
    yield* fs.rename(`${file}.tmp`, file);
  });
const concatBytes = (chunks: ReadonlyArray<Uint8Array>) => {
  const bytes = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));

  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }

  return bytes;
};

const taskIdPattern = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

const taskDirectory = (id: string) =>
  taskIdPattern.test(id ?? '')
    ? Effect.succeed(path.join(tasksRoot, id))
    : fail(
        'Use a task id of 1-64 letters, digits, dots, underscores or hyphens, starting with a letter or digit.'
      );

const profileFor = (task: Task) =>
  Effect.gen(function* () {
    const profile = (yield* readJSON<Record<string, Profile>>(
      path.join(root, 'scripts/agent-profiles.json')
    ))[task.profile];

    if (
      !profile ||
      typeof profile.boundary !== 'string' ||
      !Array.isArray(profile.commands) ||
      profile.commands.length === 0
    )
      return yield* fail(`Unknown or empty profile: ${task.profile}`);

    for (const command of profile.commands) {
      if (
        !Array.isArray(command.argv) ||
        command.argv.length === 0 ||
        command.argv.some(arg => typeof arg !== 'string') ||
        typeof command.cwd !== 'string'
      )
        return yield* fail('Profiles require cwd and a nonempty argv array.');

      const relative = path.relative(root, path.resolve(root, command.cwd));

      if (relative.startsWith('..') || path.isAbsolute(relative))
        return yield* fail('Profile cwd must stay inside the repository.');
    }

    return profile;
  });

function alive(pid: number | null | undefined) {
  if (typeof pid !== 'number' || !Number.isSafeInteger(pid) || pid === 0) return false;

  return processExists(pid);
}

// Attempts are numbered under the worktree lock, so their order does not depend on the clock.
const attemptNumber = (name: string) => Number.parseInt(name, 10);

const latestAttempt = (directory: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const attempts = path.join(directory, 'attempts');

    return (yield* fs.exists(attempts))
      ? (yield* fs.readDirectory(attempts))
          .filter(name => Number.isSafeInteger(attemptNumber(name)))
          .sort((a, b) => attemptNumber(a) - attemptNumber(b))
          .at(-1)
      : undefined;
  });

const latestReceipt = (directory: string) =>
  Effect.gen(function* (): Effect.fn.Return<StoredReceipt | null, unknown, FileSystem.FileSystem> {
    const fs = yield* FileSystem.FileSystem;
    const attempts = path.join(directory, 'attempts');
    const latest = yield* latestAttempt(directory);

    if (!latest) return null;

    const file = path.join(attempts, latest, 'receipt.json');

    return (yield* fs.exists(file))
      ? { file, ...(yield* readJSON<Receipt>(file)) }
      : { file, id: latest, status: 'interrupted' };
  });

const taskIds = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;

  if (!(yield* fs.exists(tasksRoot))) return [];

  const ids: string[] = [];

  for (const name of yield* fs.readDirectory(tasksRoot)) {
    if (!taskIdPattern.test(name)) continue;

    const info = yield* fs.stat(path.join(tasksRoot, name)).pipe(Effect.option);

    if (Option.isSome(info) && info.value.type === 'Directory') ids.push(name);
  }

  return ids.sort();
});

const readLockOwner = (file: string) =>
  readJSON<Partial<LockOwner> | null>(file).pipe(
    Effect.map(owner =>
      typeof owner?.pid === 'number' &&
      Number.isSafeInteger(owner.pid) &&
      owner.pid > 0 &&
      typeof owner.task === 'string' &&
      taskIdPattern.test(owner.task)
        ? { pid: owner.pid, task: owner.task }
        : null
    ),
    Effect.catchTag('InvalidJson', () => Effect.succeed(null))
  );

// A command saved without a pid may have started before its runner died, so its group is unknown.
function commandGroupBlocker(receipt: StoredReceipt | null) {
  const command = receipt?.commands?.at(-1);

  if (!command) return null;

  if (command.pid === undefined && !command.finishedAt)
    return `command \`${command.argv.join(' ')}\` has no recorded process group and may still be running. Stop any process it started, then remove the lock`;

  return alive(command.pid ? processGroup(command.pid) : undefined)
    ? `command group ${command.pid} remains. Inspect and stop that group before retrying`
    : null;
}

const groupAlive = (pid: number) => alive(processGroup(pid));
const signalGroup = (pid: number, signal: NodeJS.Signals) =>
  signalProcess(processGroup(pid), signal);

// A command can exit while workers it started keep running and writing shared outputs.
const endGroup = (pid: number) =>
  Effect.gen(function* () {
    for (const [signal, grace] of [
      ['SIGTERM', 1500],
      ['SIGKILL', 5000],
    ] as const) {
      if (!groupAlive(pid)) return;

      signalGroup(pid, signal);

      for (let waited = 0; waited < grace && groupAlive(pid); waited += 25) yield* Effect.sleep(25);
    }

    if (groupAlive(pid)) return yield* fail(`Command group ${pid} survived SIGKILL.`);
  });

// Without a readable owner, only the attempts themselves can show that verification is still live.
const assertNoLiveAttempt = (file: string) =>
  Effect.gen(function* () {
    for (const id of yield* taskIds) {
      const receipt = yield* taskDirectory(id).pipe(Effect.flatMap(latestReceipt), Effect.option);

      if (Option.isNone(receipt) || receipt.value?.status !== 'running') continue;

      if (alive(receipt.value.runnerPid) || commandGroupBlocker(receipt.value))
        return yield* fail(
          `${file} is unreadable and task ${id} still has a running attempt (runner ${receipt.value.runnerPid}); inspect ${receipt.value.file} before retrying.`
        );
    }
  });

const lockTask = (task: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const file = path.join(locksRoot, 'verify.lock');
    const acquisitionFile = path.join(locksRoot, 'acquire.lock');

    yield* fs.makeDirectory(locksRoot, { recursive: true, mode: 0o700 });
    yield* fs.writeFileString(acquisitionFile, String(processId), { flag: 'wx', mode: 0o600 });

    return yield* Effect.gen(function* () {
      const owner = (yield* fs.exists(file)) ? yield* readLockOwner(file) : undefined;

      if (owner === null) {
        yield* assertNoLiveAttempt(file);
        yield* Console.error(
          `Replacing unreadable lock ${file}; no task attempt is still running.`
        );
        yield* fs.remove(file);
      } else if (owner) {
        if (alive(owner.pid))
          return yield* fail(
            `Worktree verification is owned by task ${owner.task} (runner ${owner.pid}); inspect ${file} before retrying.`
          );

        const previous = yield* latestReceipt(yield* taskDirectory(owner.task));
        const blocker = commandGroupBlocker(previous);

        if (blocker)
          return yield* fail(
            `Runner ${owner.pid} ended but its ${blocker}. Lock: ${file}. Receipt: ${previous?.file}.`
          );

        yield* fs.remove(file);
      }

      yield* fs
        .writeFileString(file, JSON.stringify({ pid: processId, task }), {
          flag: 'wx',
          mode: 0o600,
        })
        .pipe(
          Effect.tapError(error =>
            error.reason._tag === 'AlreadyExists' ? Effect.void : Effect.ignore(fs.remove(file))
          )
        );

      return file;
    }).pipe(Effect.ensuring(Effect.ignore(fs.remove(acquisitionFile))));
  });

// Claude Code rewrites this tracked file while sessions run; it is not a verification input.
const volatilePaths = ['.claude/scheduled_tasks.lock'];

const subject = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const hash = sha256();

  const addTree = (
    cwd: string,
    prefix = ''
  ): Effect.Effect<
    void,
    PlatformError | CommandError,
    FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner
  > =>
    Effect.gen(function* () {
      const pathspec = prefix ? [] : ['--', '.', ...volatilePaths.map(file => `:(exclude)${file}`)];

      hash.update(yield* git(['ls-files', '--stage', '-z', ...pathspec], cwd));
      const names = new Set(
        (yield* git(
          ['ls-files', '--cached', '--others', '--exclude-standard', '-z', ...pathspec],
          cwd
        ))
          .split('\0')
          .filter(Boolean)
      );

      for (const name of [...names].sort()) {
        hash.update(`${prefix}${name}\0`);
        const file = path.join(cwd, name);

        yield* Effect.gen(function* () {
          const stat = yield* fs.lstat(file);

          hash.update(`${stat.mode}\0`);

          if (stat.type === 'SymbolicLink') hash.update(yield* fs.readLink(file));
          else if (stat.type === 'File') hash.update(yield* fs.readFile(file));
          else if (stat.type === 'Directory' && (yield* fs.exists(path.join(file, '.git'))))
            yield* addTree(file, `${prefix}${name}/`);
        }).pipe(
          Effect.catchReason('PlatformError', 'NotFound', () =>
            Effect.sync(() => void hash.update('deleted'))
          )
        );

        hash.update('\0');
      }
    });

  yield* addTree(root);
  return { head: (yield* git(['rev-parse', 'HEAD'])).trim(), fingerprint: hash.digest('hex') };
});

const status = (id: string) =>
  Effect.gen(function* () {
    const directory = yield* taskDirectory(id);
    const task = yield* readJSON<Task>(path.join(directory, 'task.json'));
    const receipt = yield* latestReceipt(directory);

    let state = receipt?.status ?? 'pending';

    if (state === 'running' && receipt && !alive(receipt.runnerPid)) state = 'interrupted';

    if (state === 'passed' && receipt) {
      const profile = yield* profileFor(task);
      const complete =
        receipt.commands?.length === profile.commands.length &&
        receipt.commands.every(command => command.exitCode === 0 && command.finishedAt);

      state =
        complete &&
        receipt.taskDigest === taskDigest(task) &&
        receipt.profileDigest === digest(profile) &&
        digest(receipt.subject) === digest(yield* subject)
          ? 'passed'
          : 'stale';
    }

    return {
      task,
      status: state,
      boundary: receipt?.boundary ?? (yield* profileFor(task)).boundary,
      receipt: receipt ? path.relative(root, receipt.file) : null,
    };
  });

const verify = (id: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const stderr = (yield* Stdio.Stdio).stderr();
    const directory = yield* taskDirectory(id);
    const task = yield* readJSON<Task>(path.join(directory, 'task.json'));
    const profile = yield* profileFor(task);
    const lock = yield* lockTask(id);
    const attempt = String(attemptNumber((yield* latestAttempt(directory)) ?? '0') + 1);
    const attemptDirectory = path.join(directory, 'attempts', attempt);
    const receiptFile = path.join(attemptDirectory, 'receipt.json');
    const receipt: Receipt = {
      version: 1,
      id: attempt,
      runnerPid: processId,
      startedAt: now(),
      finishedAt: null,
      status: 'running',
      taskDigest: taskDigest(task),
      profileDigest: digest(profile),
      subject: null,
      boundary: profile.boundary,
      commands: [],
      bunVersion,
    };

    let childPid: number | undefined;
    let cancellation: Promise<void> | undefined;
    let interrupted: NodeJS.Signals | undefined;
    let logBytes = 0;
    // The log keeps the start and end of combined output; late failures matter most.
    let logHead = 0;
    const logTail: Uint8Array[] = [];

    let logTailBytes = 0;
    let flushFiber: Fiber.Fiber<void> | undefined;
    const logFile = path.join(attemptDirectory, 'output.log');
    const flushing = Semaphore.makeUnsafe(1);
    const writeLog = flushing.withPermits(1)(
      Effect.gen(function* () {
        if (logBytes === logHead) return;

        const tail = concatBytes(logTail).subarray(-logTailLimit);
        const omitted = logBytes - logHead - tail.length;
        const head = (yield* fs.readFile(logFile)).subarray(0, logHead);
        const marker = omitted > 0 ? `\n[agent-task: ${omitted} bytes of output omitted]\n` : '';

        yield* fs.writeFile(logFile, concatBytes([head, encoder.encode(marker), tail]));
      })
    );
    const flushLog = Effect.gen(function* () {
      const pending = flushFiber;

      flushFiber = undefined;

      if (pending) yield* Fiber.interrupt(pending);

      yield* writeLog;
    });

    const recordOutput = (chunk: Uint8Array) =>
      Effect.gen(function* () {
        logBytes += chunk.length;
        const head = chunk.subarray(0, logHeadLimit - logHead);

        if (head.length > 0) {
          yield* fs.writeFile(logFile, head, { flag: 'a' });
          logHead += head.length;
        }

        if (head.length === chunk.length) return;

        logTail.push(chunk.subarray(head.length));
        logTailBytes += chunk.length - head.length;

        while (logTailBytes - logTail[0]!.length >= logTailLimit)
          logTailBytes -= logTail.shift()!.length;

        // Save the tail while the command runs so a killed runner keeps recent diagnostics.
        flushFiber ??= yield* Effect.forkDetach(
          Effect.sleep(250).pipe(
            Effect.andThen(
              Effect.suspend(() => {
                flushFiber = undefined;
                return writeLog;
              })
            ),
            Effect.ignore
          )
        );
      });

    const stop = (signal: NodeJS.Signals) => {
      interrupted = signal;

      if (!childPid || cancellation) return;

      const pid = childPid;

      signalGroup(pid, signal);
      cancellation = new Promise<void>(resolve =>
        setTimeout(() => {
          // Once the command closes, its group id may be reused; endGroup owns any stragglers.
          if (childPid === pid) signalGroup(pid, 'SIGKILL');

          resolve();
        }, 1500)
      );
    };

    // A closed terminal sends SIGHUP; detached command groups would otherwise outlive the runner.
    const restoreSignals = onSignals(['SIGINT', 'SIGTERM', 'SIGHUP'], stop);

    const runCommand = (command: Command, result: CommandResult) =>
      Effect.scoped(
        Effect.gen(function* () {
          const [executable = '', ...args] = command.argv;
          const handle = yield* spawner
            .spawn(
              ChildProcess.make(executable, args, {
                cwd: path.resolve(root, command.cwd),
                detached: !isWindows,
                stdin: 'ignore',
                stdout: 'pipe',
                stderr: 'pipe',
              })
            )
            .pipe(Effect.tapError(() => Effect.sync(() => void (result.pid = null))));

          childPid = handle.pid;
          result.pid = handle.pid;
          yield* writeJSON(receiptFile, receipt);

          const [, exit] = yield* Effect.all(
            [
              Stream.merge(handle.stdout, handle.stderr).pipe(
                Stream.tap(recordOutput),
                Stream.run(stderr)
              ),
              handle.exitStatus,
            ],
            { concurrency: 'unbounded' }
          );

          result.exitCode = exit._tag === 'Exited' ? exit.code : null;
          result.signal = exit._tag === 'Signaled' ? exit.signal : null;
          // Interrupts stop targeting the group here; endGroup signals it only while it still has members.
          childPid = undefined;

          yield* endGroup(handle.pid);
        })
      ).pipe(
        Effect.catch(error =>
          result.pid === null
            ? Effect.sync(() => void (result.error = messageOf(error)))
            : Effect.fail(error)
        )
      );

    yield* Effect.gen(function* () {
      yield* fs.makeDirectory(attemptDirectory, { recursive: true, mode: 0o700 });
      yield* fs.writeFileString(logFile, '', { mode: 0o600 });
      yield* writeJSON(receiptFile, receipt);
      receipt.subject = yield* subject;
      yield* writeJSON(receiptFile, receipt);

      for (const command of profile.commands) {
        if (interrupted) break;

        const result: CommandResult = {
          ...command,
          startedAt: now(),
          finishedAt: null,
          exitCode: null,
          signal: null,
        };

        receipt.commands.push(result);
        yield* writeJSON(receiptFile, receipt);
        yield* runCommand(command, result);
        result.finishedAt = now();
        yield* flushLog;
        yield* writeJSON(receiptFile, receipt);

        if (result.exitCode !== 0 || result.error) break;
      }

      receipt.status = interrupted
        ? 'interrupted'
        : receipt.commands.length === profile.commands.length &&
            receipt.commands.every(command => command.exitCode === 0 && !command.error)
          ? 'passed'
          : 'failed';

      if (
        receipt.status === 'passed' &&
        (digest(receipt.subject) !== digest(yield* subject) ||
          receipt.taskDigest !==
            taskDigest(yield* readJSON<Task>(path.join(directory, 'task.json'))) ||
          receipt.profileDigest !== digest(yield* profileFor(task)))
      )
        receipt.status = 'stale';
    }).pipe(
      Effect.catchCause(cause =>
        Effect.sync(() => {
          receipt.status = 'failed';
          receipt.error = messageOf(Cause.squash(cause));
        })
      )
    );

    const pendingCancellation = cancellation;

    if (pendingCancellation) yield* Effect.promise(() => pendingCancellation);

    // Release the worktree only once the last command group is gone. A finished command's group
    // was already ended, and its id may since belong to an unrelated process group.
    let groupEnded = true;
    const last = receipt.commands.at(-1);

    if (last?.pid && !last.finishedAt)
      yield* endGroup(last.pid).pipe(
        Effect.catchCause(cause =>
          Effect.sync(() => {
            groupEnded = false;
            receipt.status = 'failed';
            receipt.error ??= messageOf(Cause.squash(cause));
          })
        )
      );

    receipt.finishedAt = now();
    receipt.logTruncated = logBytes > logHeadLimit + logTailLimit;

    yield* flushLog.pipe(
      Effect.catchCause(cause =>
        Effect.sync(() => {
          receipt.error ??= `Could not write the output log: ${messageOf(Cause.squash(cause))}`;
        })
      )
    );

    yield* Effect.gen(function* () {
      if (yield* fs.exists(attemptDirectory)) yield* writeJSON(receiptFile, receipt);
    }).pipe(
      Effect.ensuring(
        Effect.gen(function* () {
          if (groupEnded) yield* fs.remove(lock);

          restoreSignals();
        }).pipe(Effect.orDie)
      )
    );

    yield* print(yield* status(id));

    if (receipt.status !== 'passed') return yield* new ReportedFailure({});
  });

const taskId = Argument.String('id').pipe(Argument.withDescription('Local task identifier'));
const stringFlag = (name: string) =>
  Flag.String(name).pipe(
    Flag.between(1, 1),
    Flag.map(values => values[0]!)
  );

const initFlags = {
  goal: stringFlag('goal').pipe(Flag.withDescription('Observable outcome to implement and verify')),
  profile: stringFlag('profile').pipe(
    Flag.withDescription('Check group from scripts/agent-profiles.json')
  ),
  source: stringFlag('source').pipe(
    Flag.withDescription('Original issue or PR URL'),
    Flag.optional
  ),
  authority: stringFlag('authority').pipe(
    Flag.withDescription('User-authorized scope to preserve as context'),
    Flag.optional
  ),
};
const initCommand = CliCommand.make(
  'init',
  { id: taskId, ...initFlags },
  ({ id, goal, profile, source, authority }) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;

      if (!goal.trim() || !profile)
        return yield* fail('Task initialization requires --goal and --profile.');

      const directory = yield* taskDirectory(id);
      const task: Task = {
        version: 1,
        id,
        goal,
        profile,
        source: Option.getOrNull(source),
        authority: Option.getOrNull(authority),
        nextStep: null,
        blocker: null,
        createdAt: now(),
      };

      yield* profileFor(task);
      // Publish the task folder in one rename so an interrupted init leaves no partial task.
      // An empty folder left by an older interrupted init is replaced; a real task is kept.
      const staging = path.join(tasksRoot, `.init-${crypto.randomUUID()}`);

      yield* fs.makeDirectory(staging, { recursive: true, mode: 0o700 });
      yield* writeJSON(path.join(staging, 'task.json'), task).pipe(
        Effect.andThen(fs.rename(staging, directory)),
        Effect.tapError(() => fs.remove(staging, { recursive: true, force: true })),
        Effect.catchReasons('PlatformError', {
          AlreadyExists: () => fail(`Task ${id} already exists.`),
          DirectoryNotEmpty: () => fail(`Task ${id} already exists.`),
        })
      );

      yield* print(yield* status(id));
    })
).pipe(
  CliCommand.withDescription('Save a task goal and select its verification checks'),
  CliCommand.withExamples([
    {
      command:
        'bun run agent:task init cli-fix --goal "Fix the reported CLI behavior" --profile cli',
      description: 'Start a CLI task',
    },
  ])
);
const statusCommand = CliCommand.make('status', { id: taskId }, ({ id }) =>
  Effect.flatMap(status(id), print)
).pipe(
  CliCommand.withDescription('Read saved context and check whether verification is still current')
);
const verifyCommand = CliCommand.make('verify', { id: taskId }, ({ id }) => verify(id)).pipe(
  CliCommand.withDescription('Run the selected checks and retain a revision-bound receipt')
);
const listCommand = CliCommand.make('list', {}, () =>
  Effect.gen(function* () {
    const statuses = yield* Effect.forEach(yield* taskIds, id =>
      status(id).pipe(
        Effect.catchCause(cause =>
          Effect.succeed({ id, status: 'unreadable', error: messageOf(Cause.squash(cause)) })
        )
      )
    );

    yield* print(statuses);
  })
).pipe(CliCommand.withDescription('List saved tasks and their verification status'));
const rootCommand = CliCommand.make('agent:task').pipe(
  CliCommand.withDescription('Preserve task context and run repository verification checks'),
  CliCommand.withSubcommands([initCommand, statusCommand, verifyCommand, listCommand]),
  CliCommand.withExamples([
    { command: 'bun run agent:task status cli-fix', description: 'Resume a saved task' },
    {
      command: 'bun run agent:task verify cli-fix',
      description: 'Verify the current revision after implementing the fix',
    },
  ])
);

function taskArguments(args: readonly string[]): string[] {
  const valueFlags = new Set(Object.keys(initFlags).map(name => `--${name}`));
  const result: string[] = [];
  const tokens = args[Symbol.iterator]();

  for (const token of tokens) {
    if (valueFlags.has(token)) {
      const value = tokens.next();

      result.push(value.done ? token : `${token}=${value.value}`);
    } else result.push(token);
  }

  return result;
}

// The CLI already printed help and usage errors, so they only set the exit code.
const exitQuietly = (error: unknown) => {
  const exitCode = Runtime.getErrorExitCode(error);

  return exitCode === 0 ? Effect.void : Effect.fail(new ReportedFailure({ exitCode }));
};

// Bind literal values before Effect scans built-in flags, so task text cannot activate help.
const main = Effect.gen(function* () {
  const args = yield* (yield* Stdio.Stdio).args;

  yield* CliCommand.runWith(rootCommand, { version: '1' })(taskArguments(args));
}).pipe(Effect.catchTags({ ShowHelp: exitQuietly, UserError: exitQuietly }));

// Verification owns signal handling so its command groups stop before the worktree lock is released.
runScript(main, { annotate: false, print: 'message', interruptOnSignal: false });

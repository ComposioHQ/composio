import { Console, Effect, Path, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';
import { spawn } from './lib/command';
import { attempt, exitWithFailure, fail } from './lib/errors';
import { formatJson, readFile, writeFile } from './lib/files';
import { isWindows } from './lib/platform';
import { runCommand } from './lib/runtime';

const root = `${import.meta.dir}/..`;

const Finding = Schema.Struct({
  ruleId: Schema.String,
  file: Schema.String,
  lines: Schema.String,
  message: Schema.String,
  range: Schema.Struct({ start: Schema.Struct({ line: Schema.Number }) }),
});

export type Finding = typeof Finding.Type;

export interface Entry {
  readonly ruleId: string;
  readonly file: string;
  readonly source: string;
  count: number;
}

const Entry = Schema.Struct({
  ruleId: Schema.String,
  file: Schema.String,
  source: Schema.String,
  count: Schema.Number,
});

export const scan = (cwd = root) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const binary = path.resolve(
      path.dirname(
        yield* path.fromFileUrl(new URL(import.meta.resolve('@ast-grep/cli/package.json')))
      ),
      'ast-grep'
    );
    const args = [
      'scan',
      '--config',
      'sgconfig.yml',
      '--json=compact',
      '--error=no-suppress-all',
      '--error=unused-suppression',
    ];
    // The package keeps a Node shim on Windows; Unix installs may replace it
    // with the native executable. Invoke each in its supported form.
    const result = yield* spawn(isWindows ? 'node' : binary, isWindows ? [binary, ...args] : args, {
      cwd,
    }).pipe(Effect.mapError(error => new Error(`ast-grep failed: ${error.message}`)));

    // ast-grep exits 1 for error diagnostics and uses other codes for scan failures.
    if (result.exitCode !== 0 && result.exitCode !== 1) {
      return yield* fail(`ast-grep failed: ${result.stderr}`);
    }

    const findings = yield* Schema.decodeUnknownEffect(
      Schema.fromJsonString(Schema.Array(Finding))
    )(result.stdout).pipe(
      Effect.mapError(
        () => new Error(`ast-grep did not return valid diagnostics: ${result.stderr}`)
      )
    );

    if (result.exitCode === 1 && findings.length === 0) {
      return yield* fail(`ast-grep did not return valid diagnostics: ${result.stderr}`);
    }

    return findings;
  });

function key(entry: Pick<Entry, 'ruleId' | 'file' | 'source'>) {
  return JSON.stringify([entry.ruleId, entry.file, entry.source]);
}

export function inventory(findings: ReadonlyArray<Pick<Finding, 'ruleId' | 'file' | 'lines'>>) {
  const entries = new Map<string, Entry>();

  for (const finding of findings) {
    const entry = {
      ruleId: finding.ruleId,
      file: finding.file.replaceAll('\\', '/'),
      // Include the whole source line for comment-only matches. This binds a
      // Python type-ignore to its statement, rather than to a reusable comment.
      source: finding.lines.replaceAll('\r\n', '\n'),
      count: 1,
    };
    const existing = entries.get(key(entry));

    if (existing) existing.count += 1;
    else entries.set(key(entry), entry);
  }

  return [...entries.values()].sort((a, b) => key(a).localeCompare(key(b), 'en'));
}

export function compare(current: ReadonlyArray<Entry>, baseline: ReadonlyArray<unknown>) {
  const allowed = new Map<string, number>();
  const entries: Entry[] = [];

  for (const entry of baseline) {
    if (
      !Schema.is(Entry)(entry) ||
      !Number.isSafeInteger(entry.count) ||
      entry.count < 1 ||
      allowed.has(key(entry))
    ) {
      throw new Error('Invalid or duplicate anti-slop baseline entry');
    }

    allowed.set(key(entry), entry.count);
    entries.push(entry);
  }

  const observed = new Map(current.map(entry => [key(entry), entry.count]));

  return {
    added: current.filter(entry => entry.count > (allowed.get(key(entry)) ?? 0)),
    stale: entries.filter(entry => entry.count > (observed.get(key(entry)) ?? 0)),
  };
}

const main = Effect.fnUntraced(function* (prune: boolean) {
  const path = yield* Path.Path;
  const findings = yield* scan();
  const current = inventory(findings);
  const baselinePath = path.resolve(root, '.ast-grep/baseline.json');
  const baselineText = yield* readFile(baselinePath);
  const baseline = yield* attempt(() =>
    Schema.decodeUnknownSync(Schema.Array(Schema.Unknown))(JSON.parse(baselineText))
  );
  const { added, stale } = yield* attempt(() => compare(current, baseline));

  for (const entry of added) {
    const finding = findings.find(item => key(inventory([item])[0] ?? entry) === key(entry));

    yield* Console.error(
      `${entry.file}:${(finding?.range.start.line ?? 0) + 1}: ${entry.ruleId}: ${finding?.message}`
    );
    yield* Console.error(entry.source);
  }

  if (added.length) {
    yield* Console.error(
      'New anti-slop findings. Fix them or justify a rule-specific suppression.'
    );
    return yield* exitWithFailure;
  }

  if (prune) {
    yield* writeFile(baselinePath, formatJson(current));
    yield* Console.log('Pruned resolved anti-slop baseline entries. No allowances added.');
  } else if (stale.length) {
    yield* Console.error(
      'Resolved anti-slop findings remain in the baseline. Run pnpm lint:antislop:prune.'
    );
    return yield* exitWithFailure;
  } else {
    yield* Console.log(`Anti-slop passed (${findings.length} existing findings; no new findings).`);
  }
});

const command = Command.make(
  'check-antislop',
  {
    prune: Flag.Boolean('prune').pipe(
      Flag.withDescription('Remove resolved entries from the baseline. Never adds allowances.'),
      Flag.withDefault(false)
    ),
  },
  ({ prune }) => main(prune)
).pipe(Command.withDescription('Reject new anti-slop findings and stale baseline entries.'));

if (import.meta.main) runCommand(command, { annotate: false, print: 'message' });

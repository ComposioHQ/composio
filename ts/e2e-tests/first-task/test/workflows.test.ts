/**
 * The two workflows decide what a paid batch may hold and when it may pass, and nothing runs
 * them before a schedule does. These tests read them as data and run the logic they carry:
 * the filter that tells a finished batch from a broken one, the plan step that decides which
 * variants each paid job gets, and the step that settles a dispatch limit for the examples.
 */
import { describe, expect, test } from 'bun:test';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { firstTaskConfig } from '../src/config';
import { packageRoot } from '../src/hosts/home';
import { describeCases, planMatrix } from '../src/plan';
import { RUN_CASES } from '../src/run/variants';

interface Step {
  readonly name?: string;
  readonly id?: string;
  readonly uses?: string;
  readonly if?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly run?: string;
  readonly with?: Readonly<Record<string, string>>;
  readonly 'working-directory'?: string;
}

interface Job {
  readonly needs?: string | ReadonlyArray<string>;
  readonly if?: string;
  readonly uses?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly steps?: ReadonlyArray<Step>;
  readonly outputs?: Readonly<Record<string, string>>;
  readonly 'runs-on'?: string;
  readonly 'timeout-minutes'?: number;
  readonly environment?: string;
  readonly strategy?: {
    readonly matrix?: { readonly provider?: ReadonlyArray<string> };
  };
}

interface Workflow {
  readonly on: Readonly<
    Record<
      string,
      {
        readonly paths?: ReadonlyArray<string>;
        readonly inputs?: Readonly<Record<string, { readonly default?: string | boolean }>>;
      } | null
    >
  >;
  readonly env?: Readonly<Record<string, string>>;
  readonly jobs: Readonly<Record<string, Job>>;
}

const repoRoot = join(packageRoot, '..', '..', '..');
const batchRunner = 'scripts/run-workflow-batch.sh';
const workflow = (name: string): Workflow =>
  // SAFETY: these are the repository's own workflow files; every field the tests read is in
  // Workflow, and each one GitHub lets a workflow leave out is optional there.
  Bun.YAML.parse(readFileSync(join(repoRoot, '.github', 'workflows', name), 'utf8')) as Workflow;

const live = workflow('e2e.first-task.live.yml');
const replay = workflow('e2e.first-task.replay.yml');
const tsExamples = workflow('ts.examples.yml');
const legacyNightly = workflow('ts.examples-nightly.yml');

const jobOf = (name: string): Job => {
  const job = live.jobs[name];

  if (job === undefined) throw new Error('the live workflow has no job ' + name);

  return job;
};

/** A step of a job of the live workflow, by its name or its id. */
const stepOf = (job: string, name: string): Step => {
  const step = (jobOf(job).steps ?? []).find(each => each.name === name || each.id === name);

  if (step === undefined) throw new Error('job ' + job + ' has no step ' + name);

  return step;
};

const providerKeys = Object.values(firstTaskConfig.providers).map(each => each.credentialEnv);
/** A GitHub expression, written without the characters a template literal would read. */
const expression = (body: string): string => '$' + '{{ ' + body + ' }}';
const holdsSecret = (env: Readonly<Record<string, string>> | undefined): boolean =>
  Object.values(env ?? {}).some(value => String(value).includes('secrets.'));

const scratch = (): string => mkdtempSync(join(tmpdir(), 'first-task-workflows-'));

const jq = Bun.which('jq');

/** The version of the bash on PATH, as [major, minor]. macOS ships 3.2. */
const bashVersion = (): readonly [number, number] => {
  const bash = Bun.which('bash');

  if (bash === null) return [0, 0];

  const ran = Bun.spawnSync([bash, '-c', 'echo "$BASH_VERSION"']);
  const [major, minor] = ran.stdout.toString().trim().split('.').map(Number);

  return [major ?? 0, minor ?? 0];
};
const [bashMajor, bashMinor] = bashVersion();
/** GitHub's runners have bash 5. Before 4.4 an empty array under "set -u" is an error. */
const modernBash = bashMajor > 4 || (bashMajor === 4 && bashMinor >= 4);

/** What a step's script left: its exit status, its output, the outputs it set and its summary. */
type StepRun = {
  exitCode: number;
  output: string;
  outputs: Record<string, string>;
  summary: string;
};

/** A step's script run by bash from the package, with only the environment given here. */
const runStep = (
  script: string,
  env: Readonly<Record<string, string>>,
  cwd = packageRoot
): StepRun => {
  const dir = scratch();
  const files = {
    GITHUB_OUTPUT: join(dir, 'output'),
    GITHUB_ENV: join(dir, 'env'),
    GITHUB_STEP_SUMMARY: join(dir, 'summary.md'),
  };

  for (const file of Object.values(files)) writeFileSync(file, '');

  const ran = Bun.spawnSync(['bash', '-c', script], {
    cwd,
    env: {
      PATH: dirname(process.execPath) + ':' + (process.env.PATH ?? ''),
      HOME: process.env.HOME ?? dir,
      RUNNER_TEMP: dir,
      ...files,
      ...env,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  const pairs = (file: string): Record<string, string> =>
    Object.fromEntries(
      readFileSync(file, 'utf8')
        .split('\n')
        .filter(line => line.includes('='))
        .map(line => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)])
    );

  return {
    exitCode: ran.exitCode,
    output: ran.stdout.toString() + ran.stderr.toString(),
    outputs: { ...pairs(files.GITHUB_OUTPUT), ...pairs(files.GITHUB_ENV) },
    summary: readFileSync(files.GITHUB_STEP_SUMMARY, 'utf8'),
  };
};

/** What jq made of a batch: its exit status and the faults it printed. */
type BatchFaults = { exitCode: number; faults: ReadonlyArray<string> };

describe('the gate on a finished live batch', () => {
  const planned = ['a__t1', 'b__t1', 'c__t1'];

  const rowsOf = (statuses: ReadonlyArray<string>): string =>
    statuses.map((status, index) => JSON.stringify({ rowId: planned[index], status })).join('\n') +
    '\n';

  const summaryOf = (fields: Readonly<Record<string, unknown>>): string =>
    JSON.stringify({
      batchId: 'sdk-1',
      problems: [],
      report: 'results/sdk-1/matrix.md',
      ...fields,
    });

  /** What a batch step computes: the faults, and whether jq could read the files at all. */
  const faultsOf = (batch: {
    readonly code: number;
    readonly summary: string;
    readonly rows: string;
    readonly allowMissingUserKey?: boolean;
  }): BatchFaults => {
    const dir = scratch();

    writeFileSync(join(dir, 'run.json'), batch.summary);
    writeFileSync(join(dir, 'rows.jsonl'), batch.rows);
    writeFileSync(
      join(dir, 'planned.json'),
      JSON.stringify({ variants: planned.map(rowId => ({ rowId, blocked: null })) })
    );
    const ran = Bun.spawnSync(
      [
        jq ?? 'jq',
        '-rn',
        ...['--arg', 'batch', 'sdk-1'],
        ...['--argjson', 'code', String(batch.code)],
        ...['--argjson', 'allow_missing_user_key', String(batch.allowMissingUserKey ?? false)],
        ...['--slurpfile', 'summary', join(dir, 'run.json')],
        ...['--slurpfile', 'plan', join(dir, 'planned.json')],
        ...['--slurpfile', 'rows', join(dir, 'rows.jsonl')],
        live.env?.BATCH_FAULTS ?? '',
      ],
      { stdout: 'pipe', stderr: 'pipe' }
    );

    return {
      exitCode: ran.exitCode,
      faults: ran.stdout
        .toString()
        .split('\n')
        .filter(line => line !== ''),
    };
  };

  test.skipIf(jq === null)('passes a batch that finished, with or without failed rows', () => {
    expect(
      faultsOf({ code: 0, summary: summaryOf({}), rows: rowsOf(['passed', 'passed', 'blocked']) })
    ).toEqual({ exitCode: 0, faults: [] });
    expect(
      faultsOf({
        code: 1,
        summary: summaryOf({
          problems: ['2 row(s) failed: a__t1, b__t1', '1 row(s) are not-run: c__t1'],
        }),
        rows: rowsOf(['failed', 'failed', 'not-run']),
      })
    ).toEqual({ exitCode: 0, faults: [] });
  });

  test.skipIf(jq === null)('fails a runner that stopped after its first row', () => {
    // The crash the old check let through: rows.jsonl is not empty and nothing was printed.
    const crashed = faultsOf({ code: 1, summary: '', rows: rowsOf(['passed']) });

    expect(crashed.exitCode).toBe(0);
    expect(crashed.faults).toEqual([
      'the runner printed no final summary for sdk-1',
      '2 planned variant(s) have no row, the first being b__t1',
    ]);
  });

  test.skipIf(jq === null)('fails a batch in which no row ran to a verdict', () => {
    const blocked = faultsOf({
      code: 1,
      summary: summaryOf({ problems: ['no row was executed: 3 planned, 3 blocked, 0 excluded'] }),
      rows: rowsOf(['blocked', 'blocked', 'blocked']),
    });

    expect(blocked.faults).toEqual([
      'no row ran to a verdict: every variant is blocked, excluded or not run',
    ]);
  });

  test.skipIf(jq === null)('fails an exit status the summary does not explain', () => {
    const rows = rowsOf(['passed', 'passed', 'passed']);

    expect(faultsOf({ code: 1, summary: summaryOf({}), rows }).faults).toEqual([
      'the runner exited 1 and its summary lists no problem',
    ]);
    expect(faultsOf({ code: 137, summary: '', rows }).faults).toEqual([
      'the runner exited 137',
      'the runner printed no final summary for sdk-1',
    ]);
    expect(faultsOf({ code: 1, summary: summaryOf({ report: null }), rows }).faults).toEqual([
      'the runner could not write matrix.md',
    ]);
    expect(faultsOf({ code: 0, summary: summaryOf({ batchId: 'sdk-0' }), rows }).faults).toEqual([
      'the runner printed no final summary for sdk-1',
    ]);
  });

  test.skipIf(jq === null)('only exempts a batch entirely blocked by the absent user key', () => {
    const batch = {
      code: 1,
      summary: summaryOf({ problems: ['no row was executed'] }),
      allowMissingUserKey: true,
    };
    const rows = planned.map(rowId => ({
      rowId,
      status: 'blocked',
      blocked: { reason: 'missing-credential', detail: 'COMPOSIO_USER_API_KEY is not set.' },
    }));

    const encode = () => rows.map(row => JSON.stringify(row)).join('\n') + '\n';

    expect(faultsOf({ ...batch, rows: encode() }).faults).toEqual([]);
    const [firstRow] = rows;

    if (firstRow === undefined) throw new Error('the plan has no rows');

    firstRow.blocked = { reason: 'missing-credential', detail: 'OPENAI_API_KEY is not set.' };
    expect(faultsOf({ ...batch, rows: encode() }).faults).toEqual([
      'no row ran to a verdict: every variant is blocked, excluded or not run',
    ]);
  });

  test.skipIf(jq === null)('cannot read a row that was cut off while it was written', () => {
    // jq exits non-zero, which the step reports as a fault of its own.
    const cut = faultsOf({
      code: 1,
      summary: '',
      rows: rowsOf(['passed', 'passed']) + '{"rowId":"c__t1","sta',
    });

    expect(cut.exitCode).not.toBe(0);
  });

  test('both paid batch steps use the shared runner', () => {
    for (const [job, step] of [
      ['sdk-matrix', 'Run the SDK variants'],
      ['hosts', 'Run the host variants and the CLI control rows'],
    ] as const) {
      expect(stepOf(job, step).run).toContain('bash ' + batchRunner);
    }
  });

  test.skipIf(jq === null)('the shared runner rejects rows without a final summary', () => {
    const runBatch = (summary: string) =>
      runStep(
        `
        bun() {
          case "$1" in
            run) printf '%s\n' "$PLAN" ;;
            test)
              mkdir -p results/sdk-1
              printf '%s\n' "$ROWS" > results/sdk-1/rows.jsonl
              printf '%s' "$SUMMARY" > "$FIRST_TASK_WORKFLOW_SUMMARY"
              printf '0\n' > "$FIRST_TASK_WORKFLOW_EXIT_FILE"
              ;;
            -e) printf '6\n' ;;
          esac
        }
        source "$SCRIPT" sdk-1 "SDK variants" "--surface sdk" "" false
        `,
        {
          SCRIPT: join(packageRoot, batchRunner),
          MODE: 'live',
          BATCH_FAULTS: live.env?.BATCH_FAULTS ?? '',
          COST_BOUND: live.env?.COST_BOUND ?? '',
          PLAN: JSON.stringify({ variants: planned.map(rowId => ({ rowId })) }),
          ROWS: rowsOf(['passed', 'passed', 'passed']),
          SUMMARY: summary,
        },
        scratch()
      );

    expect(runBatch(summaryOf({ spent: { amount: 0 } })).outputs).toMatchObject({
      spent: '0',
      'spent-upper': '0',
    });
    const incomplete = runBatch('');

    expect(incomplete.exitCode).not.toBe(0);
    expect(incomplete.output).toContain('the batch wrote no summary');
  });
});

describe('the plan step of the live workflow', () => {
  const totals = planMatrix(describeCases(RUN_CASES).descriptors).totals;
  const script = stepOf('plan', 'flags').run ?? '';

  const plan = (inputs: Readonly<Record<string, string>>) =>
    runStep(script, {
      MODE: 'live',
      INPUT_CASE: '',
      INPUT_MODEL: '',
      INPUT_SURFACE: '',
      INPUT_ENTRY_POINT: '',
      INPUT_HOST: '',
      INPUT_CONDITION: '',
      INPUT_TRIALS: '',
      INPUT_MAX_COST: '',
      INPUT_MANIFEST_SWEEP: '',
      INPUT_MANIFEST_LLM: '',
      INPUT_MANIFEST_CLIENT: '',
      INPUT_HOST_VARIANTS: '',
      HOST_VARIANTS_VAR: '',
      ...inputs,
    });

  const runnable = jq !== null && modernBash;

  test('rejects incompatible live manifest dispatches before calling the planner', () => {
    const liveSweep = { INPUT_MANIFEST_SWEEP: 'true', INPUT_MANIFEST_LLM: 'live' };
    const limited = plan({ ...liveSweep, INPUT_MAX_COST: '0' });
    const candidate = plan({ ...liveSweep, INPUT_MANIFEST_CLIENT: 'candidate' });

    expect(limited.exitCode).toBe(1);
    expect(limited.output).toContain('A live manifest sweep cannot be included in max_cost');
    expect(candidate.exitCode).toBe(1);
    expect(candidate.output).toContain('Candidate clients require mock model traffic');
    expect(limited.outputs).toEqual({});
    expect(candidate.outputs).toEqual({});
  });

  test.skipIf(!runnable)(
    'leaves host variants out of a run that did not opt in, and says how many',
    () => {
      const ran = plan({});

      expect(ran.exitCode).toBe(0);
      expect(ran.outputs['host-agents']).toBe('false');
      expect(ran.outputs['host-args']).toStartWith('--surface cli-direct');
      expect(ran.outputs['host-variants']).toBe(String(totals.other));
      expect(ran.outputs['host-variants-not-enabled']).toBe(String(totals.host));
      expect(ran.outputs['sdk-variants']).toBe(String(totals.sdk));
      expect(ran.outputs['host-runner']).toBe('ubuntu-latest');
      expect(ran.summary).toContain(totals.host + ' planned host variant(s) will not run');
    },
    60_000
  );

  test.skipIf(!runnable)(
    'plans host variants for the repository variable and for the dispatch input',
    () => {
      const optIns: ReadonlyArray<Readonly<Record<string, string>>> = [
        { HOST_VARIANTS_VAR: 'enabled' },
        { INPUT_HOST_VARIANTS: 'true' },
      ];

      for (const optIn of optIns) {
        const ran = plan(optIn);

        expect(ran.exitCode).toBe(0);
        expect(ran.outputs['host-agents']).toBe('true');
        expect(ran.outputs['host-runner']).toBe('macos-latest');
        expect(ran.outputs['host-args']).toStartWith('--surface host,cli-direct');
        expect(ran.outputs['host-variants']).toBe(String(totals.host + totals.other));
        expect(ran.outputs['host-variants-not-enabled']).toBe('0');
        expect(ran.summary).not.toContain('will not run');
      }

      // Any other value of the variable is not consent.
      expect(plan({ HOST_VARIANTS_VAR: 'true' }).outputs['host-agents']).toBe('false');
    },
    60_000
  );

  test.skipIf(!runnable)(
    'refuses a selection of host variants alone when they are not enabled',
    () => {
      const ran = plan({ INPUT_HOST: firstTaskConfig.hosts[0]?.id ?? 'claude' });

      expect(ran.exitCode).toBe(1);
      expect(ran.output).toContain('FIRST_TASK_HOST_VARIANTS');
    },
    60_000
  );

  test.skipIf(!runnable)(
    'uses Linux and no agents for CLI-only dispatches even with host opt-in',
    () => {
      // The dispatch that used to pay for probes: nothing it selects costs anything.
      const ran = plan({
        INPUT_SURFACE: 'cli-direct',
        INPUT_MAX_COST: '0',
        INPUT_HOST_VARIANTS: 'true',
      });

      expect(ran.exitCode).toBe(0);
      expect(ran.outputs['sdk-variants']).toBe('0');
      expect(ran.outputs['host-variants']).toBe(String(totals.other));
      expect(ran.outputs['host-agents']).toBe('false');
      expect(ran.outputs['host-runner']).toBe('ubuntu-latest');
    },
    60_000
  );

  test('the standalone preflight has no provider keys or host execution flags', () => {
    const env = jobOf('preflight').env ?? {};

    for (const name of providerKeys) expect(env[name]).toBeUndefined();

    const script = stepOf('preflight', 'Run preflight').run ?? '';

    expect(script).toContain('--skip-models');
    expect(script).not.toContain('--allow-host-variants');
  });
});

describe('what each job of the live workflow holds', () => {
  test('the host job holds a provider key only when host variants are enabled', () => {
    const hosts = jobOf('hosts');

    for (const name of providerKeys) {
      expect(hosts.env?.[name]).toBe(
        expression("needs.plan.outputs.host-agents == 'true' && secrets." + name + " || ''")
      );
    }

    expect(stepOf('hosts', 'Install the pinned host CLIs').if).toBe(
      expression("needs.plan.outputs.host-agents == 'true'")
    );
  });

  test('the report says which host variants were left out', () => {
    const render = stepOf('report', 'Render the merged matrix, the findings and the defects');

    expect(render.env?.HOST_VARIANTS_NOT_ENABLED).toBe(
      expression('needs.plan.outputs.host-variants-not-enabled')
    );
    expect(render.run ?? '').toContain('did not run and have no row in this matrix');
  });

  test('the examples job gives its keys to the run and the scan, and to no install', () => {
    const examples = jobOf('examples');

    expect(holdsSecret(examples.env)).toBe(false);
    const holders = (examples.steps ?? []).filter(step => holdsSecret(step.env));

    expect(holders.map(step => step.name)).toEqual([
      'Run the published examples',
      'Scan the files to upload',
    ]);

    // Every provider an example can address, not only the two the job started with.
    for (const step of holders) {
      for (const name of [firstTaskConfig.environment.projectKeyEnv, ...providerKeys]) {
        expect(step.env?.[name]).toBe(expression('secrets.' + name));
      }
    }
  });

  test('the examples job installs the CLI with the installer of the checkout', () => {
    const install =
      stepOf('examples', 'Install the Composio CLI release the config pins').run ?? '';

    expect(install).toContain('sh "$GITHUB_WORKSPACE/install.sh" "$tag"');
    expect(install).not.toContain('curl');
    expect(install).not.toContain('config.cli.installer');
    expect(existsSync(join(repoRoot, 'install.sh'))).toBe(true);
  });

  test('every action is a local one or pinned to a full commit', () => {
    for (const file of [live, replay]) {
      for (const job of Object.values(file.jobs)) {
        for (const uses of [job.uses, ...(job.steps ?? []).map(step => step.uses)]) {
          if (uses !== undefined) expect(uses).toMatch(/^(\.\/|[^@]+@[0-9a-f]{40}$)/);
        }
      }
    }
  });

  test('the host steps opt into host variants, and the planner never sees the flag', () => {
    // Without the flag a live or record run writes every host variant as a blocked row.
    const run = stepOf('hosts', 'Run the host variants and the CLI control rows');

    expect(run.env?.HOST_AGENTS).toBe(expression('needs.plan.outputs.host-agents'));
    const script = run.run ?? '';

    expect(script).toContain('flags+=(--allow-host-variants)');
    expect(script).toContain(
      '"$HOST_ARGS" "$HOST_MAX_COST" "$allow_missing_user_key" "${flags[@]}"'
    );
    // `plan` takes no --allow-host-variants: it lists host variants either way, and passing it would
    // make the planner fail before a variant runs.
    const plan =
      readFileSync(join(packageRoot, batchRunner), 'utf8')
        .split('\n')
        .find(line => line.includes('src/bin.ts plan')) ?? '';

    expect(plan).toContain('plan "${args[@]}"');
    expect(plan).not.toContain('allow-host-variants');
  });

  test('the host job scans the bundles a record run may have promoted', () => {
    const scan = stepOf('hosts', 'Scan rows, traces and bundles before they are uploaded');

    expect(scan.run).toContain('bun src/scan/workflow.ts "results/hosts-$RUN"');
    expect(scan.run).toContain('bash -euo pipefail -c "$STAGE_RECORDINGS"');
    expect(live.env?.STAGE_RECORDINGS).toContain('for manifest in fixtures/*/manifest.json; do');
    expect(live.env?.STAGE_RECORDINGS).toContain('bun src/scan/workflow.ts "$bundle"');
    // A raw scan of the whole tree is not the gate: it fails on the stand-ins the committed
    // corpus carries by design, which test/scan-committed.test.ts is the one to allow.
    expect(scan.run).not.toContain('src/scan/workflow.ts fixtures');
    expect(stepOf('hosts', 'Upload rows, matrix and sanitized traces').if).toBe(
      expression("always() && steps.scan.outcome == 'success'")
    );
  });

  test.skipIf(jq === null)(
    'refresh merges SDK and host artifacts without replacing untouched bundles',
    () => {
      const workspace = scratch();

      const fixture = (root: string, row: string) => {
        const dir = join(workspace, root, row);

        mkdirSync(dir, { recursive: true });
        writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ rowId: row }));
        return dir;
      };

      const sdk = 'updated-sdk__t1';
      const host = 'updated-host__t1';
      const unchanged = 'unchanged__t1';

      writeFileSync(join(fixture('fixtures', sdk), 'obsolete.txt'), 'previous contents');
      const untouchedFile = join(fixture('fixtures', unchanged), 'original.txt');

      writeFileSync(untouchedFile, 'keep this');
      fixture(join('fixture-artifacts', 'sdk-matrix'), sdk);
      fixture(join('fixture-artifacts', 'hosts'), host);
      const script =
        stepOf('publish-fixtures', 'Scan and merge changed bundles, then rebuild the index').run ??
        '';
      const stub = `
      bun() {
        if [ "$1" = "src/scan/workflow.ts" ]; then basename "$2"; else printf '%s\\n' rebuilt; fi
      }
    `;
      const ran = runStep(stub + script, { RUNNER_TEMP: workspace }, workspace);

      expect(ran.exitCode).toBe(0);
      expect(ran.output.trim().split('\n').sort()).toEqual(['rebuilt', sdk, host].sort());
      expect(existsSync(join(workspace, 'fixtures', sdk, 'obsolete.txt'))).toBe(false);
      expect(existsSync(join(workspace, 'fixtures', host, 'manifest.json'))).toBe(true);
      expect(readFileSync(untouchedFile, 'utf8')).toBe('keep this');
    }
  );

  test('the report job scans the tree it assembles before it uploads it', () => {
    const scan = stepOf('report', 'Scan the merged matrix and the batches it links to');

    expect(scan.id).toBe('scan');
    expect(scan.if).toBe(expression('always()'));
    expect(scan.run).toContain('bun src/scan/workflow.ts results');
    const upload = (jobOf('report').steps ?? []).find(step =>
      step.uses?.startsWith('actions/upload-artifact')
    );

    expect(upload?.with?.name).toBe('first-task-report');
    expect(upload?.with?.path).toContain('ts/e2e-tests/first-task/results/');
    expect(upload?.if).toBe(expression("always() && steps.scan.outcome == 'success'"));
  });
});

describe('the scan on the pull-request path', () => {
  const stepIn = (job: string, name: string): Step => {
    const step = (replay.jobs[job]?.steps ?? []).find(each => each.name === name);

    if (step === undefined) throw new Error(job + ' has no step ' + name);

    return step;
  };

  test('the replay job builds @composio/core, fetches fixtures, and replays checkout SDKs plus cli-direct', () => {
    const build = stepIn('replay', 'Build @composio/core');

    expect(build.run).toContain("pnpm --filter '@composio/core...' build");
    const fetch = stepIn('replay', 'Fetch replay fixtures');

    expect(fetch.run).toContain('bun run src/bin.ts fixtures fetch');
    const names = (replay.jobs.replay?.steps ?? []).map(step => step.name ?? '');

    expect(names.indexOf('Fetch replay fixtures')).toBeLessThan(names.indexOf('Keyless tests'));
    expect(names.indexOf('Fetch replay fixtures')).toBeLessThan(names.indexOf('Replay the matrix'));
    const keyless = stepIn('replay', 'Keyless tests');

    expect(keyless.env?.FIRST_TASK_SDK_SOURCE).toBe('checkout');
    expect(keyless.env?.FIRST_TASK_REPLAY_CLI).toBe('1');
    expect(keyless.env?.FIRST_TASK_WARN_STALE_AGE).toBe('1');
    const matrix = stepIn('replay', 'Replay the matrix');

    expect(matrix.env?.FIRST_TASK_SDK_SOURCE).toBe('checkout');
    expect(matrix.env?.FIRST_TASK_REPLAY_CLI).toBe('1');
    expect(matrix.env?.FIRST_TASK_WARN_STALE_AGE).toBe('1');
    expect(matrix.run).toContain('--allow-cli-replay');
  });

  test('the scanner accepts clean artifacts and rejects a credential without printing it', () => {
    const tree = scratch();
    const file = join(tree, 'row.json');
    const secret = 'workflow-test-project-key-4f4ae9ea';

    const scan = () =>
      runStep('bun src/scan/workflow.ts "$SCAN_DIR"', {
        SCAN_DIR: tree,
        COMPOSIO_API_KEY: secret,
      });

    writeFileSync(file, JSON.stringify({ status: 'passed' }));
    expect(scan().exitCode).toBe(0);
    writeFileSync(file, JSON.stringify({ key: secret }));
    const rejected = scan();

    expect(rejected.exitCode).not.toBe(0);
    expect(rejected.output).toContain('row.json');
    expect(rejected.output).not.toContain(secret);
  });

  test('the host bundles replay on macOS, keyless, on a schedule and on demand only', () => {
    const job = replay.jobs['host-bundles'];

    if (job === undefined) throw new Error('the replay workflow has no host-bundles job');

    // One committed host bundle is failing its own replay today, so a pull-request trigger
    // would be red for a reason reviewers already know.
    expect(job.if ?? '').toContain("github.ref == 'refs/heads/next'");
    expect(job.if ?? '').toContain("github.event_name == 'workflow_dispatch'");
    expect(job.if ?? '').toContain("github.event_name == 'schedule'");
    expect(job['runs-on']).toBe('macos-latest');
    expect(job['timeout-minutes']).toBeGreaterThan(0);
    expect(holdsSecret(job.env)).toBe(false);

    for (const step of job.steps ?? []) expect(holdsSecret(step.env)).toBe(false);

    // One bundle per host, not the whole matrix.
    const run = (job.steps ?? []).find(
      step => step.name === 'Replay the CLI controls and one recorded bundle per host'
    );

    expect(run?.run).toBe("bun test test/replay.test.ts -t '__host-|__cli-direct__'");
    expect(run?.env?.FIRST_TASK_REPLAY_HOSTS).toBe('1');
    expect(run?.env?.FIRST_TASK_REPLAY_CLI).toBe('1');
    // The Linux job keeps its pull-request triggers; the schedule only brings the macOS one.
    expect(replay.jobs.replay?.if).toBe(expression("github.event_name != 'schedule'"));

    for (const event of ['push', 'pull_request']) {
      expect(replay.on[event]?.paths ?? []).toContain('ts/e2e-tests/first-task/**');
    }
  });
});

describe('the consolidated provider and manifest coverage', () => {
  test('the manifest sweep runs weekly and defaults on for dispatch', () => {
    const sweep = jobOf('manifest-sweep');

    expect(live.on.workflow_dispatch?.inputs?.manifest_sweep?.default).toBe(true);
    expect(sweep.needs).toBe('plan');
    expect(sweep.if).toBe(
      expression(
        "needs.plan.result == 'success' && (github.event_name == 'schedule' || inputs.manifest_sweep)"
      )
    );
    expect(sweep.environment).toBe('staging');
    expect(sweep['timeout-minutes']).toBe(60);
    expect(sweep.env?.COMPOSIO_BASE_URL).toBe('https://staging-backend.composio.dev');
    expect(jobOf('report-failure').needs).toContain('manifest-sweep');
  });

  test('the manifest dispatch inputs preserve the legacy defaults', () => {
    const inputs = live.on.workflow_dispatch?.inputs;

    expect(inputs?.manifest_lang?.default).toBe('all');
    expect(inputs?.manifest_client?.default).toBe('baseline');
    expect(inputs?.manifest_ids?.default).toBe('');
    expect(inputs?.manifest_exclude_toolkits?.default).toBe('googledrive');
    expect(inputs?.manifest_llm?.default).toBe('mock');
    expect(inputs?.manifest_client_tarball_url?.default).toBe('');
    expect(inputs?.manifest_client_wheel_url?.default).toBe('');
  });

  test('the schedule forces a baseline mock sweep and excludes Drive', () => {
    const sweep = jobOf('manifest-sweep');

    expect(sweep.env?.MANIFEST_LANG).toBe(expression("inputs.manifest_lang || 'all'"));
    expect(sweep.env?.MANIFEST_CLIENT).toBe(
      expression(
        "github.event_name == 'schedule' && 'baseline' || inputs.manifest_client || 'baseline'"
      )
    );
    expect(sweep.env?.MANIFEST_IDS).toBe(expression("inputs.manifest_ids || ''"));
    expect(sweep.env?.MANIFEST_EXCLUDE_TOOLKITS).toBe(
      expression(
        "github.event_name == 'schedule' && 'googledrive' || inputs.manifest_exclude_toolkits"
      )
    );
    expect(sweep.env?.MANIFEST_LLM).toBe(
      expression("github.event_name == 'schedule' && 'mock' || inputs.manifest_llm || 'mock'")
    );
    expect(stepOf('manifest-sweep', 'Fetch candidate client artifacts').if).toContain(
      "github.event_name != 'schedule'"
    );
    expect(stepOf('manifest-sweep', 'Require live model credentials').if).toContain(
      "github.event_name != 'schedule'"
    );
  });

  test('the selected manifest uses provisioned ids and the requested filters', () => {
    const selftest = stepOf('manifest-sweep', 'Harness selftest');

    expect(selftest.env?.EXAMPLES_MANIFEST_ARGS).toBe('["selftest"]');
    expect(selftest.run).toBe('bun test test/ci.workflow.test.ts');
    expect(stepOf('manifest-sweep', 'Build SDK packages').run).toBe('pnpm run build:packages');
    const provision = stepOf('manifest-sweep', 'Provision selected example resources');

    expect(provision.id).toBe('provision');
    expect(provision.env?.COMPOSIO_API_KEY).toBe(expression('secrets.COMPOSIO_API_KEY'));
    expect(provision.run).toContain(
      'ARGS=(--gc --initiate-missing --exclude-toolkits "$MANIFEST_EXCLUDE_TOOLKITS")'
    );
    expect(provision.run).toContain('ARGS+=(--lang "$MANIFEST_LANG")');
    expect(provision.run).toContain('ARGS+=(--ids "$MANIFEST_IDS")');
    expect(provision.run).toContain(
      'node "$GITHUB_WORKSPACE/scripts/examples-provision.mjs" "${ARGS[@]}" > "$RUNNER_TEMP/examples-provision.env"'
    );
    const run = stepOf('manifest-sweep', 'Run the selected manifest');

    expect(run.if).toBe(expression("steps.provision.outcome == 'success'"));
    expect(run.env?.COMPOSIO_API_KEY).toBe(expression('secrets.COMPOSIO_API_KEY'));
    expect(run.run).toContain('source "$RUNNER_TEMP/examples-provision.env"');
    expect(run.run).toContain('ARGS=(--client "$MANIFEST_CLIENT" --llm "$MANIFEST_LLM")');
    expect(run.run).toContain('ARGS+=(--lang "$MANIFEST_LANG")');
    expect(run.run).toContain('ARGS+=(--ids "$MANIFEST_IDS")');
    expect(run.run).toContain('ARGS+=(--exclude-toolkits "$MANIFEST_EXCLUDE_TOOLKITS")');
    expect(run.run).toContain('sweep "${ARGS[@]}"');
    expect(run.run).toContain('bun test test/ci.workflow.test.ts');
  });

  test('candidate artifacts are fetched only for the selected candidate languages', () => {
    const fetch = stepOf('manifest-sweep', 'Fetch candidate client artifacts');

    expect(fetch.if).toBe(
      expression("github.event_name != 'schedule' && inputs.manifest_client == 'candidate'")
    );
    expect(fetch['working-directory']).toBe(expression('github.workspace'));
    expect(fetch.env?.CLIENT_TARBALL_URL).toBe(expression('inputs.manifest_client_tarball_url'));
    expect(fetch.env?.CLIENT_WHEEL_URL).toBe(expression('inputs.manifest_client_wheel_url'));
    expect(fetch.env?.LANG_INPUT).toBe(expression("inputs.manifest_lang || 'all'"));
    expect(fetch.run).toContain('mkdir -p .artifacts/candidate');
    expect(fetch.run).toContain('if [ "$LANG_INPUT" = "all" ] || [ "$LANG_INPUT" = "ts" ]');
    expect(fetch.env?.CLIENT_TARBALL_SHA256).toBe(
      expression('vars.FIRST_TASK_APPROVED_CANDIDATE_TARBALL_SHA256')
    );
    expect(fetch.env?.CLIENT_WHEEL_SHA256).toBe(
      expression('vars.FIRST_TASK_APPROVED_CANDIDATE_WHEEL_SHA256')
    );
    expect(fetch.run).toContain(
      'echo "COMPOSIO_CLIENT_TARBALL=$PWD/.artifacts/candidate/composio-client.tgz" >> "$GITHUB_ENV"'
    );
    expect(fetch.run).toContain('if [ "$LANG_INPUT" = "all" ] || [ "$LANG_INPUT" = "py" ]');
    expect(fetch.run).toContain(
      'echo "COMPOSIO_CLIENT_WHEEL=$PWD/.artifacts/candidate/$wheel_name" >> "$GITHUB_ENV"'
    );
  });

  test.skipIf(Bun.which('sha256sum') === null)(
    'exports only a candidate that matches its approved digest',
    () => {
      const fetch = stepOf('manifest-sweep', 'Fetch candidate client artifacts').run ?? '';
      const script =
        `
      curl() {
        while [ "$1" != "-o" ]; do shift; done
        printf 'candidate' > "$2"
      }
    ` + fetch;
      const env = {
        LANG_INPUT: 'ts',
        CLIENT_TARBALL_URL: 'https://example.test/composio-client.tgz',
        CLIENT_TARBALL_SHA256: new Bun.CryptoHasher('sha256')
          .update('candidate')
          .digest('hex')
          .toUpperCase(),
      };
      const approved = runStep(script, env, scratch());

      expect(approved.exitCode, approved.output).toBe(0);
      expect(approved.outputs.COMPOSIO_CLIENT_TARBALL).toEndWith('/composio-client.tgz');
      const refused = runStep(script, { ...env, CLIENT_TARBALL_SHA256: '0'.repeat(64) }, scratch());

      expect(refused.exitCode).not.toBe(0);
      expect(refused.outputs.COMPOSIO_CLIENT_TARBALL).toBeUndefined();
    }
  );

  test('live dispatches require both model keys and mocked runs receive neither', () => {
    const sweep = jobOf('manifest-sweep');
    const requireLive = stepOf('manifest-sweep', 'Require live model credentials');
    const liveOnly = "github.event_name != 'schedule' && inputs.manifest_llm == 'live'";

    expect(requireLive.if).toBe(expression(liveOnly));
    expect(requireLive.run).toContain(
      'if [ -z "${OPENAI_API_KEY:-}" ] || [ -z "${ANTHROPIC_API_KEY:-}" ]'
    );

    for (const name of ['OPENAI_API_KEY', 'ANTHROPIC_API_KEY']) {
      expect(sweep.env?.[name]).toBeUndefined();
      expect(requireLive.env?.[name]).toBe(expression('secrets.' + name));

      for (const stepName of [
        'Run the selected manifest',
        'Scan manifest sweep artifacts before upload',
      ]) {
        expect(stepOf('manifest-sweep', stepName).env?.[name]).toBe(
          expression(liveOnly + ' && secrets.' + name + " || ''")
        );
      }

      for (const step of sweep.steps ?? []) {
        if (
          step.name === 'Require live model credentials' ||
          step.name === 'Run the selected manifest' ||
          step.name === 'Scan manifest sweep artifacts before upload'
        ) {
          continue;
        }

        expect(step.env?.[name]).toBeUndefined();
      }
    }
  });

  test('the manifest artifacts are scanned with the project key before upload', () => {
    const scan = stepOf('manifest-sweep', 'Scan manifest sweep artifacts before upload');

    expect(scan.id).toBe('scan');
    expect(scan.if).toBe(expression('always()'));
    expect(scan['working-directory']).toBe('ts/e2e-tests/first-task');
    expect(scan.env?.COMPOSIO_API_KEY).toBe(expression('secrets.COMPOSIO_API_KEY'));
    expect(scan.run).toContain(
      'bun src/scan/workflow.ts "$GITHUB_WORKSPACE/.artifacts/examples-parity"'
    );
    const upload = (jobOf('manifest-sweep').steps ?? []).find(step =>
      step.uses?.startsWith('actions/upload-artifact')
    );

    expect(upload?.with?.name).toBe('first-task-manifest-sweep');
    expect(upload?.with?.path).toBe('.artifacts/examples-parity/');
    expect(upload?.if).toBe(expression("always() && steps.scan.outcome == 'success'"));
    const names = (jobOf('manifest-sweep').steps ?? []).map(step => step.name ?? '');

    expect(names.indexOf('Scan manifest sweep artifacts before upload')).toBeLessThan(
      names.indexOf('Upload manifest sweep results and traces')
    );
  });

  test('the examples package exposes the root harness without moving it', () => {
    const manifest: { readonly scripts: Readonly<Record<string, string>> } = JSON.parse(
      readFileSync(join(repoRoot, 'ts/e2e-tests/examples/package.json'), 'utf8')
    );

    expect(manifest.scripts['sweep']).toBe('node ../../../harness/run.mjs sweep');
    expect(manifest.scripts['provision']).toBe('node ../../../scripts/examples-provision.mjs');
    expect(manifest.scripts['harness:selftest']).toBe('node ../../../harness/run.mjs selftest');
  });

  test('source examples build the workspace SDKs before they run', () => {
    const build = stepOf('examples', 'Build SDK packages');

    expect(build['working-directory']).toBe(expression('github.workspace'));
    expect(build.run).toBe('pnpm run build:packages');
    const names = (jobOf('examples').steps ?? []).map(step => step.name ?? '');

    expect(names.indexOf('Build SDK packages')).toBeLessThan(
      names.indexOf('Run the published examples')
    );
  });

  test('provider smoke requires a staging key and never runs for a fork pull request', () => {
    const smoke = tsExamples.jobs['provider-smoke'];

    if (smoke === undefined) throw new Error('ts.examples.yml has no provider-smoke job');

    expect(smoke.if).toBe(
      expression(
        "github.event_name != 'pull_request' || github.event.pull_request.head.repo.full_name == github.repository"
      )
    );
    expect(smoke.environment).toBe('staging');
    expect(smoke.strategy?.matrix?.provider).toEqual(['openai', 'mastra']);
    expect(smoke.env?.COMPOSIO_BASE_URL).toBe('https://staging-backend.composio.dev');
    expect(smoke.env?.COMPOSIO_API_KEY).toBeUndefined();
    const install = (smoke.steps ?? []).find(step => step.name === 'Install Dependencies');

    expect(install?.run).toBe('pnpm install --frozen-lockfile --ignore-scripts');
    const run = (smoke.steps ?? []).find(step => step.name?.endsWith('provider smoke'));

    expect(run?.env?.EXAMPLES_SMOKE_PROVIDER).toBe(expression('matrix.provider'));
    expect(run?.env?.COMPOSIO_API_KEY).toBe(expression('secrets.COMPOSIO_API_KEY'));
    expect(run?.run).toBe('bun test test/ci.workflow.test.ts');

    for (const name of providerKeys) expect(smoke.env?.[name]).toBeUndefined();
  });

  test('the legacy manifest workflow is gone and the nightly stays manual-only', () => {
    expect(existsSync(join(repoRoot, '.github', 'workflows', 'examples-live.yml'))).toBe(false);
    expect(legacyNightly.on.schedule).toBeUndefined();
    // An input-less `workflow_dispatch:` is a YAML null, but the trigger is present.
    expect('workflow_dispatch' in legacyNightly.on).toBe(true);
  });
});

describe('a dispatch limit and the examples', () => {
  const settle = stepOf('examples', 'Work out what the dispatch limit leaves for the examples');

  const left = (env: Readonly<Record<string, string>>) =>
    runStep(settle.run ?? '', {
      LIMIT: '',
      SDK_RESULT: 'success',
      SDK_UPPER: '',
      SDK_SPENT: '',
      SDK_SHARE: '',
      HOST_RESULT: 'success',
      HOST_UPPER: '',
      HOST_SPENT: '',
      HOST_SHARE: '',
      ...env,
    });

  test('the examples run after both batches and pass on what is left', () => {
    const examples = jobOf('examples');

    expect(examples.needs).toEqual(['plan', 'sdk-matrix', 'hosts']);
    expect(examples.if ?? '').toContain('!cancelled()');
    expect(settle.env).toEqual({
      LIMIT: expression('inputs.max_cost'),
      SDK_RESULT: expression('needs.sdk-matrix.result'),
      SDK_UPPER: expression('needs.sdk-matrix.outputs.spent-upper'),
      SDK_SPENT: expression('needs.sdk-matrix.outputs.spent'),
      SDK_SHARE: expression('needs.plan.outputs.sdk-max-cost'),
      HOST_RESULT: expression('needs.hosts.result'),
      HOST_UPPER: expression('needs.hosts.outputs.spent-upper'),
      HOST_SPENT: expression('needs.hosts.outputs.spent'),
      HOST_SHARE: expression('needs.plan.outputs.host-max-cost'),
    });
    const run = stepOf('examples', 'Run the published examples');

    expect(run.env?.EXAMPLES_RUN_PUBLISHED).toBe('1');
    expect(run.run).toContain('bun test test/ci.workflow.test.ts');
  });

  test.skipIf(jq === null)('no limit leaves the cap of the config in place', () => {
    const ran = left({ SDK_SPENT: '12.5' });

    expect(ran.exitCode).toBe(0);
    expect(ran.outputs.EXAMPLES_MAX_COST).toBeUndefined();
  });

  test.skipIf(jq === null)('a limit leaves what the batches did not spend', () => {
    expect(
      left({ LIMIT: '5', SDK_UPPER: '1.5', HOST_RESULT: 'skipped' }).outputs.EXAMPLES_MAX_COST
    ).toBe('3.5');
    // The dispatch of USD 0: nothing was spent and nothing may be.
    expect(
      left({ LIMIT: '0', SDK_RESULT: 'skipped', HOST_UPPER: '0' }).outputs.EXAMPLES_MAX_COST
    ).toBe('0');
    expect(
      left({ LIMIT: '5', SDK_UPPER: '4.2', HOST_UPPER: '1.3' }).outputs.EXAMPLES_MAX_COST
    ).toBe('0');
  });

  test.skipIf(jq === null)('the upper bound of a batch wins over the total it reported', () => {
    // The total a run reports is a floor. Settling the examples against it would hand them
    // budget the SDK batch may already have spent.
    expect(
      left({ LIMIT: '5', SDK_UPPER: '4.25', SDK_SPENT: '1.5', HOST_UPPER: '0.5' }).outputs
        .EXAMPLES_MAX_COST
    ).toBe('0.25');
    expect(
      left({ LIMIT: '5', SDK_UPPER: '5', SDK_SPENT: '0.1', HOST_RESULT: 'skipped' }).outputs
        .EXAMPLES_MAX_COST
    ).toBe('0');
  });

  test.skipIf(jq === null)(
    'a batch that reported nothing counts at its total, then its share',
    () => {
      expect(
        left({ LIMIT: '5', SDK_RESULT: 'failure', SDK_SHARE: '3', HOST_SPENT: '1' }).outputs
          .EXAMPLES_MAX_COST
      ).toBe('1');
      // Without a share to go by, the whole limit counts as spent.
      expect(
        left({ LIMIT: '5', SDK_RESULT: 'failure', HOST_SPENT: '1' }).outputs.EXAMPLES_MAX_COST
      ).toBe('0');
    }
  );

  test.skipIf(jq === null)('a batch with no readable bound is named in a warning', () => {
    const ran = left({ LIMIT: '5', SDK_SPENT: '1.5', HOST_RESULT: 'skipped' });

    expect(ran.output).toContain('::warning::the SDK batch wrote no readable upper bound');
    expect(ran.summary).toContain('The SDK batch wrote no readable bound');
  });
});

describe('the upper bound a batch reports instead of its total', () => {
  const ceiling = firstTaskConfig.budget.maxVariantCost;

  const boundOf = (rows: ReadonlyArray<unknown>) => {
    const dir = scratch();

    writeFileSync(join(dir, 'rows.jsonl'), rows.map(row => JSON.stringify(row)).join('\n') + '\n');
    const ran = Bun.spawnSync(
      [
        jq ?? 'jq',
        '-rn',
        ...['--argjson', 'ceiling', String(ceiling)],
        ...['--slurpfile', 'rows', join(dir, 'rows.jsonl')],
        live.env?.COST_BOUND ?? '',
      ],
      { stdout: 'pipe', stderr: 'pipe' }
    );
    const bound: { upper: number; unknown: number } = JSON.parse(ran.stdout.toString() || 'null');

    return { exitCode: ran.exitCode, bound };
  };

  test.skipIf(jq === null)(
    'sums what a row cost and charges the ceiling for an unknown cost',
    () => {
      const priced = {
        cost: { amount: 0.25, currency: 'USD', basis: 'reported' },
        model: { label: 'm' },
        artifacts: { judgeCostUsd: '0.025000' },
      };
      const unpriced = {
        cost: { amount: null, currency: 'USD', basis: 'none' },
        model: { label: 'm' },
        artifacts: { judgeCostUsd: '0.005000' },
      };
      const unmetered = { cost: { amount: null, currency: 'USD', basis: 'none' }, model: null };
      const free = { cost: { amount: 0, currency: 'USD', basis: 'no-model' }, model: null };
      // A row with no cost field at all is an unknown cost too, not a zero.
      const bare = { model: { label: 'm' } };

      expect(boundOf([priced, unpriced, unmetered, free]).bound).toEqual({
        upper: 0.28 + ceiling,
        unknown: 1,
      });
      expect(boundOf([priced, bare]).bound).toEqual({ upper: 0.275 + ceiling, unknown: 1 });
      // Every row accounted for: the bound is the total, which is what the summary should say.
      expect(boundOf([priced, free]).bound).toEqual({ upper: 0.275, unknown: 0 });
      expect(boundOf([]).bound).toEqual({ upper: 0, unknown: 0 });
    }
  );

  test('both paid batches report it, and warn when a row ends with no cost', () => {
    for (const [job, step] of [
      ['sdk-matrix', 'Run the SDK variants'],
      ['hosts', 'Run the host variants and the CLI control rows'],
    ] as const) {
      expect(stepOf(job, step).run).toContain('bash ' + batchRunner);
      // A step output the job does not declare reaches the examples job as an empty string,
      // which would silently fall back to the reported total.
      expect(jobOf(job).outputs?.['spent-upper']).toBe(expression('steps.run.outputs.spent-upper'));
    }
  });
});

describe('what starts the replay workflow', () => {
  test('a change to the root uv workspace does, on a push and on a pull request', () => {
    for (const event of ['push', 'pull_request']) {
      const paths = replay.on[event]?.paths ?? [];

      expect(paths).toContain('uv.lock');
      expect(paths).toContain('pyproject.toml');
    }
  });

  test('a change to the live workflow does, because these tests run its logic', () => {
    for (const event of ['push', 'pull_request']) {
      expect(replay.on[event]?.paths ?? []).toContain('.github/workflows/e2e.first-task.live.yml');
    }
  });
});

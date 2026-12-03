/**
 * The two workflows decide what a paid batch may hold and when it may pass, and nothing runs
 * them before a schedule does. These tests read them as data and run the logic they carry:
 * the filter that tells a finished batch from a broken one, the plan step that decides which
 * cells each paid job gets, and the step that settles a dispatch limit for the examples.
 */
import { describe, expect, test } from 'bun:test';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { firstTaskConfig } from '../src/config';
import { packageRoot } from '../src/hosts/home';
import { describeCases, planMatrix } from '../src/plan';
import { RUN_CASES } from '../src/run/cells';

interface Step {
  readonly name?: string;
  readonly id?: string;
  readonly uses?: string;
  readonly if?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly run?: string;
}

interface Job {
  readonly needs?: string | ReadonlyArray<string>;
  readonly if?: string;
  readonly uses?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly steps?: ReadonlyArray<Step>;
}

interface Workflow {
  readonly on: Readonly<Record<string, { readonly paths?: ReadonlyArray<string> } | null>>;
  readonly env?: Readonly<Record<string, string>>;
  readonly jobs: Readonly<Record<string, Job>>;
}

const repoRoot = join(packageRoot, '..', '..', '..');
const workflow = (name: string): Workflow =>
  Bun.YAML.parse(readFileSync(join(repoRoot, '.github', 'workflows', name), 'utf8')) as Workflow;

const live = workflow('e2e.first-task.live.yml');
const replay = workflow('e2e.first-task.replay.yml');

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

/** A step's script run by bash from the package, with only the environment given here. */
const runStep = (
  script: string,
  env: Readonly<Record<string, string>>
): { exitCode: number; output: string; outputs: Record<string, string>; summary: string } => {
  const dir = scratch();
  const files = {
    GITHUB_OUTPUT: join(dir, 'output'),
    GITHUB_ENV: join(dir, 'env'),
    GITHUB_STEP_SUMMARY: join(dir, 'summary.md'),
  };
  for (const file of Object.values(files)) writeFileSync(file, '');
  const ran = Bun.spawnSync(['bash', '-c', script], {
    cwd: packageRoot,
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
  }): { exitCode: number; faults: ReadonlyArray<string> } => {
    const dir = scratch();
    writeFileSync(join(dir, 'run.json'), batch.summary);
    writeFileSync(join(dir, 'rows.jsonl'), batch.rows);
    writeFileSync(
      join(dir, 'planned.json'),
      JSON.stringify({ cells: planned.map(rowId => ({ rowId, blocked: null })) })
    );
    const ran = Bun.spawnSync(
      [
        jq ?? 'jq',
        '-rn',
        ...['--arg', 'batch', 'sdk-1'],
        ...['--argjson', 'code', String(batch.code)],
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
      '2 planned cell(s) have no row, the first being b__t1',
    ]);
  });

  test.skipIf(jq === null)('fails a batch in which no row ran to a verdict', () => {
    const blocked = faultsOf({
      code: 1,
      summary: summaryOf({ problems: ['no row was executed: 3 planned, 3 blocked, 0 excluded'] }),
      rows: rowsOf(['blocked', 'blocked', 'blocked']),
    });
    expect(blocked.faults).toEqual([
      'no row ran to a verdict: every cell is blocked, excluded or not run',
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

  test.skipIf(jq === null)('cannot read a row that was cut off while it was written', () => {
    // jq exits non-zero, which the step reports as a fault of its own.
    const cut = faultsOf({
      code: 1,
      summary: '',
      rows: rowsOf(['passed', 'passed']) + '{"rowId":"c__t1","sta',
    });
    expect(cut.exitCode).not.toBe(0);
  });

  test('both paid batches go through it, and neither step passes on rows alone', () => {
    for (const [job, step] of [
      ['sdk-matrix', 'Run the SDK cells'],
      ['hosts', 'Run the host cells and the CLI control rows'],
    ] as const) {
      const script = stepOf(job, step).run ?? '';
      expect(script).toContain('"$BATCH_FAULTS"');
      expect(script).toContain('--argjson code "$code"');
      expect(script).toContain('if ! faults="$(jq -rn');
      expect(script).toMatch(/if \[ -n "\$faults" \]; then\n.*\n\s+exit 1\n/);
    }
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
      INPUT_HOST_CELLS: '',
      HOST_CELLS_VAR: '',
      ...inputs,
    });
  const runnable = jq !== null && modernBash;

  test.skipIf(!runnable)(
    'leaves host cells out of a run that did not opt in, and says how many',
    () => {
      const ran = plan({});
      expect(ran.exitCode).toBe(0);
      expect(ran.outputs['host-agents']).toBe('false');
      expect(ran.outputs['host-args']).toStartWith('--surface cli-direct');
      expect(ran.outputs['host-cells']).toBe(String(totals.other));
      expect(ran.outputs['host-cells-not-enabled']).toBe(String(totals.host));
      expect(ran.outputs['sdk-cells']).toBe(String(totals.sdk));
      expect(ran.outputs['probe-models']).toBe('true');
      expect(ran.summary).toContain(totals.host + ' planned host cell(s) will not run');
    },
    60_000
  );

  test.skipIf(!runnable)(
    'plans host cells for the repository variable and for the dispatch input',
    () => {
      const optIns: ReadonlyArray<Readonly<Record<string, string>>> = [
        { HOST_CELLS_VAR: 'enabled' },
        { INPUT_HOST_CELLS: 'true' },
      ];
      for (const optIn of optIns) {
        const ran = plan(optIn);
        expect(ran.exitCode).toBe(0);
        expect(ran.outputs['host-agents']).toBe('true');
        expect(ran.outputs['host-args']).toStartWith('--surface host,cli-direct');
        expect(ran.outputs['host-cells']).toBe(String(totals.host + totals.other));
        expect(ran.outputs['host-cells-not-enabled']).toBe('0');
        expect(ran.summary).not.toContain('will not run');
      }
      // Any other value of the variable is not consent.
      expect(plan({ HOST_CELLS_VAR: 'true' }).outputs['host-agents']).toBe('false');
    },
    60_000
  );

  test.skipIf(!runnable)(
    'refuses a selection of host cells alone when they are not enabled',
    () => {
      const ran = plan({ INPUT_HOST: firstTaskConfig.hosts[0]?.id ?? 'claude' });
      expect(ran.exitCode).toBe(1);
      expect(ran.output).toContain('FIRST_TASK_HOST_CELLS');
    },
    60_000
  );

  test.skipIf(!runnable)(
    'gives a narrowed dispatch no model probe outside its batches',
    () => {
      // The dispatch that used to pay for probes: nothing it selects costs anything.
      const ran = plan({ INPUT_SURFACE: 'cli-direct', INPUT_MAX_COST: '0' });
      expect(ran.exitCode).toBe(0);
      expect(ran.outputs['sdk-cells']).toBe('0');
      expect(ran.outputs['host-cells']).toBe(String(totals.other));
      expect(ran.outputs['probe-models']).toBe('false');
    },
    60_000
  );

  test('the standalone preflight holds a provider key only for an unfiltered run', () => {
    const env = jobOf('preflight').env ?? {};
    for (const name of providerKeys) {
      expect(env[name]).toBe(
        expression("needs.plan.outputs.probe-models == 'true' && secrets." + name + " || ''")
      );
    }
  });
});

describe('what each job of the live workflow holds', () => {
  test('the host job holds a provider key only when host cells are enabled', () => {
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

  test('the report says which host cells were left out', () => {
    const render = stepOf('report', 'Render the merged matrix, the findings and the defects');
    expect(render.env?.HOST_CELLS_NOT_ENABLED).toBe(
      expression('needs.plan.outputs.host-cells-not-enabled')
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
});

describe('a dispatch limit and the examples', () => {
  const settle = stepOf('examples', 'Work out what the dispatch limit leaves for the examples');
  const left = (env: Readonly<Record<string, string>>) =>
    runStep(settle.run ?? '', {
      LIMIT: '',
      SDK_RESULT: 'success',
      SDK_SPENT: '',
      SDK_SHARE: '',
      HOST_RESULT: 'success',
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
      SDK_SPENT: expression('needs.sdk-matrix.outputs.spent'),
      SDK_SHARE: expression('needs.plan.outputs.sdk-max-cost'),
      HOST_RESULT: expression('needs.hosts.result'),
      HOST_SPENT: expression('needs.hosts.outputs.spent'),
      HOST_SHARE: expression('needs.plan.outputs.host-max-cost'),
    });
    expect(stepOf('examples', 'Run the published examples').run ?? '').toContain(
      'args+=(--max-cost "$EXAMPLES_MAX_COST")'
    );
  });

  test.skipIf(jq === null)('no limit leaves the cap of the config in place', () => {
    const ran = left({ SDK_SPENT: '12.5' });
    expect(ran.exitCode).toBe(0);
    expect(ran.outputs.EXAMPLES_MAX_COST).toBeUndefined();
  });

  test.skipIf(jq === null)('a limit leaves what the batches did not spend', () => {
    expect(
      left({ LIMIT: '5', SDK_SPENT: '1.5', HOST_RESULT: 'skipped' }).outputs.EXAMPLES_MAX_COST
    ).toBe('3.5');
    // The dispatch of USD 0: nothing was spent and nothing may be.
    expect(
      left({ LIMIT: '0', SDK_RESULT: 'skipped', HOST_SPENT: '0' }).outputs.EXAMPLES_MAX_COST
    ).toBe('0');
    expect(
      left({ LIMIT: '5', SDK_SPENT: '4.2', HOST_SPENT: '1.3' }).outputs.EXAMPLES_MAX_COST
    ).toBe('0');
  });

  test.skipIf(jq === null)('a batch that did not report its spend counts at its share', () => {
    expect(
      left({ LIMIT: '5', SDK_RESULT: 'failure', SDK_SHARE: '3', HOST_SPENT: '1' }).outputs
        .EXAMPLES_MAX_COST
    ).toBe('1');
    // Without a share to go by, the whole limit counts as spent.
    expect(
      left({ LIMIT: '5', SDK_RESULT: 'failure', HOST_SPENT: '1' }).outputs.EXAMPLES_MAX_COST
    ).toBe('0');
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

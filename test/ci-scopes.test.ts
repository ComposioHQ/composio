import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const repoRoot = join(import.meta.dir, '..');
const script = join(repoRoot, '.github/scripts/ci/affected.sh');

type Scope = { workflow: string; paths: string[] };
type Manifest = { scopes: Record<string, Scope> };

const fixtureManifest: Manifest = {
  scopes: {
    'alpha-check': { workflow: 'alpha.yml', paths: ['alpha/**'] },
    'beta-check': { workflow: 'beta.yml', paths: ['beta/**', 'shared.txt'] },
  },
};

const git = (cwd: string, ...args: string[]) => {
  const result = Bun.spawnSync(
    ['git', '-c', 'user.name=ci', '-c', 'user.email=ci@example.com', ...args],
    {
      cwd,
    }
  );

  if (result.exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${result.stderr.toString()}`);

  return result.stdout.toString().trim();
};

const writeFile = (root: string, path: string, content: string) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), content);
};

// A repository with one base commit; returns its path and the base SHA.
const fixtureRepo = (manifest = fixtureManifest) => {
  const root = mkdtempSync(join(tmpdir(), 'ci-scopes-'));

  git(root, 'init', '--quiet');
  writeFile(root, 'manifest.json', JSON.stringify(manifest));
  writeFile(root, 'alpha/a.txt', 'a');
  writeFile(root, 'beta/b.txt', 'b');
  writeFile(root, 'README.md', 'readme');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'base');
  return { root, base: git(root, 'rev-parse', 'HEAD') };
};

const commitChange = (root: string, path: string) => {
  writeFile(root, path, 'changed');
  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', `change ${path}`);
};

const affected = (root: string, ...args: string[]) => {
  const result = Bun.spawnSync(['bash', script, ...args], {
    cwd: root,
    env: { ...process.env, CI_SCOPES_MANIFEST: join(root, 'manifest.json') },
  });

  return { exitCode: result.exitCode, stdout: result.stdout.toString().trim().split('\n') };
};

test('reports each scope by whether the change touches its globs', () => {
  const { root, base } = fixtureRepo();

  commitChange(root, 'alpha/a.txt');
  expect(affected(root, base, 'alpha-check', 'beta-check')).toEqual({
    exitCode: 0,
    stdout: ['alpha_check=true', 'beta_check=false'],
  });
});

test('a change outside every scope affects none of them', () => {
  const { root, base } = fixtureRepo();

  commitChange(root, 'README.md');
  expect(affected(root, base, 'alpha-check', 'beta-check').stdout).toEqual([
    'alpha_check=false',
    'beta_check=false',
  ]);
});

test('--value prints only the answer', () => {
  const { root, base } = fixtureRepo();

  commitChange(root, 'shared.txt');
  expect(affected(root, '--value', base, 'beta-check').stdout).toEqual(['true']);
  expect(affected(root, '--value', base, 'alpha-check').stdout).toEqual(['false']);
});

test('an empty or all-zeros base affects every scope', () => {
  const { root } = fixtureRepo();

  for (const base of ['', '0000000000000000000000000000000000000000']) {
    expect(affected(root, base, 'alpha-check', 'beta-check').stdout).toEqual([
      'alpha_check=true',
      'beta_check=true',
    ]);
  }
});

test('a base that is not a fetchable commit affects every scope', () => {
  const { root } = fixtureRepo();

  expect(affected(root, '1234567890abcdef1234567890abcdef12345678', 'alpha-check').stdout).toEqual([
    'alpha_check=true',
  ]);
});

test('an unknown scope exits 2', () => {
  const { root, base } = fixtureRepo();

  expect(affected(root, base, 'alpha-check', 'gamma-check').exitCode).toBe(2);
  expect(affected(root, '--value', base, 'gamma-check').exitCode).toBe(2);
});

test('a change to the CI gate workflow affects every scope', () => {
  const { root, base } = fixtureRepo();

  commitChange(root, '.github/workflows/ci.yml');
  expect(affected(root, base, 'alpha-check', 'beta-check').stdout).toEqual([
    'alpha_check=true',
    'beta_check=true',
  ]);
});

const repoManifest: Manifest = JSON.parse(
  readFileSync(join(repoRoot, '.github/ci-scopes.json'), 'utf8')
);
const workflowDir = join(repoRoot, '.github/workflows');
const workflowFiles = readdirSync(workflowDir).filter(name => /\.ya?ml$/.test(name));

test('filing CLI notes skips binary and SDK suites unless code changed too', () => {
  const { root } = fixtureRepo(repoManifest);
  const suites = ['cli-skills', 'cli-check', 'cli-windows', 'ts-build', 'ts-typecheck', 'ts-test'];

  const expected = (run: boolean) => suites.map(name => `${name.replaceAll('-', '_')}=${run}`);

  commitChange(root, '.changeset/cli-example.md');

  const base = git(root, 'rev-parse', 'HEAD');

  git(root, 'rm', '.changeset/cli-example.md');
  writeFile(root, 'docs/content/changelog/12-29-26-cli-0-6-10.mdx', 'notes');
  commitChange(root, 'ts/packages/cli/CHANGELOG.md');
  expect(affected(root, base, ...suites, 'sdk-release-check', 'docs-tests').stdout).toEqual([
    ...expected(false),
    'sdk_release_check=true',
    'docs_tests=true',
  ]);
  commitChange(root, 'ts/packages/cli/src/index.ts');
  expect(affected(root, base, ...suites).stdout).toEqual(expected(true));
  commitChange(root, '.changeset/sdk-note.md');
  expect(affected(root, '--value', 'HEAD^', 'ts-test').stdout).toEqual(['true']);
});

test('workflows call affected.sh only with scopes the manifest defines, and use every scope', () => {
  const used = new Set<string>();

  for (const name of workflowFiles) {
    // Join shell line continuations so a call split over several lines reads as one.
    const text = readFileSync(join(workflowDir, name), 'utf8').replace(/\\\n\s*/g, ' ');

    for (const match of text.matchAll(/affected\.sh(?: --value)? "[^"]*" ([a-z0-9 -]+)/g)) {
      for (const scope of match[1].trim().split(/\s+/)) used.add(scope);
    }
  }

  expect([...used].filter(scope => !(scope in repoManifest.scopes))).toEqual([]);
  expect(Object.keys(repoManifest.scopes).filter(scope => !used.has(scope))).toEqual([]);
});

type Workflow = {
  on: Record<string, { paths?: string[] } | null>;
  jobs: Record<
    string,
    { if?: string; uses?: string; needs?: string[]; with?: Record<string, string | boolean> }
  >;
};

// SAFETY: GitHub Actions YAML; only triggers and each job's `if`, `uses`, `needs` and `with` are read.
const workflow = (name: string) =>
  Bun.YAML.parse(readFileSync(join(workflowDir, name), 'utf8')) as Workflow;

const ci = workflow('ci.yml');

test('standalone workflows exclude the CLI changelog after each source glob', () => {
  for (const [file, glob, ...events] of [
    ['build-cli-binaries.yml', 'ts/packages/cli/**', 'push'],
    ['cli.install-e2e.yml', 'ts/packages/cli/**', 'pull_request'],
    ['ts.test-e2e.yml', 'ts/**', 'push', 'pull_request'],
    ['ts.audit.yml', 'ts/**', 'push', 'pull_request'],
  ]) {
    const { on } = workflow(file);

    for (const event of events) {
      const paths = on[event]?.paths ?? [];

      expect(paths).toContain(glob);
      expect(paths.slice(paths.indexOf(glob) + 1)).toContain('!ts/packages/cli/CHANGELOG.md');
    }
  }
});

const suites = Object.entries(ci.jobs).flatMap(([job, { uses }]) =>
  uses === undefined ? [] : [{ job, file: uses.replace('./.github/workflows/', '') }]
);

test('every scope names a workflow that exists', () => {
  expect(
    Object.values(repoManifest.scopes)
      .map(scope => scope.workflow)
      .filter(name => !workflowFiles.includes(name))
  ).toEqual([]);
});

test('a suite the CI gate calls has no trigger of its own, so its paths live only in the manifest', () => {
  expect(suites.map(({ file }) => ({ file, triggers: Object.keys(workflow(file).on) }))).toEqual(
    suites.map(({ file }) => ({ file, triggers: ['workflow_call'] }))
  );
});

test('the CI gate needs every suite except the advisory link and Windows archive checks', () => {
  const advisory = ['docs-links', 'cli-windows'];

  expect([...(ci.jobs.gate.needs ?? [])].sort()).toEqual(
    ['scope', ...suites.map(({ job }) => job).filter(job => !advisory.includes(job))].sort()
  );
});

test('each docs check runs on the scope the CI gate passes it, and on nothing else', () => {
  const jobs = workflow('docs.check.yml').jobs;

  expect(
    Object.fromEntries(Object.entries(jobs).map(([job, { if: condition }]) => [job, condition]))
  ).toEqual({
    test: 'inputs.tests',
    'typescript-check': 'inputs.typescript',
    'python-snippets': 'inputs.python_snippets',
    links: 'inputs.links',
  });
  expect(ci.jobs['docs-check'].with).toEqual({
    tests: "${{ needs.scope.outputs.docs_tests == 'true' }}",
    typescript: "${{ needs.scope.outputs.docs_typescript_check == 'true' }}",
    python_snippets: "${{ needs.scope.outputs.docs_python_snippets == 'true' }}",
  });
  expect(ci.jobs['docs-links']).toMatchObject({
    if: "needs.scope.outputs.docs_links == 'true'",
    with: { links: true },
  });
});

test('the CI gate skips the published-package docs suites only for release app PRs, and the pull request suites on a push', () => {
  // SAFETY: GitHub Actions YAML; only the scope job's steps are read.
  const gate = Bun.YAML.parse(readFileSync(join(workflowDir, 'ci.yml'), 'utf8')) as {
    jobs: { scope: { steps: { id?: string; run?: string }[] } };
  };
  const run = gate.jobs.scope.steps.find(step => step.id === 'scope')?.run ?? '';
  const root = mkdtempSync(join(tmpdir(), 'ci-gate-scope-'));

  git(root, 'init', '--quiet');

  for (const path of ['.github/scripts/ci/affected.sh', '.github/ci-scopes.json']) {
    writeFile(root, path, readFileSync(join(repoRoot, path), 'utf8'));
  }

  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'base');

  const base = git(root, 'rev-parse', 'HEAD');

  commitChange(root, 'docs/content/docs/quickstart.mdx');

  const scopeOutputs = (pr: {
    event?: string;
    headRepository: string;
    headRef: string;
    author: string;
  }) => {
    const output = join(root, 'github-output');

    writeFileSync(output, '');

    const result = Bun.spawnSync(['bash', '-eo', 'pipefail', '-c', run], {
      cwd: root,
      env: {
        PATH: process.env.PATH,
        EVENT_NAME: pr.event ?? 'pull_request',
        BASE_SHA: base,
        REPOSITORY: 'ComposioHQ/composio',
        HEAD_REPOSITORY: pr.headRepository,
        HEAD_REF: pr.headRef,
        PR_AUTHOR: pr.author,
        GITHUB_OUTPUT: output,
      },
    });

    expect(result.exitCode).toBe(0);

    return readFileSync(output, 'utf8').trim().split('\n');
  };

  const docsScopes = (pr: Parameters<typeof scopeOutputs>[0]) =>
    scopeOutputs(pr).filter(line => line.startsWith('docs_'));

  const releasePr = {
    headRepository: 'ComposioHQ/composio',
    headRef: 'sdk-release/batch-48101236985',
    author: 'sdkrelease[bot]',
  };
  const allDocs = [
    'docs_tests=true',
    'docs_typescript_check=true',
    'docs_python_snippets=true',
    'docs_links=true',
  ];

  expect(docsScopes(releasePr)).toEqual([
    'docs_tests=false',
    'docs_typescript_check=false',
    'docs_python_snippets=true',
    'docs_links=true',
  ]);
  expect(docsScopes({ ...releasePr, headRepository: 'someone/composio' })).toEqual(allDocs);
  expect(docsScopes({ ...releasePr, author: 'someone' })).toEqual(allDocs);
  expect(docsScopes({ ...releasePr, headRef: 'feat/sdk-release/batch-1' })).toEqual(allDocs);
  // A push reports the suites that run after a merge and leaves the pull request ones unset.
  expect(scopeOutputs({ event: 'push', headRepository: '', headRef: '', author: '' })).toEqual([
    'ts_test=false',
    'ts_typecheck=false',
    'ts_build=false',
    'ts_examples=false',
    'cli_check=false',
    'py_test=false',
    'py_check=false',
    'sdk_parity=false',
  ]);
});

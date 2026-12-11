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
const fixtureRepo = () => {
  const root = mkdtempSync(join(tmpdir(), 'ci-scopes-'));

  git(root, 'init', '--quiet');
  writeFile(root, 'manifest.json', JSON.stringify(fixtureManifest));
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

test("a scope matches its workflow's push.paths when the workflow has them", () => {
  for (const [scope, { workflow, paths }] of Object.entries(repoManifest.scopes)) {
    // SAFETY: the workflow files are GitHub Actions YAML; only `on.push.paths` is read, and a
    // missing key yields undefined through optional chaining.
    const parsed = Bun.YAML.parse(readFileSync(join(workflowDir, workflow), 'utf8')) as {
      on?: { push?: { paths?: string[] } };
    };
    const pushPaths = parsed.on?.push?.paths;

    if (pushPaths === undefined) continue;

    expect({ scope, paths: [...new Set(paths)].sort() }).toEqual({
      scope,
      paths: [...new Set(pushPaths)].sort(),
    });
  }
});

test('the docs suites carry no job condition the CI gate could not see', () => {
  for (const workflow of ['docs-tests.yml', 'docs-typescript-check.yml']) {
    // SAFETY: GitHub Actions YAML; only each job's optional `if` is read.
    const parsed = Bun.YAML.parse(readFileSync(join(workflowDir, workflow), 'utf8')) as {
      jobs: Record<string, { if?: string }>;
    };

    expect(Object.values(parsed.jobs).map(job => job.if)).toEqual(
      Object.keys(parsed.jobs).map(() => undefined)
    );
  }
});

test('the CI gate skips the published-package docs suites only for release app PRs', () => {
  // SAFETY: GitHub Actions YAML; only the scope job's steps are read.
  const ci = Bun.YAML.parse(readFileSync(join(workflowDir, 'ci.yml'), 'utf8')) as {
    jobs: { scope: { steps: { id?: string; run?: string }[] } };
  };
  const run = ci.jobs.scope.steps.find(step => step.id === 'scope')?.run ?? '';
  const root = mkdtempSync(join(tmpdir(), 'ci-gate-scope-'));

  git(root, 'init', '--quiet');

  for (const path of ['.github/scripts/ci/affected.sh', '.github/ci-scopes.json']) {
    writeFile(root, path, readFileSync(join(repoRoot, path), 'utf8'));
  }

  git(root, 'add', '.');
  git(root, 'commit', '--quiet', '-m', 'base');

  const base = git(root, 'rev-parse', 'HEAD');

  commitChange(root, 'docs/content/docs/quickstart.mdx');

  const docsScopes = (pr: { headRepository: string; headRef: string; author: string }) => {
    const output = join(root, 'github-output');

    writeFileSync(output, '');

    const result = Bun.spawnSync(['bash', '-eo', 'pipefail', '-c', run], {
      cwd: root,
      env: {
        PATH: process.env.PATH,
        BASE_SHA: base,
        REPOSITORY: 'ComposioHQ/composio',
        HEAD_REPOSITORY: pr.headRepository,
        HEAD_REF: pr.headRef,
        PR_AUTHOR: pr.author,
        GITHUB_OUTPUT: output,
      },
    });

    expect(result.exitCode).toBe(0);

    return readFileSync(output, 'utf8')
      .trim()
      .split('\n')
      .filter(line => line.startsWith('docs_'));
  };

  const releasePr = {
    headRepository: 'ComposioHQ/composio',
    headRef: 'sdk-release/batch-48101236985',
    author: 'sdkrelease[bot]',
  };
  const allDocs = ['docs_tests=true', 'docs_typescript_check=true', 'docs_python_snippets=true'];

  expect(docsScopes(releasePr)).toEqual([
    'docs_tests=false',
    'docs_typescript_check=false',
    'docs_python_snippets=true',
  ]);
  expect(docsScopes({ ...releasePr, headRepository: 'someone/composio' })).toEqual(allDocs);
  expect(docsScopes({ ...releasePr, author: 'someone' })).toEqual(allDocs);
  expect(docsScopes({ ...releasePr, headRef: 'feat/sdk-release/batch-1' })).toEqual(allDocs);
});

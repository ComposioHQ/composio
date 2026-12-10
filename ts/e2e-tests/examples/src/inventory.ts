/**
 * Builds the inventory of every example the repository publishes: README fences, the SDK
 * example programs, the docs site's Markdown/MDX (through the docs' own extractor), the
 * installer's usage text and the guardrail text served to LLM readers.
 *
 * `collectBlocks` does the reading; `buildInventory` is pure, so tests feed it fixture blocks.
 */
import { Data, Effect, FileSystem, Path, Schema } from 'effect';
import type { ChildProcessSpawner } from 'effect/process';
import { type ClassifyContext, classify } from './classify';
import { blockLiveness } from './cli-check';
import { headingAt, installerUsage, literalFences, scanMarkdown } from './markdown';
import {
  type Block,
  type Classification,
  type Coverage,
  type Entry,
  type Location,
  Manifest,
  type ManifestEntry,
  type SourceGroup,
  type Verdict,
  CLASSIFICATIONS,
  OFFLINE_DETAIL,
  SOURCE_GROUPS,
  normalizeLanguage,
  sha256Hex,
} from './model';
import { EQUIVALENTS, RUN_PLANS, selects } from './plan';
import { baseEnv, run } from './process';

export class InventoryError extends Data.TaggedError('first-task/examples/InventoryError')<{
  readonly source: string;
  readonly message: string;
  readonly cause?: unknown;
}> {}

/** The repository root, found from this file: ts/e2e-tests/examples/src. */
export const repoRoot: Effect.Effect<string, never, Path.Path> = Effect.gen(function* () {
  const path = yield* Path.Path;

  return path.resolve(import.meta.dirname, '../../../..');
});

const SKIPPED_DIRECTORIES = new Set([
  'node_modules',
  'dist',
  'build',
  '.turbo',
  '.next',
  '.wrangler',
  '.venv',
  '__pycache__',
  '.git',
]);

type Collect<A> = Effect.Effect<A, InventoryError, FileSystem.FileSystem | Path.Path>;

const failure = (source: string, message: string) => (cause: unknown) =>
  new InventoryError({ source, message, cause });

/** Files under `directory` (relative to the root), depth-first and sorted, skipping build output. */
const walk = (root: string, directory: string): Collect<ReadonlyArray<string>> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const names = yield* fs
      .readDirectory(path.join(root, directory))
      .pipe(Effect.mapError(failure(directory, 'cannot list directory')));
    const files: Array<string> = [];

    for (const name of [...names].sort()) {
      if (SKIPPED_DIRECTORIES.has(name)) continue;

      const relative = `${directory}/${name}`;
      const info = yield* fs
        .stat(path.join(root, relative))
        .pipe(Effect.mapError(failure(relative, 'cannot stat')));

      if (info.type === 'Directory') files.push(...(yield* walk(root, relative)));
      else if (info.type === 'File') files.push(relative);
    }

    return files;
  });

/** Immediate subdirectories of `directory`, sorted. */
const children = (root: string, directory: string): Collect<ReadonlyArray<string>> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const names = yield* fs
      .readDirectory(path.join(root, directory))
      .pipe(Effect.mapError(failure(directory, 'cannot list directory')));

    return [...names].filter(name => !SKIPPED_DIRECTORIES.has(name)).sort();
  });

const readText = (root: string, relative: string): Collect<string> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;

    return yield* fs
      .readFileString(path.join(root, relative))
      .pipe(Effect.mapError(failure(relative, 'cannot read file')));
  });

const existing = (
  root: string,
  candidates: ReadonlyArray<string>
): Collect<ReadonlyArray<string>> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const found: Array<string> = [];

    for (const candidate of candidates) {
      const present = yield* fs
        .exists(path.join(root, candidate))
        .pipe(Effect.orElseSucceed(() => false));

      if (present) found.push(candidate);
    }

    return found;
  });

const readmeBlocks = (
  root: string,
  group: SourceGroup,
  files: ReadonlyArray<string>
): Collect<Array<Block>> =>
  Effect.gen(function* () {
    const blocks: Array<Block> = [];

    for (const file of files) {
      const scan = scanMarkdown(yield* readText(root, file));

      for (const fence of scan.fences) {
        blocks.push({
          group,
          path: file,
          index: fence.index,
          line: fence.line,
          heading: fence.heading,
          tab: null,
          language: normalizeLanguage(fence.language),
          info: fence.info,
          kind: 'fence',
          code: fence.code,
          docsValidation: null,
          manifest: null,
          importedBy: null,
        });
      }
    }

    return blocks;
  });

const readmes = (root: string): Collect<Array<Block>> =>
  Effect.gen(function* () {
    const tsPackages = (yield* children(root, 'ts/packages')).map(
      name => `ts/packages/${name}/README.md`
    );
    const tsProviders = (yield* children(root, 'ts/packages/providers')).map(
      name => `ts/packages/providers/${name}/README.md`
    );
    const pythonProviders = (yield* children(root, 'python/providers')).map(
      name => `python/providers/${name}/README.md`
    );
    const exampleReadmes = (yield* walk(root, 'ts/examples')).filter(file =>
      file.endsWith('/README.md')
    );

    return [
      ...(yield* readmeBlocks(root, 'readme-root', [
        'README.md',
        'ts/README.md',
        'python/README.md',
      ])),
      ...(yield* readmeBlocks(
        root,
        'readme-ts-packages',
        yield* existing(root, [...tsPackages, ...tsProviders])
      )),
      ...(yield* readmeBlocks(
        root,
        'readme-python-providers',
        yield* existing(root, pythonProviders)
      )),
      ...(yield* readmeBlocks(root, 'readme-examples', [
        ...exampleReadmes,
        ...(yield* existing(root, ['python/examples/README.md'])),
      ])),
    ];
  });

const installer = (root: string): Collect<Array<Block>> =>
  Effect.gen(function* () {
    const usage = installerUsage(yield* readText(root, 'install.sh'));

    if (usage === null) return [];

    return [
      {
        group: 'install-script',
        path: 'install.sh',
        index: 0,
        line: usage.line,
        heading: 'print_usage',
        tab: null,
        language: 'text',
        info: '',
        kind: 'usage-text',
        code: usage.text,
        docsValidation: null,
        manifest: null,
        importedBy: null,
      } satisfies Block,
    ];
  });

/** Relative imports of a TypeScript or Python example file, resolved against the file list. */
const importsOf = (file: string, code: string, known: ReadonlySet<string>): Array<string> => {
  const directory = file.slice(0, file.lastIndexOf('/'));

  const resolve = (specifier: string): string => {
    const parts = directory.split('/');

    for (const part of specifier.split('/')) {
      if (part === '.' || part === '') continue;

      if (part === '..') parts.pop();
      else parts.push(part);
    }

    return parts.join('/');
  };

  const found: Array<string> = [];

  for (const match of code.matchAll(/(?:from|import)\s*\(?\s*['"](\.{1,2}\/[^'"]+)['"]/g)) {
    const base = resolve(match[1] ?? '').replace(/\.(js|mjs|ts|tsx)$/, '');

    for (const candidate of [`${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}.js`]) {
      if (known.has(candidate)) found.push(candidate);
    }
  }

  for (const match of code.matchAll(/^from\s+\.(\w+)\s+import|^import\s+(\w+)$/gm)) {
    const candidate = `${directory}/${match[1] ?? match[2] ?? ''}.py`;

    if (known.has(candidate) && candidate !== file) found.push(candidate);
  }

  return found;
};

const programs = (root: string, manifest: ReadonlyArray<ManifestEntry>): Collect<Array<Block>> =>
  Effect.gen(function* () {
    const typescript: Array<string> = [];

    for (const name of yield* children(root, 'ts/examples')) {
      const hasSource = yield* existing(root, [`ts/examples/${name}/src`]);

      if (hasSource.length === 0) continue;

      typescript.push(
        ...(yield* walk(root, `ts/examples/${name}/src`)).filter(file =>
          /\.(ts|tsx|mts|js|mjs)$/.test(file)
        )
      );
    }

    const python = (yield* walk(root, 'python/examples')).filter(file => file.endsWith('.py'));

    for (const name of yield* children(root, 'python/providers')) {
      const files = yield* children(root, `python/providers/${name}`).pipe(
        Effect.orElseSucceed(() => [])
      );

      python.push(
        ...files
          .filter(file => file.endsWith('_demo.py'))
          .map(file => `python/providers/${name}/${file}`)
      );
    }

    const files = [...typescript, ...python];
    const known = new Set(files);
    const sources = new Map<string, string>();

    for (const file of files) sources.set(file, yield* readText(root, file));

    const importedBy = new Map<string, string>();

    for (const [file, code] of sources) {
      for (const imported of importsOf(file, code, known)) {
        if (!importedBy.has(imported)) importedBy.set(imported, file);
      }
    }

    const byFile = new Map(manifest.map(entry => [entry.file, entry]));

    return files.map((file): Block => {
      const isPython = file.endsWith('.py');
      const entry = byFile.get(file) ?? null;

      return {
        group: isPython ? 'program-python' : 'program-typescript',
        path: file,
        index: 0,
        line: 1,
        heading: null,
        tab: null,
        language: isPython ? 'python' : 'typescript',
        info: '',
        kind: 'program',
        code: sources.get(file) ?? '',
        docsValidation: null,
        manifest: entry,
        // A manifest entrypoint stays an entrypoint even when another file also imports it.
        importedBy: entry === null ? (importedBy.get(file) ?? null) : null,
      };
    });
  });

const DocsOutput = Schema.Struct({
  blocks: Schema.Array(
    Schema.Struct({
      path: Schema.String,
      line: Schema.Number,
      lang: Schema.String,
      info: Schema.String,
      code: Schema.String,
      tabs: Schema.Array(
        Schema.Struct({
          groupId: Schema.NullOr(Schema.String),
          value: Schema.NullOr(Schema.String),
        })
      ),
      markers: Schema.Array(Schema.String),
      validation: Schema.NullOr(Schema.String),
    })
  ),
  components: Schema.Array(
    Schema.Struct({ path: Schema.String, line: Schema.Number, kind: Schema.NullOr(Schema.String) })
  ),
  frameworkSources: Schema.Array(
    Schema.Struct({
      path: Schema.String,
      file: Schema.String,
      kind: Schema.String,
      code: Schema.String,
    })
  ),
  generatedOperations: Schema.Number,
});

const docsGroup = (path: string): SourceGroup => {
  if (path.startsWith('docs/content/changelog/')) return 'docs-changelog';

  if (path.startsWith('docs/lib/llm-guardrails/')) return 'docs-llm-text';

  if (path.startsWith('docs/content/reference/')) return 'docs-reference';

  if (
    path.startsWith('docs/content/docs/cli/') ||
    path.startsWith('docs/content/docs/agent-setup') ||
    path === 'docs/content/docs/agent-plugins.mdx'
  ) {
    return 'docs-cli-setup';
  }

  return 'docs-guides';
};

/** Fence language for a file extension. */
interface LanguageByExtension {
  readonly [extension: string]: string;
}

const EXTENSION_LANGUAGES: LanguageByExtension = {
  ts: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  mjs: 'javascript',
  py: 'python',
  json: 'json',
  toml: 'toml',
  yaml: 'yaml',
  yml: 'yaml',
  sh: 'bash',
  md: 'text',
};

export interface DocsSurface {
  /** Published components that render examples from another source: `path:line kind`. */
  readonly components: ReadonlyArray<string>;
  /** REST operations whose request examples the API reference generates from OpenAPI. */
  readonly generatedOperations: number;
}

/**
 * Runs docs-blocks.mjs inside the docs checkout. It needs docs/node_modules; when that is
 * missing the failure names the install command the docs workflows use.
 */
const docs = (
  root: string
): Effect.Effect<
  { readonly blocks: Array<Block>; readonly surface: DocsSurface },
  InventoryError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const docsRoot = path.join(root, 'docs');
    const result = yield* run({
      command: 'bun',
      args: [path.join(import.meta.dirname, 'docs-blocks.mjs'), docsRoot],
      env: baseEnv(process.env.HOME ?? docsRoot),
      cwd: docsRoot,
      timeout: '3 minutes',
    }).pipe(Effect.mapError(failure('docs', 'could not start the docs extractor')));

    if (result.exitCode !== 0) {
      return yield* new InventoryError({
        source: 'docs',
        message:
          'the docs extractor failed; if docs/node_modules is missing run ' +
          `\`bun install --frozen-lockfile\` in docs/. stderr: ${result.stderr.slice(-600)}`,
      });
    }

    const output = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(DocsOutput))(
      result.stdout
    ).pipe(Effect.mapError(failure('docs', 'the docs extractor printed an unexpected document')));
    const headings = new Map<string, ReturnType<typeof scanMarkdown>['headings']>();
    const indexes = new Map<string, number>();
    const blocks: Array<Block> = [];

    for (const block of output.blocks) {
      const file = `docs/${block.path}`;

      if (!headings.has(file)) {
        headings.set(
          file,
          file.includes('#') ? [] : scanMarkdown(yield* readText(root, file)).headings
        );
      }

      const index = indexes.get(file) ?? 0;

      indexes.set(file, index + 1);
      const tabs = block.tabs
        .filter(tab => tab.value !== null)
        .map(tab => `${tab.groupId ?? 'tabs'}=${tab.value}`);

      blocks.push({
        group: docsGroup(file),
        path: file,
        index,
        line: block.line,
        heading: headingAt(headings.get(file) ?? [], block.line),
        tab: tabs.length === 0 ? null : tabs.join(' > '),
        language: normalizeLanguage(block.lang),
        info: block.info,
        kind: 'fence',
        code: block.code,
        docsValidation: block.validation,
        manifest: null,
        importedBy: null,
      });
    }

    for (const source of output.frameworkSources) {
      const file = `docs/${source.path}`;
      const extension = source.file.slice(source.file.lastIndexOf('.') + 1).toLowerCase();

      blocks.push({
        group: 'docs-framework-source',
        path: file,
        index: 0,
        line: 1,
        heading: source.kind,
        tab: null,
        language: EXTENSION_LANGUAGES[extension] ?? 'text',
        info: '',
        kind: 'framework-source',
        code: source.code,
        docsValidation: 'framework-source',
        manifest: null,
        importedBy: null,
      });
    }

    return {
      blocks,
      surface: {
        components: output.components.map(
          item => `docs/${item.path}:${item.line} ${item.kind ?? 'component'}`
        ),
        generatedOperations: output.generatedOperations,
      },
    };
  });

/**
 * Text served to LLM readers that is generated at request time by a Next route handler.
 * These are projections of blocks already inventoried from their sources; the route sources
 * are scanned so that a fence added to a hand-written template is not missed.
 */
export const LLM_PROJECTIONS = [
  {
    surface: '/llms.txt',
    generator: 'docs/app/llms.txt/route.ts',
    projects: 'a hand-written routing map of links; it carries no code fence',
    parity: [
      'docs/tests/static/llms-routing.test.ts',
      'docs/tests/integration/llm-endpoints.test.ts',
    ],
  },
  {
    surface: '/llms-index.txt',
    generator: 'docs/app/llms-index.txt/route.ts',
    projects: 'a page-tree walk of titles and links; it carries no code fence',
    parity: [
      'docs/tests/static/llms-index-pointer.test.ts',
      'docs/tests/integration/llm-endpoints.test.ts',
    ],
  },
  {
    surface: '/llms-full.txt',
    generator: 'docs/app/llms-full.txt/route.ts',
    projects:
      'getLLMText(page) over docs, examples, non-v3.0 reference and toolkits: the docs-guides, ' +
      'docs-cli-setup and docs-reference blocks, with Tabs flattened to **Value:** labels',
    parity: [
      'docs/tests/integration/semantic-parity.test.ts',
      'docs/tests/integration/package-install-markdown.test.ts',
      'docs/tests/integration/llm-endpoints.test.ts',
    ],
  },
  {
    surface: '/<page>.md',
    generator: 'docs/app/llms.mdx/[[...slug]]/route.ts',
    projects:
      'getLLMText(page) for one page plus the guardrail text (docs/lib/llm-guardrails) and the ' +
      "handler's own literal fences, both inventoried as the docs-llm-text group; request " +
      'examples of API reference pages are sampled from OpenAPI at request time',
    parity: [
      'docs/tests/integration/semantic-parity.test.ts',
      'docs/tests/integration/markdown-discovery.test.ts',
      'docs/tests/integration/agent-metadata.test.ts',
      'docs/tests/static/markdown-negotiation.test.ts',
    ],
  },
] as const;

export interface ProjectionScan {
  readonly surface: string;
  readonly generator: string;
  /** Fences the handler writes out as fixed string literals; each is inventoried as a block. */
  readonly literalFences: number;
  /** Fences the handler fills at request time, such as request bodies sampled from OpenAPI. */
  readonly computedFences: number;
}

const projections = (
  root: string
): Collect<{ readonly scans: Array<ProjectionScan>; readonly blocks: Array<Block> }> =>
  Effect.gen(function* () {
    const scans: Array<ProjectionScan> = [];
    const blocks: Array<Block> = [];

    for (const projection of LLM_PROJECTIONS) {
      const found = literalFences(yield* readText(root, projection.generator));

      scans.push({
        surface: projection.surface,
        generator: projection.generator,
        literalFences: found.literal.length,
        computedFences: found.computed,
      });

      for (const [index, fence] of found.literal.entries()) {
        blocks.push({
          group: 'docs-llm-text',
          path: projection.generator,
          index,
          line: fence.line,
          heading: projection.surface,
          tab: null,
          language: normalizeLanguage(fence.language),
          info: fence.language,
          kind: 'fence',
          code: fence.code,
          docsValidation: null,
          manifest: null,
          importedBy: null,
        });
      }
    }

    return { scans, blocks };
  });

export interface Collected {
  readonly blocks: ReadonlyArray<Block>;
  readonly manifest: ReadonlyArray<ManifestEntry>;
  readonly docsSurface: DocsSurface;
  readonly projections: ReadonlyArray<ProjectionScan>;
}

/** Reads every source group from the working tree. */
export const collectBlocks: Effect.Effect<
  Collected,
  InventoryError,
  FileSystem.FileSystem | Path.Path | ChildProcessSpawner.ChildProcessSpawner
> = Effect.gen(function* () {
  const root = yield* repoRoot;
  const manifest = yield* readText(root, 'examples-manifest.json').pipe(
    Effect.flatMap(text =>
      Schema.decodeUnknownEffect(Schema.fromJsonString(Manifest))(text).pipe(
        Effect.mapError(failure('examples-manifest.json', 'unexpected manifest shape'))
      )
    )
  );
  const fromDocs = yield* docs(root);
  const fromRoutes = yield* projections(root);

  return {
    blocks: [
      ...(yield* readmes(root)),
      ...(yield* installer(root)),
      ...(yield* programs(root, manifest.entries)),
      ...fromDocs.blocks,
      ...fromRoutes.blocks,
    ],
    manifest: manifest.entries,
    docsSurface: fromDocs.surface,
    projections: fromRoutes.scans,
  };
});

/** Higher in this list wins when identical bytes are classified differently by location. */
const PRECEDENCE: ReadonlyArray<Classification> = [
  'runnable-no-auth',
  'runnable-offline-fixture',
  'shell-cli',
  'api-curl',
  'static-only',
  'shell-install',
  'shell-other',
  'fragment',
  'config-data',
  'output-block',
  'diagram',
  'historical',
  'unclassified',
];

/** Existing repository checks a block falls under. They are named here, not re-run. */
const attributedChecks = (block: Block): Array<string> => {
  const family = ['typescript', 'javascript', 'tsx'].includes(block.language)
    ? 'typescript'
    : block.language;

  if (block.group === 'program-typescript') return ['repo:typecheck:examples'];

  if (block.docsValidation === 'maintained') {
    if (family === 'python') return ['docs:check-python-snippets'];

    if (family === 'typescript') {
      const standalone =
        block.path.endsWith('.md') ||
        block.path.startsWith('docs/api-overviews/') ||
        block.path.startsWith('docs/content/reference/');

      return [standalone ? 'docs:check-typescript-snippets' : 'docs:twoslash-build'];
    }

    if (family === 'bash' && /\bcurl\b/.test(block.code)) return ['docs:check-api-snippets'];
  }

  if (block.docsValidation === 'workspace-checked') {
    return [
      family === 'python' ? 'docs:check-python-snippets --reference' : 'repo:check-docs-reference',
    ];
  }

  return [];
};

const HARD_CODED_USER =
  /(?:create|sessions\.create)\(\s*(?:user_id\s*=\s*)?['"]([^'"]+)['"]|(?:userId|user_id|externalUserId)\s*=\s*['"]([^'"]+)['"]/;

/** Why a runnable example has no run plan yet, from what its code shows. */
const unplannedDetail = (block: Block): string => {
  const reasons: Array<string> = [];

  if (block.manifest?.tier === 'X')
    reasons.push(
      `examples-manifest.json excludes it (${block.manifest.reason ?? 'no reason given'})`
    );

  if (block.manifest?.tier === '3')
    reasons.push('long-running: the manifest passes it at a readiness line and then kills it');

  const user = HARD_CODED_USER.exec(block.code);

  if (user !== null && /\.create\(|sessions\.create|tool_router/.test(block.code)) {
    reasons.push(
      `creates a session for the hard-coded user "${user[1] ?? user[2]}", which a plan must have the proxy replace`
    );
  }

  if (/createInterface|readline|\binput\(/.test(block.code))
    reasons.push('reads a prompt from stdin');

  reasons.push('no behavioral assertion is assigned in src/examples/plan.ts');
  return `unassigned: ${reasons.join('; ')}`;
};

/** The check `typecheck.ts` runs: parse, compile and type-check against published packages. */
export const PUBLISHED_TYPECHECK = 'first-task:published-typecheck';

const CODE_LANGUAGES = ['typescript', 'javascript', 'tsx', 'jsx', 'python'];
const TYPECHECKED: ReadonlyArray<Classification> = [
  'runnable-no-auth',
  'runnable-offline-fixture',
  'static-only',
];

/** Whether the published-dependency type-check covers an entry: complete code, run or not. */
export const isTypechecked = (entry: Pick<Entry, 'classification' | 'language'>): boolean =>
  TYPECHECKED.includes(entry.classification) && CODE_LANGUAGES.includes(entry.language);

const coverageOf = (blocks: ReadonlyArray<Block>, verdict: Verdict): Coverage => {
  const first = blocks[0];
  const checks = new Set(blocks.flatMap(attributedChecks));

  if (
    first !== undefined &&
    isTypechecked({ classification: verdict.classification, language: first.language })
  ) {
    checks.add(PUBLISHED_TYPECHECK);
  }

  const plan = RUN_PLANS.find(candidate =>
    candidate.blocks.some(selector => blocks.some(block => selects(selector, block)))
  );
  const equivalent =
    EQUIVALENTS.find(candidate => blocks.some(block => selects(candidate, block)))?.plan ?? null;

  const done = (live: Coverage['live'], detail: string | null): Coverage => ({
    static: [...checks].sort(),
    live,
    detail,
    equivalent,
  });

  if (first === undefined) return done('none', null);

  if (plan !== undefined) {
    checks.add(PUBLISHED_TYPECHECK);
    return done('executed', plan.id);
  }

  switch (verdict.classification) {
    case 'shell-cli': {
      checks.add('first-task:cli-surface');
      const { liveness, commands } = blockLiveness(first.code);
      const names = [
        ...new Set(
          commands.map(command =>
            command.words
              .slice(0, 3)
              .map(word => (/\s/.test(word) ? '…' : word))
              .join(' ')
          )
        ),
      ].join(', ');

      if (liveness === 'safe') return done('executed', 'cli-literal');

      if (liveness === 'mutates-host')
        return done('excluded', `mutates-host: installs or reconfigures the machine (${names})`);

      return done(
        'blocked',
        `user-key: needs a logged-in CLI, which takes only a user key (${names})`
      );
    }
    case 'shell-install':
      if (first.kind === 'usage-text') {
        checks.add('first-task:installer-help');
        return done('executed', 'installer-help');
      }

      return done('none', null);
    case 'static-only':
      return done('excluded', verdict.reason);
    case 'api-curl':
      return done(
        'excluded',
        'production-url: the request line names https://backend.composio.dev literally'
      );
    case 'runnable-no-auth':
      // Not an exclusion: nothing rules it out, and no plan asserts what it must show yet.
      return done('uncovered', unplannedDetail(first));
    case 'runnable-offline-fixture':
      return done('executed', OFFLINE_DETAIL);
    default:
      return done('none', null);
  }
};

const EXPECTED: Readonly<Record<Classification, string>> = {
  'runnable-no-auth': 'exits 0 against the configured backend with only the project key',
  'runnable-offline-fixture':
    'exits 0 with no request reaching the offline fixture, printing any output it documents',
  'static-only': 'not run: compiles and type-checks only',
  fragment: 'not run alone: type-checks within its named context',
  'output-block': 'none: this is text a reader compares or pastes, not something to run',
  'shell-install': 'the package manager or installer exits 0',
  'shell-cli': "every composio subcommand and flag exists in the binary's --help",
  'shell-other': 'none recorded',
  'api-curl': 'a 2xx JSON response matching the OpenAPI schema for the route',
  'config-data': 'parses as the named format',
  diagram: 'renders',
  historical: 'none: release history',
  unclassified: 'unknown',
};

export interface ClassifiedBlock {
  readonly block: Block;
  readonly sha256: string;
  readonly verdict: Verdict;
}

export interface ManifestReconciliation {
  readonly entries: number;
  readonly byTier: Readonly<Record<string, number>>;
  /** Manifest files that are not example programs on disk. */
  readonly missingFiles: ReadonlyArray<string>;
  /** Example programs no manifest entry names and no other example file imports. */
  readonly entrypointsWithoutEntry: ReadonlyArray<string>;
  /** Example programs without an entry that another example file imports. */
  readonly importedModules: number;
  readonly programFiles: number;
}

export interface Inventory {
  readonly blocks: ReadonlyArray<ClassifiedBlock>;
  readonly entries: ReadonlyArray<Entry>;
  readonly counts: {
    readonly byGroup: Readonly<Record<string, number>>;
    readonly byLanguage: Readonly<Record<string, number>>;
    readonly byClassification: Readonly<Record<string, number>>;
  };
  readonly manifest: ManifestReconciliation;
}

const tally = <A>(
  items: ReadonlyArray<A>,
  key: (item: A) => string,
  seed: ReadonlyArray<string> = []
) => {
  const counts: Record<string, number> = {};

  for (const name of seed) counts[name] = 0;

  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1;

  return counts;
};

/** Classifies every block and merges identical bytes into entries. Pure. */
export const buildInventory = (
  blocks: ReadonlyArray<Block>,
  context: ClassifyContext,
  manifest: ReadonlyArray<ManifestEntry> = []
): Inventory => {
  const classified = blocks.map((block): ClassifiedBlock => ({
    block,
    sha256: sha256Hex(block.code),
    verdict: classify(block, context),
  }));
  const bySha = new Map<string, Array<ClassifiedBlock>>();

  for (const item of classified) {
    const group = bySha.get(item.sha256);

    if (group === undefined) bySha.set(item.sha256, [item]);
    else group.push(item);
  }

  const shas = [...bySha.keys()].sort();

  const idOf = (sha: string): string => {
    for (let length = 12; length < sha.length; length += 4) {
      const prefix = sha.slice(0, length);

      if (shas.filter(other => other.startsWith(prefix)).length === 1) return `ex-${prefix}`;
    }

    return `ex-${sha}`;
  };

  const nextInFile = new Map<string, ClassifiedBlock>();

  for (const item of classified) nextInFile.set(`${item.block.path}#${item.block.index - 1}`, item);

  const entries = shas.map((sha): Entry => {
    const group = bySha.get(sha) ?? [];
    const ranked = [...group].sort(
      (a, b) =>
        PRECEDENCE.indexOf(a.verdict.classification) -
          PRECEDENCE.indexOf(b.verdict.classification) ||
        a.block.path.localeCompare(b.block.path) ||
        a.block.index - b.block.index
    );
    const lead = ranked[0];

    if (lead === undefined) throw new Error(`no block for ${sha}`);

    const sameClass = ranked.filter(
      item => item.verdict.classification === lead.verdict.classification
    );
    const follower = nextInFile.get(`${lead.block.path}#${lead.block.index}`);
    const documentedOutput =
      follower !== undefined &&
      follower.verdict.classification === 'output-block' &&
      lead.verdict.classification !== 'output-block'
        ? `the output documented at ${follower.block.path}:${follower.block.line}`
        : null;
    const plan = RUN_PLANS.find(candidate =>
      candidate.blocks.some(selector => group.some(item => selects(selector, item.block)))
    );
    const locations = [...group]
      .sort((a, b) => a.block.path.localeCompare(b.block.path) || a.block.index - b.block.index)
      .map((item): Location => ({
        group: item.block.group,
        path: item.block.path,
        index: item.block.index,
        line: item.block.line,
        heading: item.block.heading,
        tab: item.block.tab,
      }));

    return {
      id: idOf(sha),
      sha256: sha,
      language: lead.block.language,
      classification: lead.verdict.classification,
      rule: lead.verdict.rule,
      reason: lead.verdict.reason,
      environment: lead.verdict.environment,
      expected: plan?.expected ?? documentedOutput ?? EXPECTED[lead.verdict.classification],
      coverage: coverageOf(
        sameClass.map(item => item.block),
        lead.verdict
      ),
      locations,
      code: lead.block.code,
    };
  });
  const programBlocks = blocks.filter(block => block.kind === 'program');
  const programFiles = new Set(programBlocks.map(block => block.path));

  return {
    blocks: classified,
    entries,
    counts: {
      byGroup: tally(blocks, block => block.group, SOURCE_GROUPS),
      byLanguage: tally(blocks, block => block.language || '(none)'),
      byClassification: tally(entries, entry => entry.classification, CLASSIFICATIONS),
    },
    manifest: {
      entries: manifest.length,
      byTier: tally(manifest, entry => entry.tier),
      missingFiles: manifest.flatMap(entry => (programFiles.has(entry.file) ? [] : [entry.file])),
      entrypointsWithoutEntry: programBlocks.flatMap(block =>
        block.manifest === null && block.importedBy === null ? [block.path] : []
      ),
      importedModules: programBlocks.filter(
        block => block.manifest === null && block.importedBy !== null
      ).length,
      programFiles: programBlocks.length,
    },
  };
};

const TOOLKIT_LIST = 'docs/public/data/toolkits-list.json';
const ToolkitList = Schema.fromJsonString(Schema.Array(Schema.Struct({ slug: Schema.String })));

/** The toolkit slugs the docs site lists, which is the published catalog. */
const knownToolkits: Collect<ReadonlySet<string>> = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fs
    .readFileString(path.join(yield* repoRoot, TOOLKIT_LIST))
    .pipe(Effect.mapError(failure(TOOLKIT_LIST, 'cannot read the toolkit list')));
  const list = yield* Schema.decodeUnknownEffect(ToolkitList)(text).pipe(
    Effect.mapError(failure(TOOLKIT_LIST, 'is not a list of toolkits'))
  );

  return new Set(list.map(toolkit => toolkit.slug.toLowerCase()));
});

/** Collects from the working tree and builds the inventory. */
export const loadInventory = (context: ClassifyContext) =>
  Effect.gen(function* () {
    const collected = yield* collectBlocks;
    const toolkits = context.knownToolkits ?? (yield* knownToolkits);

    return {
      ...collected,
      inventory: buildInventory(
        collected.blocks,
        { ...context, knownToolkits: toolkits },
        collected.manifest
      ),
    };
  });

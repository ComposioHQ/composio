import { Console, Data, Effect, FileSystem, Glob, Option, Path, Schema } from 'effect';
import { Argument, Command } from 'effect/cli';
import ts from 'typescript6';

import { run } from './lib/command';
import { parseJson, readJson } from './lib/files';
import { spawnToFiles } from './lib/platform';
import { runCommand } from './lib/runtime';

export const configFile = '.oxlintrc.readability.json';

const Config = Schema.StructWithRest(
  Schema.Struct({
    ignorePatterns: Schema.Array(Schema.String),
    jsPlugins: Schema.Array(Schema.Struct({ name: Schema.String, specifier: Schema.String })),
  }),
  [Schema.Record(Schema.String, Schema.Unknown)]
);

const PackageManifest = Schema.Struct({
  bin: Schema.Union([Schema.String, Schema.Record(Schema.String, Schema.String)]),
});

const Diagnostic = Schema.Struct({
  filename: Schema.optionalKey(Schema.String),
  code: Schema.optionalKey(Schema.NullOr(Schema.String)),
  message: Schema.String,
  labels: Schema.Array(
    Schema.Struct({
      span: Schema.Struct({
        line: Schema.Number,
        column: Schema.Number,
        offset: Schema.Number,
        length: Schema.Number,
      }),
    })
  ),
});

class ReadabilityError extends Data.TaggedError('ReadabilityError')<{
  readonly message: string;
}> {}

const fail = (message: string) => Effect.fail(new ReadabilityError({ message }));

const toolManifests = {
  oxlint: import.meta.resolve('oxlint/package.json'),
  prettier: import.meta.resolve('prettier/package.json'),
};

const runTool = (tool: keyof typeof toolManifests, args: ReadonlyArray<string>, cwd: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const manifestUrl = toolManifests[tool];
      const manifest = yield* path.fromFileUrl(new URL(manifestUrl));
      const { bin } = yield* readJson(PackageManifest, manifest);
      const entry = typeof bin === 'string' ? bin : bin[tool];

      if (!entry) return yield* fail(`Missing executable in ${tool}/package.json.`);

      const executable = yield* path.fromFileUrl(new URL(entry, manifestUrl));
      const directory = yield* fs.makeTempDirectoryScoped({
        prefix: 'typescript-readability-output-',
      });
      const stdoutPath = path.join(directory, 'stdout');
      const stderrPath = path.join(directory, 'stderr');
      // A Bun child can exit before a large piped report has flushed.
      const exitCode = yield* spawnToFiles(['bun', executable, ...args], {
        cwd,
        stdout: stdoutPath,
        stderr: stderrPath,
      }).pipe(
        Effect.mapError(
          error => new ReadabilityError({ message: `${tool} could not start: ${error.message}` })
        )
      );
      const [stdout, stderr] = yield* Effect.all([
        fs.readFileString(stdoutPath),
        fs.readFileString(stderrPath),
      ]);

      if (exitCode !== 0 && exitCode !== 1) {
        return yield* fail(`${tool} failed: ${stderr || stdout || exitCode}`);
      }

      return { exitCode, stdout, stderr };
    })
  );

export const copyConfig = (source: string, destination: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const config = yield* readJson(Config, source);
    const sourceUrl = yield* path.toFileUrl(source);
    const jsPlugins = yield* Effect.forEach(config.jsPlugins, plugin =>
      Effect.gen(function* () {
        if (path.isAbsolute(plugin.specifier)) return plugin;

        const url = plugin.specifier.startsWith('.')
          ? new URL(plugin.specifier, sourceUrl)
          : new URL(import.meta.resolve(plugin.specifier));
        const specifier = yield* path.fromFileUrl(url);

        return { ...plugin, specifier };
      })
    );

    yield* fs.writeFileString(destination, JSON.stringify({ ...config, jsPlugins }));
  });

export const resolveGitPath = (root: string, file: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;
    const resolved = path.resolveWithin(root, file);

    if (
      Option.isNone(resolved) ||
      file.split('/').some(part => part === '..' || part === '.' || part === '')
    ) {
      return yield* fail(`Invalid Git path for readability check: ${JSON.stringify(file)}.`);
    }

    return resolved.value;
  });

function syntaxIdentity(source: ts.SourceFile, start: number, end: number) {
  let owner: ts.Node | undefined;
  const tokens: string[] = [];

  function findOwner(node: ts.Node) {
    if (node.pos > start || node.end < end) return;

    if (ts.isStatement(node) || ts.isVariableDeclaration(node)) owner = node;

    ts.forEachChild(node, findOwner);
  }

  findOwner(source);

  if (owner) {
    start = owner.getStart(source);
    end = owner.end;
  }

  function visit(node: ts.Node) {
    if (node.end <= start || node.pos >= end || ts.isJSDoc(node)) return;

    if (ts.isParenthesizedExpression(node) || ts.isParenthesizedTypeNode(node)) {
      ts.forEachChild(node, visit);
      return;
    }

    const isSemicolon = node.kind === ts.SyntaxKind.SemicolonToken;
    const isTypeMemberSeparator =
      (isSemicolon || node.kind === ts.SyntaxKind.CommaToken) && ts.isTypeElement(node.parent);

    if (isTypeMemberSeparator) return;

    if (isSemicolon && node.end === end && !ts.isEmptyStatement(node.parent)) return;

    const children = node.getChildren(source);

    if (children.length > 0) {
      const first = children[0];
      const last = children.at(-1);
      const previous = children.at(-2);
      const trailingComma =
        node.kind === ts.SyntaxKind.SyntaxList &&
        last?.kind === ts.SyntaxKind.CommaToken &&
        previous !== undefined &&
        previous.kind !== ts.SyntaxKind.OmittedExpression
          ? last
          : undefined;
      const leadingTypeOperator =
        node.kind === ts.SyntaxKind.SyntaxList &&
        ((first?.kind === ts.SyntaxKind.BarToken && ts.isUnionTypeNode(node.parent)) ||
          (first?.kind === ts.SyntaxKind.AmpersandToken && ts.isIntersectionTypeNode(node.parent)))
          ? first
          : undefined;

      for (const child of children) {
        if (child !== leadingTypeOperator && child !== trailingComma) visit(child);
      }
    } else if (node.getStart(source) < end) {
      tokens.push(ts.isStringLiteral(node) ? JSON.stringify(node.text) : node.getText(source));
    }
  }

  visit(owner ?? source);

  return JSON.stringify(tokens);
}

type Finding = {
  readonly file: string;
  readonly ruleId: string;
  readonly identity: string;
  readonly line: number;
  readonly column: number;
  readonly message: string;
};

const scan = (cwd: string, files: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const result = yield* runTool(
      'oxlint',
      ['--disable-nested-config', '--no-ignore', '-c', configFile, '-f', 'json', '--', ...files],
      cwd
    );
    const { diagnostics } = yield* parseJson(
      Schema.Struct({ diagnostics: Schema.Array(Diagnostic) }),
      result.stdout
    ).pipe(
      Effect.mapError(
        () =>
          new ReadabilityError({
            message:
              result.stderr || `Oxlint returned an invalid JSON report for ${files.length} files.`,
          })
      )
    );

    if (result.exitCode === 1 && diagnostics.length === 0) {
      return yield* fail('Oxlint failed without diagnostics.');
    }

    const decoder = new TextDecoder();
    const findings: Finding[] = [];
    const byFile = Map.groupBy(diagnostics, item => item.filename);

    for (const [file, items] of byFile) {
      if (!file) return yield* fail(items.map(item => item.message).join('\n'));

      const absolutePath = yield* resolveGitPath(cwd, file.replaceAll('\\', '/'));
      const bytes = yield* fs.readFile(absolutePath);
      const text = decoder.decode(bytes);
      const lines = text.replaceAll('\r\n', '\n').split('\n');
      const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);

      for (const item of items) {
        const span = item.labels[0]?.span;
        const line = span?.line ?? 1;
        const ruleId = item.code ?? 'Oxlint';
        const start = span ? decoder.decode(bytes.subarray(0, span.offset)).length : 0;
        const excerpt = span
          ? decoder.decode(bytes.subarray(span.offset, span.offset + span.length))
          : '';
        const identity =
          ruleId.startsWith('stylistic(') || !span
            ? JSON.stringify([
                item.message,
                lines.slice(line - 1, line - 1 + excerpt.split('\n').length),
              ])
            : syntaxIdentity(source, start, start + excerpt.length);

        findings.push({
          file: file.replaceAll('\\', '/'),
          ruleId,
          identity,
          line,
          column: span?.column ?? 1,
          message: item.message,
        });
      }
    }

    return findings;
  });

const scanBase = (base: string, paths: ReadonlyMap<string, string>, cwd: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      if (paths.size === 0) return [];

      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const snapshot = yield* fs.makeTempDirectoryScoped({ prefix: 'typescript-readability-' });
      const files = [...paths.keys()];
      const destinations = yield* Effect.forEach(files, file =>
        resolveGitPath(snapshot, file).pipe(Effect.map(destination => ({ file, destination })))
      );

      yield* copyConfig(path.join(cwd, configFile), path.join(snapshot, configFile));

      for (const { file, destination } of destinations) {
        const contents = yield* run('git', ['cat-file', 'blob', `${base}:${file}`], { cwd });

        yield* fs.makeDirectory(path.dirname(destination), { recursive: true });
        yield* fs.writeFileString(destination, contents);
      }

      const findings = yield* scan(snapshot, files);

      return findings.map(finding => ({
        ...finding,
        file: paths.get(finding.file) ?? finding.file,
      }));
    })
  );

const findingKey = (finding: Finding) =>
  JSON.stringify([finding.file, finding.ruleId, finding.identity]);

const main = Effect.fnUntraced(function* (baseRef: string) {
  const path = yield* Path.Path;
  const cwd = path.resolve('.');
  const base = (yield* run(
    'git',
    ['rev-parse', '--verify', '--end-of-options', `${baseRef}^{commit}`],
    { cwd }
  )).trim();
  const { ignorePatterns } = yield* readJson(Config, path.join(cwd, configFile));
  // `dot` lets wildcards match dot-named folders too, so `**/dist/**` also covers `.x/dist/a.ts`.
  const globs = ignorePatterns.map(pattern => Glob.make(pattern, { dot: true }));

  const ignored = (file: string) => globs.some(glob => Glob.match(glob, file));

  const changed = yield* run(
    'git',
    [
      'diff',
      '--name-status',
      '-z',
      '--find-renames',
      '--diff-filter=AMRT',
      base,
      '--',
      '*.ts',
      '*.tsx',
      '*.mts',
      '*.cts',
    ],
    { cwd }
  );
  const fields = changed.split('\0');
  const files: string[] = [];
  const originalPaths = new Map<string, string>();

  for (let index = 0; index < fields.length - 1;) {
    const status = fields[index++];
    const oldPath = fields[index++];
    const renamed = status?.startsWith('R');
    const file = renamed ? fields[index++] : oldPath;

    if (!status || !file || !oldPath) return yield* fail('Incomplete Git change record.');

    if (ignored(file)) continue;

    yield* resolveGitPath(cwd, file);
    files.push(file);

    if ((renamed || status === 'M') && !ignored(oldPath)) originalPaths.set(oldPath, file);
  }

  if (files.length === 0) {
    yield* Console.log('No changed TypeScript files.');
    return;
  }

  const findings = yield* scan(cwd, files);
  const baseFindings = findings.length > 0 ? yield* scanBase(base, originalPaths, cwd) : [];
  const baseline = Map.groupBy(baseFindings, findingKey);

  let hasNewFindings = false;

  for (const [key, matches] of Map.groupBy(findings, findingKey)) {
    if (matches.length <= (baseline.get(key)?.length ?? 0)) continue;

    hasNewFindings = true;

    if (matches.length > 1) {
      const [{ file, ruleId }] = matches;

      yield* Console.error(
        `A new ${ruleId} finding has ${matches.length} matching locations in ${file}.`
      );
    }

    for (const { file, line, column, ruleId, message } of matches) {
      yield* Console.error(`${file}:${line}:${column}: ${ruleId}: ${message}`);
    }
  }

  const format = yield* runTool('prettier', ['--check', '--', ...files], cwd);

  if (format.exitCode !== 0) yield* Console.error(format.stderr + format.stdout);

  if (hasNewFindings || format.exitCode !== 0)
    return yield* fail('TypeScript readability check failed.');

  yield* Console.log(`TypeScript readability passed for ${files.length} changed files.`);
});

const command = Command.make(
  'check-typescript-readability',
  {
    baseRef: Argument.String('base-ref').pipe(
      Argument.withDescription('The revision to compare changed TypeScript files against.'),
      Argument.withDefault('HEAD')
    ),
  },
  ({ baseRef }) => main(baseRef)
).pipe(
  Command.withDescription(
    'Reject new readability findings in TypeScript files changed since a base.'
  )
);

if (import.meta.main) runCommand(command, { annotate: false, print: 'message' });

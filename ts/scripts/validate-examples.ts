import { Console, Effect, FileSystem, Option, Path } from 'effect';
import { Command } from 'effect/cli';
// TS7 (tsgo) ships no JS compiler API yet
// (see: https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/#the-road-forward).
// Use the TS6 alias for transpileModule for now.
import ts from 'typescript6';
import { exitWithFailure } from '../../scripts/lib/errors';
import { runCommand } from '../../scripts/lib/runtime';

const allowedSourceExtensions = new Set(['.js', '.jsx', '.mjs', '.mts', '.ts', '.tsx', '.json']);

type ValidationIssue = {
  example: string;
  file: string;
  message: string;
};

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

const collectFiles = (
  dir: string
): Effect.Effect<string[], unknown, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const entries = yield* fs.readDirectoryEntries(dir);
    const files: string[] = [];

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);

      files.push(...(entry.type === 'Directory' ? yield* collectFiles(fullPath) : [fullPath]));
    }

    return files;
  });

const packageJsonIssues = (raw: string) => {
  const messages: string[] = [];

  try {
    const pkg = JSON.parse(raw) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
      name?: string;
      private?: boolean;
      scripts?: Record<string, string>;
    };

    if (!pkg.name?.endsWith('-example')) {
      messages.push('Package name should end with "-example"');
    }

    if (pkg.private !== true) {
      messages.push('Examples must be marked private');
    }

    if (!pkg.scripts || (!pkg.scripts.start && !pkg.scripts.dev)) {
      messages.push('Examples must expose a start or dev script');
    }

    const allDeps = {
      ...(pkg.dependencies ?? {}),
      ...(pkg.devDependencies ?? {}),
    };

    if (!Object.keys(allDeps).some(dep => dep.startsWith('@composio/'))) {
      messages.push('Examples must depend on at least one @composio package');
    }
  } catch (error) {
    messages.push(`Invalid package.json: ${errorMessage(error)}`);
  }

  return messages;
};

const tsconfigIssues = (tsconfigPath: string, raw: string) => {
  try {
    const parsed = ts.parseConfigFileTextToJson(tsconfigPath, raw);

    if (parsed.error) {
      const message = ts.flattenDiagnosticMessageText(parsed.error.messageText, '\n');

      return [`Invalid tsconfig.json: ${message}`];
    }

    const config = parsed.config as { include?: string[] } | undefined;

    if (!Array.isArray(config?.include) || config.include.length === 0) {
      return ['tsconfig.json should define a non-empty include array'];
    }
  } catch (error) {
    return [`Invalid tsconfig.json: ${errorMessage(error)}`];
  }

  return [];
};

const sourceFileIssues = (
  filePath: string,
  relativePath: string,
  extension: string,
  sourceText: string
): Array<{ file: string; message: string }> => {
  if (extension === '.json') {
    try {
      JSON.parse(sourceText);
    } catch (error) {
      return [{ file: relativePath, message: `Invalid JSON: ${errorMessage(error)}` }];
    }

    return [];
  }

  const issues: Array<{ file: string; message: string }> = [];
  const isTsFile = ['.ts', '.tsx', '.mts'].includes(extension);
  const scriptKind =
    extension === '.tsx'
      ? ts.ScriptKind.TSX
      : extension === '.jsx'
        ? ts.ScriptKind.JSX
        : extension === '.js'
          ? ts.ScriptKind.JS
          : extension === '.mjs'
            ? ts.ScriptKind.JS
            : ts.ScriptKind.TS;
  const transpiled = ts.transpileModule(sourceText, {
    compilerOptions: {
      allowJs: true,
      module: ts.ModuleKind.ESNext,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: filePath,
    reportDiagnostics: true,
  });

  for (const diagnostic of transpiled.diagnostics ?? []) {
    if (diagnostic.category !== ts.DiagnosticCategory.Error) {
      continue;
    }

    const message = ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
    const location =
      diagnostic.start !== undefined
        ? ts.getLineAndCharacterOfPosition(
            ts.createSourceFile(filePath, sourceText, ts.ScriptTarget.ES2022, true, scriptKind),
            diagnostic.start
          )
        : undefined;
    const formattedLocation = location ? `:${location.line + 1}:${location.character + 1}` : '';

    issues.push({
      file: `${relativePath}${formattedLocation}`,
      message: `Syntax error: ${message}`,
    });
  }

  if (isTsFile && sourceText.trim().length === 0) {
    issues.push({ file: relativePath, message: 'Source file must not be empty' });
  }

  return issues;
};

const main = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const repoRoot = path.resolve('.');
  const examplesRoot = path.join(repoRoot, 'ts', 'examples');
  const issues: ValidationIssue[] = [];

  const addIssue = (example: string, file: string, message: string) => {
    issues.push({ example, file, message });
  };

  const validateExample = (exampleDirName: string) =>
    Effect.gen(function* () {
      const exampleDir = path.join(examplesRoot, exampleDirName);
      const srcDir = path.join(exampleDir, 'src');
      const packageJsonPath = path.join(exampleDir, 'package.json');
      const tsconfigPath = path.join(exampleDir, 'tsconfig.json');

      if (!(yield* fs.exists(packageJsonPath))) {
        addIssue(exampleDirName, packageJsonPath, 'Missing package.json');
      } else {
        for (const message of packageJsonIssues(yield* fs.readFileString(packageJsonPath))) {
          addIssue(exampleDirName, packageJsonPath, message);
        }
      }

      if (!(yield* fs.exists(tsconfigPath))) {
        addIssue(exampleDirName, tsconfigPath, 'Missing tsconfig.json');
      } else {
        for (const message of tsconfigIssues(
          tsconfigPath,
          yield* fs.readFileString(tsconfigPath)
        )) {
          addIssue(exampleDirName, tsconfigPath, message);
        }
      }

      const srcInfo = yield* fs.stat(srcDir).pipe(Effect.option);

      if (Option.isNone(srcInfo) || srcInfo.value.type !== 'Directory') {
        addIssue(exampleDirName, path.relative(repoRoot, srcDir), 'Missing src directory');
        return;
      }

      const sourceFiles = (yield* collectFiles(srcDir)).filter(file =>
        allowedSourceExtensions.has(path.extname(file))
      );

      if (sourceFiles.length === 0) {
        addIssue(exampleDirName, path.relative(repoRoot, srcDir), 'No source files found');
        return;
      }

      for (const filePath of sourceFiles) {
        const relativePath = path.relative(repoRoot, filePath);

        for (const issue of sourceFileIssues(
          filePath,
          relativePath,
          path.extname(filePath),
          yield* fs.readFileString(filePath)
        )) {
          addIssue(exampleDirName, issue.file, issue.message);
        }
      }
    });

  const exampleDirs = (yield* fs.readDirectoryEntries(examplesRoot))
    .filter(entry => entry.type === 'Directory')
    .map(entry => entry.name)
    .sort();

  for (const exampleDirName of exampleDirs) {
    yield* validateExample(exampleDirName);
  }

  if (issues.length > 0) {
    for (const issue of issues) {
      yield* Console.error(`[${issue.example}] ${issue.file}: ${issue.message}`);
    }

    yield* Console.error(`\nExample validation failed with ${issues.length} issue(s).`);
    return yield* exitWithFailure;
  }

  yield* Console.log(`Validated ${exampleDirs.length} example packages.`);
});

const command = Command.make('validate-examples', {}, () => main).pipe(
  Command.withDescription('Validate the TypeScript example packages.')
);

if (import.meta.main) runCommand(command, { annotate: false, print: 'message' });

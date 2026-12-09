import { expect } from 'bun:test';
import { Effect, Path, Stream, String } from 'effect';
import * as BunPath from '@effect/platform-bun/BunPath';
import { ChildProcess, ChildProcessSpawner } from 'effect/process';
import ts from 'typescript';
import {
  buildVirtualFileMap,
  formatDiagnostic,
  patchCompilerHostWithVirtualFiles,
} from 'test/__utils__/virtual-compiler-host';

// The ts.CompilerHost callbacks are synchronous, so the sync Path service
// instance is resolved once up front and passed in as a plain parameter.
const path = Effect.runSync(Effect.provide(Path.Path, BunPath.layer));

interface AssertTypeScriptIsValidInput {
  files: {
    [filename: string]: string;
  };
}

const VALIDATION_TYPE_STUBS = /* typescript */ `
  type Record<K extends keyof any, T> = {
    [P in K]: T;
  };

  declare module "@composio/core" {
    export type TriggerEvent<TPayload> = { payload: TPayload };
  }
`;

/**
 * Asserts that the provided TypeScript code is syntactically and semantically valid.
 */
export function assertTypeScriptIsValid({ files }: AssertTypeScriptIsValidInput) {
  const compilerOptions = {
    noEmit: true,
    strict: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ES2022,
    skipLibCheck: false,
    types: [],
    lib: [],
    jsx: ts.JsxEmit.None,
    isolatedModules: true,
    allowJs: false,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true,
  } satisfies ts.CompilerOptions;

  const virtualFileMap = buildVirtualFileMap(
    Object.entries({
      './__validation-stubs.d.ts': VALIDATION_TYPE_STUBS,
      ...files,
    }),
    compilerOptions.target
  );
  const virtualFileNames = Array.from(virtualFileMap.keys());

  const tsHost = ts.createCompilerHost(compilerOptions);
  patchCompilerHostWithVirtualFiles(tsHost, virtualFileMap, path, 'throw');

  const program = ts.createProgram(virtualFileNames, compilerOptions, tsHost);

  // Check for syntax or semantic errors
  const diagnostics = [...program.getSyntacticDiagnostics(), ...program.getSemanticDiagnostics()];

  // Assert that there are no TypeScript errors
  expect(diagnostics.map(formatDiagnostic)).toEqual([]);
}

type AssertTranspiledTypeScriptIsValidInput = {
  cwd: string;
  testSourceCodePath: string;
};

export function assertTranspiledTypeScriptIsValid({
  cwd,
  testSourceCodePath,
}: AssertTranspiledTypeScriptIsValidInput) {
  return Effect.gen(function* () {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const installCmd = ChildProcess.make('node', [testSourceCodePath], { cwd });
    const handle = yield* spawner.spawn(installCmd);
    const [exitCode, stdout, stderr] = yield* Effect.all(
      [
        // Wait for exit code
        handle.exitCode,
        // Get stdout as lines
        handle.stdout.pipe(
          Stream.decodeText(),
          Stream.runFold(() => String.empty, String.concat)
        ),
        // Get stderr as lines
        handle.stderr.pipe(
          Stream.decodeText(),
          Stream.runFold(() => String.empty, String.concat)
        ),
      ],
      { concurrency: 3 }
    );

    expect(stderr).toBe('');
    expect(Number(exitCode)).toBe(0);

    return stdout;
  }).pipe(Effect.scoped);
}

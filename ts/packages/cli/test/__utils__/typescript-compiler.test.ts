import { describe, expect, it, vi } from 'bun:test';
import * as BunPath from '@effect/platform-bun/BunPath';
import { Effect, Path } from 'effect';
import ts from 'typescript';
import { buildVirtualFileMap, patchCompilerHostWithVirtualFiles } from './virtual-compiler-host';
import { assertTypeScriptIsValid } from './typescript-compiler';

const path = Effect.runSync(Effect.provide(Path.Path, BunPath.layer));

describe('assertTypeScriptIsValid', () => {
  it('[Given] valid TypeScript code [Then] no errors are found', () => {
    const code = /* typescript */ `
      export const id = <T>(x: T): T => x;
    `;

    assertTypeScriptIsValid({ files: { 'index.ts': code } });
  });

  it('[Given] valid TypeScript code with resolvable imports [Then] no errors are found', () => {
    const doubleSource = /* typescript */ `
      import { multiply } from './multiply.ts';

      export const double = (x: number) => multiply(x, 2);
    `;
    const multiplySource = /* typescript */ `
      export const multiply = (x: number, y: number) => x * y;
    `;

    assertTypeScriptIsValid({
      files: { './index.ts': doubleSource, './multiply.ts': multiplySource },
    });
  });

  it('[Given] generated code imports Composio core types [Then] no errors are found', () => {
    const code = /* typescript */ `
      import { type TriggerEvent } from '@composio/core';

      export type Event = TriggerEvent<{ id: string }>;
    `;

    assertTypeScriptIsValid({ files: { 'index.ts': code } });
  });

  it('[Given] invalid TypeScript code [Then] errors are found', () => {
    const code = /* typescript */ `
      export const id<T> = (x: T) => T: x;
    `;

    expect(() => {
      assertTypeScriptIsValid({ files: { 'index.ts': code } });
    }).toThrowError();
  });

  it('[Given] throw fallback [Then] the virtual host does not delegate misses to disk', () => {
    const compilerOptions = {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ES2022,
    } satisfies ts.CompilerOptions;
    const virtualFileMap = buildVirtualFileMap(
      [['index.ts', 'export const ok = true;']],
      compilerOptions.target
    );
    const tsHost = ts.createCompilerHost(compilerOptions);
    const getSourceFile = vi.fn(() => {
      throw new Error('delegated getSourceFile');
    });
    const fileExists = vi.fn(() => {
      throw new Error('delegated fileExists');
    });

    tsHost.getSourceFile = getSourceFile;
    tsHost.fileExists = fileExists;
    patchCompilerHostWithVirtualFiles(tsHost, virtualFileMap, path, 'throw');

    expect(tsHost.fileExists('node_modules/@composio/core/index.d.ts')).toBe(false);
    expect(() =>
      tsHost.getSourceFile('node_modules/@composio/core/index.d.ts', compilerOptions.target)
    ).toThrowError('Unexpected filename node_modules/@composio/core/index.d.ts');
    expect(fileExists).not.toHaveBeenCalled();
    expect(getSourceFile).not.toHaveBeenCalled();
  });
});

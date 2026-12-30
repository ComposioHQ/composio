/**
 * The local files a `composio run` script imports. Each is read, prepared like the script itself, and
 * linked by index, so the engine can compile them all into one program: the interpreter has no
 * module loader of its own.
 */
import { Effect, Option, Result } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import * as Path from 'effect/Path';
import { CommandInputError } from 'src/commands/errors';
import { prepareLocalModule, type PreparedRunProgram } from 'src/commands/run-source-transforms';
import type { LinkedPrograms, LocalModule, ModuleLinks } from 'src/services/run-script/engine';

/** Tried in order after the path as written, as Bun resolves an import without an extension. */
const EXTENSIONS = ['.ts', '.tsx', '.mts', '.js', '.mjs', '.jsx', '.json'];

/** `./file.js` may name `./file.ts`, the way TypeScript spells its imports. */
const TYPESCRIPT_TWINS = new Map([
  ['.js', ['.ts', '.tsx']],
  ['.mjs', ['.mts']],
]);

const importError = (message: string) => new CommandInputError({ command: 'run', message });

const targetPath = (specifier: string, directory: string) =>
  Effect.gen(function* () {
    const path = yield* Path.Path;

    if (specifier.startsWith('file:')) return yield* path.fromFileUrl(new URL(specifier));

    return path.resolve(directory, specifier);
  });

/** The file an import names, when there is one. */
const resolveLocalFile = (specifier: string, directory: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const target = yield* targetPath(specifier, directory);
    const extension = path.extname(target);
    const stem = target.slice(0, target.length - extension.length);
    const candidates = [
      target,
      ...(TYPESCRIPT_TWINS.get(extension) ?? []).map(twin => `${stem}${twin}`),
      ...EXTENSIONS.map(added => `${target}${added}`),
      ...EXTENSIONS.map(added => path.join(target, `index${added}`)),
    ];

    return yield* Effect.findFirst(candidates, candidate =>
      fs.stat(candidate).pipe(
        Effect.map(info => info.type === 'File'),
        Effect.orElseSucceed(() => false)
      )
    );
  });

/**
 * Reads every local file `program` reaches from `directory`. A static import that names no file, or
 * that leads back to a file still being loaded, fails before the script runs; an `import()` that
 * names no file is left for the script to catch.
 */
export const linkLocalModules = (program: PreparedRunProgram, directory: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const indexes = new Map<string, number>();
    const modules: Array<LocalModule> = [];

    const linksOf = (
      importer: PreparedRunProgram,
      from: string,
      loading: ReadonlyArray<string>
    ): Effect.Effect<ModuleLinks, CommandInputError, FileSystem.FileSystem | Path.Path> =>
      Effect.gen(function* () {
        const links: Record<string, number> = {};

        for (const specifier of importer.localImports) {
          const file = yield* resolveLocalFile(specifier, from).pipe(
            Effect.mapError(() => importError(`Cannot import "${specifier}" from ${from}.`))
          );

          if (Option.isNone(file)) {
            return yield* importError(`Cannot import "${specifier}": no such file in ${from}.`);
          }

          if (loading.includes(file.value)) {
            return yield* importError(
              `Circular import: ${[...loading, file.value].join(' -> ')}. composio run cannot load files that import each other.`
            );
          }

          links[specifier] = yield* load(file.value, loading);
        }

        for (const specifier of importer.dynamicImports) {
          const file = yield* resolveLocalFile(specifier, from).pipe(
            Effect.orElseSucceed(() => Option.none<string>())
          );

          if (Option.isSome(file)) links[specifier] = yield* load(file.value, []);
        }

        return links;
      });

    const load = (
      file: string,
      loading: ReadonlyArray<string>
    ): Effect.Effect<number, CommandInputError, FileSystem.FileSystem | Path.Path> =>
      Effect.gen(function* () {
        const known = indexes.get(file);

        if (known !== undefined) return known;

        const index = indexes.size;

        indexes.set(file, index);

        const source = yield* fs
          .readFileString(file, 'utf8')
          .pipe(Effect.mapError(error => importError(`Cannot import ${file}: ${error.message}`)));
        const prepared = yield* Result.match(prepareLocalModule(source, file, index), {
          onSuccess: Effect.succeed,
          onFailure: error => Effect.fail(importError(`Cannot import ${file}: ${String(error)}`)),
        });
        const links = yield* linksOf(prepared, path.dirname(file), [...loading, file]);

        modules[index] = { program: prepared, source, file, links };
        return index;
      });

    const links = yield* linksOf(program, directory, []);

    return { links, modules } satisfies LinkedPrograms;
  });

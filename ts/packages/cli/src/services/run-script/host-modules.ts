/**
 * The file APIs of a `composio run` script: `node:fs`, `node:path`, `node:os`, `node:url` and the
 * file half of `Bun`, as host functions over the real modules.
 *
 * The interpreter copies what crosses its boundary, so a `Stats` or a `Dirent` becomes a plain object
 * with the same methods, and a `BunFile` carries its path (`FILE_KEY`) for the host to open again when
 * the script passes it back.
 */
// eslint-disable-next-line no-restricted-imports -- these are the functions a script calls, outside the Effect runtime
import * as fs from 'node:fs';
// eslint-disable-next-line no-restricted-imports -- these are the functions a script calls, outside the Effect runtime
import * as os from 'node:os';
// eslint-disable-next-line no-restricted-imports -- these are the functions a script calls, outside the Effect runtime
import * as path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Predicate } from 'effect';
import { Host } from 'psychoscript';

/** Names the file a `BunFile` stands for once it has crossed into the script. */
export const FILE_KEY = '__composioFile';

const FS_FUNCTIONS = [
  'access',
  'appendFile',
  'copyFile',
  'cp',
  'lstat',
  'mkdir',
  'mkdtemp',
  'readdir',
  'readFile',
  'realpath',
  'rename',
  'rm',
  'stat',
  'unlink',
  'writeFile',
] as const;

const PATH_FUNCTIONS = [
  'basename',
  'dirname',
  'extname',
  'format',
  'isAbsolute',
  'join',
  'normalize',
  'parse',
  'relative',
  'resolve',
] as const;

const OS_FUNCTIONS = ['homedir', 'hostname', 'platform', 'tmpdir'] as const;

/** What the host functions need from the run they belong to. */
export type HostModulesRun = {
  /** Throws once the script asked to exit, so nothing it does afterwards touches a file. */
  readonly assertLive: () => void;
  /** Keeps the run open until the promise settles. */
  readonly track: <A>(promise: Promise<A>) => Promise<A>;
  /** Turns a script's `Blob`, `File` or `BunFile` back into the host's own. */
  // eslint-disable-next-line anti-slop/no-unknown-returns -- keeps whatever shape the script passed
  readonly revive: (value: unknown) => unknown;
};

// eslint-disable-next-line anti-slop/no-unknown-returns -- each function has its own result
type AnyFunction = (...args: ReadonlyArray<unknown>) => unknown;

/** `source[name]` as a function of whatever the script passed; the real function checks its arguments. */
const functionOf = (source: object, name: string): AnyFunction => {
  const found = Predicate.hasProperty(source, name) ? source[name] : undefined;

  if (!Predicate.isFunction(found)) throw new TypeError(`${name} is not a function`);

  return (...args) => found.apply(source, args);
};

const fileKind = (entry: fs.Stats | fs.Dirent) => ({
  isFile: () => entry.isFile(),
  isDirectory: () => entry.isDirectory(),
  isSymbolicLink: () => entry.isSymbolicLink(),
});

const entryData = (value: unknown) => {
  if (value instanceof fs.Stats) {
    const { size, mode, atimeMs, mtimeMs, ctimeMs, birthtimeMs } = value;
    const { atime, mtime, ctime, birthtime } = value;

    return {
      ...{ size, mode, atimeMs, mtimeMs, ctimeMs, birthtimeMs, atime, mtime, ctime, birthtime },
      ...fileKind(value),
    };
  }

  if (value instanceof fs.Dirent) {
    return { name: value.name, parentPath: value.parentPath, ...fileKind(value) };
  }

  return value;
};

/** A result as data the script can hold: `Stats` and `Dirent` keep their fields and methods. */
const crossing = (value: unknown) =>
  Array.isArray(value) ? value.map(entryData) : entryData(value);

const pathModule = (source: typeof path.posix) => ({
  sep: source.sep,
  delimiter: source.delimiter,
  ...Object.fromEntries(
    PATH_FUNCTIONS.map(name => {
      const call = functionOf(source, name);

      return [name, Host.fn(args => call(...args))];
    })
  ),
});

const bunFile = (file: Bun.BunFile, name: string, { assertLive, track }: HostModulesRun) => {
  const action =
    <A>(run: () => Promise<A>) =>
    () => {
      assertLive();

      return track(run());
    };

  return {
    [FILE_KEY]: name,
    name,
    type: file.type,
    size: file.size,
    lastModified: file.lastModified,
    text: action(() => file.text()),
    json: action(() => file.json()),
    bytes: action(() => file.bytes()),
    arrayBuffer: action(() => file.arrayBuffer()),
    exists: action(() => file.exists()),
    delete: action(() => file.delete()),
  };
};

const filePath = (input: unknown): string => {
  if (input instanceof URL) return fileURLToPath(input);

  if (typeof input === 'string') return input;

  throw new TypeError('Expected a file path or a file: URL.');
};

/** The host globals behind the script's modules, and the names `import` and `require` find them by. */
export const createHostModules = (run: HostModulesRun) => {
  const { assertLive, track, revive } = run;

  const sync = (call: AnyFunction) =>
    Host.fn(args => {
      assertLive();

      return crossing(call(...args));
    });

  const promises = Object.fromEntries(
    FS_FUNCTIONS.map(name => {
      const call = functionOf(fs.promises, name);

      return [
        name,
        Host.fn(
          args => {
            assertLive();

            return track(Promise.resolve(call(...args)).then(crossing));
          },
          { type: 'async' }
        ),
      ];
    })
  );

  return {
    globals: {
      __composioFs: {
        existsSync: sync(functionOf(fs, 'existsSync')),
        ...Object.fromEntries(
          FS_FUNCTIONS.map(name => [`${name}Sync`, sync(functionOf(fs, `${name}Sync`))])
        ),
        promises,
      },
      __composioFsPromises: promises,
      __composioPath: {
        ...pathModule(path),
        posix: pathModule(path.posix),
        win32: pathModule(path.win32),
      },
      __composioOs: {
        EOL: os.EOL,
        ...Object.fromEntries(OS_FUNCTIONS.map(name => [name, sync(functionOf(os, name))])),
      },
      __composioFileUrl: {
        fileURLToPath: Host.fn(([url]) => fileURLToPath(url instanceof URL ? url : String(url))),
        pathToFileURL: Host.fn(([name]) => pathToFileURL(String(name)).href),
      },
      __composioBun: {
        file: Host.fn(([input, options]) => {
          assertLive();

          const name = filePath(input);

          return bunFile(Bun.file(name, options), name, run);
        }),
        write: Host.fn(
          ([destination, data, options]) => {
            assertLive();

            const target = revive(destination);
            const write = functionOf(Bun, 'write');

            return track(
              Promise.resolve(
                write(
                  target instanceof Blob ? target : filePath(target),
                  revive(data),
                  options ?? {}
                )
              )
            );
          },
          { type: 'async' }
        ),
      },
    },
    modules: {
      fs: '__composioFs',
      'fs/promises': '__composioFsPromises',
      path: '__composioPath',
      os: '__composioOs',
      bun: '__composioBun',
    },
  };
};

import process from 'node:process';

/**
 * The hidden first argument that makes the CLI run a `composio run` script instead of a command.
 * The executable is built with `--trim`, so it has no Bun command line to run the script with.
 */
export const RUN_SCRIPT_WORKER_FLAG = '--run-script-worker';

/** `eval` runs inline source; `file` runs the script at a path. */
export type RunScriptMode = 'eval' | 'file';

// `bun --eval` reads TSX, where the generic arrow `<T>(x: T) => x` is a syntax error. TypeScript
// goes first so that it works, and only code that is not valid TypeScript, such as JSX, is TSX.
const inlineLoader = (source: string) =>
  new Bun.Transpiler({ loader: 'ts' }).transform(source).then(
    () => 'ts' as const,
    () => 'tsx' as const
  );

const loadInlineSource = async (moduleId: string, source: string) => {
  const loader = await inlineLoader(source);

  Bun.plugin({
    name: 'composio-run-inline',
    setup: build => {
      build.module(moduleId, () => ({ contents: source, loader }));
    },
  });
  await import(moduleId);
};

/** Run the script named by `argv`: `[runtime, cli, flag, preload, mode, target, ...scriptArgs]`. */
export const runScriptFromArgv = async (argv: ReadonlyArray<string>) => {
  const [preloadPath, mode, target, ...scriptArgs] = argv.slice(3);

  if (preloadPath === undefined || target === undefined || (mode !== 'eval' && mode !== 'file')) {
    throw new Error(`${RUN_SCRIPT_WORKER_FLAG} is used internally by \`composio run\`.`);
  }

  // Inline code is a virtual module in the working directory, so its relative imports resolve there.
  // A script file goes by the path the import below loads it from, with symlinks resolved.
  const entrypoint =
    mode === 'file'
      ? Bun.resolveSync(target, process.cwd())
      : `${process.cwd()}${process.platform === 'win32' ? '\\' : '/'}[eval]`;

  // The script sees the arguments `bun` would give it, not the worker's own.
  const visibleArgv = [process.execPath, ...(mode === 'file' ? [entrypoint] : []), ...scriptArgs];

  process.argv.splice(0, process.argv.length, ...visibleArgv);
  Bun.argv.splice(0, Bun.argv.length, ...visibleArgv);

  // The worker imports the script, so the runtime would still take the CLI for the entry point.
  // `import.meta.main` and `require.main` follow `Bun.main`.
  Reflect.set(Bun, 'main', entrypoint);

  await import(preloadPath);
  await (mode === 'file' ? import(entrypoint) : loadInlineSource(entrypoint, target));
};

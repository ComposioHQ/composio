import process from 'node:process';

/**
 * The hidden first argument that makes the CLI run a `composio run` script instead of a command.
 * The executable is built with `--trim`, so it has no Bun command line to run the script with.
 */
export const RUN_SCRIPT_WORKER_FLAG = '--run-script-worker';

/** `eval` runs inline source; `file` runs the script at a path. */
export type RunScriptMode = 'eval' | 'file';

// A virtual module in the working directory, so relative imports in inline code resolve there.
const loadInlineSource = async (source: string) => {
  const moduleId = `${process.cwd()}${process.platform === 'win32' ? '\\' : '/'}[eval]`;

  Bun.plugin({
    name: 'composio-run-inline',
    setup: build => {
      build.module(moduleId, () => ({ contents: source, loader: 'ts' }));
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

  // The script sees the arguments `bun` would give it, not the worker's own.
  const visibleArgv = [process.execPath, ...(mode === 'file' ? [target] : []), ...scriptArgs];

  process.argv.splice(0, process.argv.length, ...visibleArgv);
  Bun.argv.splice(0, Bun.argv.length, ...visibleArgv);

  await import(preloadPath);
  await (mode === 'file' ? import(target) : loadInlineSource(target));
};

/**
 * The subprocess runner this package runs every published snippet with.
 *
 * It is not part of the examples pipeline: first-task's host variants and its `findings` command
 * start subprocesses the same way, so the one implementation lives in
 * `ts/e2e-tests/first-task/src/process.ts` and is re-exported here. This file is the only
 * place the examples package reaches into first-task for something that is not the suite's
 * configuration, its `Row` record, or its endpoint and scanner services; see the
 * [boundary](../README.md#what-this-package-imports-from-first-task) section of the README.
 */
export * from '../../first-task/src/process';

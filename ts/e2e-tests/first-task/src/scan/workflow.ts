import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect } from 'effect';
import { assertClean } from './index';

const tree = process.argv[2];

if (tree === undefined) throw new Error('Usage: bun src/scan/workflow.ts <directory>');

await Effect.runPromise(assertClean({ tree }).pipe(Effect.provide(BunServices.layer)));

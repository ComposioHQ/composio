/**
 * Runs the fake backend on its own, for poking at the CLI by hand:
 *
 *   bun ts/e2e-tests/cli/fake-backend/src/main.ts
 *
 * Prints the environment to give the binary and logs each request it receives.
 * Pass a path to also write the Dashboard certificate there, for
 * `NODE_EXTRA_CA_CERTS`.
 */

import { Console, Effect, FileSystem, Option } from 'effect';
import { Argument, Command } from 'effect/cli';
import { fromPromise } from '../../../../../scripts/lib/errors';
import { runCommand } from '../../../../../scripts/lib/runtime';
import { startFakeComposio } from './server';

const main = Effect.fnUntraced(function* (certificatePath: Option.Option<string>) {
  const fs = yield* FileSystem.FileSystem;
  const fake = yield* Effect.acquireRelease(fromPromise(startFakeComposio), fake =>
    Effect.promise(fake.close)
  );

  if (Option.isSome(certificatePath)) yield* fs.writeFileString(certificatePath.value, fake.caCert);

  yield* Console.log(
    Object.entries(fake.cliEnv())
      .map(([name, value]) => `${name}=${value}`)
      .join('\n')
  );

  let seen = 0;
  const logNewRequests = Effect.gen(function* () {
    for (const entry of fake.journal.since(seen)) {
      yield* Console.log(
        JSON.stringify({
          role: entry.role,
          request: `${entry.method} ${entry.path}`,
          query: entry.query,
          route: entry.route,
          key: entry.keyClass,
          org: entry.orgId,
          project: entry.project,
          via: entry.projectFrom,
          user: entry.userId,
          status: entry.status,
          body: entry.body,
        })
      );
    }

    seen = fake.journal.mark();
  });

  return yield* Effect.sleep('100 millis').pipe(Effect.andThen(logNewRequests), Effect.forever);
}, Effect.scoped);

const command = Command.make(
  'fake-backend',
  {
    certificatePath: Argument.String('certificate-path').pipe(
      Argument.withDescription(
        'Where to also write the Dashboard certificate, for NODE_EXTRA_CA_CERTS.'
      ),
      Argument.optional
    ),
  },
  ({ certificatePath }) => main(certificatePath)
).pipe(
  Command.withDescription(
    'Run the fake Composio backend, print the environment that points the CLI at it, and log each request it receives.'
  )
);

if (import.meta.main) runCommand(command);

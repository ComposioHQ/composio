// Guards the CLI's Effect platform boundaries: every eslint-disable comment in
// src/ must be a single-line `eslint-disable-next-line` with a `-- reason`
// justification, and must be registered in lint-boundaries.json. The manifest
// pins each rule, justification, and governed next-line target, so adding or
// relocating a disable fails until the manifest is regenerated on purpose (see
// AGENTS.md, "Effect Boundary Policy").
//
// Usage:
//   bun ./scripts/validate-lint-boundaries.ts            # verify (CI)
//   bun ./scripts/validate-lint-boundaries.ts --update   # regenerate manifest
import { Console, Effect, Path, Schema } from 'effect';
import { Command, Flag } from 'effect/cli';
import { exitWithFailure } from '../../../../scripts/lib/errors';
import { readJson, writeJson } from '../../../../scripts/lib/files';
import { runCommand } from '../../../../scripts/lib/runtime';
import {
  collectBoundaryManifest,
  compareBoundaryManifests,
  countBoundarySites,
  type BoundaryManifest,
} from './lint-boundaries';

const BoundaryManifestSchema: Schema.Codec<BoundaryManifest> = Schema.Record(
  Schema.String,
  Schema.mutable(
    Schema.Array(
      Schema.Struct({ rule: Schema.String, reason: Schema.String, target: Schema.String })
    )
  )
);

const main = Effect.fnUntraced(function* (update: boolean) {
  const path = yield* Path.Path;
  const packageRoot = path.resolve(import.meta.dirname, '..');
  const manifestPath = path.join(packageRoot, 'lint-boundaries.json');
  const collected = yield* collectBoundaryManifest(packageRoot, path.join(packageRoot, 'src'));
  const errors = [...collected.errors];
  const found = collected.manifest;

  if (update) {
    if (errors.length > 0) {
      yield* Console.error(errors.join('\n'));
      yield* Console.error('\nFix the malformed disables above before regenerating the manifest.');
      return yield* exitWithFailure;
    }

    yield* writeJson(manifestPath, found);
    yield* Console.log(
      `Wrote ${path.relative(packageRoot, manifestPath)} (${Object.keys(found).length} files).`
    );
    return;
  }

  errors.push(
    ...compareBoundaryManifests(found, yield* readJson(BoundaryManifestSchema, manifestPath))
  );

  if (errors.length > 0) {
    yield* Console.error(errors.join('\n'));
    return yield* exitWithFailure;
  }

  yield* Console.log(
    `lint boundaries OK: ${countBoundarySites(found)} registered disables across ${Object.keys(found).length} files.`
  );
});

const command = Command.make(
  'validate-lint-boundaries',
  {
    update: Flag.Boolean('update').pipe(
      Flag.withDescription('Regenerate lint-boundaries.json from the disables in src/.'),
      Flag.withDefault(false)
    ),
  },
  ({ update }) => main(update)
).pipe(
  Command.withDescription(
    "Check that every eslint-disable in the CLI's src/ is registered in lint-boundaries.json."
  )
);

if (import.meta.main) runCommand(command);

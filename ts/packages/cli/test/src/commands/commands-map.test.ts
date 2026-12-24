import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { describe, expect, it } from 'bun:test';
import { layer } from '@voila.dev/effect-bun-test';
import { Effect, FileSystem, Layer } from 'effect';
import { Command } from 'effect/cli';
import { commandsMapPath, formatCommandsMap, helpSummary } from '../../../scripts/commands-map';

layer(Layer.mergeAll(BunFileSystem.layer, BunPath.layer))('src/commands/COMMANDS.md', it => {
  it.effect('is current (regenerate with `pnpm --filter @composio/cli run commands:map`)', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;

      expect(yield* fs.readFileString(commandsMapPath)).toBe(yield* formatCommandsMap);
    })
  );
});

describe('helpSummary', () => {
  it('keeps a backslash followed by a pipe inside the help summary cell', () => {
    const command = Command.make('example').pipe(
      Command.withDescription(String.raw`Allow \| in <value>.`)
    );
    const escaped = String.raw`Allow \\\| in &lt;value&gt;.`;

    expect(helpSummary(command)).toBe(`“${escaped}”`);
  });
});

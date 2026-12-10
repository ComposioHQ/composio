import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'bun:test';
import { Command } from 'effect/cli';
import { commandsMapPath, formatCommandsMap, helpSummary } from '../../../scripts/commands-map';

describe('src/commands/COMMANDS.md', () => {
  it('is current (regenerate with `pnpm --filter @composio/cli run commands:map`)', async () => {
    expect(await readFile(commandsMapPath, 'utf8')).toBe(await formatCommandsMap());
  });

  it('keeps a backslash followed by a pipe inside the help summary cell', () => {
    const command = Command.make('example').pipe(
      Command.withDescription(String.raw`Allow \| in <value>.`)
    );
    const escaped = String.raw`Allow \\\| in &lt;value&gt;.`;

    expect(helpSummary(command)).toBe(`“${escaped}”`);
  });
});

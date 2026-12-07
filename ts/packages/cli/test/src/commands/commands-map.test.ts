import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'bun:test';
import { commandsMapPath, formatCommandsMap } from '../../../scripts/commands-map';

describe('src/commands/COMMANDS.md', () => {
  it('is current (regenerate with `pnpm --filter @composio/cli run commands:map`)', async () => {
    expect(await readFile(commandsMapPath, 'utf8')).toBe(await formatCommandsMap());
  });
});

import * as installSkillModule from 'src/effects/install-skill';
import { afterEach, mock, vi } from 'bun:test';
import { describe, expect, layer } from '@voila.dev/effect-bun-test';
import { Effect } from 'effect';
import { installSkill } from 'src/effects/install-skill';
import { cli, TestLive } from 'test/__utils__';

await mock.module('src/effects/install-skill', () => ({
  ...installSkillModule,
  installSkill: vi.fn(() => Effect.void),
}));

describe('composio setup skill', () => {
  afterEach(() => vi.clearAllMocks());
  layer(TestLive())(it => {
    it.effect('passes the selected target and optional name to the installer', () =>
      Effect.gen(function* () {
        yield* cli(['setup', 'skill', 'claude']);
        expect(installSkill).toHaveBeenLastCalledWith({ target: 'claude', skillName: undefined });
        yield* cli(['setup', 'skill', 'codex', '--name', 'custom-skill']);
        expect(installSkill).toHaveBeenLastCalledWith({
          target: 'codex',
          skillName: 'custom-skill',
        });
        yield* cli(['setup', 'skill', 'openclaw']);
        expect(installSkill).toHaveBeenLastCalledWith({ target: 'openclaw', skillName: undefined });
      })
    );
    it.effect.each([
      { args: ['setup', 'skill'], error: { _tag: 'MissingArgument', argument: 'target' } },
      {
        args: ['setup', 'skill', 'cursor'],
        error: { _tag: 'InvalidValue', option: 'target', value: 'cursor' },
      },
      {
        args: ['setup', 'skill', 'claude', '--name'],
        error: { _tag: 'InvalidValue', option: 'name' },
      },
    ])('rejects invalid targets and missing names before installation: $args', ({ args, error }) =>
      Effect.gen(function* () {
        const failure = yield* Effect.flip(cli(args));

        expect(failure).toMatchObject({
          _tag: 'ShowHelp',
          commandPath: ['composio', 'setup', 'skill'],
          errors: [error],
        });
        expect(installSkill).not.toHaveBeenCalled();
      })
    );
  });
});

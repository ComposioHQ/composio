import { describe, it } from '@voila.dev/effect-bun-test';
import { deepStrictEqual } from '@voila.dev/effect-bun-test/utils';
import { Config, ConfigProvider, Effect } from 'effect';
import {
  developerOverride,
  flag,
  hasEnvironmentRoot,
  optionalFlag,
  optionalLogLevel,
  optionalString,
  withFallback,
} from 'src/config/env';

const read = <A>(config: Config.Config<A>, env: Record<string, string>) =>
  config.parse(ConfigProvider.fromEnvRecord(env));

describe('config readers', () => {
  it.effect('optionalString trims and treats blank as unset', () =>
    Effect.gen(function* () {
      deepStrictEqual(yield* read(optionalString('X'), {}), undefined);
      deepStrictEqual(yield* read(optionalString('X'), { X: '   ' }), undefined);
      deepStrictEqual(yield* read(optionalString('X'), { X: ' value ' }), 'value');
    })
  );

  it.effect('developerOverride is read outside release builds and unset in them', () =>
    Effect.gen(function* () {
      const env = { X: ' value ' };

      deepStrictEqual(yield* read(developerOverride('X', false), env), 'value');
      deepStrictEqual(yield* read(developerOverride('X', false), {}), undefined);
      deepStrictEqual(yield* read(developerOverride('X', true), env), undefined);
    })
  );

  it.effect('flags are tolerant: blank falls back, off-words disable, anything else enables', () =>
    Effect.gen(function* () {
      const flags = Config.all({
        blank: flag('BLANK', true),
        off: flag('OFF', true),
        typo: flag('TYPO'),
        unset: optionalFlag('UNSET'),
      });

      deepStrictEqual(yield* read(flags, { BLANK: '', OFF: 'No', TYPO: 'maybe' }), {
        blank: true,
        off: false,
        typo: true,
        unset: undefined,
      });
    })
  );

  it.effect(
    'optionalLogLevel matches level names case-insensitively and ignores other values',
    () =>
      Effect.gen(function* () {
        const level = optionalLogLevel('LEVEL');

        deepStrictEqual(yield* read(level, {}), undefined);
        deepStrictEqual(yield* read(level, { LEVEL: 'debug' }), 'Debug');
        deepStrictEqual(yield* read(level, { LEVEL: ' Error ' }), 'Error');
        deepStrictEqual(yield* read(level, { LEVEL: 'verbose' }), undefined);
      })
  );

  it.effect('withFallback replaces only undefined', () =>
    Effect.gen(function* () {
      const value = withFallback(optionalString('X'), 'fallback');

      deepStrictEqual(yield* read(value, {}), 'fallback');
      deepStrictEqual(yield* read(value, { X: ' ' }), 'fallback');
      deepStrictEqual(yield* read(value, { X: 'set' }), 'set');
    })
  );

  it.effect('hasEnvironmentRoot matches a bare root and any underscore-prefixed child', () =>
    Effect.gen(function* () {
      const roots = Config.all({
        codex: hasEnvironmentRoot('CODEX'),
        claude: hasEnvironmentRoot('CLAUDE'),
      });

      deepStrictEqual(yield* read(roots, { CODEX_HOME: '/x', claude_home: '/y' }), {
        codex: true,
        claude: false,
      });
      deepStrictEqual(yield* read(roots, { CLAUDE: '1' }), { codex: false, claude: true });
    })
  );
});

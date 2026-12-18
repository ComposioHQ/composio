import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { ChildProcessSpawner } from 'effect/process';
import { ConfigProvider, Effect, Layer, PlatformError } from 'effect';
import { detectPermissionCallerAgentEffect } from 'src/services/permission-ui';
import { HOST_CONFIG } from 'src/config';
import { hostOnlyEnvConfigProvider } from 'test/__utils__/live-env-config-provider';
import { stubEnv } from 'test/__utils__/test-state';

const loadFlag = (entries: Record<string, string>) =>
  HOST_CONFIG.INTERACTIVE_PERMISSION_UI_DISABLED.pipe(
    Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ env: entries }))
  );

const executorLayer = (spawn: Parameters<typeof ChildProcessSpawner.make>[0]) =>
  Layer.succeed(ChildProcessSpawner.ChildProcessSpawner, ChildProcessSpawner.make(spawn));

// Environment-based detection must resolve before `ps` is ever spawned.
const processTreeMustNotRun = executorLayer(() =>
  Effect.die(new Error('the process tree must not be consulted'))
);

// Spawn failures during the process-tree walk resolve to the default agent.
const processTreeUnavailable = executorLayer(() =>
  Effect.fail(PlatformError.systemError({ _tag: 'NotFound', module: 'Command', method: 'spawn' }))
);

const detectAgent = (
  env: Record<string, string>,
  layer: Layer.Layer<ChildProcessSpawner.ChildProcessSpawner>
) =>
  Effect.gen(function* () {
    const signals = yield* HOST_CONFIG.CALLER_AGENT_SIGNALS.pipe(
      Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ env }))
    );

    return yield* detectPermissionCallerAgentEffect(signals);
  }).pipe(Effect.provide(layer));

describe('permission UI', () => {
  it.effect('disables interactive permission UI in CI and Vitest environments', () =>
    Effect.gen(function* () {
      expect(yield* loadFlag({})).toBe(false);
      expect(yield* loadFlag({ CI: 'true' })).toBe(true);
      expect(yield* loadFlag({ CI: '1' })).toBe(true);
      expect(yield* loadFlag({ CI: 'woohoo' })).toBe(true);
      expect(yield* loadFlag({ CI: 'false' })).toBe(false);
      expect(yield* loadFlag({ CI: '' })).toBe(false);
      expect(yield* loadFlag({ VITEST: 'true' })).toBe(true);
    })
  );

  it.effect(
    'lets COMPOSIO_DISABLE_PERMISSION_UI override environment detection in both directions',
    () =>
      Effect.gen(function* () {
        expect(yield* loadFlag({ COMPOSIO_DISABLE_PERMISSION_UI: '1' })).toBe(true);
        expect(yield* loadFlag({ COMPOSIO_DISABLE_PERMISSION_UI: 'true' })).toBe(true);
        expect(
          yield* loadFlag({ COMPOSIO_DISABLE_PERMISSION_UI: '0', CI: 'true', VITEST: 'true' })
        ).toBe(false);
        expect(yield* loadFlag({ COMPOSIO_DISABLE_PERMISSION_UI: '', CI: 'true' })).toBe(true);
      })
  );

  it.effect('keeps the approval page off under the test host environment outside CI', () =>
    Effect.gen(function* () {
      stubEnv('CI', undefined);
      stubEnv('VITEST', undefined);
      stubEnv('COMPOSIO_DISABLE_PERMISSION_UI', 'false');

      const disabled = yield* HOST_CONFIG.INTERACTIVE_PERMISSION_UI_DISABLED.pipe(
        Effect.provideService(ConfigProvider.ConfigProvider, hostOnlyEnvConfigProvider)
      );

      expect(disabled).toBe(true);
    })
  );

  it.effect('honours explicit caller-agent overrides without consulting the process tree', () =>
    Effect.gen(function* () {
      expect(yield* detectAgent({ COMPOSIO_CALLER_AGENT: 'Claude' }, processTreeMustNotRun)).toBe(
        'claude'
      );
      expect(
        yield* detectAgent({ COMPOSIO_CALLER_AGENT: 'open-claw' }, processTreeMustNotRun)
      ).toBe('openclaw');
      expect(
        yield* detectAgent(
          { COMPOSIO_CALLER_AGENT: 'codex', CLAUDE_CODE: '1' },
          processTreeMustNotRun
        )
      ).toBe('codex');
    })
  );

  it.effect('detects the caller agent from environment prefixes', () =>
    Effect.gen(function* () {
      expect(yield* detectAgent({ OPENCLAW_FUTURE_MARKER: '1' }, processTreeMustNotRun)).toBe(
        'openclaw'
      );
      expect(yield* detectAgent({ CLAUDE_FUTURE_MARKER: 'cli' }, processTreeMustNotRun)).toBe(
        'claude'
      );
      expect(yield* detectAgent({ CODEX_FUTURE_MARKER: '1' }, processTreeMustNotRun)).toBe('codex');
    })
  );

  it.effect(
    'falls back to composio when nothing matches and the process tree cannot be walked',
    () =>
      Effect.gen(function* () {
        expect(yield* detectAgent({}, processTreeUnavailable)).toBe('composio');
      })
  );
});

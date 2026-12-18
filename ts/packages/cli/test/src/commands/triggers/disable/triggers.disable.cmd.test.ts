import assert from 'node:assert/strict';
import { describe, expect, layer } from '@voila.dev/effect-bun-test';
import { isUsageFailure } from 'src/commands/errors';
import { ConfigProvider, Effect, Layer } from 'effect';
import { ComposioToolkitsRepository } from 'src/services/composio-clients';
import { cli, MockConsole, TestLive } from 'test/__utils__';
import { notFoundError } from 'test/__utils__/layers/not-found';
import { exitCodeOf } from 'test/__utils__/exit-code';
import { makeToolkitsRepositoryStub } from 'test/__utils__/services/toolkits-repository-stub';
import {
  DIRECTORY_PROJECT_SCOPE,
  DEFAULT_PROJECT_SCOPE,
  defaultDeveloperProjectAccountData,
  inDeveloperProjectDirectory,
  loginWithoutDeveloperProject,
  OTHER_DEVELOPER_PROJECT,
  OTHER_PROJECT_SCOPE,
  runRecordingRepositoryScopes,
} from 'test/__utils__/layers/developer-project';

const testConfigProvider = ConfigProvider.fromEnv({
  env: { COMPOSIO_USER_API_KEY: 'test_api_key' },
});

const devConfigWithoutProject = {
  baseConfigProvider: testConfigProvider,
  cliUserConfig: { developerDangerousCommandsEnabled: true },
} as const;

const dangerousDevConfig = { ...inDeveloperProjectDirectory, ...devConfigWithoutProject } as const;

describe('CLI: composio dev triggers disable', () => {
  layer(TestLive(dangerousDevConfig))('[Given] disable with ID [Then] disables trigger', it => {
    it.effect('disables trigger successfully', () =>
      Effect.gen(function* () {
        yield* cli(['dev', 'triggers', 'disable', 'trg_123', '--dangerously-allow']);
        const lines = yield* MockConsole.getLines({ stripAnsi: true });
        const output = lines.join('\n');

        expect(output).toContain('disabled');
      })
    );
  });

  layer(TestLive(dangerousDevConfig))(
    '[Given] missing ID for disable [Then] fails with a usage error',
    it => {
      it.effect('raises a CommandInputError naming <id>', () =>
        Effect.gen(function* () {
          const failure = yield* cli(['dev', 'triggers', 'disable', '--dangerously-allow']).pipe(
            Effect.flip
          );

          expect<unknown>(failure).toEqual(
            expect.objectContaining({
              _tag: 'commands/CommandInputError',
              command: 'dev triggers disable',
              option: '<id>',
              message: expect.stringMatching(
                /^Missing required argument: <id>\nTry specifying a trigger ID, e\.g\.:\n> composio dev triggers disable "trg_123"/
              ),
            })
          );
          // The invocation prints the message on stderr, and nothing else.
          assert(isUsageFailure(failure));
          expect(yield* MockConsole.getLines()).toEqual([failure.message]);
        })
      );
    }
  );

  layer(TestLive(dangerousDevConfig))(
    '[Given] disable without --dangerously-allow [Then] fails on that flag',
    it => {
      it.effect('raises a CommandInputError naming --dangerously-allow', () =>
        Effect.gen(function* () {
          const failure = yield* cli(['dev', 'triggers', 'disable', 'trg_123']).pipe(Effect.flip);

          expect<unknown>(failure).toEqual(
            expect.objectContaining({
              _tag: 'commands/CommandInputError',
              option: '--dangerously-allow',
              message: expect.stringContaining('requires explicit acknowledgement'),
            })
          );
        })
      );
    }
  );

  layer(TestLive({ ...inDeveloperProjectDirectory, baseConfigProvider: testConfigProvider }))(
    '[Given] destructive dev commands disabled by config [Then] fails before the flag check',
    it => {
      it.effect('raises a CommandInputError naming the config setting', () =>
        Effect.gen(function* () {
          const failure = yield* cli([
            'dev',
            'triggers',
            'disable',
            'trg_123',
            '--dangerously-allow',
          ]).pipe(Effect.flip);

          expect<unknown>(failure).toEqual(
            expect.objectContaining({
              _tag: 'commands/CommandInputError',
              message: expect.stringContaining('developer.destructive_actions'),
            })
          );
        })
      );
    }
  );

  layer(TestLive(dangerousDevConfig))(
    '[Given] the API rejects the disable [Then] reports the failure and exits 1',
    it => {
      it.effect('prints the fallback message and the status hint', () =>
        Effect.gen(function* () {
          const repository = Layer.succeed(
            ComposioToolkitsRepository,
            makeToolkitsRepositoryStub({
              disableTrigger: () => Effect.fail(notFoundError('Trigger not found')),
            })
          );
          const exit = yield* Effect.exit(
            cli(['dev', 'triggers', 'disable', 'trg_missing', '--dangerously-allow']).pipe(
              Effect.provide(repository)
            )
          );
          const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

          expect(output).toContain('Failed to disable trigger "trg_missing".');
          expect(output).toContain('composio dev triggers status');
          expect(output).not.toContain('Trigger "trg_missing" disabled.');
          expect(exitCodeOf(exit)).toBe(1);
        })
      );
    }
  );
});

// The request goes to the developer project the command resolved, never to the one the backend
// would pick for the key.
describe('CLI: composio dev triggers disable acts on the developer project', () => {
  layer(TestLive(dangerousDevConfig))(it => {
    it.effect.each([
      { given: 'a directory set up for a project', args: [], scope: DIRECTORY_PROJECT_SCOPE },
      {
        given: '--project-name',
        args: ['--project-name', OTHER_DEVELOPER_PROJECT.name],
        scope: OTHER_PROJECT_SCOPE,
      },
    ])('[Given] $given [Then] disables the trigger in that project', ({ args, scope }) =>
      Effect.gen(function* () {
        const { exitCode, calls } = yield* runRecordingRepositoryScopes([
          ...['dev', 'triggers', 'disable', 'trg_123', '--dangerously-allow'],
          ...args,
        ]);

        expect(exitCode).toBe(0);
        expect(calls).toEqual([
          { method: 'disableTrigger', scope: expect.objectContaining(scope) },
        ]);
      })
    );
  });

  layer(
    TestLive({ ...devConfigWithoutProject, accountData: defaultDeveloperProjectAccountData() })
  )(it => {
    it.effect(
      '[Given] a directory set up for no project [Then] acts on the default developer project',
      () =>
        Effect.gen(function* () {
          yield* loginWithoutDeveloperProject;
          const { exitCode, calls } = yield* runRecordingRepositoryScopes([
            'dev',
            'triggers',
            'disable',
            'trg_123',
            '--dangerously-allow',
          ]);

          expect(exitCode).toBe(0);
          expect(calls).toEqual([
            { method: 'disableTrigger', scope: expect.objectContaining(DEFAULT_PROJECT_SCOPE) },
          ]);
        })
    );
  });
});

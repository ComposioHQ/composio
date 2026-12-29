import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { ConfigProvider, Effect } from 'effect';
import { BuildEnv, executableBuildArgs } from '../../../scripts/_shared';

const KEYS_DEFINE = '__COMPOSIO_CLI_CHECK_RELEASE_KEYS__';

const keysDefines = (args: ReadonlyArray<string>) =>
  args.filter(arg => arg.startsWith(`${KEYS_DEFINE}=`));

describe('executableBuildArgs', () => {
  it.effect('no environment variable replaces the release keys of a build', () =>
    Effect.gen(function* () {
      const env = yield* BuildEnv.pipe(
        Effect.provideService(
          ConfigProvider.ConfigProvider,
          ConfigProvider.fromEnv({
            env: {
              RELEASE_TAG: '@composio/cli@0.9.0',
              COMPOSIO_CHECK_RELEASE_KEYS: '# role stable\nnot a key\n',
              [KEYS_DEFINE]: '# role stable\nnot a key\n',
            },
          })
        )
      );

      expect(keysDefines(executableBuildArgs(env, 'dist/composio'))).toEqual([]);
    })
  );

  it('passes the defines its caller names', () => {
    const args = executableBuildArgs(
      { releaseTag: '@composio/cli@0.9.0', posthogProjectApiKey: undefined },
      'dist/composio',
      undefined,
      undefined,
      { [KEYS_DEFINE]: '# role stable\n' }
    );

    expect(keysDefines(args)).toEqual([`${KEYS_DEFINE}=${JSON.stringify('# role stable\n')}`]);
    expect(args[args.indexOf(keysDefines(args)[0] ?? '') - 1]).toBe('--define');
  });
});

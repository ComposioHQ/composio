import * as fs from 'node:fs';
import * as path from 'node:path';
import * as process from 'node:process';
import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { ConfigProvider, Effect } from 'effect';
import { temporaryDirectoryTask } from 'tempy';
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

  it('builds an executable that takes no code or environment from its working directory', () =>
    temporaryDirectoryTask(directory => {
      const inDirectory = (name: string, contents: string) => {
        const target = path.join(directory, name);

        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, contents);
        return target;
      };

      const entrypoint = inDirectory(
        'src/probe.ts',
        'console.log(process.env.FROM_DOTENV ?? "clean");'
      );
      const executable = path.join(directory, 'probe');
      const build = Bun.spawnSync(
        [
          process.execPath,
          ...executableBuildArgs(
            { releaseTag: undefined, posthogProjectApiKey: undefined },
            executable,
            undefined,
            entrypoint
          ),
        ],
        { cwd: path.dirname(entrypoint) }
      );

      expect(build.exitCode).toBe(0);
      inDirectory('repo/bunfig.toml', 'preload = ["./preload.ts"]');
      inDirectory('repo/preload.ts', 'console.log("preloaded");');
      inDirectory('repo/.env', 'FROM_DOTENV=env');
      inDirectory('repo/.env.local', 'FROM_DOTENV=local');
      const run = Bun.spawnSync([executable], { cwd: path.join(directory, 'repo') });

      expect(run.stdout.toString()).toBe('clean\n');
    }));
});

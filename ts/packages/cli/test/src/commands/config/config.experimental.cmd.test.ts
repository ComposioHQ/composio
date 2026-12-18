import * as BunFileSystem from '@effect/platform-bun/BunFileSystem';
import * as BunPath from '@effect/platform-bun/BunPath';
import { describe, expect, it, layer } from '@voila.dev/effect-bun-test';
import { Effect, FileSystem, Layer, Path } from 'effect';
import * as tempy from 'tempy';
import { discoverSkillRoots } from 'src/effects/discover-skill-roots';
import { NodeOs } from 'src/services/node-os';
import { MANAGED_SKILL_NAME, SKILL_METADATA_FILENAME } from 'src/services/skill-manifest';
import { cli, MockConsole, TestLive } from 'test/__utils__';

const TestPlatform = Layer.mergeAll(BunFileSystem.layer, BunPath.layer);

const providePlatform = <A, E>(effect: Effect.Effect<A, E, FileSystem.FileSystem | Path.Path>) =>
  effect.pipe(Effect.provide(TestPlatform));

const expectRootsExactlyOnce = (actual: ReadonlyArray<string>, expected: ReadonlyArray<string>) => {
  expect(actual).toEqual(expected);
  expect(new Set(actual).size).toBe(actual.length);
};

describe('config experimental skill discovery', () => {
  it.effect('discovers only the canonical skill root', () =>
    providePlatform(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = tempy.temporaryDirectory();
        const canonicalRoot = path.join(home, '.agents', 'skills');

        yield* fs.makeDirectory(path.join(canonicalRoot, 'composio-cli'), { recursive: true });

        expectRootsExactlyOnce(yield* discoverSkillRoots(home), [canonicalRoot]);
      })
    )
  );

  it.effect('discovers canonical and real Claude skill copies', () =>
    providePlatform(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = tempy.temporaryDirectory();
        const canonicalRoot = path.join(home, '.agents', 'skills');
        const claudeRoot = path.join(home, '.claude', 'skills');

        yield* fs.makeDirectory(path.join(canonicalRoot, 'composio-cli'), { recursive: true });
        yield* fs.makeDirectory(path.join(claudeRoot, 'composio-cli'), { recursive: true });

        expectRootsExactlyOnce(yield* discoverSkillRoots(home), [canonicalRoot, claudeRoot]);
      })
    )
  );

  it.effect('deduplicates a Claude symlink to the canonical skill', () =>
    providePlatform(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = tempy.temporaryDirectory();
        const canonicalRoot = path.join(home, '.agents', 'skills');
        const canonicalSkill = path.join(canonicalRoot, 'composio-cli');
        const claudeSkill = path.join(home, '.claude', 'skills', 'composio-cli');

        yield* fs.makeDirectory(canonicalSkill, { recursive: true });
        yield* fs.makeDirectory(path.dirname(claudeSkill), { recursive: true });
        yield* fs.symlink(path.relative(path.dirname(claudeSkill), canonicalSkill), claudeSkill);

        expectRootsExactlyOnce(yield* discoverSkillRoots(home), [canonicalRoot]);
      })
    )
  );

  it.effect('ignores a broken Claude symlink and keeps the canonical fallback', () =>
    providePlatform(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = tempy.temporaryDirectory();
        const canonicalRoot = path.join(home, '.agents', 'skills');
        const claudeSkill = path.join(home, '.claude', 'skills', 'composio-cli');

        yield* fs.makeDirectory(path.dirname(claudeSkill), { recursive: true });
        yield* fs.symlink('../missing-composio-cli', claudeSkill);

        expectRootsExactlyOnce(yield* discoverSkillRoots(home), [canonicalRoot]);
      })
    )
  );

  it.effect('uses the canonical fallback when neither skill root exists', () =>
    providePlatform(
      Effect.gen(function* () {
        const path = yield* Path.Path;
        const home = tempy.temporaryDirectory();
        const canonicalRoot = path.join(home, '.agents', 'skills');

        expectRootsExactlyOnce(yield* discoverSkillRoots(home), [canonicalRoot]);
      })
    )
  );

  it.effect('keeps an external symlink target and the canonical fallback once each', () =>
    providePlatform(
      Effect.gen(function* () {
        const fs = yield* FileSystem.FileSystem;
        const path = yield* Path.Path;
        const home = tempy.temporaryDirectory();
        const canonicalRoot = path.join(home, '.agents', 'skills');
        const externalRoot = path.join(home, 'shared-skills');
        const externalSkill = path.join(externalRoot, 'composio-cli');
        const claudeSkill = path.join(home, '.claude', 'skills', 'composio-cli');

        yield* fs.makeDirectory(externalSkill, { recursive: true });
        yield* fs.makeDirectory(path.dirname(claudeSkill), { recursive: true });
        yield* fs.symlink(path.relative(path.dirname(claudeSkill), externalSkill), claudeSkill);

        expectRootsExactlyOnce(yield* discoverSkillRoots(home), [externalRoot, canonicalRoot]);
      })
    )
  );
});

layer(TestLive())('config experimental state validation', it => {
  it.effect('reports an invalid state as a structured domain failure', () =>
    Effect.gen(function* () {
      const failure = yield* cli(['config', 'experimental', 'listen', 'sometimes']).pipe(
        Effect.flip
      );

      expect(failure).toMatchObject({
        _tag: 'commands/CommandInputError',
        option: '<state>',
        message: 'Invalid state "sometimes". Use "on" or "off".',
      });
    })
  );
});

layer(TestLive())('config experimental with a manifest skill', it => {
  it.effect.each([
    { name: 'without a legacy install', hasLegacySkill: false },
    { name: 'with a legacy install', hasLegacySkill: true },
  ])('keeps the manifest skill $name', ({ hasLegacySkill }) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { homedir } = yield* NodeOs;
      const skillRoot = path.join(homedir, '.agents', 'skills');
      const managedSkill = path.join(skillRoot, MANAGED_SKILL_NAME);
      const managedInstructions = '# Published skill\n';
      const legacySkill = path.join(homedir, '.claude', 'skills', 'composio-cli');
      const legacyInstructions = path.join(legacySkill, 'SKILL.md');

      yield* fs.makeDirectory(managedSkill, { recursive: true });
      yield* fs.writeFileString(path.join(managedSkill, 'SKILL.md'), managedInstructions);
      yield* fs.writeFileString(
        path.join(managedSkill, SKILL_METADATA_FILENAME),
        JSON.stringify({
          version: '0.1.0+abcdef1',
          variant: 'control',
          sha256: 'b'.repeat(64),
          installedAt: '2026-12-09T00:00:00.000Z',
        })
      );

      if (hasLegacySkill) {
        yield* fs.makeDirectory(legacySkill, { recursive: true });
        yield* fs.writeFileString(legacyInstructions, '# Legacy skill\n');
      }

      yield* cli(['config', 'experimental', 'listen', 'on']);

      expect(yield* fs.readFileString(path.join(managedSkill, 'SKILL.md'), 'utf8')).toBe(
        managedInstructions
      );

      const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

      expect(output).toContain('The Composio skill refreshes from the published manifest.');

      if (hasLegacySkill) {
        expect(yield* fs.readFileString(legacyInstructions, 'utf8')).toContain('composio listen');
        expect(output).toContain(`Rebuilt skill in ${path.dirname(legacySkill)}`);
      } else {
        expect(output).not.toContain('Rebuilt skill');
      }
    })
  );
});

layer(TestLive())('config experimental with corrupt skill metadata', it => {
  it.effect('rebuilds when the metadata file is corrupt', () =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const { homedir } = yield* NodeOs;
      const skillRoot = path.join(homedir, '.agents', 'skills');
      const managedSkill = path.join(skillRoot, MANAGED_SKILL_NAME);

      yield* fs.makeDirectory(managedSkill, { recursive: true });
      yield* fs.writeFileString(path.join(managedSkill, 'SKILL.md'), '# Stale skill\n');
      yield* fs.writeFileString(path.join(managedSkill, SKILL_METADATA_FILENAME), '{"damaged":');

      yield* cli(['config', 'experimental', 'listen', 'on']);

      expect(yield* fs.readFileString(path.join(managedSkill, 'SKILL.md'), 'utf8')).toContain(
        'composio listen'
      );
      expect(yield* fs.exists(path.join(managedSkill, '.composio-release-tag'))).toBe(true);
      const output = (yield* MockConsole.getLines({ stripAnsi: true })).join('\n');

      expect(output).toContain(`Rebuilt skill in ${skillRoot}`);
      expect(output).not.toContain('The Composio skill refreshes from the published manifest.');
    })
  );
});

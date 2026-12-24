#!/usr/bin/env bun

import { Console, Effect, FileSystem, Path, Schema } from 'effect';
import { Command } from 'effect/cli';
import { exitWithFailure } from '../../scripts/lib/errors';
import { readJson } from '../../scripts/lib/files';
import { runCommand } from '../../scripts/lib/runtime';

// Canonical taxonomy gate. Keep in sync with the skill-routing list in `AGENTS.md`
// and the taxonomy in `GOAL.md`; adding/removing a skill means editing all three.
// This list is used ONLY to assert the on-disk taxonomy — the command scan below
// derives its file set from disk so it cannot drift from this literal.
const expectedSkills = [
  'bug-fixing',
  'cli-command',
  'cli-e2e',
  'cli-release',
  'cli-binary-size',
  'cross-sdk-parity',
  'docs-decisions',
  'docs-page-rewrite',
  'effect-v4',
  'eve',
  'good-docs-audit',
  'good-docs-writing',
  'python-providers',
  'python-release',
  'python-sdk',
  'python-testing',
  'repo-guidance',
  'sdk-release',
  'skill-maintenance',
  'typescript-providers',
  'typescript-sdk',
  'typescript-testing',
  'verify-change',
];

const requiredAgentFiles = [
  'AGENTS.md',
  'docs/AGENTS.md',
  'ts/AGENTS.md',
  'ts/packages/core/AGENTS.md',
  'ts/packages/providers/AGENTS.md',
  'ts/packages/cli/AGENTS.md',
  'ts/e2e-tests/AGENTS.md',
  'python/AGENTS.md',
  'python/providers/AGENTS.md',
];

const Manifest = Schema.Struct({
  scripts: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});
const Frontmatter = Schema.Struct({ name: Schema.String, description: Schema.String });

const ignoredDirs = new Set([
  '.git',
  '.artifacts',
  '.generated',
  'node_modules',
  '.turbo',
  '.ruff_cache',
  '.venv',
  'dist',
  'build',
  // Vendored trees (see AGENTS.md "Generated And Vendored Paths") are read-only
  // third-party snapshots. Their docs legitimately mention other tools'
  // rule-file conventions, so the stale-guidance walk must not police them —
  // only first-party guidance files are in scope. Invariant: every `vendor`
  // directory in this repo is third-party; revisit this skip if a first-party
  // one ever appears.
  // (Keep this comment free of the stalePatterns literals: this file is
  // itself scanned by the walk below.)
  'vendor',
]);

const ignoredFiles = new Set(['GOAL.md', 'PLAN.md', 'HANDOFF.md', 'RELEASE_NOTES.md']);
const textExtensions = new Set([
  '.md',
  '.mdx',
  '.ts',
  '.tsx',
  '.js',
  '.mjs',
  '.cjs',
  '.json',
  '.yml',
  '.yaml',
  '.toml',
]);

const stalePatterns = [
  ['docs', '.claude'].join('/'),
  ['.claude', 'context'].join('/'),
  ['.claude', 'decisions'].join('/'),
  ['.claude', 'guides'].join('/'),
  ['.claude', 'rules'].join('/'),
  ['.Codex', 'rules'].join('/'),
  ['.cursor', 'rules'].join('/'),
  ['', 'workspace', 'zen'].join('/'),
  'CLI' + '.md',
];

const main = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const repoRoot = path.resolve('.');
  const errors: string[] = [];

  const fail = (message: string) => errors.push(message);

  const readManifest = (relativePath: string) =>
    readJson(Manifest, path.join(repoRoot, relativePath));

  const rootScripts = new Set(Object.keys((yield* readManifest('package.json')).scripts ?? {}));
  const docsScripts = new Set(
    Object.keys((yield* readManifest('docs/package.json')).scripts ?? {})
  );
  const makefile = yield* fs.readFileString(path.join(repoRoot, 'python/Makefile'));
  const makeTargets = new Set(
    [...makefile.matchAll(/^([A-Za-z0-9_-]+):/gm)].map(match => match[1])
  );
  const noxfile = yield* fs.readFileString(path.join(repoRoot, 'python/noxfile.py'));
  const noxSessions = new Set(
    [...noxfile.matchAll(/^def ([A-Za-z0-9_]+)\(/gm)].map(match => match[1])
  );

  for (const match of makefile.matchAll(/\bnox\s+-s\s+([A-Za-z0-9_]+)/g)) {
    const session = match[1];

    if (!noxSessions.has(session)) {
      fail(`python/Makefile calls missing nox session "${session}"`);
    }
  }

  const parseFrontmatter = (content: string, relativePath: string) => {
    const match = content.match(/^---\n([\s\S]*?)\n---\n?/);

    if (!match) {
      fail(`${relativePath}: missing YAML frontmatter`);
      return null;
    }

    const data: Record<string, string> = {};

    for (const line of match[1].split('\n')) {
      const keyMatch = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);

      if (!keyMatch) {
        fail(`${relativePath}: unsupported frontmatter line "${line}"`);
        continue;
      }

      data[keyMatch[1]] = keyMatch[2].replace(/^"(.*)"$/, '$1').trim();
    }

    const keys = Object.keys(data).sort();
    const allowed = ['description', 'name'];
    const extra = keys.filter(key => !allowed.includes(key));

    if (extra.length > 0) {
      fail(`${relativePath}: frontmatter has unsupported keys ${extra.join(', ')}`);
    }

    for (const key of allowed) {
      if (!data[key]) {
        fail(`${relativePath}: missing frontmatter key ${key}`);
      }
    }

    return Schema.is(Frontmatter)(data) ? { data } : null;
  };

  const skillsRoot = path.join(repoRoot, '.agents/skills');
  const skillsRootExists = yield* fs.exists(skillsRoot);
  const skillDirNames = skillsRootExists
    ? (yield* fs.readDirectoryEntries(skillsRoot))
        .filter(entry => entry.type === 'Directory')
        .map(entry => entry.name)
    : [];

  if (!skillsRootExists) {
    fail('.agents/skills does not exist');
  } else {
    const actualSkills = [...skillDirNames].sort();
    const expected = [...expectedSkills].sort();

    if (actualSkills.join('\n') !== expected.join('\n')) {
      fail(
        `.agents/skills taxonomy mismatch.\nExpected:\n${expected.join('\n')}\nActual:\n${actualSkills.join('\n')}`
      );
    }

    for (const skillName of actualSkills) {
      const skillDir = path.join(skillsRoot, skillName);
      const skillMd = path.join(skillDir, 'SKILL.md');
      const relativeSkillMd = path.relative(repoRoot, skillMd);

      if (!(yield* fs.exists(skillMd))) {
        fail(`${skillName}: missing SKILL.md`);
        continue;
      }

      const content = yield* fs.readFileString(skillMd);
      const parsed = parseFrontmatter(content, relativeSkillMd);

      if (!parsed) {
        continue;
      }

      if (parsed.data.name !== skillName) {
        fail(`${relativeSkillMd}: name "${parsed.data.name}" must match directory "${skillName}"`);
      }

      if (!/^[a-z0-9-]+$/.test(parsed.data.name)) {
        fail(`${relativeSkillMd}: name must use lowercase letters, digits, and hyphens`);
      }

      if (parsed.data.description.length > 1024) {
        fail(`${relativeSkillMd}: description exceeds 1024 characters`);
      }

      if (!/\bUse\b/.test(parsed.data.description)) {
        fail(`${relativeSkillMd}: description must include trigger boundaries with "Use"`);
      }

      const lineCount = content.split('\n').length;

      if (lineCount > 80) {
        fail(`${relativeSkillMd}: SKILL.md should stay short; found ${lineCount} lines`);
      }

      const referencesDir = path.join(skillDir, 'references');

      if (!(yield* fs.exists(referencesDir))) {
        fail(`${skillName}: missing references directory`);
        continue;
      }

      const referenceEntries = yield* fs.readDirectoryEntries(referencesDir);
      const referenceFiles = referenceEntries.filter(
        entry => entry.type === 'File' && entry.name.endsWith('.md')
      );

      if (referenceFiles.length === 0) {
        fail(`${skillName}: references directory must contain markdown files`);
      }

      for (const entry of referenceEntries) {
        if (entry.type === 'Directory') {
          fail(`${skillName}: references must be first-level files, found directory ${entry.name}`);
        }

        if (entry.type === 'File' && !entry.name.endsWith('.md')) {
          fail(`${skillName}: reference ${entry.name} must be markdown`);
        }
      }

      for (const reference of referenceFiles) {
        const marker = `references/${reference.name}`;

        if (!content.includes(marker)) {
          fail(`${relativeSkillMd}: does not link ${marker}`);
        }
      }
    }
  }

  const claudeSkills = path.join(repoRoot, '.claude/skills');

  if (!(yield* fs.exists(claudeSkills))) {
    fail('.claude/skills is missing');
  } else {
    const stat = yield* fs.lstat(claudeSkills);

    if (stat.type !== 'SymbolicLink') {
      fail('.claude/skills must be a symlink to .agents/skills');
    } else {
      const linkTarget = yield* fs.readLink(claudeSkills);

      if (linkTarget !== '../.agents/skills') {
        fail(`.claude/skills points to ${linkTarget}, expected ../.agents/skills`);
      }
    }
  }

  for (const relativePath of requiredAgentFiles) {
    if (!(yield* fs.exists(path.join(repoRoot, relativePath)))) {
      fail(`missing required nested guidance file ${relativePath}`);
    }
  }

  if (yield* fs.exists(path.join(repoRoot, 'docs', '.claude'))) {
    fail('docs-specific guidance must live under docs/agent-guidance and docs/decisions');
  }

  if (yield* fs.exists(path.join(repoRoot, 'ts/packages/cli', '.cursor'))) {
    fail('CLI Cursor-specific metadata should be retired after migration');
  }

  if (yield* fs.exists(path.join(repoRoot, '.claude', 'rules'))) {
    fail('Claude-only rule files should be migrated into neutral guidance');
  }

  for (const relativePath of ['docs/decisions/README.md', 'docs/agent-guidance/README.md']) {
    if (!(yield* fs.exists(path.join(repoRoot, relativePath)))) {
      fail(`missing ${relativePath}`);
    }
  }

  const walk = (dir: string): Effect.Effect<void, unknown> =>
    Effect.gen(function* () {
      const entries = yield* fs.readDirectoryEntries(dir);

      for (const entry of entries) {
        const absolutePath = path.join(dir, entry.name);
        const relativePath = path.relative(repoRoot, absolutePath);

        if (entry.type === 'Directory') {
          if (ignoredDirs.has(entry.name)) {
            continue;
          }

          yield* walk(absolutePath);
          continue;
        }

        if (entry.type !== 'File' || ignoredFiles.has(relativePath)) {
          continue;
        }

        if (!textExtensions.has(path.extname(entry.name))) {
          continue;
        }

        const text = yield* fs.readFileString(absolutePath);

        for (const pattern of stalePatterns) {
          if (text.includes(pattern)) {
            fail(`${relativePath}: stale guidance reference "${pattern}"`);
          }
        }
      }
    });

  yield* walk(repoRoot);

  const validatePnpmCommands = (relativePath: string, text: string) => {
    const commandLines = text
      .split('\n')
      .map(line => line.trim().replace(/^\$\s+/, ''))
      .filter(line => line.startsWith('pnpm ') || line.startsWith('pnpm run '));

    for (const line of commandLines) {
      const match = line.match(/^pnpm(?:\s+run)?\s+([^\s`]+)/);

      if (!match) {
        continue;
      }

      const command = match[1];

      if (
        command.startsWith('-') ||
        command === 'install' ||
        command === 'exec' ||
        command === 'turbo' ||
        command === 'dlx'
      ) {
        continue;
      }

      if (!rootScripts.has(command)) {
        fail(`${relativePath}: pnpm command "${command}" is not a root package.json script`);
      }
    }
  };

  const validateBunRunCommands = (relativePath: string, text: string) => {
    const commandLines = text
      .split('\n')
      .map(line => line.trim().replace(/^\$\s+/, ''))
      .filter(line => line.startsWith('bun run '));

    for (const line of commandLines) {
      const match = line.match(/^bun\s+run\s+([^\s`]+)/);

      if (!match) {
        continue;
      }

      const command = match[1];

      if (!docsScripts.has(command) && !rootScripts.has(command)) {
        fail(
          `${relativePath}: bun run command "${command}" is not a root or docs package.json script`
        );
      }
    }
  };

  const validateMakeCommands = (relativePath: string, text: string) => {
    const commandLines = text
      .split('\n')
      .map(line => line.trim().replace(/^\$\s+/, ''))
      .filter(line => line.startsWith('make '));

    for (const line of commandLines) {
      const match = line.match(/^make\s+([A-Za-z0-9_-]+)/);

      if (!match) {
        continue;
      }

      const command = match[1];

      if (!makeTargets.has(command)) {
        fail(`${relativePath}: make target "${command}" is not in python/Makefile`);
      }
    }
  };

  const validateNoxCommands = (relativePath: string, text: string) => {
    const commandLines = text
      .split('\n')
      .map(line => line.trim().replace(/^\$\s+/, ''))
      .filter(line => line.startsWith('nox -s '));

    for (const line of commandLines) {
      const match = line.match(/^nox\s+-s\s+([A-Za-z0-9_]+)/);

      if (!match) {
        continue;
      }

      const command = match[1];

      if (!noxSessions.has(command)) {
        fail(`${relativePath}: nox session "${command}" is not in python/noxfile.py`);
      }
    }
  };

  // Derive the command-scan file set from the skills actually on disk so it can never
  // drift from `expectedSkills` (which serves only as the taxonomy gate above).
  const collect = (dir: string): Effect.Effect<string[], unknown> =>
    Effect.gen(function* () {
      const files: string[] = [];

      for (const entry of yield* fs.readDirectoryEntries(dir)) {
        const absolutePath = path.join(dir, entry.name);

        if (entry.type === 'Directory') {
          files.push(...(yield* collect(absolutePath)));
        } else if (entry.type === 'File' && entry.name.endsWith('.md')) {
          files.push(absolutePath);
        }
      }

      return files;
    });

  const skillFiles: string[] = [];

  for (const skillName of skillDirNames) {
    skillFiles.push(...(yield* collect(path.join(skillsRoot, skillName))));
  }

  const commandFiles = [
    ...skillFiles,
    ...requiredAgentFiles.map(relativePath => path.join(repoRoot, relativePath)),
    path.join(repoRoot, 'CONTRIBUTING.md'),
  ];

  for (const absolutePath of commandFiles) {
    if (!(yield* fs.exists(absolutePath))) {
      continue;
    }

    const relativePath = path.relative(repoRoot, absolutePath);
    const text = yield* fs.readFileString(absolutePath);

    validatePnpmCommands(relativePath, text);
    validateBunRunCommands(relativePath, text);
    validateMakeCommands(relativePath, text);
    validateNoxCommands(relativePath, text);
  }

  if (errors.length > 0) {
    yield* Console.error(errors.map(error => `- ${error}`).join('\n'));
    return yield* exitWithFailure;
  }

  yield* Console.log(
    `Validated ${expectedSkills.length} canonical agent skills and guidance invariants.`
  );
});

const command = Command.make('validate-agent-skills', {}, () => main).pipe(
  Command.withDescription('Validate the agent skills and the guidance invariants.')
);

if (import.meta.main) runCommand(command, { annotate: false, print: 'message' });

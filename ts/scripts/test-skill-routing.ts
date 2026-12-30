#!/usr/bin/env bun
// Skill-routing smoke test: a lightweight, deterministic eval that guards against
// SKILL.md description edits silently breaking which skill a task routes to.
//
// For each probe (a representative task plus its distinctive trigger phrases) we
// score every skill by how many of those phrases appear in its description, and
// assert the expected skill is the unique top scorer. This is NOT an LLM eval; it
// catches the common regression: a description loses the terms that made it the
// obvious match, or another skill grows ambiguous overlap. It also fails if a
// skill has no probe, so routing coverage tracks the taxonomy.
//
// Run: bun run validate:skill-routing  (enforced in CI by
// .github/workflows/agent-substrate.yml).

import { Console, Effect, FileSystem, Path } from 'effect';
import { Command } from 'effect/cli';
import { exitWithFailure, fail } from '../../scripts/lib/errors';
import { runCommand } from '../../scripts/lib/runtime';

const readDescription = (skillsRoot: string, skillName: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const content = yield* fs.readFileString(path.join(skillsRoot, skillName, 'SKILL.md'));
    const match = content.match(/^description:\s*(.*)$/m);

    if (!match) {
      return yield* fail(`${skillName}: SKILL.md has no description`);
    }

    return match[1].replace(/^"(.*)"$/, '$1').trim();
  });

// Each probe: a representative task and the distinctive trigger phrases that
// should make `expect` the obvious match. Phrases are matched case-insensitively
// as substrings against the skill description.
const probes = [
  {
    task: 'resume a task in another agent and verify revision-bound evidence',
    expect: 'verify-change',
    terms: [
      'resumable task records',
      'verification profiles',
      'revision-bound receipts',
      'carrying work between coding agents',
    ],
  },
  {
    task: 'reproduce a reported bug, find the root cause, and add a regression test',
    expect: 'bug-fixing',
    terms: ['root-cause', 'reproduction', 'regression test', 'incorrect SDK behavior'],
  },
  {
    task: 'implement a new Effect CLI command and wire it into the command tree',
    expect: 'cli-command',
    terms: ['effect/cli', 'command wiring', 'CLI command UX', 'CLI source edits'],
  },
  {
    task: 'find out why the composio executable is so large and shrink its download',
    expect: 'cli-binary-size',
    terms: ['runtime floor', 'release downloads weigh', '--trim and --aot', 'runtime swap'],
  },
  {
    task: 'write a Docker-based end-to-end test for the composio CLI binary',
    expect: 'cli-e2e',
    terms: ['Docker-based', 'end-to-end tests', 'binary invocation', 'fixture isolation'],
  },
  {
    task: 'promote a tested Composio CLI beta to a stable first-party binary release',
    expect: 'cli-release',
    terms: [
      'first-party Composio CLI binaries',
      'promote-stable',
      'beta-tag selection',
      'failed release recovery',
    ],
  },
  {
    task: 'align TypeScript and Python behavior after a backend API contract change',
    expect: 'cross-sdk-parity',
    terms: ['backend API contract', 'both SDKs', 'generated client pins', 'comparing TS/Python'],
  },
  {
    task: 'record an ADR and update Fumadocs documentation',
    expect: 'docs-decisions',
    terms: ['Fumadocs', 'ADR-style records', 'docs decisions', 'docs review guidance'],
  },
  {
    task: "rewrite a docs page around the reader's primary purpose and improve its section pacing",
    expect: 'docs-page-rewrite',
    terms: ["reader's primary purpose", 'page rewrites', 'section pacing', 'diagram placement'],
  },
  {
    task: 'define a new Context.Service with an explicit layer and a Schema.TaggedErrorClass, and bump the Effect beta pins',
    expect: 'effect-v4',
    terms: [
      'Context.Service',
      'Schema.TaggedErrorClass',
      'vendored effect source',
      'bumping the Effect beta pins',
    ],
  },
  {
    task: 'build or debug a durable backend agent with eve channels and schedules',
    expect: 'eve',
    terms: ['durable backend AI agents', 'eve framework', 'channels', 'schedules'],
  },
  {
    task: 'draft a new guide in the house documentation voice',
    expect: 'good-docs-writing',
    terms: ['writing style guide', 'house documentation voice', 'second-person', "page's purpose"],
  },
  {
    task: 'review a README for sentence clarity and voice violations and report suggested rewrites',
    expect: 'good-docs-audit',
    terms: ['report violations', 'sentence clarity', 'suggested rewrite', 'rule violated'],
  },
  {
    task: 'create a Python provider adapter under python/providers with metadata',
    expect: 'python-providers',
    terms: [
      'python/providers',
      'Python provider adapters',
      'provider metadata',
      'framework-specific dependencies',
    ],
  },
  {
    task: 'publish the Python SDK to PyPI, bump the version and update the client pin',
    expect: 'python-release',
    terms: ['PyPI client pin', 'uv.lock', 'publish verification', 'packaging metadata'],
  },
  {
    task: 'implement Python SDK toolkits, sessions and connected accounts under python/composio',
    expect: 'python-sdk',
    terms: ['python/composio', 'connected accounts', 'Python core runtime', 'shared Python models'],
  },
  {
    task: 'run Python tests with nox, ty, ruff and pytest markers',
    expect: 'python-testing',
    terms: ['pytest markers', 'ty', 'sanity tests', 'Python SDK verification'],
  },
  {
    task: 'request an SDK beta, install the canary from npm, or fix a trusted publisher',
    expect: 'sdk-release',
    terms: ['canary', 'trusted publishing', 'release PRs', 'sdk.release.yml'],
  },
  {
    task: 'navigate the monorepo layout and prepare a PR with a changeset',
    expect: 'repo-guidance',
    terms: ['monorepo', 'repo layout', 'changesets', 'generated-file boundaries'],
  },
  {
    task: 'add or update an Agent Skill SKILL.md frontmatter and references',
    expect: 'skill-maintenance',
    terms: ['SKILL.md frontmatter', 'compatibility symlinks', 'agent skills', 'skill taxonomy'],
  },
  {
    task: 'implement a TypeScript provider package adapter for OpenAI and Anthropic',
    expect: 'typescript-providers',
    terms: [
      'ts/packages/providers',
      'TypeScript provider packages',
      'Claude Agent SDK',
      'framework adapters',
    ],
  },
  {
    task: 'modify @composio/core tool and toolkit behavior and modifiers',
    expect: 'typescript-sdk',
    terms: ['@composio/core', 'modifiers', 'generated SDK surfaces', 'shared TypeScript packages'],
  },
  {
    task: 'run Vitest suites, type checks and lint a TypeScript package',
    expect: 'typescript-testing',
    terms: ['Vitest', 'type checks', 'TypeScript SDK verification', 'runtime E2E tests'],
  },
];

const main = Effect.gen(function* () {
  const skillsRoot = (yield* Path.Path).resolve('.agents/skills');
  const skillNames = (yield* (yield* FileSystem.FileSystem).readDirectoryEntries(skillsRoot))
    .filter(entry => entry.type === 'Directory')
    .map(entry => entry.name)
    .sort();
  const descriptions = new Map<string, string>();

  for (const name of skillNames) {
    descriptions.set(name, (yield* readDescription(skillsRoot, name)).toLowerCase());
  }

  const failures: string[] = [];
  // Coverage: every skill must have at least one probe so routing tracks the taxonomy.
  const covered = new Set(probes.map(probe => probe.expect));

  for (const name of skillNames) {
    if (!covered.has(name)) {
      failures.push(`skill "${name}" has no routing probe; add one to test-skill-routing.ts`);
    }
  }

  for (const probe of probes) {
    if (!descriptions.has(probe.expect)) {
      failures.push(`probe "${probe.task}": expected skill "${probe.expect}" does not exist`);
      continue;
    }

    const scores = [...descriptions].map(([name, description]) => {
      const score = probe.terms.reduce(
        (total, term) => total + (description.includes(term.toLowerCase()) ? 1 : 0),
        0
      );

      return { name, score };
    });
    const maxScore = Math.max(...scores.map(entry => entry.score));
    const winners = scores.filter(entry => entry.score === maxScore).map(entry => entry.name);
    const expectScore = scores.find(entry => entry.name === probe.expect)?.score ?? 0;

    if (expectScore === 0) {
      failures.push(
        `probe "${probe.task}": expected "${probe.expect}" matched none of its trigger phrases (description drifted?)`
      );
    } else if (winners.length !== 1 || winners[0] !== probe.expect) {
      const top = scores
        .filter(entry => entry.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, 4)
        .map(entry => `${entry.name}=${entry.score}`)
        .join(', ');

      failures.push(
        `probe "${probe.task}": expected unique winner "${probe.expect}" (score ${expectScore}) but top was [${top}]`
      );
    }
  }

  if (failures.length > 0) {
    yield* Console.error('Skill-routing smoke test failed:');
    yield* Console.error(failures.map(failure => `- ${failure}`).join('\n'));
    return yield* exitWithFailure;
  }

  yield* Console.log(
    `Skill-routing smoke test passed (${probes.length} probes over ${skillNames.length} skills).`
  );
});

const command = Command.make('test-skill-routing', {}, () => main).pipe(
  Command.withDescription('Check that each routing probe selects its expected skill.')
);

if (import.meta.main) runCommand(command, { annotate: false, print: 'message' });

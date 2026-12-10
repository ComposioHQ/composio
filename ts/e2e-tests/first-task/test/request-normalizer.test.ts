/**
 * The host normalization (`src/llm/normalize.ts`): two runs of one host variant send requests
 * that differ in the variant's paths, the date, the local time and a conversation ID, and they
 * must reach the same turn key; a recorded answer must come back with the replay's own paths;
 * and a fixture file is only ever replayed with the normalization it was keyed with. The
 * request shapes are the four hosts' as AIMock reduces them, with what a keyless run of each
 * host showed to differ between two clean homes.
 */
import { describe, expect, test } from 'bun:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as BunServices from '@effect/platform-bun/BunServices';
import { Effect } from 'effect';
import { startReplay, turnKeyOf } from '../src/llm/aimock';
import {
  HOST_NORMALIZATION,
  hostNormalizer,
  mapStrings,
  pathSlug,
  PLACEHOLDERS,
  type HostNormalizer,
} from '../src/llm/normalize';
import { unkeyedToolResultsNote } from '../src/run/host-recording';

const PACKAGE = '/Users/dev/composio/ts/e2e-tests/first-task';
const HOME = '/Users/dev';
const HOST_INSTALL = '/Users/dev/.local/share/mise/installs/pi/1.6.1';

/** What differs between two runs of one variant. */
interface Run {
  readonly root: string;
  readonly outside: string;
  readonly date: string;
  readonly time: string;
  readonly conversation: string;
}

const runs: readonly [Run, Run] = [
  {
    root: `${PACKAGE}/.cache/hosts/claude-plugin-haiku-5.5/run-a1B2c3`,
    outside: '/private/tmp/first-task-Qw3rTy',
    date: '2026-12-03',
    time: '2026-12-03T23:59:58.120+01:00',
    conversation: '0f8fad5b-d9cb-469f-a165-70867728950e',
  },
  {
    root: `${PACKAGE}/.cache/hosts/claude-plugin-haiku-5.5/run-Zx9Yw8`,
    outside: '/private/tmp/first-task-As5dFg',
    date: '2026-12-04',
    time: '2026-12-04T09:01:02Z',
    conversation: '7c9e6679-7425-40de-944b-e07fc1f90ae7',
  },
];

const normalizerOf = (run: Run): HostNormalizer => {
  const normalizer = hostNormalizer({ packageRoot: PACKAGE, home: HOME });

  normalizer.layout({ root: run.root, work: `${run.outside}/work` });
  normalizer.hostBinary(`${HOST_INSTALL}/pi`);
  return normalizer;
};

type Message = { readonly role: string; readonly content: unknown; readonly tool_call_id?: string };

/** Each host's request at its first tool round, as AIMock reduces it to Chat Completions form. */
const shapes: Readonly<Record<string, (run: Run) => ReadonlyArray<Message>>> = {
  claude: run => [
    {
      role: 'system',
      content: [
        { type: 'text', text: "You are Claude Code, Anthropic's official CLI for Claude." },
        {
          type: 'text',
          text: `Working directory: ${run.outside}/work\nIs directory a git repo: No\nToday's date is ${run.date}.`,
        },
      ],
    },
    {
      role: 'user',
      content: [
        {
          type: 'text',
          text: `<system-reminder>Memory lives in ${run.root}/home/.claude/projects/${pathSlug(`${run.outside}/work`)}/memory</system-reminder>\nUse Composio to fetch Hacker News item 8863.`,
        },
      ],
    },
    { role: 'assistant', content: null },
    {
      role: 'tool',
      tool_call_id: 'toolu_01',
      content: `Listed ${run.outside}/work: (empty)`,
    },
  ],
  codex: run => [
    {
      role: 'system',
      content: `You are Codex.\n<environment_context>\n  <cwd>${run.outside}/work</cwd>\n  <current_date>${run.date}</current_date>\n</environment_context>`,
    },
    {
      role: 'user',
      content: `<environment_context><cwd>${run.outside}/work</cwd><shell>zsh</shell></environment_context>\nUse Composio to fetch Hacker News item 8863.`,
    },
    { role: 'assistant', content: null },
    { role: 'tool', tool_call_id: 'call_01', content: `zsh: cd ${run.outside}/work: ok` },
  ],
  pi: run => [
    {
      role: 'system',
      content: `You are a coding assistant running inside pi.\n- Main documentation: ${HOST_INSTALL}/README.md\n<cwd>\n${run.outside}/work\n</cwd>`,
    },
    {
      role: 'user',
      content: [{ type: 'text', text: 'Use Composio to fetch Hacker News item 8863.' }],
    },
    { role: 'assistant', content: null },
    { role: 'tool', tool_call_id: 'call_01', content: `${run.root}/home/.composio/org` },
  ],
  agy: run => [
    {
      role: 'system',
      content: `You are Antigravity.\nConversation ID: ${run.conversation}\nWorkspace: ${run.outside}/work\nTemporary files: ${run.outside}/tmp\nArtifact Directory Path: ${run.root}/home/.gemini/antigravity-cli/brain/${run.conversation}`,
    },
    {
      role: 'user',
      content: `The current local time is: ${run.time}.\nUse Composio to fetch Hacker News item 8863.`,
    },
    { role: 'assistant', content: null },
    { role: 'tool', tool_call_id: 'call_01', content: `wrote ${run.outside}/tmp/out.json` },
  ],
};

describe('the host normalization of a turn key', () => {
  test.each(Object.keys(shapes))('two runs of a %s variant reach the same key', host => {
    const shape = shapes[host];

    if (shape === undefined) throw new Error(host);

    const [first, second] = runs.map(run => ({
      run,
      request: { model: 'm', messages: shape(run) },
    }));

    if (first === undefined || second === undefined) throw new Error('two runs');

    // As sent, the requests differ: without the normalization the turn is not found again.
    expect(turnKeyOf(first.request)).not.toEqual(turnKeyOf(second.request));
    const firstKey = turnKeyOf(first.request, normalizerOf(first.run).key);

    expect(firstKey).toEqual(turnKeyOf(second.request, normalizerOf(second.run).key));
    expect(firstKey.systemSha256).not.toBeNull();
    expect(firstKey.toolResultsSha256).not.toBeNull();
  });

  test('a changed prompt, tool result or system text still changes the key', () => {
    const [run] = runs;

    const key = (messages: ReadonlyArray<Message>) =>
      turnKeyOf({ model: 'm', messages }, normalizerOf(run).key);

    const pi = shapes.pi;

    if (pi === undefined) throw new Error('pi');

    const base = pi(run);

    const changed = (index: number, content: string) =>
      base.map((message, at) => (at === index ? { ...message, content } : message));

    expect(key(changed(1, 'Use Composio to fetch Hacker News item 8864.'))).not.toEqual(key(base));
    expect(key(changed(3, 'another result'))).not.toEqual(key(base));
    expect(key(changed(0, 'You are someone else.'))).not.toEqual(key(base));
  });

  test('a host turn is keyed on the tool call it answers, not on what the shell printed', () => {
    const [run] = runs;
    const normalizer = normalizerOf(run);

    const key = (messages: ReadonlyArray<Message>) =>
      turnKeyOf({ model: 'm', messages }, normalizer.key, normalizer.toolResultKey);

    const pi = shapes.pi;

    if (pi === undefined) throw new Error('pi');

    const base = pi(run);

    const changed = (index: number, patch: Partial<Message>) =>
      base.map((message, at) => (at === index ? ({ ...message, ...patch } as Message) : message));

    expect(base[3]?.role).toBe('tool');
    expect(key(changed(3, { content: 'drwxr-xr-x  17 user  staff  544 Dec  4 19:22 .' }))).toEqual(
      key(base)
    );
    expect(key(changed(3, { tool_call_id: 'another-call' } as Partial<Message>))).not.toEqual(
      key(base)
    );
    expect(
      key(changed(1, { content: 'Use Composio to fetch Hacker News item 8864.' }))
    ).not.toEqual(key(base));
  });

  test('a changed tool result still hits the recorded answer, and the row says so', () => {
    const [run] = runs;
    const pi = shapes.pi;

    if (pi === undefined) throw new Error('pi');

    const base = pi(run);
    const changed = base.map((message, at) =>
      at === 3 ? { ...message, content: 'completely different output' } : message
    );

    const keyWith = (normalizer: HostNormalizer, messages: ReadonlyArray<Message>) =>
      turnKeyOf({ model: 'm', messages }, normalizer.key, normalizer.toolResultKey);

    /** One normalizer per request, as one replay has: the tally is what that turn dropped. */
    const tallyOf = (messages: ReadonlyArray<Message>, of: Run = run) => {
      const normalizer = normalizerOf(of);

      keyWith(normalizer, messages);
      return normalizer.unkeyedToolResults();
    };

    // The design, unchanged: tool output is not part of a host turn key, so the recorded answer
    // is served whatever the tool returned.
    expect(keyWith(normalizerOf(run), changed)).toEqual(keyWith(normalizerOf(run), base));
    // The consequence is now visible: the results the key dropped, and a digest of them.
    const recorded = tallyOf(base);
    const replayed = tallyOf(changed);

    expect(recorded.count).toBe(1);
    expect(recorded.digest).toMatch(/^sha256:[0-9a-f]{64}$/);
    expect(replayed.count).toBe(1);
    expect(replayed.digest).not.toBe(recorded.digest);
    expect(unkeyedToolResultsNote(recorded)).toContain('a host turn key drops tool output');
    expect(unkeyedToolResultsNote(recorded)).toContain(recorded.digest);
    expect(unkeyedToolResultsNote(replayed)).not.toBe(unkeyedToolResultsNote(recorded));
    // Two runs of one variant report the same digest, variant paths replaced by placeholders.
    const other = runs[1];

    if (other === undefined) throw new Error('two runs');

    expect(tallyOf(shapes.pi?.(other) ?? [], other)).toEqual(recorded);
  });

  test('without a normalization a key is exactly the one hashed as sent', () => {
    const [run] = runs;
    const pi = shapes.pi;

    if (pi === undefined) throw new Error('pi');

    const request = { model: 'm', messages: pi(run) };

    expect(turnKeyOf(request, text => text)).toEqual(turnKeyOf(request));
  });
});

describe('the paths a bundle stores and a replay serves', () => {
  const [recording, replaying] = runs;

  test('portable replaces every path of the variant, as written and as a slug, nested roots first', () => {
    const normalizer = normalizerOf(recording);
    const text = [
      `cd ${recording.outside}/work && ls`,
      `cat /tmp/${recording.outside.split('/').at(-1)}/work/a`,
      `${recording.root}/home/.claude/projects/${pathSlug(`${recording.outside}/work`)}/x`,
      `${HOST_INSTALL}/README.md`,
      `${PACKAGE}/README.md`,
      `${HOME}/.zshrc`,
    ].join('\n');

    expect(normalizer.portable(text).split('\n')).toEqual([
      `cd ${PLACEHOLDERS.variantOutside}/work && ls`,
      `cat ${PLACEHOLDERS.variantOutside}/work/a`,
      `${PLACEHOLDERS.variantRoot}/home/.claude/projects/<cell:outside-slug>-work/x`,
      `${PLACEHOLDERS.hostInstall}/README.md`,
      `${PLACEHOLDERS.packageRoot}/README.md`,
      `${PLACEHOLDERS.home}/.zshrc`,
    ]);
    // Dates are part of what a key ignores, never of what is stored.
    expect(normalizer.portable(`Today's date is ${recording.date}.`)).toBe(
      `Today's date is ${recording.date}.`
    );
    expect(normalizer.key(`Today's date is ${recording.date}.`)).toBe(
      `Today's date is ${PLACEHOLDERS.date}.`
    );
  });

  test("local puts the replaying variant's own paths back, the real ones", () => {
    const stored = normalizerOf(recording).portable(
      `cd ${recording.outside}/work && cat /tmp/${recording.outside.split('/').at(-1)}/x ${pathSlug(recording.root)}`
    );

    expect(normalizerOf(replaying).local(stored)).toBe(
      `cd ${replaying.outside}/work && cat ${replaying.outside}/x ${pathSlug(replaying.root)}`
    );
  });

  test('mapStrings reaches every string of a value, and only strings', () => {
    const normalizer = normalizerOf(recording);
    const value = {
      toolCalls: [
        { name: 'bash', arguments: JSON.stringify({ command: `ls ${recording.outside}` }) },
      ],
      usage: { prompt_tokens: 3 },
      done: true,
      none: null,
    };

    expect(mapStrings(value, normalizer.portable)).toEqual({
      toolCalls: [
        {
          name: 'bash',
          arguments: JSON.stringify({ command: `ls ${PLACEHOLDERS.variantOutside}` }),
        },
      ],
      usage: { prompt_tokens: 3 },
      done: true,
      none: null,
    });
  });
});

describe('a fixture file and the normalization it was keyed with', () => {
  const fixtureDir = (normalization: string | undefined): string => {
    const dir = mkdtempSync(join(tmpdir(), 'first-task-normalizer-'));

    writeFileSync(
      join(dir, 'recording.json'),
      JSON.stringify({
        ...(normalization === undefined ? {} : { normalization }),
        fixtures: [{ match: { model: 'm', turnIndex: 0 }, response: { content: 'hi' } }],
      })
    );
    return dir;
  };

  const load = (dir: string, normalizer?: HostNormalizer) =>
    Effect.runPromise(
      startReplay({ fixturesDir: dir, ...(normalizer === undefined ? {} : { normalizer }) }).pipe(
        Effect.as('loaded'),
        Effect.catch(error => Effect.succeed(error.message)),
        Effect.scoped,
        Effect.provide(BunServices.layer)
      )
    );

  test('loads when both agree, and refuses either mix', async () => {
    const [run] = runs;

    expect(await load(fixtureDir(undefined))).toBe('loaded');
    expect(await load(fixtureDir(HOST_NORMALIZATION), normalizerOf(run))).toBe('loaded');
    expect(await load(fixtureDir(HOST_NORMALIZATION))).toContain(
      `keyed with normalization ${HOST_NORMALIZATION} and this replay normalizes with none`
    );
    expect(await load(fixtureDir(undefined), normalizerOf(run))).toContain(
      `keyed with normalization none and this replay normalizes with ${HOST_NORMALIZATION}`
    );
  });
});

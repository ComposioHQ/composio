import { readChangesets } from '@changesets/read';
import { Config, Effect, FileSystem, Path, Stdio, Stream } from 'effect';
import { Command } from 'effect/cli';
import { CLI_RELEASE_TARGET, isCliChangeset } from './lanes';
import { runCommand } from '../lib/runtime';
import { run } from '../lib/command';
import { fromPromise } from '../lib/errors';
import { ensure, fail, withoutReleaseTokens } from './runtime';

const packageChangelogPath = 'ts/packages/cli/CHANGELOG.md';
const docsChangelogDir = 'docs/content/changelog';
const changesetDir = '.changeset';
const tagPrefix = `${CLI_RELEASE_TARGET}@`;
const stableTag = /^@composio\/cli@(\d+\.\d+\.\d+)$/;
const header = `# ${CLI_RELEASE_TARGET}`;
/** Stable tags cut before CLI changesets kept their pending notes under this heading. */
const legacyHeader = `${header}\n\n## Unreleased`;

type Note = { heading: string; text: string };
type PublishedRelease = { tag: string; publishedAt: string };
type CliChangeset = { id: string; note: Note };
/** A stable release and every note pending in its source tree. */
export type ReleaseNotes = { tag: string; notes: Note[] };

const bumpHeadings = {
  major: '### Major Changes',
  minor: '### Minor Changes',
  patch: '### Patch Changes',
} as const;
const bumpOrder = Object.keys(bumpHeadings);
const headingOrder: ReadonlyArray<string> = Object.values(bumpHeadings);

/** Renders a changeset summary as a changelog bullet, indenting its continuation lines. */
export const bullet = (summary: string) =>
  summary
    .trim()
    .split('\n')
    .map((line, index) => (index === 0 ? `- ${line}` : line ? `  ${line}` : line))
    .join('\n');

/** The CLI notes among `changesets`, in changelog order: the largest bump first, then by file. */
export const cliChangesets = (
  changesets: ReadonlyArray<{
    id: string;
    summary: string;
    releases: ReadonlyArray<{ name: string; type: string }>;
  }>
): CliChangeset[] =>
  changesets
    .filter(isCliChangeset)
    .flatMap(note => {
      const type = bumpOrder.find(bump => note.releases.some(entry => entry.type === bump));

      return type
        ? [
            {
              id: note.id,
              note: {
                heading: bumpHeadings[type as keyof typeof bumpHeadings],
                text: bullet(note.summary),
              },
            },
          ]
        : [];
    })
    .toSorted(
      (a, b) =>
        headingOrder.indexOf(a.note.heading) - headingOrder.indexOf(b.note.heading) ||
        a.id.localeCompare(b.id)
    );

function splitChangelog(markdown: string) {
  const boundary = markdown.search(/^## /m);

  return {
    pending: boundary < 0 ? markdown : markdown.slice(0, boundary),
    history: boundary < 0 ? '' : markdown.slice(boundary),
  };
}

/** The notes a pre-changeset tag kept under `## Unreleased` in its package changelog. */
export const legacyNotes = (markdown: string) =>
  Effect.gen(function* () {
    if (!markdown.startsWith(legacyHeader + '\n')) return [];

    const notes: Note[] = [];

    let heading = '';
    const rest = markdown.slice(legacyHeader.length);
    const boundary = rest.search(/^## /m);
    const unreleased = boundary < 0 ? rest : rest.slice(0, boundary);

    for (const block of unreleased.split(/(?=^### |^- )/m)) {
      const text = block.trimEnd();

      if (!text) continue;

      if (text.startsWith('### ') && !text.includes('\n')) {
        heading = text;
      } else if (text.startsWith('- ')) {
        notes.push({ heading, text });
      } else {
        return yield* fail(`Unexpected Unreleased content: ${text}`);
      }
    }

    return notes;
  });

function renderNotes(notes: Note[]): string {
  const blocks: string[] = [];

  let previousHeading = '';

  for (const { heading, text } of notes) {
    if (heading && heading !== previousHeading) blocks.push(heading);

    blocks.push(text);
    previousHeading = heading;
  }

  return blocks.join('\n\n');
}

/**
 * Files each release's new notes under its version. A note is new when no earlier release in
 * `releases` and no version section already lists it, so a release cut from an older branch never
 * repeats a note. Returns the changelog and the text of every note a stable release has shipped.
 */
export const rollChangelog = (current: string, releases: ReleaseNotes[], repository: string) =>
  Effect.gen(function* () {
    yield* ensure(current.startsWith(header + '\n'), `CLI changelog must start with "${header}"`);
    const { pending, history: currentHistory } = splitChangelog(current);

    yield* ensure(
      pending.trim() === header && !currentHistory.startsWith('## Unreleased'),
      `Move the notes above the latest CLI version into ${changesetDir}/cli-*.md changesets`
    );
    let history = currentHistory;
    // Version sections contain both notes and standalone text such as compare links.
    const shipped = new Set(
      history
        .split(/(?=^#{2,3} |^- |^\n\S)/m)
        .filter(block => block.startsWith('- '))
        .map(block => block.trimEnd())
    );

    for (const { text } of releases[0]?.notes ?? []) shipped.add(text);

    for (let index = 1; index < releases.length; index++) {
      const previous = releases[index - 1];
      const release = releases[index];
      const version = release.tag.slice(tagPrefix.length);
      const notes = release.notes.filter(({ text }) => !shipped.has(text));

      for (const { text } of release.notes) shipped.add(text);

      const compare = `[Compare with ${previous.tag.slice(tagPrefix.length)}](https://github.com/${repository}/compare/${encodeURIComponent(previous.tag)}...${encodeURIComponent(release.tag)})`;

      history = [`## ${version}`, renderNotes(notes), compare, history.trimEnd()]
        .filter(Boolean)
        .join('\n\n');
    }

    return { changelog: `${header}\n\n${history.trimEnd()}\n`, shipped };
  });

const writePublicEntry = (changelog: string, release: PublishedRelease, repository: string) =>
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const version = release.tag.slice(tagPrefix.length);
    const date = release.publishedAt.slice(0, 10);
    const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);

    if (!dateParts) return yield* fail(`Missing or invalid publication date for ${release.tag}`);

    const [, year, month, day] = dateParts;
    const slug = `cli-${version.replaceAll('.', '-')}`;
    // An entry written by hand may carry a different date than the publication date.
    const existing = yield* fs
      .readDirectory(docsChangelogDir)
      .pipe(Effect.catchReason('PlatformError', 'NotFound', () => Effect.succeed([] as string[])));

    if (existing.some(name => name.endsWith(`-${slug}.mdx`))) return;

    const file = path.join(docsChangelogDir, `${month}-${day}-${year.slice(-2)}-${slug}.mdx`);
    const heading = `## ${version}\n`;
    const section = changelog.split(/\n(?=## )/).find(block => block.startsWith(heading));

    if (!section) return yield* fail(`Missing CLI changelog section for ${release.tag}`);

    const notes = section
      .slice(heading.length)
      .trim()
      .replace(/(?:^|\n+)\[Compare with [^\n]+$/, '');
    const frontmatter = [
      '---',
      `title: "CLI ${version}"`,
      `date: "${date}"`,
      `cliRelease: "${version}"`,
      '---',
    ].join('\n');
    const link = `[GitHub release notes](https://github.com/${repository}/releases/tag/${encodeURIComponent(release.tag)})`;
    const contents = [frontmatter, notes, link].filter(Boolean).join('\n\n') + '\n';

    yield* fs
      .writeFileString(file, contents, { flag: 'wx' })
      .pipe(Effect.catchReason('PlatformError', 'AlreadyExists', () => Effect.void));
  });

const git = (...args: string[]) => run('git', args, { env: withoutReleaseTokens });

/** Reads the changesets in `directory`/.changeset with Changesets' own parser. */
const readCliChangesets = (directory: string) =>
  fromPromise(() => readChangesets(directory)).pipe(Effect.map(cliChangesets));

/** The CLI notes pending in a tag's tree: its changesets, or a legacy Unreleased section. */
const notesAtTag = (tag: string) =>
  Effect.scoped(
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const legacy = yield* legacyNotes(
        yield* git('show', `refs/tags/${tag}:${packageChangelogPath}`)
      );
      const files = (yield* git('ls-tree', '--name-only', `refs/tags/${tag}`, `${changesetDir}/`))
        .split('\n')
        .filter(file => file.endsWith('.md') && path.basename(file) !== 'README.md');

      if (files.length === 0) return legacy;

      const directory = yield* fs.makeTempDirectoryScoped({ prefix: 'cli-changesets-' });

      yield* fs.makeDirectory(path.join(directory, changesetDir));

      for (const file of files)
        yield* fs.writeFileString(
          path.join(directory, changesetDir, path.basename(file)),
          yield* git('show', `refs/tags/${tag}:${file}`)
        );

      const changesets = yield* readCliChangesets(directory);

      return [...legacy, ...changesets.map(({ note }) => note)];
    })
  );

const updateChangelog = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const stdio = yield* Stdio.Stdio;
  const repository = yield* Config.String('GH_REPO').pipe(
    Config.withDefault('ComposioHQ/composio')
  );
  const current = yield* fs.readFileString(packageChangelogPath);
  const version = splitChangelog(current).history.match(/^## (\d+\.\d+\.\d+)\n/)?.[1];

  if (!version) return yield* fail('CLI changelog is missing its latest stable version');

  // GitHub supplies published stable releases. Local tags supply their order and contents.
  const input = yield* stdio.stdin.pipe(Stream.decodeText(), Stream.mkString);
  const published = new Map<string, string>();

  for (const line of input.trim().split('\n')) {
    const [tag, publishedAt] = line.split('\t');

    if (stableTag.test(tag)) published.set(tag, publishedAt ?? '');
  }

  const localTags = yield* git('tag', '--list', '--sort=version:refname', '@composio/cli@*');
  const baselineTag = tagPrefix + version;
  // Withdrawing a stable release marks it a prerelease, so GitHub no longer lists it. When it
  // is the latest version in the changelog, its tag still marks where the next notes start.
  const tags = localTags
    .trim()
    .split('\n')
    .flatMap(tag => {
      const publishedAt = published.get(tag);

      if (publishedAt !== undefined) return [{ tag, publishedAt }];

      return tag === baselineTag ? [{ tag, publishedAt: '' }] : [];
    });

  yield* ensure(
    tags.filter(({ tag }) => published.has(tag)).length === published.size,
    'Published CLI release tags are missing locally'
  );
  const baseline = tags.findIndex(({ tag }) => tag === baselineTag);

  if (baseline === -1) return yield* fail(`No CLI release tag found for ${version}`);

  // A manually built beta may come from a release branch outside next.
  const releases = yield* Effect.forEach(tags.slice(baseline), release =>
    notesAtTag(release.tag).pipe(Effect.map(notes => ({ ...release, notes })))
  );
  const { changelog, shipped } = yield* rollChangelog(current, releases, repository);

  // Include the baseline so a rerun can recover a missing public entry after
  // the package changelog has already been rolled.
  // A withdrawn baseline has no publication date and gets no public entry.
  for (const release of releases)
    if (published.has(release.tag)) yield* writePublicEntry(changelog, release, repository);

  if (changelog !== current) yield* fs.writeFileString(packageChangelogPath, changelog);

  // A stable release consumed these notes; the rest wait for the next one.
  for (const { id, note } of yield* readCliChangesets(path.resolve('.')))
    if (shipped.has(note.text)) yield* fs.remove(path.join(changesetDir, `${id}.md`));
});

const command = Command.make('update-cli-changelog', {}, () => updateChangelog).pipe(
  Command.withDescription(
    'Update the CLI changelogs and consume shipped CLI changesets, from published stable tags and dates supplied as TSV on stdin.'
  )
);

if (import.meta.main) runCommand(command, { annotate: false });

import { Config, Effect, FileSystem, Path, Stdio, Stream } from 'effect';
import { Command } from 'effect/cli';
import { ensure, fail, run, runMain, withoutReleaseTokens } from './runtime';

const packageChangelogPath = 'ts/packages/cli/CHANGELOG.md';
const docsChangelogDir = 'docs/content/changelog';
const tagPrefix = '@composio/cli@';
const stableTag = /^@composio\/cli@(\d+\.\d+\.\d+)$/;
const header = '# @composio/cli\n\n## Unreleased';

type Note = { heading: string; text: string };
type PublishedRelease = { tag: string; publishedAt: string };

function splitChangelog(markdown: string) {
  const boundary = markdown.indexOf('\n## ', header.length);
  return {
    unreleased: markdown.slice(header.length, boundary < 0 ? undefined : boundary),
    history: boundary < 0 ? '' : markdown.slice(boundary + 1),
  };
}

const pendingNotes = (markdown: string) =>
  Effect.gen(function* () {
    // Older stable tags predate the Unreleased section.
    if (!markdown.startsWith(header + '\n')) return [];

    const notes: Note[] = [];
    let heading = '';
    const { unreleased } = splitChangelog(markdown);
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

function withoutNotes(notes: Note[], removed: Note[]): Note[] {
  const counts = new Map<string, number>();
  for (const { text } of removed) counts.set(text, (counts.get(text) ?? 0) + 1);

  return notes.filter(({ text }) => {
    const count = counts.get(text) ?? 0;
    if (count === 0) return true;
    counts.set(text, count - 1);
    return false;
  });
}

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

export const rollChangelog = (
  current: string,
  releases: { tag: string; markdown: string }[],
  repository: string
) =>
  Effect.gen(function* () {
    yield* ensure(
      current.startsWith(header + '\n'),
      'CLI changelog is missing its Unreleased section'
    );
    if (releases.length < 2) return current;

    let { history } = splitChangelog(current);
    let pending = yield* pendingNotes(current);
    // Version sections contain both notes and standalone text such as compare links.
    const previouslyShipped = new Set(
      history
        .split(/(?=^#{2,3} |^- |^\n\S)/m)
        .filter(block => block.startsWith('- '))
        .map(block => block.trimEnd())
    );

    for (let index = 1; index < releases.length; index++) {
      const previous = releases[index - 1];
      const release = releases[index];
      const version = release.tag.slice(tagPrefix.length);
      for (const { text } of yield* pendingNotes(previous.markdown)) previouslyShipped.add(text);
      const releaseNotes = yield* pendingNotes(release.markdown);
      const shipped = releaseNotes.filter(({ text }) => !previouslyShipped.has(text));
      pending = withoutNotes(pending, releaseNotes);
      const notes = renderNotes(shipped);
      const compare = `[Compare with ${previous.tag.slice(tagPrefix.length)}](https://github.com/${repository}/compare/${encodeURIComponent(previous.tag)}...${encodeURIComponent(release.tag)})`;
      history = [`## ${version}`, notes, compare, history].filter(Boolean).join('\n\n');
    }

    return [header, renderNotes(pending), history].filter(Boolean).join('\n\n');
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

const updateChangelog = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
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
  const tags = localTags
    .trim()
    .split('\n')
    .flatMap(tag => {
      const publishedAt = published.get(tag);
      return publishedAt === undefined ? [] : [{ tag, publishedAt }];
    });
  yield* ensure(tags.length === published.size, 'Published CLI release tags are missing locally');
  const baseline = tags.findIndex(({ tag }) => tag === tagPrefix + version);
  if (baseline === -1) return yield* fail(`No published CLI release found for ${version}`);

  // A manually built beta may come from a release branch outside next.
  const releases = yield* Effect.forEach(tags.slice(baseline), release =>
    git('show', `refs/tags/${release.tag}:${packageChangelogPath}`).pipe(
      Effect.map(markdown => ({ ...release, markdown }))
    )
  );
  const changelog = yield* rollChangelog(current, releases, repository);
  // Include the baseline so a rerun can recover a missing public entry after
  // the package changelog has already been rolled.
  for (const release of releases) yield* writePublicEntry(changelog, release, repository);
  if (changelog !== current) yield* fs.writeFileString(packageChangelogPath, changelog);
});

const command = Command.make('update-cli-changelog', {}, () => updateChangelog).pipe(
  Command.withDescription(
    'Update the CLI changelogs from published stable tags and dates supplied as TSV on stdin.'
  )
);

if (import.meta.main) runMain(Command.run(command, { version: '1', renderErrors: false }));

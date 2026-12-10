import { afterAll, expect, test } from 'bun:test';
import { Effect } from 'effect';
import { adoptApprovedCandidate, readUploadedCandidate } from '../scripts/sdk-release/candidates';
import { GitHub } from '../scripts/sdk-release/github';
import { run } from '../scripts/lib/command';
import { formatJson, sha256Hex } from '../scripts/lib/files';
import {
  fetchInputUrl,
  json,
  readText,
  runOnTestClock,
  runRelease,
  temporaryDirectories,
  writeText,
  type Fetch,
} from './sdk-release-harness';

const directories = temporaryDirectories('sdk-approved-candidate-');
afterAll(() => directories.cleanup());

const head = 'a'.repeat(40);
const wheel = 'composio-1.0.1-py3-none-any.whl';
const wheelText = 'approved wheel bytes';

/** A real candidate archive as the release-PR run uploaded it; `listed` is the manifest's text. */
const approvedArchive = async (
  listed = wheelText,
  identity: Record<string, unknown> = { producerRun: 41 }
) => {
  const directory = await directories.create();
  const listedBytes = new TextEncoder().encode(listed);

  await writeText(`${directory}/${wheel}`, wheelText);
  await writeText(
    `${directory}/candidate.json`,
    formatJson({
      sourceSha: head,
      language: 'python',
      ...identity,
      files: [
        { name: wheel, sha256: await runRelease(sha256Hex(listedBytes)), size: listedBytes.length },
      ],
    })
  );
  const zip = `${directory}/candidate.zip`;

  await runRelease(
    run('zip', ['-j', '-q', zip, `${directory}/${wheel}`, `${directory}/candidate.json`])
  );
  const bytes = new Uint8Array(await Bun.file(zip).arrayBuffer());

  return { bytes, digest: `sha256:${await runRelease(sha256Hex(bytes))}` };
};

const releaseRun = (id: number, conclusion = 'success') => ({
  id,
  path: '.github/workflows/sdk.release.candidates.yml',
  head_branch: 'sdk-release/batch-8',
  head_sha: head,
  event: 'pull_request',
  repository: { full_name: 'ComposioHQ/composio' },
  status: 'completed',
  conclusion,
  created_at: '2026-11-03T00:00:00Z',
  run_attempt: 1,
  html_url: `https://github.com/ComposioHQ/composio/actions/runs/${id}`,
});

const fakeGitHub =
  (
    archive: { bytes: Uint8Array<ArrayBuffer>; digest: string },
    runs: unknown[],
    expired = false,
    build: {
      createdAt?: string;
      conclusion?: string;
      completedAt?: string;
      smokeOnlyRerun?: boolean;
    } = {}
  ): Fetch =>
  async input => {
    const url = new URL(fetchInputUrl(input));

    if (url.hostname === 'artifacts.test') return new Response(archive.bytes);

    const path = url.pathname.replace('/repos/ComposioHQ/composio', '');

    if (path === '/actions/workflows/sdk.release.candidates.yml/runs')
      return json({ workflow_runs: runs });

    if (path === '/actions/runs/41/jobs') {
      const buildJob = {
        name: 'SDK candidate (python)',
        status: 'completed',
        conclusion: build.conclusion ?? 'success',
        started_at: '2026-11-03T00:01:00Z',
        completed_at: build.completedAt ?? '2026-11-03T00:10:00Z',
        steps: [
          {
            name: 'Retain candidate bytes for publication',
            conclusion: 'success',
            started_at: '2026-11-03T00:04:00Z',
            completed_at: '2026-11-03T00:06:00Z',
          },
        ],
      };

      const smoke = (conclusion: string, startedAt: string, completedAt: string) => ({
        name: 'SDK candidate smoke (python)',
        status: 'completed',
        conclusion,
        started_at: startedAt,
        completed_at: completedAt,
      });

      if (!build.smokeOnlyRerun)
        return json({
          jobs: [buildJob, smoke('success', '2026-11-03T00:11:00Z', '2026-11-03T00:20:00Z')],
        });

      // "Re-run failed jobs" on the smoke job: the latest attempt holds only the smoke job.
      const latest = [smoke('success', '2026-11-03T01:00:00Z', '2026-11-03T01:10:00Z')];

      return json({
        jobs:
          url.searchParams.get('filter') === 'latest'
            ? latest
            : [
                buildJob,
                smoke('failure', '2026-11-03T00:11:00Z', '2026-11-03T00:20:00Z'),
                ...latest,
              ],
      });
    }

    if (path === '/actions/runs/41/artifacts')
      return json({
        artifacts: [
          {
            id: 77,
            name: 'sdk-candidate-python',
            digest: archive.digest,
            expired,
            created_at: build.createdAt ?? '2026-11-03T00:05:00Z',
            expires_at: '2099-12-01T00:00:00Z',
            workflow_run: { id: 41, head_sha: head },
          },
        ],
      });

    if (path === '/actions/artifacts/77/zip')
      return new Response(null, {
        status: 302,
        headers: { location: 'https://artifacts.test/77.zip' },
      });

    throw new Error(`Unexpected read ${path}`);
  };

test('a source-tag run copies the newest approved release-PR candidate byte for byte', async () => {
  const archive = await approvedArchive();
  const target = `${await directories.create()}/python`;
  const approved = await runRelease(
    adoptApprovedCandidate(head, 'python', target),
    fakeGitHub(archive, [releaseRun(40), releaseRun(41), releaseRun(42, 'failure')])
  );

  expect(approved).toEqual({ run: 41, artifactId: 77, digest: archive.digest });
  expect(await readText(`${target}/${wheel}`)).toBe(wheelText);
  expect(await Bun.file(`${target}/candidate.json`).exists()).toBe(false);
});

test('approved files that differ from their recorded checksums are not adopted', async () => {
  const archive = await approvedArchive('different wheel bytes');
  const target = `${await directories.create()}/python`;

  await expect(
    runRelease(
      adoptApprovedCandidate(head, 'python', target),
      fakeGitHub(archive, [releaseRun(41)])
    )
  ).rejects.toThrow(`Candidate checksum mismatch: ${wheel}`);
});

test.each<
  [string, Parameters<typeof fakeGitHub>[1], boolean, Parameters<typeof fakeGitHub>[3], string]
>([
  [
    'no successful release-PR run',
    [releaseRun(41, 'failure')],
    false,
    {},
    'No successful release-PR run built the approved python candidate',
  ],
  ['an expired artifact', [releaseRun(41)], true, {}, 'Original candidate unavailable'],
  [
    'an artifact created after the upload step',
    [releaseRun(41)],
    false,
    { createdAt: '2026-11-03T00:08:00Z' },
    'sdk-candidate-python was created at 2026-11-03T00:08:00Z, outside its upload step',
  ],
  [
    'an artifact created two seconds after its upload step ended',
    [releaseRun(41)],
    false,
    { createdAt: '2026-11-03T00:06:02Z' },
    'sdk-candidate-python was created at 2026-11-03T00:06:02Z, outside its upload step',
  ],
  [
    'a build job that did not succeed',
    [releaseRun(41)],
    false,
    { conclusion: 'skipped' },
    'The SDK candidate (python) job did not upload a candidate',
  ],
])('refuses to adopt the candidate of %s', async (_name, runs, expired, build, message) => {
  const archive = await approvedArchive();
  const target = `${await directories.create()}/python`;

  await expect(
    runRelease(
      adoptApprovedCandidate(head, 'python', target),
      fakeGitHub(archive, runs, expired, build)
    )
  ).rejects.toThrow(message);
  expect(await Bun.file(`${target}/${wheel}`).exists()).toBe(false);
});

// GitHub reports both times to the second, so a real artifact can land on either boundary second.
test.each(['2026-11-03T00:03:59Z', '2026-11-03T00:06:00Z', '2026-11-03T00:06:01Z'])(
  'adopts an artifact created at %s, within a second of its 00:04:00–00:06:00 upload step',
  async createdAt => {
    const archive = await approvedArchive();
    const target = `${await directories.create()}/python`;
    const approved = await runRelease(
      adoptApprovedCandidate(head, 'python', target),
      fakeGitHub(archive, [releaseRun(41)], false, { createdAt })
    );

    expect(approved).toEqual({ run: 41, artifactId: 77, digest: archive.digest });
  }
);

test('a smoke-only re-run attempt still adopts the candidate its first attempt built', async () => {
  const archive = await approvedArchive();
  const target = `${await directories.create()}/python`;
  const approved = await runRelease(
    adoptApprovedCandidate(head, 'python', target),
    fakeGitHub(archive, [{ ...releaseRun(41), run_attempt: 2 }], false, { smokeOnlyRerun: true })
  );

  expect(approved).toEqual({ run: 41, artifactId: 77, digest: archive.digest });
  expect(await readText(`${target}/${wheel}`)).toBe(wheelText);
});

test('the candidate report waits for the uploaded artifact ID to become visible', async () => {
  const artifact = {
    id: 77,
    name: 'sdk-candidate-python',
    digest: `sha256:${'a'.repeat(64)}`,
    expired: false,
    created_at: '2026-11-03T00:00:00Z',
    expires_at: '2026-12-03T00:00:00Z',
    workflow_run: { id: 41, head_sha: head },
  };
  const seen: string[] = [];
  const result = await runOnTestClock(
    readUploadedCandidate(artifact.id).pipe(Effect.provide(GitHub.layer('fixture'))),
    () => async input => {
      seen.push(new URL(fetchInputUrl(input)).pathname);
      return seen.length < 3 ? json({ message: 'Not Found' }, 404) : json(artifact);
    }
  );

  expect(result).toEqual(artifact);
  expect(seen).toEqual(Array(3).fill('/repos/ComposioHQ/composio/actions/artifacts/77'));
});

for (const { status, attempts } of [
  { status: 404, attempts: 7 },
  { status: 403, attempts: 1 },
]) {
  test(`the candidate report stops after ${attempts} attempt(s) for HTTP ${status}`, async () => {
    let seen = 0;
    await expect(
      runOnTestClock(
        readUploadedCandidate(77).pipe(Effect.provide(GitHub.layer('fixture'))),
        () => async () => {
          seen += 1;
          return json({ message: 'Artifact unavailable' }, status);
        }
      )
    ).rejects.toThrow(`(${status}): Artifact unavailable`);
    expect(seen).toBe(attempts);
  });
}

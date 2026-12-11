import { BATCH_PATH, type ReleaseBatch } from '../scripts/sdk-release/source';
import { readJsonRequestBody, fetchInputUrl, type Fetch } from './sdk-release-harness';

export const base = 'a'.repeat(40);
export const head = 'b'.repeat(40);
export const merge = 'c'.repeat(40);
export const APP_SLUG = 'sdk-release-app';

/** Keys follow the schema order, as a decoded batch does, so the committed plan compares equal. */
export const batch: ReleaseBatch = {
  id: '8',
  inputBase: base,
  requestedBy: 'requester',
  issue: 8,
  date: '2026-11-03',
  plan: {
    schemaVersion: 1,
    inputFingerprint: 'frozen',
    choices: { typescript: 'auto', python: 'skip', channel: 'stable' },
    recommended: [],
    releases: [
      {
        name: '@composio/core',
        type: 'patch',
        oldVersion: '1.0.0',
        newVersion: '1.0.1',
        changesets: [],
        language: 'typescript',
      },
    ],
    changesets: [],
    retainedChangesets: [],
  },
};
/** Batch 8 as a beta: same request and source, snapshot versions, and nothing consumed. */
export const betaBatch: ReleaseBatch = {
  ...batch,
  plan: {
    ...batch.plan,
    choices: { ...batch.plan.choices, channel: 'beta', run: '8' },
    releases: batch.plan.releases.map(release => ({
      ...release,
      newVersion: `${release.newVersion}-beta.8`,
    })),
  },
};
/** The only file a beta release PR commits. */
export const betaFiles = [{ path: BATCH_PATH, before: null, after: JSON.stringify(betaBatch) }];
export const oldManifest = JSON.stringify({
  name: '@composio/core',
  version: '1.0.0',
  dependencies: { client: '1.0.0' },
});
export const newManifest = JSON.stringify({
  name: '@composio/core',
  version: '1.0.1',
  dependencies: { client: '1.0.0' },
});
/** The release-only files batch 8 prepares: its plan, the core version and the docs changelog. */
export const releaseFiles = [
  { path: BATCH_PATH, before: null, after: JSON.stringify(batch) },
  { path: 'ts/packages/core/package.json', before: oldManifest, after: newManifest },
  { path: 'docs/content/changelog/11-03-26-sdk-8.mdx', before: null, after: 'Release notes' },
];

export interface ControllerOptions {
  /** `next` carries batch 8's plan without its tag: a release merged and failed its gate. */
  readonly untaggedNext?: boolean;
  /** `next` at the merge commit carries no release plan. */
  readonly noPlanOnNext?: boolean;
  /** Serve batch 8 as a beta release PR. */
  readonly beta?: boolean;
  readonly deletedReviewer?: boolean;
  readonly oldReview?: boolean;
  readonly reviewer?: string;
  readonly reviewerPermission?: string;
  readonly mergeKind?: 'squash' | 'merge';
  readonly existingTag?: string;
  readonly failedCandidate?: boolean;
  readonly failedSmoke?: boolean;
  /** A re-run of this check failed after its first run succeeded. */
  readonly rerunFailed?: string;
  readonly closedUnmerged?: boolean;
  readonly existingBranch?: boolean;
  /** Head branch of a release PR that is already open into next. */
  readonly openRelease?: string;
  /** The `SDK candidate docs` check on the head. */
  readonly docs?: 'success' | 'failure' | 'pending' | 'missing';
  /** The `SDK candidate reference` check on the head. */
  readonly reference?: 'success' | 'failure' | 'pending' | 'missing';
  /** Who authored the release PR head; the release App by default. */
  readonly headAuthor?: string;
  /** Who last moved the release branch; the release App by default. */
  readonly branchSetter?: string;
  readonly unverifiedHead?: boolean;
  /** Parent of the release PR head; the planned source by default. */
  readonly headParent?: string;
}

/** A fake GitHub API for release PR #9 of batch 8 that records every write. */
export function fakeController(options: ControllerOptions = {}) {
  const writes: { method: string; path: string; body: unknown }[] = [];
  const merged = !options.closedUnmerged;

  /** A pull as list endpoints return it: GitHub sends `merged` only on the detail endpoint. */
  const listedPull = () => ({
    number: 9,
    html_url: 'https://github.com/ComposioHQ/composio/pull/9',
    state: 'closed',
    user: { login: `${APP_SLUG}[bot]` },
    head: { sha: head, ref: 'sdk-release/batch-8', repo: { full_name: 'ComposioHQ/composio' } },
    base: { ref: 'next' },
  });

  const pull = () => ({ ...listedPull(), merged });

  /** GitHub numbers check runs in creation order, so a re-run has a higher `id`. */
  const check = (name: string, conclusion: string | null, id = 1) => ({
    id,
    name,
    head_sha: head,
    app: { slug: 'github-actions' },
    conclusion,
  });

  const fetcher: Fetch = async (input, init) => {
    const url = new URL(fetchInputUrl(input));
    const path = url.pathname.replace('/repos/ComposioHQ/composio', '') + url.search;
    const method = init?.method ?? 'GET';

    const response = (data: unknown, status = 200) =>
      new Response(JSON.stringify(data), { status });

    if (method !== 'GET') {
      writes.push({ method, path, body: await readJsonRequestBody(init?.body) });

      if (/^\/git\/(blobs|trees|commits)$/.test(path)) return response({ sha: 'e'.repeat(40) });

      if (path.startsWith('/git/refs')) return response({ ref: 'refs/heads/sdk-release/batch-8' });

      if (path === '/pulls') return response({ ...pull(), state: 'open', merged: false });

      if (/^\/issues\/\d+\/comments$/.test(path)) return response({ id: 1 });

      throw new Error(`Unexpected write ${method} ${path}`);
    }

    if (path === '/orgs/ComposioHQ/memberships/requester') return response({ state: 'active' });

    // The closed release PRs from batch 8's branch, as a regate looks them up.
    if (path.startsWith('/pulls?state=closed&')) return response([listedPull()]);

    if (path.startsWith('/pulls?'))
      return response(
        options.openRelease
          ? [
              {
                ...listedPull(),
                number: 5,
                html_url: 'https://github.com/ComposioHQ/composio/pull/5',
                state: 'open',
                head: { ...listedPull().head, ref: options.openRelease },
              },
            ]
          : []
      );

    if (path === '/pulls/9' || path === '/pulls/5') return response(pull());

    if (path.startsWith('/pulls/9/reviews'))
      return response([
        ...(options.deletedReviewer ? [{ user: null, state: 'APPROVED', commit_id: head }] : []),
        {
          user: { login: options.reviewer ?? 'reviewer' },
          state: 'APPROVED',
          commit_id: options.oldReview ? base : head,
        },
      ]);

    if (path === `/collaborators/${options.reviewer ?? 'reviewer'}/permission`)
      return response({ permission: options.reviewerPermission ?? 'write' });

    if (path.startsWith(`/commits/${head}/check-runs`))
      return response({
        check_runs: [
          check('SDK candidate (typescript)', options.failedCandidate ? 'failure' : 'success'),
          check('SDK candidate smoke (typescript)', options.failedSmoke ? 'failure' : 'success'),
          ...(options.docs === 'missing'
            ? []
            : [
                check(
                  'SDK candidate docs',
                  options.docs === 'pending' ? null : (options.docs ?? 'success')
                ),
              ]),
          ...(options.reference === 'missing'
            ? []
            : [
                check(
                  'SDK candidate reference',
                  options.reference === 'pending' ? null : (options.reference ?? 'success')
                ),
              ]),
          ...(options.rerunFailed ? [check(options.rerunFailed, 'failure', 2)] : []),
        ],
      });

    if (path === `/commits/${head}`)
      return response({
        author: { login: options.headAuthor ?? `${APP_SLUG}[bot]` },
        // GitHub commits and signs every commit made through its API.
        committer: { login: 'web-flow' },
        commit: { verification: { verified: !options.unverifiedHead } },
        parents: [{ sha: options.headParent ?? base }],
      });

    if (path.startsWith('/activity?ref=refs%2Fheads%2Fsdk-release%2Fbatch-8&'))
      return response([
        { after: '0'.repeat(40), actor: { login: 'merger' } },
        { after: head, actor: { login: options.branchSetter ?? `${APP_SLUG}[bot]` } },
      ]);

    if (path.startsWith('/issues/9/events?'))
      return response(
        merged
          ? [
              { event: 'merged', commit_id: merge },
              { event: 'closed', commit_id: null },
            ]
          : [{ event: 'closed', commit_id: null }]
      );

    if (path === `/git/commits/${base}`)
      return response({ sha: base, tree: { sha: base }, parents: [] });

    if (path === `/git/commits/${merge}`)
      return response({
        sha: merge,
        tree: { sha: merge },
        parents:
          options.mergeKind === 'merge'
            ? [{ sha: 'd'.repeat(40) }, { sha: head }]
            : [{ sha: 'd'.repeat(40) }],
      });

    if (path.startsWith('/contents/')) {
      if (options.noPlanOnNext && url.searchParams.get('ref') === merge) return response({}, 404);

      const filename = url.pathname.split('/contents/')[1];
      const file = (options.beta ? betaFiles : releaseFiles).find(file => file.path === filename);
      const data = url.searchParams.get('ref') === base ? file?.before : file?.after;

      if (data == null) return response({}, 404);

      return new Response(data);
    }

    if (path === '/git/ref/heads/next')
      return response({ object: { type: 'commit', sha: options.untaggedNext ? head : base } });

    if (path === '/git/ref/heads/sdk-release/batch-8')
      return options.existingBranch
        ? response({ ref: 'refs/heads/sdk-release/batch-8' })
        : response({}, 404);

    if (path === '/git/ref/tags/sdk-release/8')
      return options.existingTag
        ? response({ object: { type: 'commit', sha: options.existingTag } })
        : response({}, 404);

    throw new Error(`Unexpected read ${path}`);
  };

  return { fetcher, writes };
}

/**
 * The reads a tag run makes to pin release-PR run 41's candidate for batch 8, keyed by path
 * suffix. `digest` is the uploaded archive's digest.
 */
export const candidateRoutes = (
  digest: string,
  options: { expired?: boolean; headAuthor?: string } = {}
) => {
  const app = 'sdk-release-app[bot]';

  return {
    [`/commits/${head}`]: {
      author: { login: options.headAuthor ?? app },
      committer: { login: 'web-flow' },
      commit: { verification: { verified: true } },
      parents: [{ sha: batch.inputBase }],
    },
    '/activity': [{ after: head, actor: { login: app } }],
    '/actions/workflows/sdk.release.candidates.yml/runs': {
      workflow_runs: [
        {
          id: 41,
          path: '.github/workflows/sdk.release.candidates.yml',
          head_branch: 'sdk-release/batch-8',
          head_sha: head,
          event: 'pull_request',
          repository: { full_name: 'ComposioHQ/composio' },
          status: 'completed',
          conclusion: 'success',
          created_at: '2026-11-03T00:00:00Z',
          run_attempt: 1,
          html_url: 'https://github.com/ComposioHQ/composio/actions/runs/41',
        },
      ],
    },
    '/actions/runs/41/jobs': {
      jobs: [
        {
          name: 'SDK candidate (typescript)',
          status: 'completed',
          conclusion: 'success',
          started_at: '2026-11-03T00:01:00Z',
          completed_at: '2026-11-03T00:10:00Z',
          steps: [
            {
              name: 'Retain candidate bytes for publication',
              conclusion: 'success',
              started_at: '2026-11-03T00:04:00Z',
              completed_at: '2026-11-03T00:06:00Z',
            },
          ],
        },
      ],
    },
    '/actions/runs/41/artifacts': {
      artifacts: [
        {
          id: 77,
          name: 'sdk-candidate-typescript',
          digest: digest,
          expired: options.expired ?? false,
          created_at: '2026-11-03T00:05:00Z',
          expires_at: '2099-12-01T00:00:00Z',
          workflow_run: { id: 41, head_sha: head },
        },
      ],
    },
  };
};

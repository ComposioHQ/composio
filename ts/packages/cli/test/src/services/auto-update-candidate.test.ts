import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { Effect, Option, Schema } from 'effect';
import semver from 'semver';
import {
  CandidateChoice,
  type CandidateFacts,
  chooseCandidate,
  ManifestCheck,
} from 'src/services/auto-update-candidate';
import type { ReleaseManifestV1 } from 'src/services/release-signature';

const ASSET = 'composio-darwin-aarch64.zip';
const HOUR = 3_600_000;
const NOW = new Date('2027-01-10T00:00:00Z');
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * HOUR);

const signed = (
  version: string,
  { releasedAt = hoursAgo(96), soakHours = 48, assets = [ASSET] } = {}
): ManifestCheck =>
  ManifestCheck.Verified({
    manifest: {
      product: 'composio-cli',
      version,
      channel: 'stable',
      releasedAt,
      soakHours,
      files: new Map(assets.map(name => [name, { sha256: '0'.repeat(64), size: 1 }])),
    } satisfies ReleaseManifestV1,
  });

const facts = (overrides: Partial<CandidateFacts> = {}): CandidateFacts => ({
  releases: [],
  installed: '0.6.0',
  skipThrough: Option.none(),
  failed: [],
  now: NOW,
  assetNames: [ASSET],
  ...overrides,
});

/** Runs the walk over `manifests`, recording which versions it fetched. */
const walk = (given: CandidateFacts, manifests: Record<string, ManifestCheck>) =>
  Effect.gen(function* () {
    const fetched: Array<string> = [];
    const choice = yield* chooseCandidate(given, version =>
      Effect.sync(() => {
        fetched.push(version);
        return manifests[version] ?? ManifestCheck.Unsigned();
      })
    );

    return { choice, fetched };
  });

describe('chooseCandidate', () => {
  it.effect('passes over a release still soaking for an older soaked one', () =>
    Effect.gen(function* () {
      const { choice } = yield* walk(facts({ releases: ['0.7.1', '0.7.0'] }), {
        '0.7.1': signed('0.7.1', { releasedAt: hoursAgo(24) }),
        '0.7.0': signed('0.7.0', { releasedAt: hoursAgo(96) }),
      });

      expect(choice).toEqual(CandidateChoice.Chosen({ version: '0.7.0' }));
    })
  );

  it.effect('chooses nothing while every newer release soaks', () =>
    Effect.gen(function* () {
      const { choice } = yield* walk(facts({ releases: ['0.7.1', '0.7.0'] }), {
        '0.7.1': signed('0.7.1', { releasedAt: hoursAgo(24) }),
        '0.7.0': signed('0.7.0', { releasedAt: hoursAgo(47) }),
      });

      expect(choice).toEqual(CandidateChoice.None({ reason: 'soaking' }));
    })
  );

  it.effect('takes a release that asks for no soak at once', () =>
    Effect.gen(function* () {
      const { choice } = yield* walk(facts({ releases: ['0.7.0'] }), {
        '0.7.0': signed('0.7.0', { releasedAt: hoursAgo(1), soakHours: 0 }),
      });

      expect(choice).toEqual(CandidateChoice.Chosen({ version: '0.7.0' }));
    })
  );

  it.effect.each([
    { skipThrough: '0.7.0', chosen: '0.7.1' },
    { skipThrough: '0.7.1', chosen: undefined },
  ])('with a skip threshold of $skipThrough takes $chosen', ({ skipThrough, chosen }) =>
    Effect.gen(function* () {
      const { choice, fetched } = yield* walk(
        facts({ releases: ['0.7.1', '0.7.0'], skipThrough: Option.some(skipThrough) }),
        { '0.7.1': signed('0.7.1'), '0.7.0': signed('0.7.0') }
      );

      expect(choice).toEqual(
        chosen === undefined
          ? CandidateChoice.None({ reason: 'skipped' })
          : CandidateChoice.Chosen({ version: chosen })
      );
      expect(fetched).toEqual(chosen === undefined ? [] : [chosen]);
    })
  );

  it.effect.each([
    { failedHoursAgo: 3, choice: CandidateChoice.None({ reason: 'backed-off' }) },
    { failedHoursAgo: 25, choice: CandidateChoice.Chosen({ version: '0.7.0' }) },
  ])(
    'after a failure $failedHoursAgo hours ago chooses $choice._tag',
    ({ failedHoursAgo, choice }) =>
      Effect.gen(function* () {
        const failed = [{ version: '0.7.0', at: hoursAgo(failedHoursAgo) }];
        const result = yield* walk(facts({ releases: ['0.7.0'], failed }), {
          '0.7.0': signed('0.7.0'),
        });

        expect(result.choice).toEqual(choice);
      })
  );

  it.effect('backs off only the version that failed', () =>
    Effect.gen(function* () {
      const failed = [{ version: '0.7.1', at: hoursAgo(3) }];
      const { choice } = yield* walk(facts({ releases: ['0.7.1', '0.7.0'], failed }), {
        '0.7.1': signed('0.7.1'),
        '0.7.0': signed('0.7.0'),
      });

      expect(choice).toEqual(CandidateChoice.Chosen({ version: '0.7.0' }));
    })
  );

  it.effect('backs off every release that failed in the last day, not only the latest', () =>
    Effect.gen(function* () {
      const failed = [
        { version: '0.7.2', at: hoursAgo(9) },
        { version: '0.7.1', at: hoursAgo(3) },
      ];
      const { choice } = yield* walk(facts({ releases: ['0.7.2', '0.7.1', '0.7.0'], failed }), {
        '0.7.2': signed('0.7.2'),
        '0.7.1': signed('0.7.1'),
        '0.7.0': signed('0.7.0'),
      });

      expect(choice).toEqual(CandidateChoice.Chosen({ version: '0.7.0' }));
    })
  );

  it.effect.each([
    { problem: 'publishes no manifest', check: ManifestCheck.Unsigned() },
    {
      problem: 'has a manifest that does not verify',
      check: ManifestCheck.Refused({ reason: 'x' }),
    },
    {
      problem: 'signs no archive for this platform',
      check: signed('0.7.1', { assets: ['other.zip'] }),
    },
  ])('passes over a release that $problem for an older one', ({ check }) =>
    Effect.gen(function* () {
      const { choice, fetched } = yield* walk(facts({ releases: ['0.7.1', '0.7.0'] }), {
        '0.7.1': check,
        '0.7.0': signed('0.7.0'),
      });

      expect(choice).toEqual(CandidateChoice.Chosen({ version: '0.7.0' }));
      expect(fetched).toEqual(['0.7.1', '0.7.0']);
    })
  );

  it.effect('chooses nothing, and fetches nothing, when no release is newer than the install', () =>
    Effect.gen(function* () {
      const { choice, fetched } = yield* walk(
        facts({ releases: ['0.7.0', '0.6.0'], installed: '0.7.0' }),
        { '0.7.0': signed('0.7.0') }
      );

      expect(choice).toEqual(CandidateChoice.None({ reason: 'up-to-date' }));
      expect(fetched).toEqual([]);
    })
  );

  it.effect('stops at the newest release it can take', () =>
    Effect.gen(function* () {
      const { fetched } = yield* walk(facts({ releases: ['0.8.0', '0.7.0'] }), {
        '0.8.0': signed('0.8.0'),
        '0.7.0': signed('0.7.0'),
      });

      expect(fetched).toEqual(['0.8.0']);
    })
  );
});

describe('automatic update choices over time', () => {
  const Step = Schema.Union([
    Schema.Literals(['publish', 'publish unsigned', 'withdraw', 'fail', 'go back', 'update']),
    Schema.Struct({ wait: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 72 })) }),
  ]);

  interface Published {
    readonly version: string;
    readonly at: number;
    readonly signed: boolean;
  }

  it.effect.prop(
    'installs the newest release the user is owed after each step',
    { steps: Schema.Array(Step) },
    ({ steps }) =>
      Effect.gen(function* () {
        let now = NOW.getTime();
        let minor = 0;
        let installed = '0.6.0';
        let skipThrough: string | undefined;
        const failed: Array<{ version: string; at: number }> = [];
        const published: Array<Published> = [];

        // What the user is owed, stated without the walk: every check, then the newest.
        const owed = () =>
          published
            .flatMap(release =>
              release.signed &&
              semver.gt(release.version, installed) &&
              (skipThrough === undefined || semver.gt(release.version, skipThrough)) &&
              failed.every(
                failure => failure.version !== release.version || now - failure.at >= 24 * HOUR
              ) &&
              now - release.at >= 48 * HOUR
                ? [release.version]
                : []
            )
            .sort(semver.rcompare)[0];

        const choose = () =>
          chooseCandidate(
            facts({
              releases: published.map(release => release.version).sort(semver.rcompare),
              installed,
              skipThrough: Option.fromNullishOr(skipThrough),
              failed: failed.map(({ version, at }) => ({ version, at: new Date(at) })),
              now: new Date(now),
            }),
            version =>
              Effect.sync(() => {
                const release = published.find(entry => entry.version === version);

                return release?.signed === true
                  ? signed(version, { releasedAt: new Date(release.at) })
                  : ManifestCheck.Unsigned();
              })
          );

        const attempt = (fails: boolean) =>
          Effect.gen(function* () {
            const choice = yield* choose();
            const expected = owed();

            expect(choice._tag === 'Chosen' ? choice.version : undefined).toBe(expected);

            if (expected === undefined) return;

            if (fails) failed.push({ version: expected, at: now });
            else installed = expected;
          });

        const publish = (isSigned: boolean) =>
          Effect.sync(() => {
            minor += 1;
            published.push({ version: `0.7.${minor}`, at: now, signed: isSigned });
          });

        const actions = {
          publish: publish(true),
          'publish unsigned': publish(false),
          withdraw: Effect.sync(() => published.pop()),
          // `composio upgrade <older>` skips the version it leaves.
          'go back': Effect.sync(() => {
            skipThrough = installed;
            installed = '0.6.0';
          }),
          update: attempt(false),
          fail: attempt(true),
        };

        yield* Effect.forEach(
          steps,
          step =>
            typeof step === 'object'
              ? Effect.sync(() => {
                  now += step.wait * HOUR;
                })
              : actions[step],
          { discard: true }
        );
      })
  );
});

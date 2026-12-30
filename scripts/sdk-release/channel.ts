import { Effect, Schema } from 'effect';
import semver from 'semver';

/** Who a release is for: stable installs by default, beta and canary only when asked for. */
export const Channel = Schema.Literals(['stable', 'beta', 'canary']);
export type Channel = typeof Channel.Type;
export const stableByDefault = Channel.pipe(
  Schema.withDecodingDefaultKey(Effect.succeed('stable' as const))
);

/**
 * The channels a person requests through the reviewed release PR. A canary has no request: every
 * qualifying merge to `next` publishes one from sdk.release.canary.yml.
 */
export const RequestedChannel = Schema.Literals(['stable', 'beta']);
export type RequestedChannel = typeof RequestedChannel.Type;
export const requestedStableByDefault = RequestedChannel.pipe(
  Schema.withDecodingDefaultKey(Effect.succeed('stable' as const))
);

/**
 * Everything that differs between channels. The request, the release PR, the gate, the tag and
 * the reviewed files are the same for stable and beta; a canary skips them and publishes the
 * merged source directly.
 */
export const CHANNELS = {
  stable: {
    /** The npm dist-tag a published version moves forward. */
    npmTag: 'latest',
    /**
     * How a prerelease spells its versions: the npm prerelease identifier, the PEP 440 separator
     * before the run, and whether every language publishes on each run even with nothing pending.
     */
    prerelease: undefined,
    /** The workflow that publishes the channel, as provenance and attestations must name it. */
    publisher: 'release',
    /** The Python packages it publishes: the synchronized train, or only the `composio` core. */
    python: 'train',
    /**
     * Whether the release PR commits versions, changelogs and references to `next`. A beta PR
     * commits only its plan, so `next` stays stable and every changeset stays pending.
     */
    commitsVersions: true,
    /**
     * Checks the release PR head needs besides the candidate checks. The docs are checked against
     * the candidate packages, not the published ones the pull-request docs workflows install, and
     * the TypeScript reference that ships in the core tarball is compiled against that tarball.
     */
    extraChecks: ['SDK candidate docs', 'SDK candidate reference'],
    /** Whether publishing opens a docs PR that pins the released npm versions. */
    pinsDocs: true,
  },
  beta: {
    npmTag: 'beta',
    prerelease: { tag: 'beta', pep440: 'b', everyLanguage: false },
    publisher: 'release',
    python: 'train',
    commitsVersions: false,
    // A beta PR does not touch the docs, so no docs check runs on it. The core tarball still
    // ships the TypeScript reference under dist/docs, so that check runs on every channel.
    extraChecks: ['SDK candidate reference'],
    pinsDocs: false,
  },
  canary: {
    npmTag: 'canary',
    prerelease: { tag: 'canary', pep440: '.dev', everyLanguage: true },
    publisher: 'canary',
    // Python providers accept any `composio`, so a dev core installs beside stable providers.
    python: 'core',
    // A canary has no release PR, so it commits nothing and no gate reads its checks.
    commitsVersions: false,
    extraChecks: [],
    pinsDocs: false,
  },
} as const satisfies Record<
  Channel,
  {
    readonly npmTag: string;
    readonly prerelease:
      | {
          readonly tag: string;
          readonly pep440: string;
          readonly everyLanguage: boolean;
        }
      | undefined;
    readonly publisher: 'release' | 'canary';
    readonly python: 'train' | 'core';
    readonly commitsVersions: boolean;
    readonly extraChecks: ReadonlyArray<string>;
    readonly pinsDocs: boolean;
  }
>;

/**
 * Changesets snapshot settings for a prerelease: the version the changesets would release,
 * suffixed with the channel and the planning run, such as `0.29.0-beta.19087654321` or
 * `0.29.0-canary.412`. The run grows over time, so prereleases sort in run order without reading
 * the registry or the clock.
 */
export const prereleaseSnapshot = (tag: string, run: string) => ({
  config: { useCalculatedVersion: true, prereleaseTemplate: `{tag}.${run}` },
  parameters: { tag },
});

const PRERELEASES = Object.values(CHANNELS).flatMap(channel =>
  channel.prerelease ? [channel.prerelease] : []
);

/**
 * The PEP 440 spelling of a planned version: `1.2.3-beta.45` is published as `1.2.3b45` and
 * `1.2.3-canary.45` as `1.2.3.dev45`.
 */
export const pythonVersion = (version: string) => {
  const [, release, tag, run] = /^(\d+\.\d+\.\d+)-([a-z]+)\.(\d+)$/.exec(version) ?? [];
  const prerelease = PRERELEASES.find(candidate => candidate.tag === tag);

  return prerelease ? `${release}${prerelease.pep440}${run}` : version;
};

/** The planning run a version of the channel ends with, if it is one. */
const runOf = (channel: Channel, version: string) => {
  const [tag, run] = semver.prerelease(version) ?? [];

  return tag === CHANNELS[channel].prerelease?.tag && typeof run === 'number' ? run : undefined;
};

/**
 * Whether `version` should take the channel's dist-tag from `tagged`, so a tag only moves forward.
 * A prerelease orders by its run, so a newer run moves the tag even when a reverted changeset
 * lowers its X.Y.Z; stable orders by semver.
 */
export const supersedes = (channel: Channel, version: string, tagged: string) => {
  const [next, current] = [runOf(channel, version), runOf(channel, tagged)];

  return next !== undefined && current !== undefined ? next > current : semver.gt(version, tagged);
};

import { Effect, Schema } from 'effect';

/** Who a release is for: stable installs by default, beta only when asked for. */
export const Channel = Schema.Literals(['stable', 'beta']);
export type Channel = typeof Channel.Type;
export const stableByDefault = Channel.pipe(
  Schema.withDecodingDefaultKey(Effect.succeed('stable' as const))
);

/**
 * Everything that differs between channels. The request, the release PR, the gate, the tag and
 * the reviewed files are the same for both.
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
    commitsVersions: false,
    // A beta PR does not touch the docs, so no docs check runs on it. The core tarball still
    // ships the TypeScript reference under dist/docs, so that check runs on every channel.
    extraChecks: ['SDK candidate reference'],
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
    readonly commitsVersions: boolean;
    readonly extraChecks: ReadonlyArray<string>;
    readonly pinsDocs: boolean;
  }
>;

/**
 * Changesets snapshot settings for a prerelease: the version the changesets would release,
 * suffixed with the channel and the planning run, such as `0.29.0-beta.19087654321`. The run
 * grows over time, so prereleases sort in run order without reading the registry or the clock.
 */
export const prereleaseSnapshot = (tag: string, run: string) => ({
  config: { useCalculatedVersion: true, prereleaseTemplate: `{tag}.${run}` },
  parameters: { tag },
});

const BETA = /^(\d+\.\d+\.\d+)-beta\.(\d+)$/;

/** The PEP 440 spelling of a planned version: `1.2.3-beta.45` is published as `1.2.3b45`. */
export const pythonVersion = (version: string) => version.replace(BETA, '$1b$2');

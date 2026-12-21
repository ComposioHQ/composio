import { Data, Duration, Effect, Option } from 'effect';
import semver from 'semver';
import type { ReleaseManifestV1 } from './release-signature';

/**
 * Which release the background updater takes: the newest one in the signed stable index that is
 * newer than the installed version, above the skip threshold, not failed in the last day, signed
 * for this platform, and soaked.
 */

/** A version that failed to install automatically is not tried again for this long. */
export const RETRY_FAILED_AFTER = Duration.hours(24);

/** What checking one release's signed manifest found. */
export type ManifestCheck = Data.TaggedEnum<{
  /** Verified with a stable-role key, and bound to this product, version and channel. */
  Verified: { readonly manifest: ReleaseManifestV1 };
  /** Published without a manifest: an unattended update never installs one. */
  // eslint-disable-next-line typescript/no-empty-object-type -- a tagged enum case without fields is written {}
  Unsigned: {};
  /** The manifest could not be fetched or did not verify. */
  Refused: { readonly reason: string };
}>;
export const ManifestCheck = Data.taggedEnum<ManifestCheck>();

export interface FailedAttempt {
  readonly version: string;
  readonly at: Date;
}

export interface CandidateFacts {
  /** The verified stable index's versions, newest first. */
  readonly releases: ReadonlyArray<string>;
  readonly installed: string;
  /** `update-skip.txt`: no version at or below it is taken. */
  readonly skipThrough: Option.Option<string>;
  /** The last automatic attempt that failed, if any. */
  readonly failed: Option.Option<FailedAttempt>;
  readonly now: Date;
  /** The archive names this platform can install; the manifest must list one. */
  readonly assetNames: ReadonlyArray<string>;
}

/** Why no release was taken, most telling first. */
const NONE_REASONS = ['soaking', 'backed-off', 'unverified', 'skipped', 'up-to-date'] as const;

export type NoCandidateReason = (typeof NONE_REASONS)[number];

export type CandidateChoice = Data.TaggedEnum<{
  Chosen: { readonly version: string };
  None: { readonly reason: NoCandidateReason };
}>;
export const CandidateChoice = Data.taggedEnum<CandidateChoice>();

/** Whether an index entry is worth fetching a manifest for. */
const entryVerdict = (version: string, facts: CandidateFacts) => {
  if (semver.valid(version) === null || !semver.gt(version, facts.installed)) return 'up-to-date';

  if (
    Option.exists(
      facts.skipThrough,
      skip => semver.valid(skip) !== null && semver.lte(version, skip)
    )
  ) {
    return 'skipped';
  }

  const backedOff = Option.exists(
    facts.failed,
    failed =>
      failed.version === version &&
      facts.now.getTime() - failed.at.getTime() < Duration.toMillis(RETRY_FAILED_AFTER)
  );

  return backedOff ? 'backed-off' : 'eligible';
};

/** Whether a release's checked manifest lets the updater take it now. */
const manifestVerdict = (check: ManifestCheck, facts: CandidateFacts) =>
  ManifestCheck.$match(check, {
    Unsigned: () => 'unverified' as const,
    Refused: () => 'unverified' as const,
    Verified: ({ manifest }) => {
      if (!facts.assetNames.some(name => manifest.files.has(name))) return 'unverified' as const;

      const soakedAt = manifest.releasedAt.getTime() + manifest.soakHours * 3_600_000;

      return soakedAt <= facts.now.getTime() ? ('take' as const) : ('soaking' as const);
    },
  });

/**
 * Walks the index newest first and takes the first release that passes every check, fetching a
 * manifest only for an entry that passed the others. The comparisons use the version the manifest
 * signs, which `checkManifest` binds to the entry.
 */
export const chooseCandidate = <R>(
  facts: CandidateFacts,
  checkManifest: (version: string) => Effect.Effect<ManifestCheck, never, R>
): Effect.Effect<CandidateChoice, never, R> =>
  Effect.gen(function* () {
    const seen = new Set<NoCandidateReason>();

    for (const version of facts.releases) {
      const entry = entryVerdict(version, facts);

      if (entry !== 'eligible') {
        seen.add(entry);
        continue;
      }

      const verdict = manifestVerdict(yield* checkManifest(version), facts);

      if (verdict === 'take') return CandidateChoice.Chosen({ version });

      seen.add(verdict);
    }

    return CandidateChoice.None({
      reason: NONE_REASONS.find(reason => seen.has(reason)) ?? 'up-to-date',
    });
  });

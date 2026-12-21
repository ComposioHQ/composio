import { Data, Duration, Effect, Option } from 'effect';
import semver from 'semver';
import type { ReleaseManifestV1 } from './release-signature';

/**
 * Which release the background updater takes: the newest one in the signed stable index that is
 * newer than the installed version, above the skip threshold, not failed in the last day, signed
 * for this platform, and soaked.
 */

export const RETRY_FAILED_AFTER = Duration.hours(24);

export type ManifestCheck = Data.TaggedEnum<{
  Verified: { readonly manifest: ReleaseManifestV1 };
  Unsigned: Record<never, never>;
  Refused: { readonly reason: string };
}>;
export const ManifestCheck = Data.taggedEnum<ManifestCheck>();

export interface FailedAttempt {
  readonly version: string;
  readonly at: Date;
}

export interface CandidateFacts {
  readonly releases: ReadonlyArray<string>;
  readonly installed: string;
  readonly skipThrough: Option.Option<string>;
  /** Every failure the updater remembers; one of a release within `RETRY_FAILED_AFTER` backs it off. */
  readonly failed: ReadonlyArray<FailedAttempt>;
  readonly now: Date;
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

  const backedOff = facts.failed.some(
    failed =>
      failed.version === version &&
      facts.now.getTime() - failed.at.getTime() < Duration.toMillis(RETRY_FAILED_AFTER)
  );

  return backedOff ? 'backed-off' : 'eligible';
};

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

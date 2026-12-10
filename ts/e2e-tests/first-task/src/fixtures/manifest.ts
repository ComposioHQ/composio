/**
 * `manifest.json`: what a recorded bundle was recorded from. Replay trusts a bundle only
 * while everything listed here still matches the present; `checkBundle` is that comparison.
 */
import { Schema } from 'effect';
import { firstTaskConfig } from '../config';
import { Funnel, Surface, TurnVerdict } from '../domain';

export const FileDigest = Schema.Struct({
  /** Relative to the bundle directory, with forward slashes. */
  path: Schema.String,
  sha256: Schema.String,
  bytes: Schema.Number,
});
export type FileDigest = typeof FileDigest.Type;

export const Manifest = Schema.Struct({
  /** `recording.format` at the time of recording. */
  format: Schema.Number,
  rowId: Schema.String,
  case: Schema.Struct({ id: Schema.String, sourceHash: Schema.String }),
  model: Schema.NullOr(
    Schema.Struct({
      label: Schema.String,
      advertisedId: Schema.NullOr(Schema.String),
      observedId: Schema.NullOr(Schema.String),
    })
  ),
  surface: Surface,
  /**
   * The staging user the variant ran as. Request bodies carry it, so a replay sends the same ID.
   */
  userId: Schema.optional(Schema.String),
  /**
   * The official reference the live batch refreshed before this recording: when it was
   * fetched, and the passages the expected verdicts rest on.
   */
  reference: Schema.optional(
    Schema.Struct({
      fetchedAt: Schema.String,
      passages: Schema.Array(
        Schema.Struct({
          id: Schema.String,
          url: Schema.String,
          tool: Schema.String,
          found: Schema.Boolean,
          passage: Schema.String,
        })
      ),
      /**
       * The same statements read straight from the official pages, with no Composio tool in
       * between. `status` is null when the page did not answer; `found` is then false and
       * says nothing about the page.
       */
      independent: Schema.optional(
        Schema.Struct({
          fetchedAt: Schema.String,
          passages: Schema.Array(
            Schema.Struct({
              id: Schema.String,
              url: Schema.String,
              status: Schema.NullOr(Schema.Number),
              found: Schema.Boolean,
              passage: Schema.String,
            })
          ),
        })
      ),
    })
  ),
  /** Versions of what ran. `null` where the surface has no such part. */
  versions: Schema.Struct({
    sdk: Schema.NullOr(Schema.String),
    cli: Schema.NullOr(Schema.String),
    host: Schema.NullOr(Schema.String),
    plugin: Schema.NullOr(Schema.String),
  }),
  /** Digest of the session tool definitions the subject saw. */
  toolSchemaDigest: Schema.NullOr(Schema.String),
  /** Digest of the prompt, skill and rubric revisions the recording depends on. */
  promptRevisionDigest: Schema.NullOr(Schema.String),
  /** Host recordings created before this field used the configured recording platform. */
  hostPlatform: Schema.optional(Schema.String),
  recordedAt: Schema.String,
  provenance: Schema.Struct({
    batchId: Schema.String,
    repoSha: Schema.String,
    /** Only a live run against the real services may produce a bundle. */
    recordedBy: Schema.Literal('trusted-live'),
  }),
  /**
   * The verdict of the live run this bundle was recorded from, in brief. A bundle is accepted
   * with either status: `failed` records that the model failed the case live, and a replay
   * of the bundle is then expected to fail on the same checks.
   */
  lastLiveVerdict: Schema.Struct({
    status: Schema.Literals(['passed', 'failed']),
    turns: Schema.Array(
      Schema.Struct({
        turn: Schema.Number,
        passed: Schema.Boolean,
        /** IDs of the decisive checks the turn failed. Absent in bundles written before it existed. */
        failedChecks: Schema.optional(Schema.Array(Schema.String)),
      })
    ),
    firstAttempt: Schema.Boolean,
    recovered: Schema.Boolean,
  }),
  /**
   * When the stored trace was last graded again offline, after a scorer change. The verdict
   * and the case source hash above are then the regrade's; the recorded traffic is the live
   * run's, untouched. Absent while the verdict is still the one graded during the live run.
   */
  regradedAt: Schema.optional(Schema.String),
  /** The recorded turns replay must serve, each exactly once. */
  turns: Schema.Struct({
    llm: Schema.Array(Schema.String),
    backend: Schema.Array(Schema.String),
    judge: Schema.Array(Schema.String),
    /** The dashboard exchanges of a CLI recording. Absent from every other bundle. */
    dashboard: Schema.optional(Schema.Array(Schema.String)),
  }),
  /** Every other file of the bundle, so a truncated or edited bundle is noticed on read. */
  files: Schema.Array(FileDigest),
});
export type Manifest = typeof Manifest.Type;

/**
 * `verdict.json`: the full verdict of the live run. Replay grades the replayed trace again
 * and compares; it never overwrites this file. Only `regrade` does, with the verdict the
 * current graders give the live run's stored trace.
 */
export const LiveVerdict = Schema.Struct({
  source: Schema.Literal('live'),
  batchId: Schema.String,
  recordedAt: Schema.String,
  passed: Schema.Boolean,
  turns: Schema.Array(TurnVerdict),
  funnel: Funnel,
  firstAttempt: Schema.Boolean,
  recovered: Schema.Boolean,
});
export type LiveVerdict = typeof LiveVerdict.Type;

/** IDs of the checks that decided a failed turn: every failed check that is not diagnostic. */
export const failedCheckIds = (turn: TurnVerdict): ReadonlyArray<string> =>
  turn.checks.filter(check => !check.passed && check.diagnostic !== true).map(check => check.id);

export type StaleCode =
  | 'format-changed'
  | 'case-source-changed'
  | 'tool-schema-changed'
  | 'sdk-version-changed'
  | 'too-old'
  | 'recorded-in-future'
  | 'model-id-changed'
  | 'cli-version-changed'
  | 'host-version-changed'
  | 'plugin-version-changed'
  | 'prompt-revision-changed';

export interface StaleReason {
  readonly code: StaleCode;
  readonly detail: string;
}

export type Freshness =
  | { readonly status: 'fresh' }
  | { readonly status: 'stale'; readonly reasons: ReadonlyArray<StaleReason> };

/** The present a bundle is compared with. */
export interface CurrentState {
  /** The moment of the check. */
  readonly now: Date | string;
  readonly caseSourceHash: string;
  /** Digest of the tools the session offers now; `null` for a surface without session tools. */
  readonly toolSchemaDigest: string | null;
  /** Version of the SDK the variant would run now; `null` for a surface without one. */
  readonly sdkVersion: string | null;
  /** The catalog ID the config maps the model to now; `null` for a variant without a model. */
  readonly modelAdvertisedId: string | null;
  /** Compared only when given. */
  readonly cliVersion?: string | null;
  readonly hostVersion?: string | null;
  readonly pluginVersion?: string | null;
  readonly promptRevisionDigest?: string | null;
  /** Defaults to `recording.format`. */
  readonly format?: number;
  /** Defaults to `recording.maxAgeDays`. */
  readonly maxAgeDays?: number;
  /** When true, expired bundles are allowed to replay (for example on PR CI before weekly refresh). */
  readonly allowExpired?: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** How far ahead of the checking clock a recording's timestamp may be before it is refused. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

const shown = (value: string | number | null): string => (value === null ? 'none' : String(value));

/**
 * Matches a recorded SDK version against the current one. A checkout recording replays against
 * any checkout: the checkout's source changes with every commit, so its version number only
 * moves at a release and says nothing the replay itself does not check. When
 * `allowCheckoutVersionDrift` is enabled (set on PR replay via `FIRST_TASK_SDK_SOURCE=checkout`),
 * a checkout SDK can also replay a published recording of another version until the next weekly
 * refresh updates the archive.
 */
export const sdkVersionMatches = (
  recorded: string | null,
  current: string | null,
  allowCheckoutVersionDrift = process.env.FIRST_TASK_SDK_SOURCE === 'checkout'
): boolean => {
  if (recorded === current) return true;

  if (recorded === null || current === null) return false;

  if (recorded.startsWith('checkout:') && current.startsWith('checkout:')) return true;

  if (allowCheckoutVersionDrift && current.startsWith('checkout:')) {
    return recorded.startsWith('published:') || recorded.startsWith('checkout:');
  }

  return (
    recorded.startsWith('published:') &&
    current.startsWith('checkout:') &&
    recorded.slice('published:'.length) === current.slice('checkout:'.length)
  );
};

/**
 * Whether a bundle may still be replayed. Every reason it may not is listed, not only the
 * first, so one re-record run can be planned from the answer.
 */
export const checkBundle = (manifest: Manifest, current: CurrentState): Freshness => {
  const reasons: Array<StaleReason> = [];

  const differs = (
    code: StaleCode,
    what: string,
    recorded: string | number | null,
    now: string | number | null
  ) => {
    if (recorded !== now) {
      reasons.push({
        code,
        detail: what + ' was ' + shown(recorded) + ' when recorded and is ' + shown(now) + ' now',
      });
    }
  };

  differs(
    'format-changed',
    'recording format',
    manifest.format,
    current.format ?? firstTaskConfig.recording.format
  );
  differs(
    'case-source-changed',
    'source of ' + manifest.case.id + ' (prompt, session or grader)',
    manifest.case.sourceHash,
    current.caseSourceHash
  );
  differs(
    'tool-schema-changed',
    'tool schema digest',
    manifest.toolSchemaDigest,
    current.toolSchemaDigest
  );

  if (!sdkVersionMatches(manifest.versions.sdk, current.sdkVersion)) {
    reasons.push({
      code: 'sdk-version-changed',
      detail:
        'SDK version was ' +
        shown(manifest.versions.sdk) +
        ' when recorded and is ' +
        shown(current.sdkVersion) +
        ' now',
    });
  }

  differs(
    'model-id-changed',
    'advertised model ID',
    manifest.model?.advertisedId ?? null,
    current.modelAdvertisedId
  );

  if (current.cliVersion !== undefined) {
    differs('cli-version-changed', 'CLI version', manifest.versions.cli, current.cliVersion);
  }

  if (current.hostVersion !== undefined) {
    differs('host-version-changed', 'host version', manifest.versions.host, current.hostVersion);
  }

  if (current.pluginVersion !== undefined) {
    differs(
      'plugin-version-changed',
      'plugin revision',
      manifest.versions.plugin,
      current.pluginVersion
    );
  }

  if (current.promptRevisionDigest !== undefined) {
    differs(
      'prompt-revision-changed',
      'subject system prompt or judge configuration digest',
      manifest.promptRevisionDigest,
      current.promptRevisionDigest
    );
  }

  const maxAgeDays = current.maxAgeDays ?? firstTaskConfig.recording.maxAgeDays;
  const recordedAt = Date.parse(manifest.recordedAt);
  const now = typeof current.now === 'string' ? Date.parse(current.now) : current.now.getTime();
  const allowExpired = current.allowExpired ?? process.env.FIRST_TASK_WARN_STALE_AGE === '1';

  if (Number.isNaN(recordedAt) || Number.isNaN(now)) {
    reasons.push({
      code: 'too-old',
      detail: 'the age cannot be computed: recordedAt or the current time is not a timestamp',
    });
  } else if (recordedAt - now > CLOCK_SKEW_MS) {
    // A timestamp ahead of the clock would otherwise never age out.
    reasons.push({
      code: 'recorded-in-future',
      detail: 'recordedAt is ' + manifest.recordedAt + ', which is later than the current time',
    });
  } else if (!allowExpired && now - recordedAt > maxAgeDays * DAY_MS) {
    reasons.push({
      code: 'too-old',
      detail:
        'recorded ' +
        Math.floor((now - recordedAt) / DAY_MS) +
        ' days ago on ' +
        manifest.recordedAt +
        '; the limit is ' +
        maxAgeDays +
        ' days',
    });
  }

  return reasons.length === 0 ? { status: 'fresh' } : { status: 'stale', reasons };
};

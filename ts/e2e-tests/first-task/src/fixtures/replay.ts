/**
 * The check that a replay used its recording completely and used nothing else, and that it
 * arrived at the verdict the live run had. A replay that skipped a recorded turn, asked for
 * one that was never recorded, was served one the manifest does not list, or graded
 * differently from the live run did not reproduce the recorded run and must not count as if
 * it had.
 */
import { Data, Effect } from 'effect';
import type { Funnel, TurnVerdict } from '../domain';
import { scrub } from '../scan/index';
import { failedCheckIds, type LiveVerdict, type Manifest } from './manifest';

export type ReplayChannel = 'llm' | 'backend' | 'judge' | 'dashboard';

/** What one replayer saw. The AIMock and cassette replayers each report one of these. */
export interface ChannelReport {
  /** IDs of the recorded turns that were served, once per time served. */
  readonly served: ReadonlyArray<string>;
  /** A short description of every request no recorded turn matched. */
  readonly unmatched: ReadonlyArray<string>;
  /** IDs of every turn the replayer loaded and could have served, when it reports them. */
  readonly loaded?: ReadonlyArray<string>;
}

export type ReplayReport = Readonly<Partial<Record<ReplayChannel, ChannelReport>>>;

export interface ReplayIssue {
  readonly channel: ReplayChannel;
  /**
   * `missing`: the manifest lists the turn and the bundle's files do not hold it.
   * `unused`: recorded and never served. `unmatched`: a request nothing recorded answers.
   * `duplicate`: served more than once. `foreign`: served and not part of this bundle.
   * `unlisted`: held by the bundle's files or loaded by the replayer, and not in the manifest.
   */
  readonly kind: 'missing' | 'unused' | 'unmatched' | 'duplicate' | 'foreign' | 'unlisted';
  readonly turn: string;
}

export class ReplayMismatch extends Data.TaggedError('first-task/ReplayMismatch')<{
  readonly rowId: string;
  readonly issues: ReadonlyArray<ReplayIssue>;
  /** How the replayed verdict differs from the last live one. Empty when it was not compared. */
  readonly verdict: ReadonlyArray<string>;
  readonly message: string;
}> {}

/** The parts of a bundle the check reads. */
export interface ReplayExpectation {
  readonly manifest: Pick<Manifest, 'rowId' | 'turns'>;
  /** The turn IDs the bundle's files actually hold. Only a CLI bundle holds dashboard turns. */
  readonly present: Readonly<Record<Exclude<ReplayChannel, 'dashboard'>, ReadonlyArray<string>>> & {
    readonly dashboard?: ReadonlyArray<string>;
  };
}

const CHANNELS: ReadonlyArray<ReplayChannel> = ['llm', 'backend', 'judge', 'dashboard'];

/** Every way a replay departed from its recording. Empty when it replayed it exactly. */
export const replayIssues = (
  bundle: ReplayExpectation,
  report: ReplayReport
): ReadonlyArray<ReplayIssue> =>
  CHANNELS.flatMap(channel => {
    const expected = bundle.manifest.turns[channel] ?? [];
    const held = bundle.present[channel] ?? [];
    const present = new Set(held);
    const served = report[channel]?.served ?? [];
    const servedOnce = new Set(served);

    const issue = (kind: ReplayIssue['kind']) => (turn: string) => ({ channel, kind, turn });

    return [
      ...expected.filter(turn => !present.has(turn)).map(issue('missing')),
      ...expected.filter(turn => present.has(turn) && !servedOnce.has(turn)).map(issue('unused')),
      ...(report[channel]?.unmatched ?? []).map(request => issue('unmatched')(scrub(request))),
      ...[...servedOnce].flatMap(turn =>
        served.indexOf(turn) === served.lastIndexOf(turn) ? [] : [issue('duplicate')(turn)]
      ),
      ...[...servedOnce].flatMap(turn => (expected.includes(turn) ? [] : [issue('foreign')(turn)])),
      ...[...new Set([...held, ...(report[channel]?.loaded ?? [])])].flatMap(turn =>
        expected.includes(turn) || servedOnce.has(turn) ? [] : [issue('unlisted')(turn)]
      ),
    ];
  });

const shownChecks = (ids: ReadonlyArray<string>): string =>
  ids.length === 0 ? 'no failed check' : ids.join(', ');

/**
 * What a replay holds of the verdict it reached. The row a replay writes has all of these; a
 * caller that only holds per-turn verdicts leaves the rest out, and those comparisons are then
 * not made.
 */
export interface ReplayedVerdict {
  readonly turns: ReadonlyArray<TurnVerdict>;
  readonly firstAttempt?: boolean;
  readonly recovered?: boolean;
  readonly funnel?: Funnel;
}

/** The verdict fields a bundle's `verdict.json` keeps, and a replay has to reproduce. */
export type LiveVerdictFields = Pick<
  LiveVerdict,
  'passed' | 'turns' | 'firstAttempt' | 'recovered' | 'funnel'
>;

const FUNNEL_STEPS = ['setup', 'discovery', 'correctTool', 'execution', 'groundedAnswer'] as const;

/** A funnel step as a sentence's object: reached, missed, or never got there. */
const funnelState = (value: boolean | null): string => {
  if (value === null) return 'not reached';

  return value ? 'reached' : 'missed';
};

/**
 * How a replayed verdict differs from the last live one: a turn that passed on one side
 * only, a turn that failed on both and not on the same decisive checks, a funnel that stopped
 * somewhere else, or a different first attempt / recovery. The last two are what `regrade`
 * compares (`sameGrading`), so the replay compares them too: the two acceptance paths must not
 * disagree about what "the same verdict" is. Empty when the replay reproduced the live verdict,
 * passed or failed. `null` is a replay that produced no verdict at all.
 */
export const verdictDifferences = (
  live: LiveVerdictFields,
  replayed: ReplayedVerdict | null
): ReadonlyArray<string> => {
  if (replayed === null) return ['the replay produced no verdict'];

  if (replayed.turns.length !== live.turns.length) {
    return [
      'the live run graded ' +
        live.turns.length +
        ' turn(s) and the replay ' +
        replayed.turns.length,
    ];
  }

  const fields: ReadonlyArray<string> = [
    ...(replayed.firstAttempt === undefined || replayed.firstAttempt === live.firstAttempt
      ? []
      : [
          `the live run's firstAttempt was ${live.firstAttempt} and the replay's is ${replayed.firstAttempt}`,
        ]),
    ...(replayed.recovered === undefined || replayed.recovered === live.recovered
      ? []
      : [
          `the live run's recovered was ${live.recovered} and the replay's is ${replayed.recovered}`,
        ]),
    ...(replayed.funnel === undefined
      ? []
      : FUNNEL_STEPS.flatMap(step =>
          replayed.funnel?.[step] === live.funnel[step]
            ? []
            : [
                `the funnel step ${step} ${funnelState(live.funnel[step])} live and ${funnelState(replayed.funnel?.[step] ?? null)} in the replay`,
              ]
        )),
  ];
  const turns = live.turns.flatMap((turn, index) => {
    const again = replayed.turns[index];

    if (again === undefined) return [];

    const then = failedCheckIds(turn);
    const now = failedCheckIds(again);
    const same =
      turn.passed === again.passed &&
      then.length === now.length &&
      then.every(id => now.includes(id));

    return same
      ? []
      : [
          'turn ' +
            turn.turn +
            ' ' +
            (turn.passed ? 'passed' : 'failed') +
            ' live (' +
            shownChecks(then) +
            ') and ' +
            (again.passed ? 'passed' : 'failed') +
            ' in the replay (' +
            shownChecks(now) +
            ')',
        ];
  });

  // The headline first: a row that disagrees about it has already departed from its recording.
  return [...fields, ...turns];
};

/**
 * Fails, listing every issue, unless the replay served each recorded turn exactly once.
 * When the replayed verdict is given, it also has to be the last live verdict.
 */
export const verifyReplay = (
  bundle: ReplayExpectation & { readonly verdict?: LiveVerdictFields },
  report: ReplayReport,
  replayed?: ReplayedVerdict | null
): Effect.Effect<void, ReplayMismatch> => {
  const issues = replayIssues(bundle, report);
  const verdict =
    replayed === undefined || bundle.verdict === undefined
      ? []
      : verdictDifferences(bundle.verdict, replayed);

  return issues.length === 0 && verdict.length === 0
    ? Effect.void
    : Effect.fail(
        new ReplayMismatch({
          rowId: bundle.manifest.rowId,
          issues,
          verdict,
          message:
            'replay of ' +
            bundle.manifest.rowId +
            ' did not match its recording: ' +
            [
              ...issues.map(issue => issue.kind + ' ' + issue.channel + ' turn ' + issue.turn),
              ...verdict,
            ].join('; '),
        })
      );
};

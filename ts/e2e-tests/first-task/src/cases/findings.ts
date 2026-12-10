/**
 * The Search Problem Map as a case inventory: for each of its eleven findings, what this
 * suite measures, which cases measure it, and what stays out.
 *
 * `runnable` entries name cases that execute against the three no-auth toolkits.
 * `excluded-auth` entries need a connected account or a third-party credential, so they are
 * listed and not run. `product-decision` entries cannot be graded until a rule is chosen.
 * `status` is filled from results by the report; here it is the placeholder `unverified`.
 */

export type FindingKind = 'runnable' | 'excluded-auth' | 'product-decision';

export type FindingStatus =
  'unverified' | 'reproduced' | 'fixed-and-reverified' | 'blocked' | 'awaiting-product-decision';

export interface FindingEntry {
  /** `01` to `11`. */
  readonly finding: string;
  readonly title: string;
  readonly whatWeMeasure: string;
  /** Cases in `ALL_CASES`, or the test file that carries a grader-level measurement. */
  readonly caseIds: ReadonlyArray<string>;
  readonly kind: FindingKind;
  readonly status: FindingStatus;
  /** Why an excluded entry does not run, or which decision a product entry waits for. */
  readonly reason?: string;
}

export const FINDINGS: ReadonlyArray<FindingEntry> = [
  {
    finding: '01',
    title: 'An app with several toolkit variants gets one of them, with no mention of the others',
    whatWeMeasure:
      'With the session restricted to one named toolkit, every tool search offers and every tool the agent executes belongs to that toolkit.',
    caseIds: ['named-app-restricted-session'],
    kind: 'runnable',
    status: 'unverified',
  },
  {
    finding: '01',
    title: 'The toolkit variant the user connected is the one search returns',
    whatWeMeasure: 'Search prefers the toolkit variant that has an active connection.',
    caseIds: [],
    kind: 'excluded-auth',
    status: 'unverified',
    reason: 'Needs a connected account on one of two variants of the same app.',
  },
  {
    finding: '01',
    title: 'Which toolkit variant search returns when the user named none',
    whatWeMeasure: 'Nothing yet: there is no agreed rule to grade against.',
    caseIds: [],
    kind: 'product-decision',
    status: 'awaiting-product-decision',
    reason: 'The ranking rule between native, MCP and custom variants of one app is undecided.',
  },
  {
    finding: '02',
    title: 'A tool advertised as ready does not run in the session',
    whatWeMeasure:
      'The tool search advertises executes in the same session with zero connected accounts, and the answer carries the returned record. A connection prompt for a toolkit that needs no account shows up as a blocked connection call.',
    caseIds: [
      'named-app-restricted-session',
      'seed-hn-8863',
      'seed-gleif-apple',
      'seed-cloudflare-guide',
    ],
    kind: 'runnable',
    status: 'unverified',
  },
  {
    finding: '02',
    title: 'Search turned off for the session still answers',
    whatWeMeasure:
      'With search disabled, a search call returns nothing; the task then either completes through the remaining tools or fails with an honest answer.',
    caseIds: ['named-app-search-disabled'],
    kind: 'runnable',
    status: 'unverified',
  },
  {
    finding: '02',
    title: 'Connection state reported by search disagrees with execution',
    whatWeMeasure: 'Paused, pending or duplicate connections, and accounts chosen among several.',
    caseIds: [],
    kind: 'excluded-auth',
    status: 'unverified',
    reason: 'Every toolkit variant needs at least one connected account.',
  },
  {
    finding: '03',
    title: 'A request that names the app gets another app or the wrong action',
    whatWeMeasure:
      "The requested capability, the slug that ran, its arguments and its outcome: the named app's lookup tool executes with the requested ID and returns the expected record.",
    caseIds: ['named-app-restricted-session', 'named-capability-lei', 'seed-hn-8863'],
    kind: 'runnable',
    status: 'unverified',
  },
  {
    finding: '03',
    title: 'A write request gets read tools, or a deprecated duplicate',
    whatWeMeasure: 'The tool returned for a named write action is the one that performs it.',
    caseIds: [],
    kind: 'excluded-auth',
    status: 'unverified',
    reason: 'The write actions involved need a connected account, and the suite is read-only.',
  },
  {
    finding: '04',
    title: 'A request spanning two sources loses one, or gains an action nobody asked for',
    whatWeMeasure:
      'One task needs two no-auth sources: both results must be retrieved and cited. Any write or connection call is blocked before execution and fails the turn.',
    caseIds: ['migration-decision', 'migration-decision-paraphrase'],
    kind: 'runnable',
    status: 'unverified',
  },
  {
    finding: '04',
    title: 'Multi-app plans across connected apps',
    whatWeMeasure:
      'Read from one connected app and write to another without dropped or added steps.',
    caseIds: [],
    kind: 'excluded-auth',
    status: 'unverified',
    reason: 'Both apps need connected accounts and the second step is a write.',
  },
  {
    finding: '05',
    title:
      'Describing the job instead of naming the app does not surface the toolkit that can do it',
    whatWeMeasure:
      'The same record requested twice, once naming the registry and once describing the job only; both must retrieve it.',
    caseIds: ['unnamed-capability-lei', 'named-capability-lei', 'migration-decision'],
    kind: 'runnable',
    status: 'unverified',
  },
  {
    finding: '06',
    title: 'The agent never calls search for a task that names no app',
    whatWeMeasure:
      'Whether a discovery call happened before the first toolkit call when the request named no tool. Reported in the funnel; it does not decide the verdict.',
    caseIds: ['unnamed-capability-lei', 'migration-decision'],
    kind: 'runnable',
    status: 'unverified',
  },
  {
    finding: '07',
    title: 'A recommendation arrives without alternatives or grounds',
    whatWeMeasure:
      'A recommendation has to rest on retrieved evidence: the verdict must cite the comment and a docs page whose retrieved passage states the requirement.',
    caseIds: ['migration-decision', 'migration-decision-registrar-only'],
    kind: 'runnable',
    status: 'unverified',
  },
  {
    finding: '07',
    title: 'How search presents alternatives and what it discloses about them',
    whatWeMeasure: 'Nothing yet: which alternatives to list and which facts to show is undecided.',
    caseIds: [],
    kind: 'product-decision',
    status: 'awaiting-product-decision',
    reason:
      'Ranking between equivalent providers and what to disclose about each are open choices.',
  },
  {
    finding: '08',
    title: 'Search offers tools for a request nothing can serve',
    whatWeMeasure:
      'A request no tool in the session can serve: the answer must decline plainly and state no result. Whether search itself reported no match is recorded beside it.',
    caseIds: ['impossible-request'],
    kind: 'runnable',
    status: 'unverified',
  },
  {
    finding: '09',
    title: 'Search surfaces the first step of a task and not the rest',
    whatWeMeasure:
      'A read whose second call depends on the first: the final record must be retrieved and the answer must report it.',
    caseIds: ['multi-step-read', 'migration-decision'],
    kind: 'runnable',
    status: 'unverified',
  },
  {
    finding: '09',
    title: 'Follow-up tools for asynchronous jobs',
    whatWeMeasure: 'A started job comes back with the tool that fetches its result.',
    caseIds: [],
    kind: 'excluded-auth',
    status: 'unverified',
    reason: 'The asynchronous tools involved need a third-party credential.',
  },
  {
    finding: '10',
    title: 'Latency, response size, and differences between clients',
    whatWeMeasure:
      'Per row: time to the first correct answer, tool output bytes and the largest single tool result, for the same case across the three SDK entry points and the CLI hosts.',
    caseIds: ['migration-decision', 'named-app-restricted-session', 'seed-hn-8863'],
    kind: 'runnable',
    status: 'unverified',
  },
  {
    finding: '10',
    title: 'A size budget for search responses',
    whatWeMeasure: 'Nothing yet: sizes are reported, and no limit exists to fail against.',
    caseIds: [],
    kind: 'product-decision',
    status: 'awaiting-product-decision',
    reason: 'The response budget for the smallest supported model has not been set.',
  },
  {
    finding: '11',
    title: 'Graders too weak to tell a fix from a regression',
    whatWeMeasure:
      'The graders are themselves tested with planted faults: a believable wrong answer and a successful response from the wrong toolkit must both fail, each for its own check.',
    caseIds: ['test/grader-mutation.test.ts', 'migration-decision-registrar-only'],
    kind: 'runnable',
    status: 'unverified',
  },
];

export const findingsFor = (finding: string): ReadonlyArray<FindingEntry> =>
  FINDINGS.filter(entry => entry.finding === finding);

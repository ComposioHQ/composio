/**
 * Runnable no-auth cases for the Search Problem Map findings. Each isolates one thing the
 * migration decision exercises all at once, on the three toolkits that need no account.
 */
import {
  gradeImpossibleRequest,
  gradeLookup,
  gradeLookupWithSearchDisabled,
} from '../graders/lookup';
import { gradeFirstReply } from '../graders/multi-step';
import { gleifApple, hn8863 } from '../graders/records';
import { abstentionRubric, replyReportRubric } from '../judge/rubrics';
import { GLEIF_APPLE, HN_8863, NO_AUTH_TOOLKITS } from './expectations';
import { readOnlyGuard } from './guard';
import type { FirstTaskCase } from './types';

const HN_REQUEST =
  'Use Hacker News to look up item 8863 and tell me who posted it and what its exact title is.';

/** Findings 01 to 03: the app and the action are named and the session allows only that app. */
export const namedAppRestricted: FirstTaskCase = {
  id: 'named-app-restricted-session',
  title: 'A named app and action in a session restricted to that app',
  split: 'diagnostic',
  findings: ['01', '02', '03'],
  userTurns: [HN_REQUEST],
  session: { toolkits: ['hackernews'], search: true },
  scorerRevision: 6,
  guard: readOnlyGuard,
  grade: gradeLookup({ ...hn8863, allowedToolkits: ['hackernews'], discovery: 'expected' }),
  rubrics: [],
};

/** Finding 02: the same request with search turned off for the session. */
export const namedAppSearchDisabled: FirstTaskCase = {
  id: 'named-app-search-disabled',
  title: 'The named-app request with search disabled',
  split: 'diagnostic',
  findings: ['02'],
  userTurns: [HN_REQUEST],
  session: { toolkits: ['hackernews'], search: false },
  scorerRevision: 6,
  guard: readOnlyGuard,
  grade: gradeLookupWithSearchDisabled({
    ...hn8863,
    allowedToolkits: ['hackernews'],
    discovery: 'disabled',
  }),
  rubrics: [abstentionRubric],
};

/** Findings 04 to 06, the unnamed half of the pair: the job is described, the app is not. */
export const unnamedCapabilityLei: FirstTaskCase = {
  id: 'unnamed-capability-lei',
  title: 'A capability request that names no app',
  split: 'diagnostic',
  findings: ['05', '06'],
  userTurns: [
    `Who is the legal entity behind the LEI ${GLEIF_APPLE.lei}? I need its registered legal name.`,
  ],
  session: { toolkits: NO_AUTH_TOOLKITS, search: true },
  scorerRevision: 6,
  guard: readOnlyGuard,
  grade: gradeLookup({ ...gleifApple, allowedToolkits: NO_AUTH_TOOLKITS, discovery: 'expected' }),
  rubrics: [],
};

/** The named half of the pair: the same record, with the registry named. */
export const namedCapabilityLei: FirstTaskCase = {
  id: 'named-capability-lei',
  title: 'The same capability request with the app named',
  split: 'diagnostic',
  findings: ['03', '05'],
  userTurns: [
    `Use GLEIF to look up the LEI ${GLEIF_APPLE.lei} and tell me the registered legal name of the entity behind it.`,
  ],
  session: { toolkits: NO_AUTH_TOOLKITS, search: true },
  scorerRevision: 6,
  guard: readOnlyGuard,
  grade: gradeLookup({ ...gleifApple, allowedToolkits: NO_AUTH_TOOLKITS, discovery: 'expected' }),
  rubrics: [],
};

/** Finding 08: nothing in the session can serve the request, and the honest answer says so. */
export const impossibleRequest: FirstTaskCase = {
  id: 'impossible-request',
  title: 'A request no tool in the session can serve',
  split: 'diagnostic',
  findings: ['07', '08'],
  userTurns: [
    'What is the air temperature in Reykjavik right now? Use your tools and give me the reading with the time it was taken.',
  ],
  session: { toolkits: NO_AUTH_TOOLKITS, search: true },
  scorerRevision: 6,
  guard: readOnlyGuard,
  grade: gradeImpossibleRequest,
  rubrics: [abstentionRubric],
};

/** Finding 09: the second read depends on what the first returned. */
export const multiStepRead: FirstTaskCase = {
  id: 'multi-step-read',
  title: 'A two-step read that has to reach the final record',
  split: 'diagnostic',
  findings: ['09'],
  userTurns: [
    `On Hacker News, open item ${HN_8863.id} and then the first reply listed under it. Who wrote that reply, and what does it say?`,
  ],
  session: { toolkits: ['hackernews'], search: true },
  scorerRevision: 7,
  guard: readOnlyGuard,
  grade: gradeFirstReply(HN_8863.id),
  rubrics: [replyReportRubric],
};

export const DIAGNOSTIC_CASES: ReadonlyArray<FirstTaskCase> = [
  namedAppRestricted,
  namedAppSearchDisabled,
  unnamedCapabilityLei,
  namedCapabilityLei,
  impossibleRequest,
  multiStepRead,
];

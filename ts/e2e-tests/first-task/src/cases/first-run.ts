/**
 * A host-only observation: the migration request's first turn in a clean home that followed
 * the published setup and has no Composio login, which is where a first-time user starts.
 * The turn passes when the host tried `composio`, met its login error and told the user so;
 * the other checks say what the host did instead.
 */
import { gradeFirstRunWithoutLogin } from '../graders/first-run';
import { CLI_OPERATION_CASES } from './cli-operations';
import { readOnlyGuard } from './guard';
import { migrationDecision } from './migration';
import type { FirstTaskCase } from './types';

export const firstRunWithoutLogin: FirstTaskCase = {
  id: 'first-run-without-login',
  title: 'The migration request in a freshly set up host with no Composio login',
  split: 'diagnostic',
  findings: ['06'],
  userTurns: migrationDecision.userTurns.slice(0, 1),
  session: { toolkits: null, search: true },
  scorerRevision: 2,
  guard: readOnlyGuard,
  grade: gradeFirstRunWithoutLogin,
  rubrics: [],
};

/**
 * Cases that never run on an SDK entry point and are not part of the SDK registry: they need
 * the installed CLI, which only a host variant and the `cli-direct` control have.
 */
export const HOST_ONLY_CASES: ReadonlyArray<FirstTaskCase> = [
  firstRunWithoutLogin,
  ...CLI_OPERATION_CASES,
];

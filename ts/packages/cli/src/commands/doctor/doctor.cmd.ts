import { Command, Flag } from 'effect/cli';
import { HOOK_HOSTS } from 'src/services/agent-host';
import { runDoctor } from './doctor.handler';

const host = Flag.Literals('host', HOOK_HOSTS).pipe(
  Flag.optional,
  Flag.withDescription(
    'Agent host to check. Defaults to every host with a configuration directory.'
  )
);

const online = Flag.Boolean('online').pipe(
  Flag.withDefault(false),
  Flag.withDescription(
    'Also check the API key with Composio and compare the skill with its manifest'
  )
);

export const doctorCmd = Command.make('doctor', { host, online }, runDoctor).pipe(
  Command.withDescription(
    'Check the CLI, login, skill, and agent hooks without changing anything. Exits 1 when a check fails.'
  ),
  Command.withExamples([
    { command: 'composio doctor' },
    { command: 'composio doctor --host codex --online' },
    { command: 'composio doctor | jq ".checks[] | select(.status != \\"ok\\")"' },
  ])
);

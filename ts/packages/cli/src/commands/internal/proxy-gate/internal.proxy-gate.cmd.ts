import { Argument, Command, Flag } from 'effect/cli';
import { withCommandMeta } from 'src/invocation/command-identity';
import { runProxyGate } from './internal.proxy-gate.handler';

const toolkit = Argument.String('toolkit').pipe(
  Argument.withDescription('Toolkit slug the script is about to call.')
);

const account = Flag.String('account').pipe(
  Flag.withDescription('Connected account alias, word_id, or id the script asked for.'),
  Flag.optional
);

/**
 * What `proxy()` in a `composio run` script runs before each request. Only the executable that
 * started the script calls it, so it can change between releases, unlike `internal hook`.
 */
export const internalCmd$ProxyGate = Command.make(
  'proxy-gate',
  { toolkit, account },
  runProxyGate
).pipe(
  Command.withDescription('Check the tool permissions for a proxied call from a script.'),
  withCommandMeta({ requiresLogin: true })
);

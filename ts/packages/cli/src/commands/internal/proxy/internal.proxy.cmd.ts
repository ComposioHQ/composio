import { Command } from 'effect/cli';
import { withCommandMeta } from 'src/invocation/command-identity';
import { runInternalProxy } from './internal.proxy.handler';

/**
 * What `proxy()` in a `composio run` script runs for each request. Only the executable that
 * started the script calls it, so it can change between releases, unlike `internal hook`.
 */
export const internalCmd$Proxy = Command.make('proxy', {}, () => runInternalProxy).pipe(
  Command.withDescription('Send the proxied call that a script describes on stdin.'),
  withCommandMeta({ requiresLogin: true })
);

import { Data } from 'effect';
import { ExpectedFailure } from 'src/effects/expected-failure';

/** `COMPOSIO_ORG_ID` is set, so a stored org would not change the org commands act in. */
export class OrgOverriddenByEnvError extends Data.TaggedError('commands/OrgOverriddenByEnvError')<{
  readonly message: string;
  readonly orgId: string;
}> {
  get [ExpectedFailure]() {
    return true;
  }
}

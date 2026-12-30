import { ComposioBlockedInternalUrlError } from '../errors/SsrfErrors';
import type * as WorkerdGuard from './ssrfGuard.workerd';

export type { SsrfSafeFetchOptions } from './ssrfGuard.workerd';

export const ssrfSafeFetch: typeof WorkerdGuard.ssrfSafeFetch = async () => {
  throw new ComposioBlockedInternalUrlError(
    'File transfers are not supported in the default Convex runtime because the destination cannot be safely validated',
    { possibleFixes: ['Run the file transfer in a Convex action with "use node"'] }
  );
};

export const ssrfSafeFetchWhereSupported: typeof WorkerdGuard.ssrfSafeFetchWhereSupported =
  ssrfSafeFetch;

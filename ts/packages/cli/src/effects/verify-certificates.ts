import { Effect } from 'effect';
import { FetchHttpClient, HttpClient } from 'effect/http';

/**
 * Fetch options that keep certificate checks on for releases and skills. Without them, Bun
 * skips the checks when `NODE_TLS_REJECT_UNAUTHORIZED=0`. Certificates added with
 * `NODE_EXTRA_CA_CERTS` stay trusted.
 */
export const VERIFY_CERTIFICATES: BunFetchRequestInit = { tls: { rejectUnauthorized: true } };

/** `client` with `VERIFY_CERTIFICATES` on every request. */
export const verifyCertificates = (client: HttpClient.HttpClient): HttpClient.HttpClient =>
  HttpClient.transformResponse(
    client,
    Effect.provideService(FetchHttpClient.RequestInit, VERIFY_CERTIFICATES)
  );

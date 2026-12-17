import { describe, expect, it } from '@voila.dev/effect-bun-test';
import { Effect } from 'effect';
import { FetchHttpClient, HttpClient } from 'effect/http';
import { verifyCertificates } from 'src/effects/verify-certificates';

describe('verifyCertificates', () => {
  it.effect('asks fetch to check certificates and leaves the original client alone', () => {
    const inits: Array<RequestInit | undefined> = [];
    const recordingFetch = Object.assign(
      (_input: RequestInfo | URL, init?: RequestInit) => {
        inits.push(init);
        return Promise.resolve(new Response('ok'));
      },
      { preconnect: fetch.preconnect }
    );

    return Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;

      yield* verifyCertificates(client).get('https://github.com/');
      yield* client.get('https://github.com/');

      expect(inits[0]).toMatchObject({ method: 'GET', tls: { rejectUnauthorized: true } });
      expect(inits[1]).not.toHaveProperty('tls');
    }).pipe(
      Effect.provide(FetchHttpClient.layer),
      Effect.provideService(FetchHttpClient.Fetch, recordingFetch)
    );
  });
});

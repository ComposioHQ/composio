import { Data, Effect, Schema } from 'effect';
import { Digest } from 'effect/crypto';
import { Base64 } from 'effect/encoding';
import { FetchHttpClient, HttpClient } from 'effect/http';
import { CHANNELS, type Channel } from './channel';
import { SDK_RELEASE_REPOSITORY } from './github';
import { NPM_REGISTRY } from './lanes';
import type { Distribution } from './registry';
import { REGISTRY_WAIT, isPending, pollRegistry, type RegistryDeadline } from './registry-wait';
import { ensure, fail } from './runtime';
import { releaseTag } from './source';

/** The workflow, ref and environments a published file must name, and its upload-only tag. */
export interface Publisher {
  readonly repository: string;
  readonly workflow: string;
  readonly ref: string;
  /** The npm dist-tag a run uploads under before the provenance check lets the channel tag move. */
  readonly stagingTag: string;
  readonly npmEnvironment: string;
  readonly pypiEnvironment: string;
}

/**
 * The workflows that publish. A reviewed release publishes from its tag through sdk.release.yml; a
 * canary publishes each merge from `next` through sdk.release.canary.yml. Each has its own
 * trusted publishers, so neither can publish what the other would.
 */
const PUBLISHERS = {
  release: {
    workflow: 'sdk.release.yml',
    ref: (id: string) => `refs/tags/${releaseTag(id)}`,
    stagingTag: (id: string) => `sdk-release-${id}`,
    npmEnvironment: 'npm-release',
    pypiEnvironment: 'pypi-release',
  },
  canary: {
    workflow: 'sdk.release.canary.yml',
    ref: () => 'refs/heads/next',
    stagingTag: (id: string) => `sdk-canary-${id}`,
    npmEnvironment: 'npm-canary',
    pypiEnvironment: 'pypi-canary',
  },
} as const;

/** A set of files published together: a release batch, or one canary run. */
export interface Publication {
  /** The release batch, or the canary run. */
  readonly id: string;
  readonly plan: { readonly choices: { readonly channel: Channel } };
}

/** The publisher whose provenance every file of `publication` must carry. */
export const publisherOf = ({ id, plan }: Publication): Publisher => {
  const publisher = PUBLISHERS[CHANNELS[plan.choices.channel].publisher];

  return {
    repository: SDK_RELEASE_REPOSITORY,
    workflow: publisher.workflow,
    ref: publisher.ref(id),
    stagingTag: publisher.stagingTag(id),
    npmEnvironment: publisher.npmEnvironment,
    pypiEnvironment: publisher.pypiEnvironment,
  };
};

const SLSA_PROVENANCE = 'https://slsa.dev/provenance/v1';

const NpmAttestations = Schema.Struct({
  attestations: Schema.Array(
    Schema.Struct({
      predicateType: Schema.String,
      bundle: Schema.Struct({ dsseEnvelope: Schema.Struct({ payload: Schema.String }) }),
    })
  ),
});
const SlsaStatement = Schema.Struct({
  subject: Schema.Array(Schema.Struct({ digest: Schema.Struct({ sha512: Schema.String }) })),
  predicate: Schema.Struct({
    buildDefinition: Schema.Struct({
      externalParameters: Schema.Struct({
        workflow: Schema.Struct({
          ref: Schema.String,
          repository: Schema.String,
          path: Schema.String,
        }),
      }),
    }),
  }),
});
const PypiProvenance = Schema.Struct({
  attestation_bundles: Schema.Array(
    Schema.Struct({
      publisher: Schema.Struct({
        kind: Schema.String,
        repository: Schema.String,
        workflow: Schema.String,
        environment: Schema.optionalKey(Schema.NullOr(Schema.String)),
      }),
    })
  ),
});

/**
 * Provenance trails an upload by up to npm's publish-time scan, so a missing document is polled
 * again; so is a rate limit or a server error.
 */
class ProvenancePending extends Data.TaggedError('ProvenancePending')<{
  readonly url: string;
  readonly status: number | 'timeout';
}> {}

const provenanceJson = <S extends Schema.Top>(
  url: string,
  schema: S,
  deadline?: RegistryDeadline
) =>
  pollRegistry(
    Effect.gen(function* () {
      const client = yield* HttpClient.HttpClient;
      const response = yield* client.get(url);

      if (isPending(response.status))
        return yield* new ProvenancePending({ url, status: response.status });

      yield* ensure(
        response.status === 200,
        `Provenance lookup failed: ${url} (${response.status})`
      );
      return yield* Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(yield* response.text);
    }).pipe(
      Effect.provideService(FetchHttpClient.RequestInit, { redirect: 'error' }),
      // A stalled lookup is retried like an answer that is not served yet.
      Effect.timeoutOrElse({
        duration: REGISTRY_WAIT.requestTimeout,
        orElse: () => Effect.fail(new ProvenancePending({ url, status: 'timeout' })),
      })
    ),
    error => error instanceof ProvenancePending,
    deadline
  ).pipe(
    Effect.catchTag('ProvenancePending', error =>
      fail(
        `No provenance is published at ${error.url} when the registry wait (${REGISTRY_WAIT.deadline}) ended; its last answer was ${error.status}`
      )
    )
  );

/**
 * The npm SLSA provenance of a published tarball must name this repository and the publisher's
 * workflow and ref, and its subject must be the reviewed bytes.
 */
export const verifyNpmProvenance = (
  file: Distribution,
  publisher: Publisher,
  deadline?: RegistryDeadline
) =>
  Effect.gen(function* () {
    const url = `${NPM_REGISTRY}/-/npm/v1/attestations/${encodeURIComponent(file.name)}@${file.version}`;
    const { attestations } = yield* provenanceJson(url, NpmAttestations, deadline);
    const slsa = attestations.find(attestation => attestation.predicateType === SLSA_PROVENANCE);

    if (!slsa) return yield* fail(`${file.name}@${file.version} has no SLSA provenance`);

    const payload = yield* Effect.fromResult(Base64.decodeString(slsa.bundle.dsseEnvelope.payload));
    const statement = yield* Schema.decodeUnknownEffect(Schema.fromJsonString(SlsaStatement))(
      payload
    );
    const { workflow } = statement.predicate.buildDefinition.externalParameters;

    yield* ensure(
      workflow.repository === `https://github.com/${publisher.repository}` &&
        workflow.path === `.github/workflows/${publisher.workflow}` &&
        workflow.ref === publisher.ref,
      `${file.name}@${file.version} was built by ${workflow.repository} ${workflow.path} at ${workflow.ref}, not by ${publisher.workflow} at ${publisher.ref}`
    );
    const digest = yield* Digest.Digest;
    const sha512 = yield* digest.digestHex(Digest.sha512, file.bytes);

    yield* ensure(
      statement.subject.some(subject => subject.digest.sha512 === sha512),
      `${file.name}@${file.version} provenance describes other bytes than the reviewed tarball`
    );
  });

/** Every PyPI file must carry a PEP 740 attestation from the publisher's workflow and environment. */
export const verifyPypiProvenance = (
  file: Distribution,
  publisher: Publisher,
  deadline?: RegistryDeadline
) =>
  Effect.gen(function* () {
    const url = `https://pypi.org/integrity/${file.name}/${file.version}/${file.file}/provenance`;
    const { attestation_bundles } = yield* provenanceJson(url, PypiProvenance, deadline);

    yield* ensure(
      attestation_bundles.some(
        ({ publisher: attested }) =>
          attested.kind === 'GitHub' &&
          attested.repository === publisher.repository &&
          attested.workflow === publisher.workflow &&
          attested.environment === publisher.pypiEnvironment
      ),
      `${file.file} is not attested by ${publisher.repository} ${publisher.workflow} in ${publisher.pypiEnvironment}`
    );
  });

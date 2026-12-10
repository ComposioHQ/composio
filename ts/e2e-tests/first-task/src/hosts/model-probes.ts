/** How each host reports its available models, used by preflight. */
import { Effect } from 'effect';
import * as FileSystem from 'effect/FileSystem';
import type { ChildProcessSpawner } from 'effect/process';
import type { HostConfig, ModelConfig } from '../config';
import { hostConfigDirectory, type HostLayout } from './environment';
import { runStep } from './home';

type Platform = FileSystem.FileSystem | ChildProcessSpawner.ChildProcessSpawner;

export interface ModelAvailability {
  readonly resolvable: boolean | null;
  readonly detail: string;
}

/** True when `pi --list-models` printed a row for exactly this model of this provider. */
export const piListsModel = (listing: string, provider: string, id: string): boolean =>
  listing.split('\n').some(line => {
    const variants = line.trim().split(/\s+/);

    return variants[0] === provider && variants[1] === id;
  });

export interface Probe {
  readonly layout: HostLayout;
  readonly host: HostConfig;
  /** The variant environment, with the provider credential when one is available. */
  readonly env: Readonly<Record<string, string>>;
  readonly credentialPresent: boolean;
}

/** A command's whole output, empty when it could not run. */
export const probeOutput = (probe: Probe, args: ReadonlyArray<string>, timeoutSeconds = 60) =>
  runStep(probe.host.id, 'preflight', {
    command: probe.host.binary,
    args,
    env: probe.env,
    cwd: probe.layout.work,
    timeoutSeconds,
  }).pipe(
    Effect.map(completed => ({
      exitCode: completed.exitCode,
      text: `${completed.stdout}\n${completed.stderr}`,
    })),
    Effect.orElseSucceed(() => ({ exitCode: -1, text: '' }))
  );

export type ModelProbe = (
  probe: Probe,
  models: ReadonlyArray<ModelConfig & { readonly catalogId: string }>
) => Effect.Effect<ReadonlyArray<ModelAvailability>, never, Platform>;

const needsCredential = (probe: Probe): string =>
  `${probe.host.binary} lists models only with ${probe.host.credentialEnv} set`;

export const probeCodexModels: ModelProbe = (probe, models) =>
  probeOutput(probe, ['debug', 'models']).pipe(
    Effect.map(listing =>
      models.map(model =>
        listing.exitCode !== 0
          ? { resolvable: null, detail: `\`codex debug models\` exited ${listing.exitCode}` }
          : listing.text.includes(`"slug":"${model.catalogId}"`)
            ? { resolvable: true, detail: 'listed by `codex debug models`' }
            : { resolvable: false, detail: 'not listed by `codex debug models`' }
      )
    )
  );

export const probeOpenCodeModels: ModelProbe = (probe, models) =>
  probe.credentialPresent
    ? probeOutput(probe, ['models', '--standalone'], 90).pipe(
        Effect.map(listing =>
          models.map(model =>
            listing.exitCode !== 0
              ? {
                  resolvable: null,
                  detail: `\`opencode models --standalone\` exited ${listing.exitCode}`,
                }
              : listing.text.includes(`openrouter/${model.catalogId}`)
                ? { resolvable: true, detail: 'listed by `opencode models --standalone`' }
                : { resolvable: false, detail: 'not listed by `opencode models --standalone`' }
          )
        )
      )
    : Effect.succeed(models.map(() => ({ resolvable: null, detail: needsCredential(probe) })));

export const probePiModels: ModelProbe = (probe, models) =>
  Effect.forEach(models, (model): Effect.Effect<ModelAvailability, never, Platform> =>
    probe.credentialPresent
      ? probeOutput(probe, ['--list-models', model.catalogId], 90).pipe(
          Effect.map(listing =>
            piListsModel(listing.text, 'openrouter', model.catalogId)
              ? { resolvable: true, detail: "in pi's built-in catalog" }
              : // Pi sends any ID declared in models.json unchanged; whether the provider serves it shows on the first request.
                {
                  resolvable: true,
                  detail: "not in pi's catalog; the runner declares it in models.json",
                }
          )
        )
      : Effect.succeed({ resolvable: null, detail: needsCredential(probe) })
  );

export const probeAgyModels: ModelProbe = (probe, models) =>
  Effect.gen(function* () {
    if (!probe.credentialPresent) {
      return models.map(() => ({ resolvable: null, detail: needsCredential(probe) }));
    }

    const fs = yield* FileSystem.FileSystem;

    yield* fs
      .writeFileString(
        `${hostConfigDirectory(probe.layout, 'agy')}/settings.json`,
        '{"modelProvider":"gemini"}'
      )
      .pipe(Effect.ignore);
    const listing = yield* probeOutput(probe, ['models'], 90);
    const slugs = listing.text.split('\n').flatMap(line => line.split('\t')[0]?.trim() ?? []);

    return models.map(model => {
      const variants = slugs.filter(slug => slug.startsWith(`${model.catalogId}-`));

      return listing.exitCode !== 0
        ? { resolvable: null, detail: `\`agy models\` exited ${listing.exitCode}` }
        : slugs.includes(model.catalogId)
          ? { resolvable: true, detail: 'listed by `agy models`' }
          : variants.length > 0
            ? {
                resolvable: true,
                detail: `listed per reasoning effort only: ${variants.join(', ')}`,
              }
            : { resolvable: false, detail: 'not listed by `agy models`' };
    });
  });

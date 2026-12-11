import { Config, Effect, Layer } from 'effect';
import { Command } from 'effect/cli';
import { StepOutputs } from '../lib/actions.ts';
import { requireSubcommand, runCommand } from '../lib/runtime.ts';
import { GitHub } from '../lib/github.ts';
import { Issues } from './issues.ts';
import { Jev } from './jev.ts';
import { Plain } from './plain.ts';
import { apply, ApplyInput, authorize, classify, WorkflowRun } from './workflow.ts';

const GitHubIssues = Layer.unwrap(
  Effect.map(
    Config.all({
      token: Config.String('GITHUB_TOKEN'),
      repository: Config.String('GITHUB_REPOSITORY'),
    }),
    ({ token, repository }) => Issues.layer(repository).pipe(Layer.provide(GitHub.layer(token)))
  )
);

const Services = Layer.mergeAll(
  WorkflowRun.layer,
  StepOutputs.layer,
  GitHubIssues,
  Jev.layer,
  Plain.layer
);

const command = Command.make('issue-triage', {}, () => requireSubcommand('issue-triage')).pipe(
  Command.withDescription('Triage a new issue in three workflow jobs.'),
  Command.withSubcommands([
    Command.make('authorize', {}, () => authorize.pipe(Effect.provide(Services))).pipe(
      Command.withDescription('Decide whether the issue may be triaged.')
    ),
    Command.make('classify', {}, () => classify.pipe(Effect.provide(Services))).pipe(
      Command.withDescription('Classify the issue.')
    ),
    Command.make('apply', {}, () =>
      Effect.flatMap(ApplyInput, ({ classification, numbers }) =>
        apply(classification, numbers)
      ).pipe(Effect.provide(Services))
    ).pipe(Command.withDescription('Apply the classification to the issue.')),
  ])
);

if (import.meta.main) runCommand(command);
